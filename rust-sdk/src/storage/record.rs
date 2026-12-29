use crate::Error;
use crate::Result;
use crate::runtime::SystemTime;
use crate::runtime::UNIX_EPOCH;
use crate::types::GetSwapResponse;
use serde::Deserialize;
use serde::Serialize;

/// Derivation required by an EVM swap recovered from either SDK.
/// An external address requires an external signer; it must never fall back to a local key.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum EvmKeySource {
    RustPerSwap,
    Bip44Wallet,
    LegacySwapKey,
    External { address: String },
}

/// Locally known execution details that the API cannot reconstruct.
/// `None` in an update leaves the existing value unchanged.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct SwapMetadata {
    /// Feature-independent tracker journal; may contain EVM references even when
    /// the current process was built without EVM execution support.
    pub tracking: Option<serde_json::Value>,
    /// Non-secret bridge intents, persisted before submission.
    pub bridge_operations: Option<std::collections::BTreeMap<String, BridgeOperation>>,
    #[cfg(all(feature = "arkade", not(target_family = "wasm")))]
    pub arkade_delegate: Option<crate::arkade::ArkadeDelegateState>,
    #[cfg(all(feature = "arkade", not(target_family = "wasm")))]
    pub arkade_pending: Option<crate::arkade::ArkadePending>,
    #[cfg(all(feature = "arkade", not(target_family = "wasm")))]
    pub arkade_funding: Option<crate::arkade::ArkadeFunding>,
    pub btc_spend_txid: Option<String>,
    pub btc_spend_fee: Option<u64>,
    pub target_address: Option<String>,
    pub bridge_recipient: Option<String>,
    pub bridge_recipient_wallet: Option<String>,
    pub bridge_recipient_setup: Option<bool>,
    pub evm_fund_started: Option<bool>,
    pub evm_refund_started: Option<bool>,
    pub evm_fund_txid: Option<String>,
    pub evm_refund_txid: Option<String>,
    /// The last refund hash that mined and reverted, which refunded nothing.
    pub evm_refund_reverted: Option<String>,
    /// Reserved immediately before a claim can leave this process.
    pub evm_claim_started: Option<bool>,
    pub evm_claim_userop_hash: Option<String>,
    pub evm_claim_txid: Option<String>,
    pub evm_recovery_started: Option<bool>,
    /// Token, destination and amount of the recovery reserved by
    /// `evm_recovery_started`.
    pub evm_recovery_intent: Option<String>,
    pub evm_recovery_txid: Option<String>,
    /// The last recovery hash that mined and reverted, which moved nothing.
    pub evm_recovery_reverted: Option<String>,
    /// The last recovery hash whose transfer was verified.
    pub evm_recovery_settled: Option<String>,
    /// Token, destination and amount of `evm_recovery_settled`.
    pub evm_recovery_settled_intent: Option<String>,
    pub continuation_swap_id: Option<String>,
    pub evm_fund_userop_hash: Option<String>,
    /// Server-relayed Permit2 funding, persisted before the request is sent.
    pub evm_fund_relay: Option<RelayFundingJournal>,
    pub evm_coordinator_address: Option<String>,
    /// The rehashes this client sent for an EVM to Lightning swap, oldest first.
    /// The server's copy switches hash, timelock and funding tx once it confirms
    /// a move; a refund is built from the funding tx's `SwapCreated` under the
    /// first entry's origin and followed through each `SwapRehashed`.
    pub evm_rehashes: Option<Vec<EvmRehashRecord>>,
    /// The lock a seed recovery found its funding tx had moved to; see
    /// [`EvmRecoveredLock`]. Written once, never replaced.
    pub evm_recovered_lock: Option<EvmRecoveredLock>,
    pub evm_key_source: Option<EvmKeySource>,
    /// Written once, when the swap is first stored, normally from its creation
    /// response. A refresh replaces the response but never this, so a claim floor
    /// derived from it cannot follow a payout the server lowers later. A record
    /// first stored by recovery, or rebuilt after a restart by an index-only store,
    /// takes the server's amounts at that time.
    pub created_amounts: Option<CreatedAmounts>,
    /// Fields written by a newer SDK, preserved across this build's rewrites.
    #[serde(flatten)]
    pub extra: std::collections::BTreeMap<String, serde_json::Value>,
}

