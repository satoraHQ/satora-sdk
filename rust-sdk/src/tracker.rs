//! Persistent, chain-driven swap tracking and opt-in automation.
//!
//! Use one tracker/execution owner per store. Callbacks must use the SDK's durable
//! execution methods. Errors, timeouts and interrupted callbacks are ambiguous
//! submissions: only explicit reconciliation can enable another attempt.
use crate::Client;
use crate::Error;
use crate::Result;
use crate::SwapMetadata;
use crate::actions::*;
use crate::control::Cancellation;
use crate::observation::ContractManager;
use crate::observation::ReferenceOptions;
use crate::observation::SwapContracts;
use serde::Deserialize;
use serde::Serialize;
use std::collections::HashMap;
use std::collections::HashSet;
use std::future::Future;
use std::panic::AssertUnwindSafe;
use std::pin::Pin;
use std::sync::Arc;
use std::sync::Mutex;
use std::task::Poll;
use std::time::Duration;
use std::time::SystemTime;
use std::time::UNIX_EPOCH;
use tokio::sync::Notify;
use tokio::sync::broadcast;
use tokio::task::JoinHandle;
use tokio::task::JoinSet;

mod auto_claim;
pub use auto_claim::AutoClaimConfig;
pub use auto_claim::AutoClaimer;
pub use auto_claim::BitcoinAutoClaim;
#[cfg(feature = "gasless")]
pub use auto_claim::EvmAutoClaim;
#[cfg(feature = "gasless")]
pub use auto_claim::EvmAutoClaimChain;
#[cfg(feature = "gasless")]
pub use auto_claim::EvmDeployment;

