//! EVM execution and external-wallet integration (`gasless` feature).
use crate::Error;
use crate::Result;
pub use alloy::primitives::Address;
pub use alloy::primitives::B256;
pub use alloy::primitives::Bytes;
pub use alloy::primitives::Signature;
pub use alloy::primitives::U256;
use serde::Deserialize;
use serde::Serialize;
use serde_json::Value;
use std::future::Future;
use std::pin::Pin;

pub mod claim;
pub mod depositor;
pub mod funding;
pub use claim::EvmClaimOptions;
pub use claim::RedeemCalldata;
pub use depositor::DepositorBalance;
pub use depositor::DepositorRefund;
pub mod htlc;
pub mod permit;
pub mod recovery;
pub mod refund;
pub mod rehash;
pub mod relay;
pub use recovery::DepositRecovery;
pub use recovery::RefundedEvmBalance;
pub use refund::CollabRefundEvmParams;
pub use refund::CollabRefundEvmSignature;
pub use refund::EvmSubmission;
pub use refund::RefundOptions;
pub use rehash::EvmRehash;
pub use rehash::RehashEvmParams;
pub use rehash::RehashEvmSignature;
pub use rehash::rehash_authorization_message;
pub use relay::RelayFunding;
pub use relay::RelayFundingOptions;
pub use relay::RelayFundingState;
mod wallet;
pub use funding::FundingOptions;
pub use funding::Permit2FundingData;
pub use wallet::RpcWallet;
pub(crate) use wallet::evm_receipt;
#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
mod wasm_rpc;

/// An asynchronous wallet operation. JS-backed futures can be local on WASM.
#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
pub type WalletFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T>> + Send + 'a>>;
#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
pub type WalletFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T>> + 'a>>;

#[doc(hidden)]
#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
pub trait WalletPlatform: Send + Sync {}
#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
impl<T: ?Sized + Send + Sync> WalletPlatform for T {}

#[doc(hidden)]
#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
pub trait WalletPlatform {}
#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
impl<T: ?Sized> WalletPlatform for T {}

/// reqwest and alloy transports default to no timeout, so a peer that accepts a
/// request and never answers would hold an execution lock indefinitely.
const RPC_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);
pub(crate) const RESUME_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(60);

pub(crate) fn rpc_client(url: url::Url) -> alloy::rpc::client::RpcClient {
    use alloy::transports::http::Http;

    #[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
    let transport = Http::with_client(
        crate::crypto_init::http_builder()
            .timeout(RPC_TIMEOUT)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new()),
        url,
    );
    #[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
    let transport = wasm_rpc::TimedHttp(Http::new(url));
    alloy::rpc::client::RpcClient::new(transport, false)
}

pub(crate) fn http_provider(url: url::Url) -> alloy::providers::RootProvider {
    alloy::providers::RootProvider::new(rpc_client(url))
}

#[derive(Clone, PartialEq, Eq)]
pub struct EvmTransaction {
    pub chain_id: u64,
    pub from: Address,
    pub to: Address,
    pub value: U256,
    pub data: Bytes,
}

impl std::fmt::Debug for EvmTransaction {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("EvmTransaction")
            .field("chain_id", &self.chain_id)
            .field("from", &self.from)
            .field("to", &self.to)
            .field("value", &self.value)
            .field("data", &"[REDACTED]")
            .finish()
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EvmLog {
    pub address: Address,
    pub topics: Vec<B256>,
    pub data: Bytes,
}

#[derive(Clone, Debug)]
pub struct EvmReceipt {
    pub transaction_hash: B256,
    pub success: bool,
    pub block_number: u64,
    pub logs: Vec<EvmLog>,
}

/// EIP-712 JSON for wallet APIs plus the locally computed digest.
/// May contain a claim preimage: diagnostics deliberately omit both fields.
#[derive(Clone)]
pub struct EvmTypedData {
    pub payload: Value,
    pub digest: B256,
}
impl std::fmt::Debug for EvmTypedData {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("EvmTypedData { [REDACTED] }")
    }
}