/// One rehash this client sent: the lock moved from `from_hash_lock` /
/// `from_timelock` to `hash_lock` / `timelock` in `txid`. Hashes are
/// `0x`-prefixed hex, timelocks unix seconds. An empty `txid` is a submission
/// whose broadcast response was lost: resolve it with
/// `attach_evm_rehash_transaction` or `release_evm_rehash_submission`.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct EvmRehashRecord {
    pub txid: String,
    pub from_hash_lock: String,
    pub from_timelock: u64,
    pub hash_lock: String,
    pub timelock: u64,
    /// The locked amount in token units, as a decimal string, and the lock
    /// token (`0x…`, zero for a native lock): with the hashes and timelocks
    /// they identify the lock's key before and after the move.
    #[serde(default)]
    pub amount: String,
    #[serde(default)]
    pub token: String,
}

/// The lock an EVM to Lightning swap recovered from the seed stands on when
/// the server reports a rehash this store never recorded as its funding tx:
/// the terms that rehash, `txid`, moved it to. Saved only after they hashed
/// to the rehash's `newKey` and the lock was active on chain; every later
/// read checks `txid`'s receipt again, starts here and follows
/// `evm_rehashes`. Hashes and addresses are `0x`-prefixed hex, `amount` a
/// decimal string in token units, `token` zero for a native lock.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct EvmRecoveredLock {
    pub txid: String,
    pub hash_lock: String,
    pub timelock: u64,
    pub amount: String,
    pub token: String,
    pub sender: String,
    pub claim_address: String,
}

/// An EVM to Arkade swap's amounts as first stored, as decimal strings.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct CreatedAmounts {
    /// Sats the VHTLC was to pay.
    pub target_amount: String,
    /// Smallest units of the chain's BTC token the EVM HTLC was to lock.
    pub evm_expected_sats: String,
}

impl CreatedAmounts {
    pub(crate) fn of(response: &GetSwapResponse) -> Option<Self> {
        match response {
            GetSwapResponse::EvmToArkade(r) => Some(Self {
                target_amount: r.target_amount.clone(),
                evm_expected_sats: r.evm_expected_sats.clone(),
            }),
            _ => None,
        }
    }
}

impl SwapMetadata {
    /// The relay can still use a signed relay funding until its deadline, whatever
    /// it answered, so only a funded or expired relay journal leaves the swap free
    /// for another funding path.
    #[cfg(any(
        feature = "gasless",
        all(feature = "bitcoin", not(target_family = "wasm"))
    ))]
    pub(crate) fn relay_signature_outstanding(&self) -> bool {
        self.evm_fund_relay.as_ref().is_some_and(|journal| {
            !matches!(
                journal.outcome,
                RelayFundingOutcome::Funded | RelayFundingOutcome::Expired
            )
        })
    }

    /// An Arkade spend or delegated settlement may have left the process. Always
    /// false in a build without Arkade, which cannot write that journal.
    #[cfg(all(feature = "bitcoin", not(target_family = "wasm")))]
    pub(crate) fn arkade_in_flight(&self) -> bool {
        #[cfg(feature = "arkade")]
        if self.arkade_pending.is_some() || self.arkade_delegate.is_some() {
            return true;
        }
        false
    }

    /// The Arkade funding journal as (broadcast, maybe broadcast).
    #[cfg(all(feature = "bitcoin", not(target_family = "wasm")))]
    pub(crate) fn arkade_funding_state(&self) -> (bool, bool) {
        #[cfg(feature = "arkade")]
        if let Some(funding) = &self.arkade_funding {
            return (
                funding.txid.is_some(),
                !funding.inputs.is_empty() && funding.txid.is_none(),
            );
        }
        (false, false)
    }

    pub(super) fn merge(&mut self, update: Self) {
        self.extra.extend(update.extra);
        macro_rules! merge {
            ($($field:ident),* $(,)?) => {$(
                if update.$field.is_some() { self.$field = update.$field; }
                // A known name in `extra` would serialize as a duplicate JSON key.
                self.extra.remove(stringify!($field));
            )*};
        }
        #[cfg(all(feature = "arkade", not(target_family = "wasm")))]
        merge!(arkade_delegate, arkade_pending, arkade_funding);
        merge!(
            tracking,
            bridge_operations,
            btc_spend_txid,
            btc_spend_fee,
            target_address,
            bridge_recipient,
            bridge_recipient_wallet,
            bridge_recipient_setup,
            evm_fund_started,
            evm_refund_started,
            evm_fund_txid,
            evm_refund_txid,
            evm_refund_reverted,
            evm_claim_started,
            evm_claim_userop_hash,
            evm_claim_txid,
            evm_recovery_started,
            evm_recovery_intent,
            evm_recovery_txid,
            evm_recovery_reverted,
            evm_recovery_settled,
            evm_recovery_settled_intent,
            continuation_swap_id,
            evm_fund_userop_hash,
            evm_fund_relay,
            evm_coordinator_address,
            evm_rehashes,
            evm_key_source
        );
        // Verified on chain when written; nothing may replace it later.
        if self.evm_recovered_lock.is_none() {
            self.evm_recovered_lock = update.evm_recovered_lock;
        }
        self.extra.remove("evm_recovered_lock");
        if self.created_amounts.is_none() {
            self.created_amounts = update.created_amounts;
        }
        self.extra.remove("created_amounts");
    }
}

