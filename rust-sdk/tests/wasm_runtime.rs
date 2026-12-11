#![cfg(all(target_arch = "wasm32", target_os = "unknown"))]

use gloo_timers::future::TimeoutFuture;
use lendaswap_sdk::AsyncSwapStorage;
use lendaswap_sdk::Client;
use lendaswap_sdk::Error;
use lendaswap_sdk::InMemorySwapStorage;
use lendaswap_sdk::LogLevel;
use lendaswap_sdk::LogRecord;
use lendaswap_sdk::Logger;
use lendaswap_sdk::Signer;
use lendaswap_sdk::StorageFuture;
use lendaswap_sdk::StoredSwap;
use lendaswap_sdk::SwapMetadata;
use lendaswap_sdk::SwapStorage;
use lendaswap_sdk::types::EvmAsset;
use lendaswap_sdk::types::GetSwapResponse;
use lendaswap_sdk::types::LightningDestination;
use lendaswap_sdk::types::QuoteAmount;
use lendaswap_sdk::types::SwapCreation;
use lendaswap_sdk::types::SwapOptions;
use lendaswap_sdk::types::SwapStatus;
use lendaswap_sdk::types::TokenId;
use serde_json::Value;
use std::cell::Cell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Notify;
use wasm_bindgen_test::wasm_bindgen_test;

const MNEMONIC: &str =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

#[derive(Default)]
struct YieldingStore {
    memory: InMemorySwapStorage,
    fail_next_metadata: Cell<bool>,
    fail_next_funding_hash: Cell<bool>,
    pause_after_commit: Cell<bool>,
    committed: Notify,
    pause_before_store: Cell<bool>,
    store_in_progress: Cell<bool>,
    store_entered: Notify,
    finish_store: Notify,
}

#[derive(Default)]
struct RecoveryLogger(Notify);

impl Logger for RecoveryLogger {
    fn log(&self, record: &LogRecord) {
        if record.event.as_deref() == Some("client.recover.response") {
            self.0.notify_one();
        }
    }
}

impl YieldingStore {
    fn operation<'a, T>(
        &'a self,
        op: impl FnOnce() -> lendaswap_sdk::Result<T> + 'a,
    ) -> StorageFuture<'a, T> {
        Box::pin(async move {
            TimeoutFuture::new(0).await;
            op()
        })
    }
}

impl AsyncSwapStorage for YieldingStore {
    fn next_key_index(&self) -> StorageFuture<'_, u32> {
        self.operation(|| self.memory.next_key_index())
    }

    fn ensure_next_key_index(&self, next: u32) -> StorageFuture<'_, ()> {
        self.operation(move || self.memory.ensure_next_key_index(next))
    }

    fn store_swap(&self, record: StoredSwap) -> StorageFuture<'_, ()> {
        Box::pin(async move {
            TimeoutFuture::new(0).await;
            let pause = self.pause_before_store.replace(false);
            if pause {
                self.store_in_progress.set(true);
                self.store_entered.notify_one();
                self.finish_store.notified().await;
                self.store_in_progress.set(false);
            }
            self.memory.store_swap(record)
        })
    }

    fn get_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, Option<StoredSwap>> {
        assert!(
            !self.store_in_progress.get(),
            "recovery read before creation committed"
        );
        self.operation(move || self.memory.get_swap(id))
    }

    fn list_swaps(&self) -> StorageFuture<'_, Vec<StoredSwap>> {
        self.operation(|| self.memory.list_swaps())
    }

    fn update_metadata<'a>(&'a self, id: &'a str, metadata: SwapMetadata) -> StorageFuture<'a, ()> {
        Box::pin(async move {
            TimeoutFuture::new(0).await;
            if self.fail_next_metadata.replace(false)
                || (metadata.evm_fund_txid.is_some() && self.fail_next_funding_hash.replace(false))
            {
                return Err(Error::Storage("fixture write refused".into()));
            }
            self.memory.update_metadata(id, metadata)?;
            if self.pause_after_commit.replace(false) {
                self.committed.notify_one();
                std::future::pending::<()>().await;
            }
            Ok(())
        })
    }

    fn delete_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, ()> {
        self.operation(move || self.memory.delete_swap(id))
    }

    fn clear(&self) -> StorageFuture<'_, ()> {
        self.operation(|| self.memory.clear())
    }
}