/// Adapt an external wallet and its chain reader. Implementations must submit on
/// `chain_id`, return complete receipt logs, and surface failed/replaced transactions.
/// Every signature is recovered locally before submission.
pub trait EvmWallet: WalletPlatform {
    fn address(&self) -> Address;
    fn chain_id(&self) -> u64;
    fn sign_typed_data<'a>(&'a self, data: &'a EvmTypedData) -> WalletFuture<'a, Signature>;
    /// EIP-191 `personal_sign` over `message`. Required to retry a stuck EVM to
    /// Lightning swap with a new invoice; adapters used for nothing else may
    /// omit it.
    fn sign_message<'a>(&'a self, _message: &'a [u8]) -> WalletFuture<'a, Signature> {
        Box::pin(async { Err(invalid("wallet adapter does not sign messages")) })
    }
    fn call<'a>(&'a self, transaction: &'a EvmTransaction) -> WalletFuture<'a, Bytes>;
    fn send_transaction<'a>(&'a self, transaction: &'a EvmTransaction) -> WalletFuture<'a, B256>;
    fn wait_for_receipt(&self, hash: B256) -> WalletFuture<'_, EvmReceipt>;
    /// Chain time is required for claims, unilateral refunds, permit signing and CCTP
    /// funding. Adapters used only for other funding paths may omit it.
    fn block_timestamp(&self) -> WalletFuture<'_, u64> {
        Box::pin(async { Err(invalid("wallet adapter does not expose chain time")) })
    }
    /// Account code, used to detect an EIP-7702 delegation when the server gives no
    /// hint. Adapters may omit it.
    fn code(&self, _address: Address) -> WalletFuture<'_, Bytes> {
        Box::pin(async { Err(invalid("wallet adapter does not expose account code")) })
    }
    /// The wallet's native-token balance in wei, used with
    /// [`Self::transaction_fee`] before a depositor sweep or HTLC refund that
    /// pays its own gas. Adapters may omit both.
    fn native_balance(&self) -> WalletFuture<'_, U256> {
        Box::pin(async { Err(invalid("wallet adapter does not expose its native balance")) })
    }
    /// The most native token, in wei, `transaction` can pay for gas at current
    /// prices: its gas estimate times the maximum fee per gas.
    fn transaction_fee<'a>(&'a self, _transaction: &'a EvmTransaction) -> WalletFuture<'a, U256> {
        Box::pin(async { Err(invalid("wallet adapter does not estimate fees")) })
    }
}

/// The BTC token the daemon locks for EVM-sourced swaps on a chain, with its
/// decimals: the daemon's configured `wbtc` and `EvmChain::wbtc_decimals`. EVM to
/// Arkade responses name no lock token, and an amount locked in any other token
/// says nothing about the BTC the swap is owed.
#[cfg(all(feature = "native-rails", not(target_family = "wasm")))]
pub(crate) fn lock_asset(chain_id: u64) -> Option<(Address, u32)> {
    use alloy::primitives::address;
    match chain_id {
        1 => Some((address!("0x18084fba666a33d37592fa2633fd49a74dd93a88"), 18)),
        137 => Some((address!("0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6"), 8)),
        42161 => Some((address!("0x6c84a8f1c29108f47a79964b5fe888d4f4d0de40"), 18)),
        30 | 31 => Some((Address::ZERO, 18)),
        _ => None,
    }
}

pub(super) fn invalid(message: impl Into<String>) -> Error {
    Error::InvalidSwap(message.into())
}
pub(super) fn decimal(value: &str) -> Result<U256> {
    U256::from_str_radix(value, 10).map_err(|e| Error::Decode(e.to_string()))
}
pub(super) fn parse<T: std::str::FromStr>(value: &str) -> Result<T>
where
    T::Err: std::fmt::Display,
{
    value
        .parse()
        .map_err(|e: T::Err| Error::Decode(e.to_string()))
}
/// OpenZeppelin ECDSA and the daemon reject high-s even though alloy recovery accepts it,
/// so callers must encode the returned signature, not the wallet's.
pub(super) fn verify_signature(
    signature: Signature,
    digest: B256,
    address: Address,
) -> Result<Signature> {
    let signature = signature.normalized_s();
    let recovered = signature
        .recover_address_from_prehash(&digest)
        .map_err(|e| Error::InvalidSigner(e.to_string()))?;
    if recovered != address {
        return Err(Error::InvalidSigner(
            "signature does not match the required EVM owner".into(),
        ));
    }
    Ok(signature)
}