/// Version 2 lets a server-funded Bitcoin reference follow the client's depth.
const TRACKING_VERSION: u32 = 2;
/// The at-risk refresh interval while the client's Bitcoin depth is above one, as
/// in TypeScript. A depth only moves on a chain read and nothing pushes a new
/// block, so a deeper policy would otherwise sit out a slow interval after the
/// block that satisfied it.
const DEEP_AT_RISK_INTERVAL: Duration = Duration::from_secs(15);

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct TrackingOptions {
    pub auto_claim: bool,
    pub auto_cctp: bool,
    /// Application-verified Arkade capability; ignored for other client rails.
    pub collaborative_refund_available: bool,
    /// Feed verified bridge receipts/attestations/delivery results here.
    pub bridge: BridgeState,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum AttemptState {
    Running,
    Submitted { reference: String },
    Retryable { after_ms: u64 },
    Uncertain,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Attempt {
    pub action: ActionKind,
    pub count: u32,
    pub state: AttemptState,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TrackingRecord {
    pub version: u32,
    pub enabled: bool,
    pub contracts: SwapContracts,
    pub options: TrackingOptions,
    pub attempt: Option<Attempt>,
    /// Wall time a terminal outcome was first seen. Any reconcile that does not
    /// derive a terminal outcome clears it, including one whose read failed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub completed_ms: Option<u64>,
    /// Last status passed to `hint_status`, which outranks the stored response
    /// status. A pushed status never reaches the stored response, so without this
    /// a restart would derive from the stale stored status and undo a terminal the
    /// hint produced, restarting its retirement clock.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server_status: Option<crate::types::SwapStatus>,
}
impl TrackingRecord {
    /// Version 1 journals pin the server-funded Bitcoin leg, because zero-depth
    /// claims used to be refused. That leg now follows the client's depth, as in
    /// TypeScript; the client-funded leg keeps its persisted depth.
    fn upgrade(&mut self) {
        if self.version == 1 {
            if let Some(crate::observation::ContractRef::Bitcoin { confirmations, .. }) =
                &mut self.contracts.server
            {
                *confirmations = None;
            }
            self.version = TRACKING_VERSION;
        }
    }
}
#[derive(Clone, Debug)]
pub struct TrackerOptions {
    pub max_swaps: usize,
    pub concurrency: usize,
    pub event_capacity: usize,
    /// Capped at 15 seconds while `Client::bitcoin_min_confirmations` is above one.
    /// The worker checks the depth before every at-risk refresh and on each change.
    pub at_risk_interval: Duration,
    pub full_interval: Duration,
    pub execution_timeout: Duration,
    /// Delay before the second run of an attempt that provably sent nothing. It
    /// doubles for each further run up to `retry_delay_max`.
    pub retry_delay: Duration,
    pub retry_delay_max: Duration,
    /// Runs of an action that each sent nothing before it turns `Manual`.
    /// `AttemptResolution::ProvenNotSubmitted`, or a different recommended action,
    /// starts a fresh count.
    pub max_attempts: u32,
    pub policy: ActionPolicy,
    /// How long a terminal outcome must hold before the swap is untracked. It
    /// stands in for reorg depth; zero retires on the first terminal reconcile.
    pub retire_after: Duration,
}
impl Default for TrackerOptions {
    fn default() -> Self {
        Self {
            max_swaps: 512,
            concurrency: 8,
            event_capacity: 256,
            at_risk_interval: Duration::from_secs(5),
            full_interval: Duration::from_secs(60),
            execution_timeout: Duration::from_secs(120),
            retry_delay: Duration::from_secs(2),
            retry_delay_max: Duration::from_secs(30),
            max_attempts: 6,
            policy: ActionPolicy::default(),
            retire_after: Duration::from_secs(86_400),
        }
    }
}
#[derive(Clone, Debug)]
pub struct TrackerEvent {
    pub swap_id: String,
    pub actions: Option<SwapActions>,
    pub error: Option<String>,
}
/// Returning `Retryable` or `NotSent` asserts that no transaction, user operation
/// or relayed claim escaped; both are retried with backoff. All ordinary errors
/// are treated as uncertain, including transport failures.
pub enum ExecutionResult {
    Submitted {
        reference: String,
    },
    Retryable,
    /// `Retryable`, with the reason emitted as an error event.
    NotSent(Error),
    Uncertain,
}
pub type ExecutionFuture<'a> = Pin<Box<dyn Future<Output = Result<ExecutionResult>> + Send + 'a>>;
pub trait ActionExecutor: Send + Sync {
    fn execute<'a>(&'a self, swap_id: &'a str, action: &'a ActionKind) -> ExecutionFuture<'a>;
    /// Longest one execution runs. `SwapTracker::new` requires it to be shorter than
    /// `TrackerOptions::execution_timeout`: the tracker's own timeout records the
    /// attempt as uncertain, even when the executor could have shown nothing was sent.
    fn timeout(&self) -> Option<Duration> {
        None
    }
}
/// Application evidence obtained by inspecting receipts, account nonces, and the
/// underlying execution journal.
pub enum AttemptResolution {
    /// Proof clears the tracker attempt and releases only that action's unsent
    /// reservations: the EVM claim flag for Claim; for RecoverCctp, hashless
    /// cctp_fund/cctp_mint operations and a hashless funding flag, which a
    /// wallet-mode executor sets through `fund_swap_with_wallet`. Refund and
    /// recovery reservations are never released here. The proof must also cover
    /// any funding sent outside the tracker since the attempt started.
    ProvenNotSubmitted,
    Submitted {
        reference: String,
    },
}
struct Entry {
    record: tokio::sync::Mutex<TrackingRecord>,
    actions: Mutex<Option<SwapActions>>,
    /// Seeded from the journal and set by `hint_status`; `reconcile` persists it.
    server_status: Mutex<Option<crate::types::SwapStatus>>,
}
struct Inner {
    client: Client,
    manager: ContractManager,
    options: TrackerOptions,
    executor: Option<Arc<dyn ActionExecutor>>,
    entries: Mutex<HashMap<String, Arc<Entry>>>,
    registration: tokio::sync::Mutex<()>,
    pending: Mutex<HashSet<String>>,
    wake: Notify,
    events: broadcast::Sender<TrackerEvent>,
}
#[derive(Clone)]
pub struct SwapTracker(Arc<Inner>);
fn invalid(message: &str) -> Error {
    Error::InvalidSwap(message.into())
}
/// Without `arkade` there is no `ContractRef::Arkade`, so a journal with an Arkade
/// leg fails to parse as an unknown variant. Spot one in the raw journal instead.
#[cfg(not(feature = "arkade"))]
fn arkade_leg(journal: &serde_json::Value) -> bool {
    ["client", "server"]
        .into_iter()
        .any(|side| journal["contracts"][side]["ledger"] == "arkade")
}
fn now_ms() -> Result<u64> {
    u64::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| Error::Storage(e.to_string()))?
            .as_millis(),
    )
    .map_err(|e| Error::Storage(e.to_string()))
}
impl SwapTracker {
    pub fn new(
        client: Client,
        manager: ContractManager,
        options: TrackerOptions,
        executor: Option<Arc<dyn ActionExecutor>>,
    ) -> Result<Self> {
        // Restores and saves go through the synchronous store, so an async
        // store would otherwise fail on the first sweep instead of here.
        if client.storage.is_async() {
            return Err(Error::Storage(
                "the tracker needs synchronous swap storage".into(),
            ));
        }
        if options.max_swaps == 0
            || options.max_swaps > 32768
            || options.concurrency == 0
            || options.concurrency > 256
            || options.event_capacity == 0
            || options.event_capacity > 65536
            || options.at_risk_interval.is_zero()
            || options.full_interval.is_zero()
            || options.execution_timeout.is_zero()
            || options.retry_delay.is_zero()
            || options.retry_delay_max < options.retry_delay
            || options.max_attempts == 0
        {
            return Err(invalid("invalid tracker bounds"));
        }
        if executor
            .as_ref()
            .and_then(|e| e.timeout())
            .is_some_and(|timeout| timeout >= options.execution_timeout)
        {
            return Err(invalid(
                "executor timeout must be shorter than the tracker's execution timeout",
            ));
        }
        manager.follow_bitcoin_min_confirmations(&client)?;
        let (events, _) = broadcast::channel(options.event_capacity);
        Ok(Self(Arc::new(Inner {
            client,
            manager,
            options,
            executor,
            entries: Mutex::new(HashMap::new()),
            registration: tokio::sync::Mutex::new(()),
            pending: Mutex::new(HashSet::new()),
            wake: Notify::new(),
            events,
        })))
    }
    fn entry(&self, id: &str) -> Result<Arc<Entry>> {
        self.0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?
            .get(id)
            .cloned()
            .ok_or_else(|| invalid("swap is not tracked"))
    }
    fn save(&self, id: &str, record: &TrackingRecord) -> Result<()> {
        self.0.client.update_swap_metadata(
            id,
            SwapMetadata {
                tracking: Some(
                    serde_json::to_value(record).map_err(|e| Error::Storage(e.to_string()))?,
                ),
                ..Default::default()
            },
        )
    }
    pub fn events(&self) -> broadcast::Receiver<TrackerEvent> {
        self.0.events.subscribe()
    }
    pub fn actions(&self, id: &str) -> Result<Option<SwapActions>> {
        Ok(self
            .entry(id)?
            .actions
            .lock()
            .map_err(|_| invalid("tracker state poisoned"))?
            .clone())
    }
    pub async fn record(&self, id: &str) -> Result<TrackingRecord> {
        Ok(self.entry(id)?.record.lock().await.clone())
    }
    /// The references should come from `Client::contract_references`, which checks
    /// scripts and ownership against the stored swap. Custom references are trusted.
    pub async fn track(
        &self,
        id: &str,
        contracts: SwapContracts,
        options: TrackingOptions,
    ) -> Result<()> {
        let _guard = self.0.registration.lock().await;
        if self.0.client.get_stored_swap(id)?.is_none() {
            return Err(invalid("swap record missing"));
        }
        if self
            .0
            .client
            .get_stored_swap(id)?
            .and_then(|r| r.metadata.tracking)
            .is_some()
        {
            return Err(invalid(
                "tracking journal already exists; restore it and update options",
            ));
        }
        self.install(
            id,
            TrackingRecord {
                version: TRACKING_VERSION,
                enabled: true,
                contracts,
                options,
                attempt: None,
                completed_ms: None,
                server_status: None,
            },
        )
        .await
    }
    async fn install(&self, id: &str, mut record: TrackingRecord) -> Result<()> {
        record.upgrade();
        if record.version != TRACKING_VERSION
            || (record.contracts.client.is_none() && record.contracts.server.is_none())
        {
            return Err(invalid("unsupported or empty tracking record"));
        }
        {
            let entries = self
                .0
                .entries
                .lock()
                .map_err(|_| invalid("tracker lock poisoned"))?;
            if entries.contains_key(id) {
                return Ok(());
            }
            if entries.len() >= self.0.options.max_swaps {
                return Err(invalid("tracker capacity reached"));
            }
        }
        for reference in record
            .contracts
            .client
            .iter()
            .chain(record.contracts.server.iter())
        {
            reference.key()?;
            if !self.0.manager.can_observe(reference) {
                return Err(invalid("no reader for tracked contract"));
            }
        }
        let mut added = Vec::new();
        let result = (|| {
            for reference in record
                .contracts
                .client
                .iter()
                .chain(record.contracts.server.iter())
            {
                let key = reference.key()?;
                let exists = self.0.manager.get(&key)?.is_some();
                self.0.manager.register_unread(reference.clone())?;
                if !exists {
                    added.push(key);
                }
            }
            self.save(id, &record)
        })();
        if let Err(error) = result {
            for key in added {
                self.0.manager.unregister(&key)?;
            }
            return Err(error);
        }
        let server_status = record.server_status.clone();
        self.0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?
            .insert(
                id.into(),
                Arc::new(Entry {
                    record: tokio::sync::Mutex::new(record),
                    actions: Mutex::new(None),
                    server_status: Mutex::new(server_status),
                }),
            );
        self.hint(id)
    }
    /// Restore enabled records, retaining ambiguous in-flight attempts. One bad
    /// record does not prevent restoration of other swaps; failures are returned.
    pub async fn restore(&self) -> Result<Vec<(String, String)>> {
        let _guard = self.0.registration.lock().await;
        let mut failures = Vec::new();
        for stored in self.0.client.list_all_swaps()? {
            let Some(value) = stored.metadata.tracking else {
                continue;
            };
            let id = stored.response.id().to_string();
            #[cfg(not(feature = "arkade"))]
            if arkade_leg(&value) {
                if value["enabled"] == true {
                    failures.push((
                        id,
                        invalid(crate::observation::ARKADE_LEG_REFUSAL).to_string(),
                    ));
                }
                continue;
            }
            let result = async {
                let record: TrackingRecord =
                    serde_json::from_value(value).map_err(|e| Error::Decode(e.to_string()))?;
                if record.enabled {
                    self.install(&id, record).await?;
                }
                Ok::<_, Error>(())
            }
            .await;
            if let Err(error) = result {
                failures.push((id, error.to_string()));
            }
        }
        failures.extend(self.0.client.unreadable_swaps()?);
        Ok(failures)
    }
    /// Track stored swaps that have no journal, such as a swap created just before
    /// a crash. `plan` gives each swap's references and options, or None to skip it;
    /// the EVM scan start, sender and lock token in `ReferenceOptions` are per swap.
    /// As in the TypeScript client, a swap whose last stored server status is settled
    /// is skipped, so a stale or wrong status forgoes automatic claims and refunds for
    /// it; track such a swap directly to watch it anyway. Failures are returned per swap.
    pub async fn adopt_untracked(
        &self,
        plan: impl Fn(&crate::StoredSwap) -> Option<(ReferenceOptions, TrackingOptions)>,
    ) -> Result<Vec<(String, String)>> {
        use crate::types::SwapStatus::*;
        let mut failures = Vec::new();
        for stored in self.0.client.list_all_swaps()? {
            let settled = matches!(
                stored.response.status(),
                ServerRedeemed
                    | ClientRefunded
                    | ClientRefundedServerFunded
                    | ClientRefundedServerRefunded
                    | ClientRedeemedAndClientRefunded
                    | Expired
            );
            if stored.metadata.tracking.is_some() || settled {
                continue;
            }
            let Some((references, options)) = plan(&stored) else {
                continue;
            };
            let id = stored.response.id().to_string();
            let result = async {
                let contracts = self.0.client.contract_references(&id, &references)?;
                self.track(&id, contracts, options).await
            }
            .await;
            if let Err(error) = result {
                failures.push((id, error.to_string()));
            }
        }
        Ok(failures)
    }
    /// Disable tracking while retaining the execution journal for later recovery.
    pub async fn untrack(&self, id: &str) -> Result<()> {
        self.disable(id, false).await
    }
    fn settled(&self, record: &TrackingRecord) -> Result<bool> {
        let now = now_ms()?;
        let after = u64::try_from(self.0.options.retire_after.as_millis()).unwrap_or(u64::MAX);
        Ok(record.enabled
            && record
                .completed_ms
                .is_some_and(|since| now >= since.saturating_add(after)))
    }
    async fn disable(&self, id: &str, only_if_settled: bool) -> Result<()> {
        let _guard = self.0.registration.lock().await;
        let entry = match self.entry(id) {
            Ok(entry) => entry,
            Err(_) if only_if_settled => return Ok(()),
            Err(error) => return Err(error),
        };
        let mut record = entry.record.lock().await;
        // A later reconcile that cleared completed_ms (a reorg or a failed read), or an
        // untrack in between, cancels retirement.
        if only_if_settled && !self.settled(&record)? {
            return Ok(());
        }
        let mut next = record.clone();
        next.enabled = false;
        self.save(id, &next)?;
        *record = next;
        self.0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?
            .remove(id);
        self.0
            .pending
            .lock()
            .map_err(|_| invalid("tracker queue poisoned"))?
            .remove(id);
        let entries: Vec<_> = self
            .0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?
            .values()
            .cloned()
            .collect();
        let mut used = HashSet::new();
        for other in entries {
            let other = other.record.lock().await;
            for reference in other
                .contracts
                .client
                .iter()
                .chain(other.contracts.server.iter())
            {
                used.insert(reference.key()?);
            }
        }
        for reference in record
            .contracts
            .client
            .iter()
            .chain(record.contracts.server.iter())
        {
            let key = reference.key()?;
            if !used.contains(&key) {
                self.0.manager.unregister(&key)?;
            }
        }
        Ok(())
    }
    /// Re-enable a disabled journal without losing submission history.
    pub async fn resume(&self, id: &str) -> Result<()> {
        let _guard = self.0.registration.lock().await;
        let value = self
            .0
            .client
            .get_stored_swap(id)?
            .and_then(|r| r.metadata.tracking)
            .ok_or_else(|| invalid("tracking journal missing"))?;
        #[cfg(not(feature = "arkade"))]
        if arkade_leg(&value) {
            return Err(invalid(crate::observation::ARKADE_LEG_REFUSAL));
        }
        let mut record: TrackingRecord =
            serde_json::from_value(value).map_err(|e| Error::Decode(e.to_string()))?;
        record.enabled = true;
        // Otherwise a retired swap would retire again on its next reconcile.
        record.completed_ms = None;
        self.install(id, record).await
    }
    pub async fn update_options(&self, id: &str, options: TrackingOptions) -> Result<()> {
        let entry = self.entry(id)?;
        let mut record = entry.record.lock().await;
        if !record.enabled {
            return Err(invalid("tracking disabled"));
        }
        let mut next = record.clone();
        next.options = options;
        self.save(id, &next)?;
        *record = next;
        self.hint(id)
    }
    pub async fn resolve_attempt(&self, id: &str, resolution: AttemptResolution) -> Result<()> {
        let entry = self.entry(id)?;
        let mut record = entry.record.lock().await;
        let mut next = record.clone();
        match resolution {
            AttemptResolution::ProvenNotSubmitted => {
                let attempt = next
                    .attempt
                    .take()
                    .ok_or_else(|| invalid("no attempt to reconcile"))?;
                #[cfg(feature = "gasless")]
                let _execution = self.0.client.evm_execution.lock().await;
                let metadata = self
                    .0
                    .client
                    .get_stored_swap(id)?
                    .ok_or_else(|| invalid("swap record missing"))?
                    .metadata;
                let mut update = SwapMetadata::default();
                if attempt.action == ActionKind::Claim {
                    update.evm_claim_started = (metadata.evm_claim_started == Some(true)
                        && metadata.evm_claim_txid.is_none()
                        && metadata.evm_claim_userop_hash.is_none())
                    .then_some(false);
                } else if matches!(attempt.action, ActionKind::RecoverCctp { .. }) {
                    let relay_outstanding = metadata.relay_signature_outstanding();
                    let mut operations = metadata.bridge_operations.unwrap_or_default();
                    let before = operations.len();
                    operations.retain(|key, operation| {
                        !(matches!(key.as_str(), "cctp_fund" | "cctp_mint")
                            && !operation.complete
                            && operation.transaction_hash.is_none()
                            && operation.user_operation_hash.is_none())
                    });
                    update.evm_fund_started = (metadata.evm_fund_started == Some(true)
                        && metadata.evm_fund_txid.is_none()
                        && metadata.evm_fund_userop_hash.is_none()
                        && !relay_outstanding
                        && !operations.contains_key("cctp_fund"))
                    .then_some(false);
                    update.bridge_operations = (operations.len() != before).then_some(operations);
                }
                self.0.client.update_swap_metadata(id, update)?;
            }
            AttemptResolution::Submitted { reference } => {
                if reference.is_empty() {
                    return Err(invalid("empty submission reference"));
                }
                next.attempt
                    .as_mut()
                    .ok_or_else(|| invalid("no attempt to reconcile"))?
                    .state = AttemptState::Submitted { reference };
            }
        }
        self.save(id, &next)?;
        *record = next;
        self.hint(id)
    }
    /// Coalesced, bounded hints.
    pub fn hint(&self, id: &str) -> Result<()> {
        let entries = self
            .0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?;
        if entries.contains_key(id) {
            self.0
                .pending
                .lock()
                .map_err(|_| invalid("tracker queue poisoned"))?
                .insert(id.into());
            self.0.wake.notify_one();
        }
        Ok(())
    }
    /// Weak, so a pending retry does not keep a dropped tracker alive.
    fn hint_after(&self, id: &str, delay: Duration) {
        let Ok(runtime) = tokio::runtime::Handle::try_current() else {
            return;
        };
        let tracker = Arc::downgrade(&self.0);
        let id = id.to_owned();
        runtime.spawn(async move {
            tokio::time::sleep(delay).await;
            if let Some(inner) = tracker.upgrade() {
                let _ = SwapTracker(inner).hint(&id);
            }
        });
    }
    pub fn hint_all(&self) -> Result<()> {
        let entries = self
            .0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?;
        self.0
            .pending
            .lock()
            .map_err(|_| invalid("tracker queue poisoned"))?
            .extend(entries.keys().cloned());
        self.0.wake.notify_one();
        Ok(())
    }
    /// Record a server-reported status and schedule a reconcile. It only ends a swap
    /// paid over Lightning whose server leg the chain does not show as claimable, and
    /// never authorizes a payment, claim or refund. Untracked IDs are ignored.
    pub fn hint_status(&self, id: &str, status: crate::types::SwapStatus) -> Result<()> {
        let entry = self
            .0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?
            .get(id)
            .cloned();
        let Some(entry) = entry else {
            return Ok(());
        };
        *entry
            .server_status
            .lock()
            .map_err(|_| invalid("tracker state poisoned"))? = Some(status);
        self.hint(id)
    }
    #[cfg(feature = "websocket")]
    pub fn status_hint(&self, event: &crate::subscription::StatusEvent) -> Result<()> {
        use crate::subscription::StatusEvent::*;
        match event {
            Update {
                swap_id, status, ..
            } => self.hint_status(swap_id, status.clone()),
            Missing { swap_id } => self.hint(swap_id),
            Connected { .. } | Lagged { .. } | Reconciled => self.hint_all(),
            _ => Ok(()),
        }
    }
    fn emit(&self, id: &str, actions: Option<SwapActions>, error: Option<String>) {
        let _ = self.0.events.send(TrackerEvent {
            swap_id: id.into(),
            actions,
            error,
        });
    }
    async fn derive(
        &self,
        id: &str,
        record: &TrackingRecord,
        hinted: Option<&crate::types::SwapStatus>,
    ) -> Result<SwapActions> {
        for reference in record
            .contracts
            .client
            .iter()
            .chain(record.contracts.server.iter())
        {
            if let Err(error) = self.0.manager.reconcile(&reference.key()?).await {
                self.emit(id, None, Some(error.to_string()));
            }
        }
        let read =
            |reference: &crate::observation::ContractRef| self.0.manager.get(&reference.key()?);
        let client = record
            .contracts
            .client
            .as_ref()
            .map(read)
            .transpose()?
            .flatten();
        let server = record
            .contracts
            .server
            .as_ref()
            .map(read)
            .transpose()?
            .flatten();
        let stored = self
            .0
            .client
            .get_stored_swap(id)?
            .ok_or_else(|| invalid("swap record missing"))?;
        let server_status = hinted.unwrap_or_else(|| stored.response.status());
        let metadata = stored.metadata;
        let (arkade_funding_sent, arkade_funding_uncertain) = metadata.arkade_funding_state();
        let attempt = record.attempt.as_ref();
        let submitted = attempt.filter(|a| matches!(a.state, AttemptState::Submitted { .. }));
        let uncertain = attempt
            .is_some_and(|a| matches!(a.state, AttemptState::Running | AttemptState::Uncertain));
        let exhausted = attempt.filter(|a| {
            matches!(a.state, AttemptState::Retryable { .. })
                && a.count >= self.0.options.max_attempts
        });
        let mut actions = derive_actions(
            ActionInput {
                contracts: &record.contracts,
                client: client.as_ref(),
                server: server.as_ref(),
                funding_submitted: metadata.evm_fund_txid.is_some()
                    || metadata.evm_fund_userop_hash.is_some()
                    || arkade_funding_sent
                    || submitted
                        .is_some_and(|a| matches!(a.action, ActionKind::RecoverCctp { .. })),
                claim_submitted: metadata.evm_claim_txid.is_some()
                    || metadata.evm_claim_userop_hash.is_some()
                    || submitted.is_some_and(|a| a.action == ActionKind::Claim),
                funding_uncertain: (metadata.evm_fund_started == Some(true)
                    && metadata.evm_fund_txid.is_none()
                    && metadata.evm_fund_userop_hash.is_none())
                    || arkade_funding_uncertain,
                submission_uncertain: uncertain
                    || metadata.evm_refund_started == Some(true)
                    || metadata.btc_spend_txid.is_some()
                    || metadata.arkade_in_flight()
                    || (metadata.evm_claim_started == Some(true)
                        && metadata.evm_claim_txid.is_none()
                        && metadata.evm_claim_userop_hash.is_none()),
                collaborative_refund_available: record.options.collaborative_refund_available,
                bridge: &record.options.bridge,
                server_status: Some(server_status),
            },
            &self.0.options.policy,
        );
        // Every run provably sent nothing, so the action is still open, but it is
        // the user's now.
        if let Some(attempt) = exhausted {
            for action in actions
                .actions
                .iter_mut()
                .filter(|a| a.recommended && a.kind == attempt.action)
            {
                action.automation = Automation::Manual;
            }
        }
        Ok(actions)
    }
    /// Refresh both legs immediately, then optionally execute the derived action.
    /// Per-swap locks serialize concurrent ticks and persist before any callback.
    pub async fn reconcile(&self, id: &str) -> Result<SwapActions> {
        let entry = self.entry(id)?;
        let mut record = entry.record.lock().await;
        if !record.enabled {
            return Err(invalid("tracking disabled"));
        }
        // One snapshot for both derivations and the journal; a hint arriving later
        // has already scheduled another reconcile.
        let server_status = entry
            .server_status
            .lock()
            .map_err(|_| invalid("tracker state poisoned"))?
            .clone();
        let mut actions = self.derive(id, &record, server_status.as_ref()).await?;
        if let Some(executor) = &self.0.executor {
            let kind = actions
                .recommended()
                .filter(|a| a.automation == Automation::Automatic && !a.blocked_by_timelock)
                .map(|a| a.kind.clone());
            if let Some(kind) = kind.filter(|kind| match kind {
                ActionKind::Claim => record.options.auto_claim,
                ActionKind::RecoverCctp { .. } => record.options.auto_cctp,
                _ => false,
            }) {
                let now = now_ms()?;
                let count = match &record.attempt {
                    None => Some(1),
                    Some(attempt)
                        if attempt.action == kind
                            && attempt.count < self.0.options.max_attempts =>
                    {
                        match attempt.state {
                            AttemptState::Retryable { after_ms } if now >= after_ms => {
                                Some(attempt.count + 1)
                            }
                            _ => None,
                        }
                    }
                    // A completed CCTP funding attempt can be followed by a claim.
                    Some(attempt)
                        if matches!(attempt.action, ActionKind::RecoverCctp { .. })
                            && kind == ActionKind::Claim
                            && matches!(attempt.state, AttemptState::Submitted { .. }) =>
                    {
                        Some(1)
                    }
                    // Every run of the previous action sent nothing, so a new
                    // recommendation gets its own budget, as in the TypeScript worker.
                    Some(attempt)
                        if attempt.action != kind
                            && matches!(attempt.state, AttemptState::Retryable { .. }) =>
                    {
                        Some(1)
                    }
                    _ => None,
                };
                if let Some(count) = count {
                    let mut next = record.clone();
                    next.attempt = Some(Attempt {
                        action: kind.clone(),
                        count,
                        state: AttemptState::Running,
                    });
                    self.save(id, &next)?;
                    *record = next;
                    // Turn an app panic into an Uncertain attempt with an error event.
                    // Unwinding would skip the re-derive and leave the attempt Running
                    // with nothing reported.
                    let panicked = || {
                        Error::Transport(
                            "automatic execution panicked; reconcile submission".into(),
                        )
                    };
                    let mut execution =
                        std::panic::catch_unwind(AssertUnwindSafe(|| executor.execute(id, &kind)))
                            .ok();
                    let guarded = std::future::poll_fn(|cx| {
                        let Some(future) = execution.as_mut() else {
                            return Poll::Ready(Err(panicked()));
                        };
                        match std::panic::catch_unwind(AssertUnwindSafe(|| {
                            future.as_mut().poll(cx)
                        })) {
                            Ok(poll) => poll,
                            Err(_) => {
                                // A future that panicked must never be polled again.
                                execution = None;
                                Poll::Ready(Err(panicked()))
                            }
                        }
                    });
                    let result =
                        tokio::time::timeout(self.0.options.execution_timeout, guarded).await;
                    let retry = || {
                        let delay = self
                            .0
                            .options
                            .retry_delay
                            .saturating_mul(1u32.checked_shl(count - 1).unwrap_or(u32::MAX))
                            .min(self.0.options.retry_delay_max);
                        let after_ms = now_ms()?
                            .saturating_add(u64::try_from(delay.as_millis()).unwrap_or(u64::MAX));
                        // Wake at the deadline rather than on the next tick.
                        if count < self.0.options.max_attempts {
                            self.hint_after(id, delay);
                        }
                        Ok::<_, Error>(AttemptState::Retryable { after_ms })
                    };
                    let state = match result {
                        Ok(Ok(ExecutionResult::Submitted { reference }))
                            if !reference.is_empty() =>
                        {
                            AttemptState::Submitted { reference }
                        }
                        Ok(Ok(ExecutionResult::Retryable)) => retry()?,
                        Ok(Ok(ExecutionResult::NotSent(error))) => {
                            self.emit(id, None, Some(error.to_string()));
                            retry()?
                        }
                        Ok(Err(error)) => {
                            self.emit(id, None, Some(error.to_string()));
                            AttemptState::Uncertain
                        }
                        Err(_) => {
                            self.emit(
                                id,
                                None,
                                Some("automatic execution timed out; reconcile submission".into()),
                            );
                            AttemptState::Uncertain
                        }
                        _ => AttemptState::Uncertain,
                    };
                    let mut next = record.clone();
                    next.attempt.as_mut().unwrap().state = state;
                    self.save(id, &next)?;
                    *record = next;
                    // A callback result alone never establishes completion.
                    actions = self.derive(id, &record, server_status.as_ref()).await?;
                }
            }
        }
        let terminal = match actions.recommended().map(|a| &a.kind) {
            // The burned USDC of an expired CCTP-funded swap still needs a manual mint.
            Some(ActionKind::Complete {
                outcome: Outcome::Expired,
            }) => !matches!(record.options.bridge, BridgeState::CctpBurn { .. }),
            Some(ActionKind::Complete { .. }) => true,
            _ => false,
        };
        let completed_ms = if terminal {
            Some(record.completed_ms.map_or_else(now_ms, Ok)?)
        } else {
            None
        };
        if completed_ms != record.completed_ms || server_status != record.server_status {
            let mut next = record.clone();
            next.completed_ms = completed_ms;
            next.server_status = server_status;
            self.save(id, &next)?;
            *record = next;
        }
        let retire = self.settled(&record)?;
        {
            let mut previous = entry
                .actions
                .lock()
                .map_err(|_| invalid("tracker state poisoned"))?;
            if previous.as_ref() != Some(&actions) {
                self.emit(id, Some(actions.clone()), None);
            }
            *previous = Some(actions.clone());
        }
        // disable takes the registration lock first, so the record lock must go.
        drop(record);
        if retire {
            self.disable(id, true).await?;
        }
        Ok(actions)
    }
    async fn refresh_ids(&self, ids: Vec<String>) -> Result<()> {
        let mut ids = ids.into_iter();
        let mut tasks = JoinSet::new();
        let mut failure = None;
        loop {
            while tasks.len() < self.0.options.concurrency {
                let Some(id) = ids.next() else {
                    break;
                };
                let tracker = self.clone();
                tasks.spawn(async move {
                    if let Err(error) = tracker.reconcile(&id).await {
                        tracker.emit(&id, None, Some(error.to_string()));
                    }
                });
            }
            match tasks.join_next().await {
                Some(Ok(())) => {}
                // Returning here would drop the set and abort in-flight siblings.
                Some(Err(e)) => {
                    failure.get_or_insert(Error::Transport(e.to_string()));
                }
                None => return failure.map_or(Ok(()), Err),
            }
        }
    }
    fn at_risk_interval(&self) -> Duration {
        let interval = self.0.options.at_risk_interval;
        if self.0.client.bitcoin_min_confirmations().unwrap_or(0) > 1 {
            interval.min(DEEP_AT_RISK_INTERVAL)
        } else {
            interval
        }
    }
    pub async fn refresh(&self, at_risk_only: bool) -> Result<()> {
        let ids = self
            .0
            .entries
            .lock()
            .map_err(|_| invalid("tracker lock poisoned"))?
            .iter()
            .filter(|(_, entry)| {
                !at_risk_only
                    || entry
                        .actions
                        .lock()
                        .map_or(true, |a| a.as_ref().is_none_or(|a| a.at_risk))
            })
            .map(|(id, _)| id.clone())
            .collect();
        self.refresh_ids(ids).await
    }
    pub fn start(&self) -> Result<TrackerWorker> {
        tokio::runtime::Handle::try_current()
            .map_err(|_| invalid("tracker requires Tokio runtime"))?;
        let cancellation = Cancellation::default();
        let stop = cancellation.clone();
        let tracker = self.clone();
        let task = tokio::spawn(async move {
            let mut full = tokio::time::interval(tracker.0.options.full_interval);
            full.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            // A depth change ends the pass, so the next deadline uses the new interval
            // even while a longer wait is under way.
            let mut depth = tracker.0.client.bitcoin_depth.subscribe();
            let mut last_risk: Option<tokio::time::Instant> = None;
            loop {
                let risk_due = last_risk.map_or_else(tokio::time::Instant::now, |at| {
                    at.checked_add(tracker.at_risk_interval())
                        .unwrap_or_else(|| at + Duration::from_secs(86_400 * 365))
                });
                let work = async {
                    tokio::select! {
                        _ = full.tick() => tracker.refresh(false).await,
                        _ = tokio::time::sleep_until(risk_due) => {
                            last_risk = Some(tokio::time::Instant::now());
                            tracker.refresh(true).await
                        }
                        _ = tracker.0.wake.notified() => {
                            let ids = tracker.0.pending.lock().map_err(|_| invalid("tracker queue poisoned"))?.drain().collect();
                            tracker.refresh_ids(ids).await
                        }
                        Ok(()) = depth.changed() => Ok(()),
                    }
                };
                tokio::select! { biased; _ = stop.cancelled() => break, result = work => {
                    if let Err(error) = result { tracker.emit("", None, Some(error.to_string())); }
                } }
            }
        });
        Ok(TrackerWorker {
            cancellation,
            task: Some(task),
        })
    }
}
/// Drop cancels in-flight reads/callbacks. A callback interrupted after reservation
/// remains Running in storage and must be reconciled before execution can resume.
pub struct TrackerWorker {
    cancellation: Cancellation,
    task: Option<JoinHandle<()>>,
}
impl TrackerWorker {
    pub async fn shutdown(mut self) -> Result<()> {
        self.cancellation.cancel();
        if let Some(task) = self.task.take() {
            task.await.map_err(|e| Error::Transport(e.to_string()))?;
        }
        Ok(())
    }
}
impl Drop for TrackerWorker {
    fn drop(&mut self) {
        self.cancellation.cancel();
        if let Some(task) = &self.task {
            task.abort();
        }
    }
}
#[cfg(test)]
mod tests;