#[wasm_bindgen_test]
async fn lightning_evm_round_trip() {
    // env! would stop this file compiling without the variable, for clippy too,
    // and .expect on option_env! trips clippy::option_env_unwrap.
    let Some(base_url) = option_env!("SATORA_WASM_TEST_URL") else {
        panic!("run python3 tests/run_wasm.py to start the fixture API");
    };
    let store = Rc::new(YieldingStore::default());
    let recovery_logger = Arc::new(RecoveryLogger::default());
    let client = Client::builder()
        .base_url(base_url)
        .mnemonic(MNEMONIC)
        .async_storage(store.clone())
        .logger(recovery_logger.clone())
        .log_level(LogLevel::Debug)
        .build()
        .unwrap();
    assert_ne!(Signer::generate(12).unwrap().mnemonic(), Some(MNEMONIC));

    let asset = EvmAsset {
        chain_id: 42161,
        token: TokenId::Usdt0Arbitrum,
    };
    let recipient = "0x3333333333333333333333333333333333333333";
    let buy = client
        .create_swap_request(
            SwapCreation::LightningToEvm {
                target: asset.clone(),
                amount: QuoteAmount::Source(1_000),
                target_address: recipient.into(),
            },
            SwapOptions::default(),
        )
        .await
        .unwrap();
    assert_eq!(buy.status, SwapStatus::Pending);
    assert!(matches!(
        client.refresh_swap(&buy.id).await.unwrap(),
        GetSwapResponse::LightningToEvm(_)
    ));

    let fixtures: Value =
        serde_json::from_str(include_str!("fixtures/swap-responses.json")).unwrap();
    let payout_invoice = fixtures["evm_to_lightning"]["client_lightning_invoice"]
        .as_str()
        .unwrap();
    let sell_request = SwapCreation::EvmToLightning {
        source: asset,
        destination: LightningDestination::Invoice(payout_invoice.into()),
    };
    assert!(matches!(
        client
            .create_swap_request(
                sell_request.clone(),
                SwapOptions {
                    gasless: Some(true),
                    ..Default::default()
                }
            )
            .await,
        Err(Error::InvalidSwap(_))
    ));
    store.pause_before_store.set(true);
    let recovery_client = client.clone();
    let recover_during_creation = async {
        store.store_entered.notified().await;
        let (recovered, ()) = tokio::join!(recovery_client.recover_swaps(None), async {
            recovery_logger.0.notified().await;
            store.finish_store.notify_one();
        });
        assert_eq!(recovered.unwrap().swaps.len(), 2);
    };
    let (sell, ()) = tokio::join!(
        client.create_swap_request(sell_request, SwapOptions::default()),
        recover_during_creation
    );
    let sell = sell.unwrap();
    let stored = client
        .get_stored_swap_async(&sell.id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(stored.key_index, 1);
    assert_eq!(stored.metadata.evm_fund_started, None);
    assert!(matches!(
        stored.response,
        GetSwapResponse::EvmToLightning(_)
    ));

    #[cfg(feature = "gasless")]
    funding::fund(&client, &store, base_url, &sell.id).await;

    assert!(matches!(
        client.get_stored_swap(&sell.id),
        Err(Error::Storage(_))
    ));
    let restarted = Client::builder()
        .base_url(base_url)
        .mnemonic(MNEMONIC)
        .async_storage(store.clone())
        .build()
        .unwrap();
    restarted.recover_swaps(None).await.unwrap();
    let records = restarted.list_all_swaps_async().await.unwrap();
    assert_eq!(records.len(), 2);
    assert_eq!(records[0].key_index, 0);
    assert_eq!(records[1].key_index, 1);
    #[cfg(feature = "gasless")]
    assert!(records[1].metadata.evm_fund_txid.is_some());

    assert!(matches!(
        client
            .wait_for_swap_status(
                &sell.id,
                &[SwapStatus::ServerFunded],
                Duration::from_millis(100)
            )
            .await,
        Err(Error::Timeout(_))
    ));
    assert!(matches!(
        client
            .create_swap_request(
                SwapCreation::BitcoinToArkade {
                    sats_receive: 1_000,
                    target_address: String::new()
                },
                SwapOptions::default()
            )
            .await,
        Err(Error::InvalidSwap(_))
    ));
}

#[cfg(feature = "gasless")]
mod funding {
    use super::Client;
    use super::Duration;
    use super::GetSwapResponse;
    use super::MNEMONIC;
    use super::Signer;
    use super::YieldingStore;
    use alloy::sol;
    use alloy::sol_types::SolCall;
    use alloy::sol_types::SolEvent;
    use lendaswap_sdk::Error;
    use lendaswap_sdk::SwapMetadata;
    use lendaswap_sdk::evm::Address;
    use lendaswap_sdk::evm::B256;
    use lendaswap_sdk::evm::Bytes;
    use lendaswap_sdk::evm::EvmLog;
    use lendaswap_sdk::evm::EvmReceipt;
    use lendaswap_sdk::evm::EvmTransaction;
    use lendaswap_sdk::evm::EvmTypedData;
    use lendaswap_sdk::evm::EvmWallet;
    use lendaswap_sdk::evm::FundingOptions;
    use lendaswap_sdk::evm::RefundOptions;
    use lendaswap_sdk::evm::RpcWallet;
    use lendaswap_sdk::evm::Signature;
    use lendaswap_sdk::evm::U256;
    use lendaswap_sdk::evm::WalletFuture;
    use lendaswap_sdk::evm::htlc::EvmHtlc;
    use std::cell::Cell;
    use std::rc::Rc;

    sol! {
        event SwapCreated(bytes32 indexed preimageHash, address indexed refundAddress, address indexed claimAddress, address token, uint256 amount, uint256 timelock, bytes32 key);
    }

    struct TestWallet {
        rpc: Rc<RpcWallet>,
        lock: EvmHtlc,
        coordinator: Address,
        sends: Cell<u32>,
    }

    impl EvmWallet for TestWallet {
        fn address(&self) -> Address {
            self.rpc.address()
        }

        fn chain_id(&self) -> u64 {
            self.rpc.chain_id()
        }

        fn sign_typed_data<'a>(&'a self, data: &'a EvmTypedData) -> WalletFuture<'a, Signature> {
            self.rpc.sign_typed_data(data)
        }

        fn call<'a>(&'a self, tx: &'a EvmTransaction) -> WalletFuture<'a, Bytes> {
            self.rpc.call(tx)
        }

        fn send_transaction<'a>(&'a self, tx: &'a EvmTransaction) -> WalletFuture<'a, B256> {
            Box::pin(async move {
                assert_eq!(tx.to, self.coordinator);
                assert_eq!(
                    tx.data[..4],
                    lendaswap_sdk::aa::abi::IHTLCCoordinator::executeAndCreateWithPermit2Call::SELECTOR
                );
                self.sends.set(self.sends.get() + 1);
                Ok(B256::repeat_byte(0xaa))
            })
        }

        fn wait_for_receipt(&self, hash: B256) -> WalletFuture<'_, EvmReceipt> {
            Box::pin(async move {
                let log = SwapCreated {
                    preimageHash: self.lock.hash_lock,
                    refundAddress: self.lock.sender,
                    claimAddress: self.lock.claimer,
                    token: self.lock.token,
                    amount: self.lock.amount,
                    timelock: U256::from(self.lock.timelock),
                    key: self.lock.key(),
                }
                .encode_log_data();
                Ok(EvmReceipt {
                    transaction_hash: hash,
                    success: true,
                    block_number: 1,
                    logs: vec![EvmLog {
                        address: self.lock.address,
                        topics: log.topics().to_vec(),
                        data: log.data,
                    }],
                })
            })
        }
    }

    pub async fn fund(client: &Client, store: &YieldingStore, base_url: &str, id: &str) {
        let record = client.get_stored_swap_async(id).await.unwrap().unwrap();
        let GetSwapResponse::EvmToLightning(swap) = record.response else {
            panic!("expected an EVM to Lightning swap");
        };
        let chain_id = u64::try_from(swap.evm_chain_id).unwrap();
        let key = Signer::from_mnemonic(MNEMONIC)
            .unwrap()
            .derive_evm_key(record.key_index)
            .unwrap();
        let rpc = RpcWallet::connect(&key, chain_id, format!("{base_url}/rpc").parse().unwrap())
            .await
            .unwrap();
        let coordinator = Address::repeat_byte(0x44);
        let lock_token = Address::repeat_byte(0x55);
        let wallet = TestWallet {
            rpc: Rc::new(rpc),
            coordinator,
            sends: Cell::new(0),
            lock: EvmHtlc {
                chain_id,
                address: swap.evm_htlc_address.parse().unwrap(),
                hash_lock: swap.hash_lock.parse().unwrap(),
                amount: U256::from(1000),
                token: lock_token,
                sender: swap.client_evm_address.parse().unwrap(),
                claimer: swap.server_evm_address.parse().unwrap(),
                timelock: swap.evm_refund_locktime.try_into().unwrap(),
            },
        };
        let options = FundingOptions {
            coordinator,
            htlc: swap.evm_htlc_address.parse().unwrap(),
            lock_token,
            max_source_amount: U256::from(100_000),
            allowed_call_targets: Vec::new(),
            timeout: Duration::from_secs(10),
        };
        store.fail_next_metadata.set(true);
        assert!(matches!(
            client
                .fund_swap_with_wallet(id, &wallet, options.clone())
                .await,
            Err(Error::Storage(_))
        ));
        assert_eq!(wallet.sends.get(), 0);
        store.pause_after_commit.set(true);
        // The store commits but has not acknowledged the reservation. Cancel
        // the caller while it is still waiting for the write.
        tokio::select! {
            () = store.committed.notified() => {}
            result = client.fund_swap_with_wallet(id, &wallet, options.clone()) => {
                panic!("funding returned before cancellation: {result:?}");
            }
        }
        assert_eq!(wallet.sends.get(), 0);
        assert!(matches!(
            client
                .fund_swap_with_wallet(id, &wallet, options.clone())
                .await,
            Err(Error::UnresolvedFunding(_))
        ));
        // The fixture can prove nothing was sent. Clear the test reservation
        // explicitly so the happy path can exercise submission and receipts.
        client
            .update_swap_metadata_async(
                id,
                SwapMetadata {
                    evm_fund_started: Some(false),
                    ..Default::default()
                },
            )
            .await
            .unwrap();
        store.fail_next_funding_hash.set(true);
        let hash = B256::repeat_byte(0xaa);
        let unrecorded = client
            .fund_swap_with_wallet(id, &wallet, options.clone())
            .await;
        assert!(
            matches!(&unrecorded, Err(Error::Storage(message))
                if message.contains(&hash.to_string())
                    && message.contains("attach_evm_funding_transaction")),
            "{unrecorded:?}"
        );
        assert_eq!(wallet.sends.get(), 1);
        assert!(matches!(
            client.fund_swap_with_wallet(id, &wallet, options).await,
            Err(Error::UnresolvedFunding(_))
        ));
        client
            .attach_evm_funding_transaction(id, hash)
            .await
            .unwrap();
        let funded = client
            .get_funded_evm_htlc(
                id,
                &wallet,
                &RefundOptions {
                    htlc: wallet.lock.address,
                    lock_token,
                    coordinator: Some(coordinator),
                    timeout: Duration::from_secs(10),
                },
            )
            .await
            .unwrap();
        assert_eq!(funded, wallet.lock);
        assert_eq!(wallet.sends.get(), 1);
        assert_eq!(
            client
                .get_stored_swap_async(id)
                .await
                .unwrap()
                .unwrap()
                .metadata
                .evm_fund_txid,
            Some(hash.to_string()),
        );
    }
}