/// A lock under any other hash could only be opened by whoever chose that hash.
/// A Lightning-destination swap must lock under the payment hash of its stored
/// invoice, whatever hash `context` read from a fresh server response. This SDK checks
/// an invoice before storing it, but one an older SDK stored may be unchecked.
pub(crate) fn verify_derived_hash_lock(
    client: &crate::Client,
    stored: &crate::StoredSwap,
    context: &EvmContext,
) -> Result<()> {
    if let crate::types::GetSwapResponse::EvmToLightning(r) = &stored.response {
        if B256::from(crate::client::invoice_payment_hash(
            &r.client_lightning_invoice,
        )?) != context.hash
        {
            return Err(invalid(crate::client::INVOICE_HASH_MISMATCH));
        }
        return Ok(());
    }
    let signer = client
        .signer
        .as_ref()
        .ok_or_else(|| Error::InvalidSigner("funding requires the swap seed".into()))?;
    if B256::from(signer.derive_swap_params(stored.key_index)?.hash_lock) != context.hash {
        return Err(invalid(
            "swap hash lock does not match the seed-derived preimage",
        ));
    }
    Ok(())
}

/// Shared identity fields. Amounts used for refunds are discovered from the
/// funding receipt, since a DEX's actual locked amount can differ from the quote.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct EvmContext {
    pub chain_id: u64,
    pub owner: Address,
    pub server: Address,
    pub htlc: Address,
    pub hash: B256,
    pub timelock: u64,
    pub source_token: Address,
    pub is_source: bool,
    pub kind: crate::types::EvmHtlcKind,
    /// VERSION of the HTLC deployment; 0 when the record predates the field.
    pub htlc_version: i64,
}

/// First HTLCErc20 VERSION whose coordinator locks with the depositor as sender.
pub const HTLC_ERC20_FIRST_DEPOSITOR_SENDER_VERSION: i64 = 7;
/// First HTLCNative VERSION whose coordinator locks with the depositor as sender.
pub const HTLC_NATIVE_FIRST_DEPOSITOR_SENDER_VERSION: i64 = 2;

/// Whether client locks on this deployment are keyed under the depositor
/// rather than the coordinator. Up to HTLCErc20 v6 / HTLCNative v1 the
/// coordinator created the lock as its sender and refunded it through
/// `refundTo`; from HTLCErc20 v7 / HTLCNative v2 the depositor is the
/// sender and refunds, consents and rehashes on the HTLC itself, and the
/// Permit2 funding witness binds `refundAddress` to it.
pub fn depositor_is_sender(kind: crate::types::EvmHtlcKind, version: i64) -> bool {
    match kind {
        crate::types::EvmHtlcKind::Erc20 => version >= HTLC_ERC20_FIRST_DEPOSITOR_SENDER_VERSION,
        crate::types::EvmHtlcKind::Native => version >= HTLC_NATIVE_FIRST_DEPOSITOR_SENDER_VERSION,
    }
}

impl EvmContext {
    /// See [`depositor_is_sender`].
    pub fn depositor_is_sender(&self) -> bool {
        depositor_is_sender(self.kind, self.htlc_version)
    }

    /// The address the swap's lock is keyed under: the coordinator it was
    /// funded through on older deployments, the owner otherwise.
    pub fn lock_sender(&self, coordinator: Option<Address>) -> Address {
        match coordinator {
            Some(coordinator) if !self.depositor_is_sender() => coordinator,
            _ => self.owner,
        }
    }

    pub fn from_response(response: &crate::types::GetSwapResponse) -> Result<Self> {
        use crate::types::GetSwapResponse::*;
        let is_source = matches!(
            response,
            EvmToArkade(_) | EvmToBitcoin(_) | EvmToLightning(_)
        );
        if !is_source
            && !matches!(
                response,
                BitcoinToEvm(_) | ArkadeToEvm(_) | LightningToEvm(_) | SparkToEvm(_)
            )
        {
            return Err(invalid("swap has no EVM side"));
        }
        let value = serde_json::to_value(response).map_err(|e| Error::Decode(e.to_string()))?;
        let string = |field: &str| {
            value[field]
                .as_str()
                .ok_or_else(|| invalid(format!("missing {field}")))
        };
        let source_token: Address = parse(if is_source {
            value["source_token"]["token_id"]
                .as_str()
                .ok_or_else(|| invalid("missing source token"))?
        } else {
            string("wbtc_address")?
        })?;
        let kind: crate::types::EvmHtlcKind = match value.get("evm_htlc_kind") {
            Some(kind) => {
                serde_json::from_value(kind.clone()).map_err(|e| Error::Decode(e.to_string()))?
            }
            None => crate::types::EvmHtlcKind::Erc20,
        };
        // HTLCErc20 cannot lock the zero address and HTLCNative always reports it. A
        // record stored before the kind was kept would otherwise sign the ERC20 domain
        // and hand the server a preimage for a claim it then rejects.
        if !is_source && (kind == crate::types::EvmHtlcKind::Native) != source_token.is_zero() {
            return Err(invalid(
                "HTLC kind and lock asset disagree; refresh the swap",
            ));
        }
        Ok(Self {
            chain_id: value["evm_chain_id"]
                .as_u64()
                .ok_or_else(|| invalid("invalid EVM chain ID"))?,
            owner: parse(string("client_evm_address")?)?,
            server: parse(string("server_evm_address")?)?,
            htlc: parse(string("evm_htlc_address")?)?,
            hash: parse(
                value
                    .get("evm_hash_lock")
                    .and_then(Value::as_str)
                    .unwrap_or(string("hash_lock").unwrap_or("")),
            )?,
            timelock: value["evm_refund_locktime"]
                .as_u64()
                .ok_or_else(|| invalid("invalid refund timelock"))?,
            source_token,
            is_source,
            kind,
            htlc_version: value["evm_htlc_version"].as_i64().unwrap_or(0),
        })
    }
    pub fn validate_wallet(&self, wallet: &dyn EvmWallet) -> Result<()> {
        if wallet.chain_id() != self.chain_id || wallet.address() != self.owner {
            return Err(invalid("wallet chain or address does not match swap"));
        }
        Ok(())
    }
}

