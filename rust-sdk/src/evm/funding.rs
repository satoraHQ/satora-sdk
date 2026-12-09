use super::*;
use crate::Client;
use crate::SwapMetadata;
use crate::aa::abi::Call;
use crate::aa::abi::IERC20;
use crate::aa::abi::IHTLCCoordinator;
use crate::aa::abi::PermitTransferFrom;
use crate::aa::abi::TokenPermissions;
use crate::aa::permit2::PERMIT2_ADDRESS;
use crate::aa::permit2::PermitWitnessParams;
use crate::aa::permit2::permit2_digest;
use crate::runtime::SystemTime;
use crate::runtime::UNIX_EPOCH;
use crate::types::EvmHtlcKind;
use alloy::primitives::keccak256;
use alloy::sol;
use alloy::sol_types::SolCall;
use alloy::sol_types::SolValue;
use rand::RngCore;
use reqwest::Method;
use serde_json::json;
use std::time::Duration;

/// A funding reserved with no recorded hash: sent or not, only the caller can tell.
pub(crate) const UNRESOLVED_FUNDING: &str = "funding may already be submitted; attach its transaction, or release evm_fund_started once nothing was sent";
pub(crate) const UNRESOLVED_RELAY_FUNDING: &str = "a relay funding signature may still be used; run reconcile_gasless_relay_funding until it reports Funded or Expired";
pub(crate) const RELAY_SIGNATURE_SPENDABLE: &str = "a relay funding signature can still pull this deposit; move the depositor's tokens only once reconcile_gasless_relay_funding reports Funded or Expired, or chain time passes the signatures' deadline by 120 seconds";
pub(crate) const UNRESOLVED_CCTP_FUNDING: &str = "a CCTP funding batch may already be submitted; attach its transaction to cctp_fund with attach_bridge_transaction";

/// A `cctp_fund` batch is journaled before the bundler can receive it, so with no
/// hash recorded it may be out or not.
pub(crate) fn unresolved_cctp_funding(metadata: &SwapMetadata) -> bool {
    metadata
        .bridge_operations
        .as_ref()
        .and_then(|operations| operations.get("cctp_fund"))
        .is_some_and(|operation| {
            !operation.complete
                && operation.transaction_hash.is_none()
                && operation.user_operation_hash.is_none()
        })
}

/// Refuses another funding while a CCTP funding batch may be out or a funding is recorded.
pub(crate) fn refuse_submitted_funding(metadata: &SwapMetadata) -> Result<()> {
    if unresolved_cctp_funding(metadata) {
        return Err(Error::UnresolvedFunding(UNRESOLVED_CCTP_FUNDING.into()));
    }
    // A recorded hash lets the caller look the outcome up, so this is a refusal
    // rather than an unresolved funding.
    if metadata.evm_fund_txid.is_some()
        || metadata.evm_fund_userop_hash.is_some()
        || metadata
            .bridge_operations
            .as_ref()
            .is_some_and(|operations| operations.contains_key("cctp_fund"))
    {
        return Err(invalid(
            "funding already submitted; inspect its receipt before another attempt",
        ));
    }
    Ok(())
}