/// A complete swap snapshot, containing no private keys or claim preimages.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct StoredSwap {
    pub version: u32,
    pub key_index: u32,
    pub response: GetSwapResponse,
    pub metadata: SwapMetadata,
    /// Milliseconds since the Unix epoch.
    pub stored_at: u64,
    pub updated_at: u64,
}

impl StoredSwap {
    pub fn new(
        key_index: u32,
        response: GetSwapResponse,
        mut metadata: SwapMetadata,
    ) -> Result<Self> {
        if metadata.created_amounts.is_none() {
            metadata.created_amounts = CreatedAmounts::of(&response);
        }
        let now = now()?;
        let record = Self {
            version: 1,
            key_index,
            response,
            metadata,
            stored_at: now,
            updated_at: now,
        };
        record.validate()?;
        Ok(record)
    }

    /// Check the record version and identity before using a persisted record.
    pub fn validate(&self) -> Result<()> {
        if self.version != 1
            || self.key_index >= super::KEY_INDEX_LIMIT
            || self.response.id().is_empty()
        {
            return Err(Error::Storage("invalid or unsupported swap record".into()));
        }
        Ok(())
    }

    /// Merge execution metadata without replacing the snapshot.
    pub fn merge_metadata(&mut self, metadata: SwapMetadata) -> Result<()> {
        let timestamp = now()?;
        self.metadata.merge(metadata);
        self.updated_at = self.updated_at.max(timestamp);
        Ok(())
    }

    /// Replace the snapshot while retaining the original identity, index, and creation data.
    pub fn merge(&mut self, newer: Self) -> Result<()> {
        newer.validate()?;
        if self.key_index != newer.key_index
            || self.response.id() != newer.response.id()
            || std::mem::discriminant(&self.response) != std::mem::discriminant(&newer.response)
        {
            return Err(Error::Storage(
                "cannot replace a stored swap's identity or key index".into(),
            ));
        }
        // A record from before `created_amounts` existed keeps its own response's.
        if self.metadata.created_amounts.is_none() {
            self.metadata.created_amounts = CreatedAmounts::of(&self.response);
        }
        self.response = newer.response;
        self.metadata.merge(newer.metadata);
        self.updated_at = now()?.max(self.updated_at);
        Ok(())
    }
}

pub(super) fn now() -> Result<u64> {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| Error::Storage(e.to_string()))?
        .as_millis();
    u64::try_from(millis).map_err(|e| Error::Storage(e.to_string()))
}

/// A relayed funding attempt. Every attempt for a swap signs the same Permit2
/// nonce, and Permit2 spends a nonce once, so at most one signature can fund it.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct RelayFundingJournal {
    /// Decimal.
    pub permit2_nonce: String,
    /// The latest deadline of any signature sent with this nonce.
    pub permit2_deadline: u64,
    pub depositor: String,
    pub coordinator: String,
    pub lock_token: String,
    pub eip2612_permit: bool,
    /// Kept until the receipt proves the funding, since `evm_fund_txid` cannot be
    /// cleared once written.
    pub tx_hash: Option<String>,
    pub outcome: RelayFundingOutcome,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RelayFundingOutcome {
    /// Reserved; the request may have left the process.
    Sending,
    /// Refused before the relay could broadcast the funding.
    Rejected,
    /// The relay's transaction reverted.
    Reverted,
    /// The relay returned a hash that is not yet proven on chain.
    Accepted,
    /// The request may have been processed; its answer was lost or inconclusive.
    Uncertain,
    Funded,
    /// Past the deadline with the nonce unspent: nothing can land any more.
    Expired,
}

/// Durable bridge operation. An intent without a hash means submission may have
/// succeeded before its response was lost: reconcile it, never submit blindly.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct BridgeOperation {
    pub intent: serde_json::Value,
    pub transaction_hash: Option<String>,
    pub user_operation_hash: Option<String>,
    pub complete: bool,
}