/// How long recording a broadcast may hold the execution lock when the
/// operation's own deadline leaves less.
const RECORD_WAIT: std::time::Duration = std::time::Duration::from_secs(30);

impl crate::Client {
    /// Records a submission this client just made, under `execution`, and
    /// returns that guard unless the wait ran out first. The wait is the longer
    /// of what is left of `deadline` and [`RECORD_WAIT`]: the submission cannot
    /// be recalled, so the operation's timeout must not cut its record short,
    /// but a store that never answers must not hold the lock forever. On native
    /// an async store writes in its own Tokio task, which a dropped caller
    /// cannot cancel and which keeps the lock until the write commits or the
    /// wait runs out. Sync stores, and async stores on WASM, write inline under
    /// the same wait, which on native needs a Tokio runtime as the HTTP client
    /// does. A failure names the submission and how to record it.
    pub(crate) async fn record_broadcast(
        &self,
        id: &str,
        metadata: crate::storage::SwapMetadata,
        execution: Option<tokio::sync::OwnedMutexGuard<()>>,
        deadline: &crate::runtime::Deadline,
        submission: &str,
        recover: &str,
    ) -> Result<Option<tokio::sync::OwnedMutexGuard<()>>> {
        crate::logging::sdk_log!(
            self.log.clone().swap_id(id),
            Info,
            "evm.submission.broadcast",
            "EVM submission made",
            "submission" => submission
        );
        let wait = deadline.remaining().max(RECORD_WAIT);
        self.write_broadcast(id, metadata, execution, wait)
            .await
            .map_err(|error| {
                Error::Storage(format!(
                    "{submission}, but its record failed ({error}); {recover}"
                ))
            })
    }

    async fn write_broadcast(
        &self,
        id: &str,
        metadata: crate::storage::SwapMetadata,
        execution: Option<tokio::sync::OwnedMutexGuard<()>>,
        wait: std::time::Duration,
    ) -> Result<Option<tokio::sync::OwnedMutexGuard<()>>> {
        let unanswered = || Error::Storage(format!("the store did not answer within {wait:?}"));
        #[cfg(not(target_family = "wasm"))]
        if let crate::storage::ClientStorage::Async(store) = &self.storage
            && let Ok(runtime) = tokio::runtime::Handle::try_current()
        {
            let (store, id) = (store.clone(), id.to_owned());
            let task = runtime.spawn(async move {
                let mut execution = execution;
                let mut write = Box::pin(crate::storage::ClientStorage::update_metadata_checked(
                    store.as_ref(),
                    &id,
                    metadata,
                ));
                let written = tokio::select! {
                    // A write that is done when the wait runs out still counts.
                    biased;
                    written = &mut write => written,
                    () = crate::runtime::sleep(wait) => {
                        // The caller has given up by now; free the lock and let
                        // the write land whenever the store answers.
                        execution = None;
                        write.await
                    }
                };
                (written, execution)
            });
            return match crate::runtime::timeout(wait, task).await {
                Ok(Ok((written, execution))) => written.map(|()| execution),
                Ok(Err(error)) => Err(Error::Storage(format!("storage task failed: {error}"))),
                Err(_) => Err(unanswered()),
            };
        }
        crate::runtime::timeout(wait, self.update_swap_metadata_async(id, metadata))
            .await
            .map_err(|_| unanswered())??;
        Ok(execution)
    }
}

#[cfg(test)]
mod tests;