sol! {
    interface TokenAllowance {
        function allowance(address owner, address spender) external view returns (uint256);
    }
    event SwapCreated(bytes32 indexed preimageHash, address indexed refundAddress, address indexed claimAddress, address token, uint256 amount, uint256 timelock, bytes32 key);
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FundingCall {
    pub target: String,
    pub value: String,
    pub call_data: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Permit2FundingData {
    pub coordinator_address: String,
    /// HTLC family and VERSION the swap locks on; absent on older servers,
    /// whose deployments lock with the coordinator as sender.
    #[serde(default)]
    pub htlc_kind: EvmHtlcKind,
    #[serde(default)]
    pub htlc_version: i64,
    pub permit2_address: String,
    pub source_token_address: String,
    pub source_amount: String,
    pub lock_token_address: String,
    pub preimage_hash: String,
    pub claim_address: String,
    pub timelock: u64,
    pub calls: Vec<FundingCall>,
    pub calls_hash: String,
}

/// Explicit contract and spending limits for an execution attempt.
#[derive(Clone, Debug)]
pub struct FundingOptions {
    pub coordinator: Address,
    pub htlc: Address,
    pub lock_token: Address,
    pub max_source_amount: U256,
    pub allowed_call_targets: Vec<Address>,
    pub timeout: Duration,
}

impl Permit2FundingData {
    pub(crate) fn decoded_calls(&self) -> Result<Vec<Call>> {
        self.calls
            .iter()
            .map(|c| {
                Ok(Call {
                    target: parse(&c.target)?,
                    value: decimal(&c.value)?,
                    callData: parse(&c.call_data)?,
                })
            })
            .collect()
    }
    pub(crate) fn validate_identity(
        &self,
        context: &EvmContext,
        coordinator: Address,
        lock_token: Address,
    ) -> Result<()> {
        if !context.is_source
            || parse::<Address>(&self.permit2_address)? != PERMIT2_ADDRESS
            || parse::<Address>(&self.coordinator_address)? != coordinator
            || parse::<Address>(&self.lock_token_address)? != lock_token
            || parse::<Address>(&self.source_token_address)? != context.source_token
            || parse::<B256>(&self.preimage_hash)? != context.hash
            || parse::<Address>(&self.claim_address)? != context.server
            || self.timelock != context.timelock
        {
            return Err(invalid(
                "funding payload does not match the swap and configured contracts",
            ));
        }
        Ok(())
    }
    pub(crate) fn validate(
        &self,
        context: &EvmContext,
        policy: &FundingOptions,
    ) -> Result<Vec<Call>> {
        if context.htlc != policy.htlc {
            return Err(invalid(
                "funding payload does not match the swap and configured contracts",
            ));
        }
        self.validate_identity(context, policy.coordinator, policy.lock_token)?;
        let amount = decimal(&self.source_amount)?;
        if amount.is_zero() || amount > policy.max_source_amount {
            return Err(invalid("funding amount exceeds the approved limit"));
        }
        let calls = self.decoded_calls()?;
        if calls
            .iter()
            .any(|c| !policy.allowed_call_targets.contains(&c.target) || !c.value.is_zero())
        {
            return Err(invalid(
                "funding contains an unapproved target or native-token transfer",
            ));
        }
        if keccak256(calls.abi_encode()) != parse::<B256>(&self.calls_hash)? {
            return Err(invalid("funding calls hash mismatch"));
        }
        Ok(calls)
    }

    /// The refund address the witness binds: `depositor` (the Permit2 signer)
    /// on a deployment that keys locks under it, the coordinator before.
    pub fn witness_refund_address(&self, depositor: Address) -> Result<Address> {
        if depositor_is_sender(self.htlc_kind, self.htlc_version) {
            Ok(depositor)
        } else {
            parse(&self.coordinator_address)
        }
    }

    pub fn typed_data(
        &self,
        chain_id: u64,
        depositor: Address,
        nonce: U256,
        deadline: U256,
    ) -> Result<EvmTypedData> {
        let witness = PermitWitnessParams {
            source_token: parse(&self.source_token_address)?,
            source_amount: decimal(&self.source_amount)?,
            coordinator_address: parse(&self.coordinator_address)?,
            nonce,
            deadline,
            preimage_hash: parse(&self.preimage_hash)?,
            lock_token: parse(&self.lock_token_address)?,
            claim_address: parse(&self.claim_address)?,
            refund_address: self.witness_refund_address(depositor)?,
            timelock: U256::from(self.timelock),
            calls_hash: parse(&self.calls_hash)?,
        };
        let refund_address = witness.refund_address;
        let digest = permit2_digest(witness, chain_id);
        Ok(EvmTypedData {
            digest,
            payload: json!({
                "domain":{"name":"Permit2","chainId":chain_id,"verifyingContract":PERMIT2_ADDRESS},
                "primaryType":"PermitWitnessTransferFrom",
                "types": {
                    "EIP712Domain":[{"name":"name","type":"string"},{"name":"chainId","type":"uint256"},{"name":"verifyingContract","type":"address"}],
                    "TokenPermissions":[{"name":"token","type":"address"},{"name":"amount","type":"uint256"}],
                    "ExecuteAndCreate":[{"name":"preimageHash","type":"bytes32"},{"name":"token","type":"address"},{"name":"claimAddress","type":"address"},{"name":"refundAddress","type":"address"},{"name":"timelock","type":"uint256"},{"name":"callsHash","type":"bytes32"}],
                    "PermitWitnessTransferFrom":[{"name":"permitted","type":"TokenPermissions"},{"name":"spender","type":"address"},{"name":"nonce","type":"uint256"},{"name":"deadline","type":"uint256"},{"name":"witness","type":"ExecuteAndCreate"}]
                },
                "message":{"permitted":{"token":self.source_token_address,"amount":self.source_amount},"spender":self.coordinator_address,"nonce":nonce.to_string(),"deadline":deadline.to_string(),"witness":{"preimageHash":self.preimage_hash,"token":self.lock_token_address,"claimAddress":self.claim_address,"refundAddress":refund_address,"timelock":self.timelock.to_string(),"callsHash":self.calls_hash}}
            }),
        })
    }
}

pub(crate) fn transaction(wallet: &dyn EvmWallet, to: Address, data: Vec<u8>) -> EvmTransaction {
    EvmTransaction {
        chain_id: wallet.chain_id(),
        from: wallet.address(),
        to,
        value: U256::ZERO,
        data: data.into(),
    }
}
pub(crate) fn word(bytes: &[u8]) -> Result<U256> {
    if bytes.len() != 32 {
        return Err(Error::Decode("expected one ABI word".into()));
    }
    Ok(U256::from_be_slice(bytes))
}
pub(crate) fn now() -> Result<u64> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .map_err(|e| invalid(e.to_string()))
}

impl Client {
    pub(crate) fn swap_action_url(&self, id: &str, suffix: &str) -> Result<url::Url> {
        let mut url = self.base_url.join("/swap/")?;
        url.path_segments_mut()
            .map_err(|_| invalid("invalid API URL"))?
            .pop_if_empty()
            .push(id)
            .extend(suffix.split('/'));
        Ok(url)
    }

    /// Like [`Self::swap_action_url`] for the routes under `/api/swap/{id}/`.
    pub(crate) fn api_swap_url(&self, id: &str, suffix: &str) -> Result<url::Url> {
        let mut url = self.base_url.join("/api/swap/")?;
        url.path_segments_mut()
            .map_err(|_| invalid("invalid API URL"))?
            .pop_if_empty()
            .push(id)
            .extend(suffix.split('/'));
        Ok(url)
    }

    /// The server's funding payload, unchecked: crate-private so it is only used
    /// after [`Permit2FundingData::validate`] or the relay checks bind it to the swap.
    pub(crate) async fn get_permit2_funding_data(&self, id: &str) -> Result<Permit2FundingData> {
        let response = self
            .api_request(
                Method::GET,
                self.swap_action_url(id, "swap-and-lock-calldata-permit2")?,
            )
            .send()
            .await?;
        Ok(crate::client::check_status(response).await?.json().await?)
    }

    /// Fund through an external wallet, approving only the bounded source amount.
    /// Fresh quotes are revalidated after approval and before signing. The funding
    /// transaction is persisted before waiting for its receipt.
    ///
    /// Fails with [`Error::UnresolvedFunding`] if an earlier funding may have been
    /// submitted without a recorded hash, or a relay funding signature may still be used,
    /// and with [`Error::InvalidSwap`] if a funding's hash is recorded. Any
    /// [`Error::Storage`] leaves the outcome unknown, as it may follow the broadcast: a
    /// retry fails with [`Error::UnresolvedFunding`] while `evm_fund_started`, persisted
    /// before sending, is set, so checking the swap status first is safe.
    pub async fn fund_swap_with_wallet(
        &self,
        id: &str,
        wallet: &dyn EvmWallet,
        options: FundingOptions,
    ) -> Result<EvmReceipt> {
        let deadline = crate::runtime::Deadline::after(options.timeout);
        let timed_out = || {
            Error::Timeout(
                "EVM funding timed out; inspect the stored funding transaction before retrying"
                    .into(),
            )
        };
        let (coordinator, lock_token) = (options.coordinator, options.lock_token);
        let (execution, context, hash) = deadline
            .run(self.send_funding(id, wallet, options))
            .await
            .map_err(|_| timed_out())??;
        // A failed record is a Storage error after the broadcast; evm_fund_started
        // makes a retry fail with UnresolvedFunding rather than fund twice.
        let execution = self
            .record_broadcast(
                id,
                SwapMetadata {
                    evm_fund_txid: Some(hash.to_string()),
                    evm_coordinator_address: Some(coordinator.to_string()),
                    ..Default::default()
                },
                Some(execution),
                &deadline,
                &format!("funding transaction {hash} was broadcast"),
                "record it with attach_evm_funding_transaction before retrying",
            )
            .await?;
        let receipt = deadline
            .run(async {
                let receipt = wallet.wait_for_receipt(hash).await?;
                if !receipt.success {
                    return Err(invalid(format!(
                        "funding transaction {} reverted",
                        receipt.transaction_hash
                    )));
                }
                let created = matching_creation(
                    &receipt.logs,
                    &context,
                    context.lock_sender(Some(coordinator)),
                    lock_token,
                )?;
                if created.is_none() {
                    return Err(invalid(
                        "receipt contains no matching HTLC creation; inspect the stored transaction before retrying",
                    ));
                }
                Ok(receipt)
            })
            .await
            .map_err(|_| timed_out())??;
        // The wallet replaced or sped up the transaction; refunds look up the mined one.
        if receipt.transaction_hash != hash {
            let mined = receipt.transaction_hash;
            self.record_broadcast(
                id,
                SwapMetadata {
                    evm_fund_txid: Some(mined.to_string()),
                    ..Default::default()
                },
                execution,
                &deadline,
                &format!("funding transaction {mined}, which replaced {hash}, was mined"),
                "no attach is needed, a refund looks the mined one up through the server",
            )
            .await?;
        }
        Ok(receipt)
    }

    /// Everything up to the funding broadcast, under the execution lock it returns.
    async fn send_funding(
        &self,
        id: &str,
        wallet: &dyn EvmWallet,
        options: FundingOptions,
    ) -> Result<(tokio::sync::OwnedMutexGuard<()>, EvmContext, B256)> {
        let execution = self.evm_execution.clone().lock_owned().await;
        let stored = self
            .get_stored_swap_async(id)
            .await?
            .ok_or_else(|| invalid("recover or create the swap before funding"))?;
        refuse_submitted_funding(&stored.metadata)?;
        if stored.metadata.relay_signature_outstanding() {
            return Err(Error::UnresolvedFunding(UNRESOLVED_RELAY_FUNDING.into()));
        }
        if stored.metadata.evm_fund_started == Some(true) {
            return Err(Error::UnresolvedFunding(UNRESOLVED_FUNDING.into()));
        }
        let context = EvmContext::from_response(&stored.response)?;
        context.validate_wallet(wallet)?;
        if context.kind == crate::types::EvmHtlcKind::Native {
            return Err(invalid(
                "funding a native lock is not supported by this SDK yet",
            ));
        }
        super::verify_derived_hash_lock(self, &stored, &context)?;
        let funding = self.get_permit2_funding_data(id).await?;
        funding.validate(&context, &options)?;
        let amount = decimal(&funding.source_amount)?;
        let balance = wallet
            .call(&transaction(
                wallet,
                context.source_token,
                IERC20::balanceOfCall {
                    account: wallet.address(),
                }
                .abi_encode(),
            ))
            .await?;
        if word(&balance)? < amount {
            return Err(invalid("insufficient token balance"));
        }
        let allowance = wallet
            .call(&transaction(
                wallet,
                context.source_token,
                TokenAllowance::allowanceCall {
                    owner: wallet.address(),
                    spender: PERMIT2_ADDRESS,
                }
                .abi_encode(),
            ))
            .await?;
        let allowance = word(&allowance)?;
        if allowance < amount {
            let approve = |amount: U256| async move {
                let approve = transaction(
                    wallet,
                    context.source_token,
                    IERC20::approveCall {
                        spender: PERMIT2_ADDRESS,
                        amount,
                    }
                    .abi_encode(),
                );
                let hash = wallet.send_transaction(&approve).await?;
                let receipt = wallet.wait_for_receipt(hash).await?;
                if receipt.transaction_hash != hash {
                    return Err(invalid("funding receipt transaction hash mismatch"));
                }
                if !receipt.success {
                    return Err(invalid("token approval reverted"));
                }
                Ok::<_, Error>(())
            };
            // USDT reverts when a non-zero allowance is changed to another non-zero value.
            if !allowance.is_zero() {
                approve(U256::ZERO).await?;
            }
            approve(options.max_source_amount).await?;
        }
        let fresh = self.get_permit2_funding_data(id).await?;
        let calls = fresh.validate(&context, &options)?;
        let amount = decimal(&fresh.source_amount)?;
        // An exact-payout quote can change while the approval confirms.
        let balance = wallet
            .call(&transaction(
                wallet,
                context.source_token,
                IERC20::balanceOfCall {
                    account: wallet.address(),
                }
                .abi_encode(),
            ))
            .await?;
        let allowance = wallet
            .call(&transaction(
                wallet,
                context.source_token,
                TokenAllowance::allowanceCall {
                    owner: wallet.address(),
                    spender: PERMIT2_ADDRESS,
                }
                .abi_encode(),
            ))
            .await?;
        if word(&balance)? < amount || word(&allowance)? < amount {
            return Err(invalid(
                "fresh funding quote exceeds available balance or allowance",
            ));
        }
        let mut nonce = [0u8; 32];
        rand::rngs::OsRng.fill_bytes(&mut nonce);
        let nonce = U256::from_be_bytes(nonce);
        let deadline = U256::from(
            now()?
                .checked_add(1800)
                .ok_or_else(|| invalid("deadline overflow"))?,
        );
        let typed = fresh.typed_data(context.chain_id, context.owner, nonce, deadline)?;
        let signature = wallet.sign_typed_data(&typed).await?;
        let signature = verify_signature(signature, typed.digest, context.owner)?;
        let call = IHTLCCoordinator::executeAndCreateWithPermit2Call {
            calls,
            preimageHash: context.hash,
            token: options.lock_token,
            claimAddress: context.server,
            timelock: U256::from(context.timelock),
            depositor: context.owner,
            permit: PermitTransferFrom {
                permitted: TokenPermissions {
                    token: context.source_token,
                    amount,
                },
                nonce,
                deadline,
            },
            signature: signature.as_bytes().to_vec().into(),
        };
        let tx = transaction(wallet, options.coordinator, call.abi_encode());
        wallet.call(&tx).await?;
        self.update_swap_metadata_async(
            id,
            SwapMetadata {
                evm_fund_started: Some(true),
                evm_coordinator_address: Some(options.coordinator.to_string()),
                ..Default::default()
            },
        )
        .await?;
        let hash = wallet.send_transaction(&tx).await?;
        Ok((execution, context, hash))
    }
}

pub(crate) fn matching_creation(
    logs: &[EvmLog],
    context: &EvmContext,
    sender: Address,
    token: Address,
) -> Result<Option<SwapCreated>> {
    use alloy::sol_types::SolEvent;
    let mut matching = None;
    for log in logs.iter().filter(|log| log.address == context.htlc) {
        let Ok(created) =
            SwapCreated::decode_raw_log_validate(log.topics.iter().copied(), &log.data)
        else {
            continue;
        };
        if created.preimageHash == context.hash
            && created.refundAddress == sender
            && created.claimAddress == context.server
            && created.token == token
            && created.timelock == U256::from(context.timelock)
        {
            let htlc = crate::evm::htlc::EvmHtlc {
                chain_id: context.chain_id,
                address: context.htlc,
                hash_lock: context.hash,
                amount: created.amount,
                token,
                sender,
                claimer: context.server,
                timelock: context.timelock,
            };
            if created.amount.is_zero() || created.key != htlc.key() {
                return Err(invalid("funding event has invalid amount or HTLC key"));
            }
            if matching.is_some() {
                return Err(invalid("multiple matching HTLC creation events"));
            }
            matching = Some(created);
        }
    }
    Ok(matching)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::InMemorySwapStorage;
    use crate::Signer;
    use crate::StoredSwap;
    use crate::SwapStorage;
    use alloy::sol_types::SolEvent;
    use alloy::sol_types::SolValue;
    use std::sync::Arc;
    use std::sync::Mutex;
    use wiremock::Mock;
    use wiremock::MockServer;
    use wiremock::ResponseTemplate;
    use wiremock::matchers::path;

    const MNEMONIC: &str = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

    fn data() -> (EvmContext, Permit2FundingData, FundingOptions) {
        let context = EvmContext {
            chain_id: 137,
            owner: Address::repeat_byte(1),
            server: Address::repeat_byte(2),
            htlc: Address::repeat_byte(3),
            hash: B256::repeat_byte(4),
            timelock: 1_900_000_000,
            source_token: Address::repeat_byte(5),
            is_source: true,
            kind: crate::types::EvmHtlcKind::Erc20,
            htlc_version: 6,
        };
        let coordinator = Address::repeat_byte(6);
        let token = Address::repeat_byte(7);
        let calls: Vec<Call> = vec![];
        let funding = Permit2FundingData {
            coordinator_address: coordinator.to_string(),
            htlc_kind: EvmHtlcKind::Erc20,
            htlc_version: 6,
            permit2_address: PERMIT2_ADDRESS.to_string(),
            source_token_address: context.source_token.to_string(),
            source_amount: "1000".into(),
            lock_token_address: token.to_string(),
            preimage_hash: context.hash.to_string(),
            claim_address: context.server.to_string(),
            timelock: context.timelock,
            calls: vec![],
            calls_hash: keccak256(calls.abi_encode()).to_string(),
        };
        let policy = FundingOptions {
            coordinator,
            htlc: context.htlc,
            lock_token: token,
            max_source_amount: U256::from(1000),
            allowed_call_targets: vec![],
            timeout: Duration::from_secs(10),
        };
        (context, funding, policy)
    }

    #[test]
    fn funding_rejects_substituted_contracts_amounts_hashes_and_calls() {
        let (context, funding, policy) = data();
        funding.validate(&context, &policy).unwrap();
        let mut altered = funding.clone();
        altered.calls_hash = B256::ZERO.to_string();
        assert!(altered.validate(&context, &policy).is_err());
        let mut altered = funding.clone();
        altered.claim_address = Address::ZERO.to_string();
        assert!(altered.validate(&context, &policy).is_err());
        let mut altered = funding.clone();
        altered.permit2_address = Address::ZERO.to_string();
        assert!(altered.validate(&context, &policy).is_err());
        let mut altered = funding.clone();
        altered.source_amount = "1001".into();
        assert!(altered.validate(&context, &policy).is_err());
        let mut altered = funding;
        altered.calls.push(FundingCall {
            target: Address::repeat_byte(9).to_string(),
            value: "0".into(),
            call_data: "0x".into(),
        });
        assert!(altered.validate(&context, &policy).is_err());
    }

    #[test]
    fn typed_data_json_hash_matches_the_solidity_digest() {
        let (context, funding, _) = data();
        let typed = funding
            .typed_data(
                context.chain_id,
                context.owner,
                U256::from(42),
                U256::from(1_800_000_000),
            )
            .unwrap();
        let decoded: alloy_dyn_abi::TypedData = serde_json::from_value(typed.payload).unwrap();
        assert_eq!(decoded.eip712_signing_hash().unwrap(), typed.digest);
    }

    struct Wallet {
        context: EvmContext,
        secret: [u8; 32],
        receipt: EvmReceipt,
        transactions: Mutex<Vec<EvmTransaction>>,
        fail_receipt: bool,
        fail_send: bool,
        allowance: U256,
    }
    impl EvmWallet for Wallet {
        fn address(&self) -> Address {
            self.context.owner
        }
        fn chain_id(&self) -> u64 {
            self.context.chain_id
        }
        fn sign_typed_data<'a>(&'a self, data: &'a EvmTypedData) -> WalletFuture<'a, Signature> {
            Box::pin(async move { crate::aa::signing::sign_hash(&self.secret, data.digest) })
        }
        fn call<'a>(&'a self, tx: &'a EvmTransaction) -> WalletFuture<'a, Bytes> {
            Box::pin(async move {
                let value = if tx
                    .data
                    .starts_with(&TokenAllowance::allowanceCall::SELECTOR)
                {
                    self.transactions
                        .lock()
                        .unwrap()
                        .iter()
                        .filter_map(|tx| IERC20::approveCall::abi_decode(&tx.data).ok())
                        .last()
                        .map_or(self.allowance, |approve| approve.amount)
                } else {
                    U256::from(1000)
                };
                Ok(value.to_be_bytes::<32>().to_vec().into())
            })
        }
        fn send_transaction<'a>(&'a self, tx: &'a EvmTransaction) -> WalletFuture<'a, B256> {
            Box::pin(async move {
                self.transactions.lock().unwrap().push(tx.clone());
                if self.fail_send {
                    return Err(Error::Transport("broadcast response lost".into()));
                }
                Ok(self.receipt.transaction_hash)
            })
        }
        fn wait_for_receipt(&self, _: B256) -> WalletFuture<'_, EvmReceipt> {
            Box::pin(async {
                if self.fail_receipt {
                    Err(Error::Transport("RPC unavailable after broadcast".into()))
                } else {
                    Ok(self.receipt.clone())
                }
            })
        }
    }

    #[tokio::test]
    async fn funding_checks_hash_lock_resets_allowance_and_persists_before_a_failed_wait() {
        for (fail_receipt, fail_send, allowance, expected) in [
            (false, false, 1000, vec![]),
            (true, false, 1000, vec![]),
            (false, true, 1000, vec![]),
            (false, false, 400, vec![0, 1000]),
            (false, false, 0, vec![1000]),
        ] {
            let expected: Vec<U256> = expected.into_iter().map(U256::from).collect();
            let server = MockServer::start().await;
            let (mut context, mut funding, policy) = data();
            let signer = Signer::from_mnemonic(MNEMONIC).unwrap();
            let key = signer.derive_evm_key(0).unwrap();
            context.owner = parse(&key.address).unwrap();
            context.hash = B256::from(signer.derive_swap_params(0).unwrap().hash_lock);
            funding.preimage_hash = context.hash.to_string();
            Mock::given(path("/swap/test/swap-and-lock-calldata-permit2"))
                .respond_with(ResponseTemplate::new(200).set_body_json(&funding))
                .expect(2)
                .mount(&server)
                .await;
            let mut fixture: Value =
                serde_json::from_str(include_str!("../../tests/fixtures/swap-responses.json"))
                    .unwrap();
            let swap = &mut fixture["evm_to_arkade"];
            swap["id"] = json!("test");
            swap["evm_chain_id"] = json!(context.chain_id);
            swap["client_evm_address"] = json!(context.owner);
            swap["server_evm_address"] = json!(context.server);
            swap["evm_htlc_address"] = json!(context.htlc);
            swap["hash_lock"] = json!(context.hash);
            swap["evm_refund_locktime"] = json!(context.timelock);
            swap["source_token"]["token_id"] = json!(context.source_token);
            let mut foreign = swap.clone();
            foreign["hash_lock"] = json!(B256::repeat_byte(1));
            let store = Arc::new(InMemorySwapStorage::new());
            store
                .store_swap(
                    StoredSwap::new(
                        0,
                        serde_json::from_value(foreign).unwrap(),
                        SwapMetadata::default(),
                    )
                    .unwrap(),
                )
                .unwrap();
            let client = Client::builder()
                .base_url(server.uri())
                .mnemonic(MNEMONIC)
                .storage(store.clone())
                .build()
                .unwrap();
            let mut created = SwapCreated {
                preimageHash: context.hash,
                refundAddress: policy.coordinator,
                claimAddress: context.server,
                token: policy.lock_token,
                amount: U256::from(500),
                timelock: U256::from(context.timelock),
                key: B256::repeat_byte(9),
            };
            created.key = crate::evm::htlc::EvmHtlc {
                chain_id: context.chain_id,
                address: context.htlc,
                hash_lock: context.hash,
                amount: created.amount,
                token: policy.lock_token,
                sender: policy.coordinator,
                claimer: context.server,
                timelock: context.timelock,
            }
            .key();
            let log = created.encode_log_data();
            let receipt = EvmReceipt {
                transaction_hash: B256::repeat_byte(8),
                success: true,
                block_number: 123,
                logs: vec![EvmLog {
                    address: context.htlc,
                    topics: log.topics().to_vec(),
                    data: log.data.clone(),
                }],
            };
            let wallet = Wallet {
                context,
                secret: key.secret_key,
                receipt,
                transactions: Mutex::new(vec![]),
                fail_receipt,
                fail_send,
                allowance: U256::from(allowance),
            };
            let rejected = client
                .fund_swap_with_wallet("test", &wallet, policy.clone())
                .await;
            assert!(
                matches!(&rejected, Err(crate::Error::InvalidSwap(message)) if message.contains("seed-derived")),
                "{rejected:?}"
            );
            assert!(wallet.transactions.lock().unwrap().is_empty());
            store
                .store_swap(
                    StoredSwap::new(
                        0,
                        serde_json::from_value(swap.clone()).unwrap(),
                        SwapMetadata::default(),
                    )
                    .unwrap(),
                )
                .unwrap();
            let result = client
                .fund_swap_with_wallet("test", &wallet, policy.clone())
                .await;
            assert_eq!(result.is_err(), fail_receipt || fail_send);
            {
                let transactions = wallet.transactions.lock().unwrap();
                assert_eq!(transactions.len(), 1 + expected.len());
                let (fund, approvals) = transactions.split_last().unwrap();
                let approvals: Vec<U256> = approvals
                    .iter()
                    .map(|tx| {
                        let approve = IERC20::approveCall::abi_decode(&tx.data).unwrap();
                        assert_eq!(approve.spender, PERMIT2_ADDRESS);
                        approve.amount
                    })
                    .collect();
                assert_eq!(approvals, expected);
                assert_eq!(fund.to, policy.coordinator);
            }
            let stored = store.get_swap("test").unwrap().unwrap();
            assert_eq!(
                stored.metadata.evm_fund_txid,
                (!fail_send).then(|| wallet.receipt.transaction_hash.to_string())
            );
            assert_eq!(stored.metadata.evm_fund_started, Some(true));
            if fail_send {
                client
                    .attach_evm_funding_transaction("test", wallet.receipt.transaction_hash)
                    .await
                    .unwrap();
            }
            // Prevent accidental resubmission after a mined transaction or an interrupted wait.
            assert!(
                client
                    .fund_swap_with_wallet("test", &wallet, policy)
                    .await
                    .is_err()
            );
            assert_eq!(
                wallet.transactions.lock().unwrap().len(),
                1 + expected.len()
            );
        }
    }
}
