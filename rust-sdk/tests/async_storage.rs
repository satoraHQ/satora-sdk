use bitcoin::Network;
use bitcoin::bip32::Xpriv;
use lendaswap_sdk::AsyncSwapStorage;
use lendaswap_sdk::Client;
use lendaswap_sdk::Error;
use lendaswap_sdk::InMemorySwapStorage;
use lendaswap_sdk::Signer;
use lendaswap_sdk::StorageFuture;
use lendaswap_sdk::StoredSwap;
use lendaswap_sdk::SwapMetadata;
use lendaswap_sdk::SwapStorage;
#[cfg(feature = "gasless")]
use lendaswap_sdk::evm::EvmClaimOptions;
#[cfg(feature = "gasless")]
use lendaswap_sdk::evm::EvmWallet;
#[cfg(feature = "gasless")]
use lendaswap_sdk::evm::FundingOptions;
#[cfg(feature = "gasless")]
use lendaswap_sdk::evm::RefundOptions;
use lendaswap_sdk::types::BridgeRoute;
use lendaswap_sdk::types::EvmAsset;
use lendaswap_sdk::types::LightningDestination;
use lendaswap_sdk::types::SwapCreation;
use lendaswap_sdk::types::SwapOptions;
use lendaswap_sdk::types::TokenId;
use serde_json::Value;
use serde_json::json;
use std::str::FromStr;
use std::sync::Arc;
use wiremock::Mock;
use wiremock::MockServer;
use wiremock::Request;
use wiremock::ResponseTemplate;
use wiremock::matchers::method;
use wiremock::matchers::path;

const MNEMONIC: &str =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

/// Yields to the runtime before every operation, like a store whose I/O is
/// truly asynchronous.
#[derive(Default)]
struct YieldingStore(InMemorySwapStorage);

impl YieldingStore {
    fn operation<'a, T: Send + 'a>(
        &'a self,
        op: impl FnOnce() -> lendaswap_sdk::Result<T> + Send + 'a,
    ) -> StorageFuture<'a, T> {
        Box::pin(async move {
            tokio::task::yield_now().await;
            op()
        })
    }
}

impl AsyncSwapStorage for YieldingStore {
    fn next_key_index(&self) -> StorageFuture<'_, u32> {
        self.operation(|| self.0.next_key_index())
    }
    fn ensure_next_key_index(&self, next: u32) -> StorageFuture<'_, ()> {
        self.operation(move || self.0.ensure_next_key_index(next))
    }
    fn store_swap(&self, record: StoredSwap) -> StorageFuture<'_, ()> {
        self.operation(move || self.0.store_swap(record))
    }
    fn get_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, Option<StoredSwap>> {
        self.operation(move || self.0.get_swap(id))
    }
    fn list_swaps(&self) -> StorageFuture<'_, Vec<StoredSwap>> {
        self.operation(|| self.0.list_swaps())
    }
    fn update_metadata<'a>(&'a self, id: &'a str, metadata: SwapMetadata) -> StorageFuture<'a, ()> {
        self.operation(move || self.0.update_metadata(id, metadata))
    }
    fn delete_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, ()> {
        self.operation(move || self.0.delete_swap(id))
    }
    fn clear(&self) -> StorageFuture<'_, ()> {
        self.operation(|| self.0.clear())
    }
}

fn evm_to_lightning() -> Value {
    let fixtures: Value =
        serde_json::from_str(include_str!("fixtures/swap-responses.json")).unwrap();
    let mut swap = fixtures["evm_to_lightning"].clone();
    // The shared fixture's placeholders do not parse as addresses.
    swap["evm_htlc_address"] = json!("0x1111111111111111111111111111111111111111");
    swap["evm_coordinator_address"] = json!("0x4444444444444444444444444444444444444444");
    swap["server_evm_address"] = json!("0x5555555555555555555555555555555555555555");
    swap
}

fn sell_request() -> SwapCreation {
    SwapCreation::EvmToLightning {
        source: EvmAsset {
            chain_id: 42161,
            token: TokenId::Usdt0Arbitrum,
        },
        destination: LightningDestination::Invoice(
            evm_to_lightning()["client_lightning_invoice"]
                .as_str()
                .unwrap()
                .into(),
        ),
    }
}

/// Serves creation, refresh and recovery of one evm_to_lightning swap,
/// deposited from whatever address the client sends.
async fn server() -> MockServer {
    let server = MockServer::start().await;
    let created = Arc::new(std::sync::Mutex::new(None::<Value>));
    let create = created.clone();
    Mock::given(method("POST"))
        .and(path("/swap/evm/lightning"))
        .respond_with(move |request: &Request| {
            let sent: Value = serde_json::from_slice(&request.body).unwrap();
            let mut swap = evm_to_lightning();
            swap["client_evm_address"] = sent["user_address"].clone();
            *create.lock().unwrap() = Some(swap.clone());
            ResponseTemplate::new(200).set_body_json(swap)
        })
        .mount(&server)
        .await;
    let id = evm_to_lightning()["id"].as_str().unwrap().to_owned();
    let refresh = created.clone();
    Mock::given(method("GET"))
        .and(path(format!("/swap/{id}")))
        .respond_with(move |_: &Request| {
            ResponseTemplate::new(200).set_body_json(refresh.lock().unwrap().clone().unwrap())
        })
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/swap/recover"))
        .respond_with(move |_: &Request| {
            let mut swap = created.lock().unwrap().clone().unwrap();
            swap["index"] = json!(0);
            ResponseTemplate::new(200).set_body_json(json!({
                "swaps": [swap],
                "highest_index": 0,
                "next_index": 5,
                "scanned_until": 4,
                "complete": true,
            }))
        })
        .mount(&server)
        .await;
    server
}

fn mnemonic_client(server: &MockServer, store: Arc<YieldingStore>) -> Client {
    Client::builder()
        .base_url(server.uri())
        .mnemonic(MNEMONIC)
        .async_storage(store)
        .build()
        .unwrap()
}

#[tokio::test]
async fn a_yielding_store_creates_refreshes_and_recovers_an_evm_source_swap() {
    let server = server().await;
    let store = Arc::new(YieldingStore::default());
    let client = mnemonic_client(&server, store.clone());
    let sell = client
        .create_swap_request(sell_request(), SwapOptions::default())
        .await
        .unwrap();
    client.refresh_swap(&sell.id).await.unwrap();
    let created = store.0.get_swap(&sell.id).unwrap().unwrap();
    assert_eq!(created.key_index, 0);
    // This client journals its own funding, so nothing marks it started.
    assert_eq!(created.metadata.evm_fund_started, None);

    let empty = Arc::new(YieldingStore::default());
    let restored = mnemonic_client(&server, empty.clone());
    let recovered = restored.recover_swaps(None).await.unwrap();
    assert_eq!(recovered.swaps.len(), 1);
    let record = empty.0.get_swap(&sell.id).unwrap().unwrap();
    assert_eq!(record.key_index, 0);
    // The next swap must not reuse the recovered swap's keys.
    assert_eq!(empty.0.next_key_index().unwrap(), 5);
    // A snapshot cannot tell whether the lost journal had sent funding.
    assert_eq!(record.metadata.evm_fund_started, Some(true));
}

#[tokio::test]
async fn an_xprv_client_creates_through_async_storage_with_the_mnemonic_keys() {
    let server = server().await;
    let seed = bip39::Mnemonic::from_str(MNEMONIC).unwrap().to_seed("");
    let tprv = Xpriv::new_master(Network::Testnet, &seed)
        .unwrap()
        .to_string();
    let store = Arc::new(YieldingStore::default());
    let client = Client::builder()
        .base_url(server.uri())
        .xprv(tprv)
        .async_storage(store.clone())
        .build()
        .unwrap();
    let sell = client
        .create_swap_request(sell_request(), SwapOptions::default())
        .await
        .unwrap();
    let record = store.0.get_swap(&sell.id).unwrap().unwrap();
    assert_eq!(record.key_index, 0);
    let expected = Signer::from_mnemonic(MNEMONIC)
        .unwrap()
        .derive_evm_key(0)
        .unwrap()
        .address;
    let sent = serde_json::to_value(&record.response).unwrap()["client_evm_address"]
        .as_str()
        .unwrap()
        .to_lowercase();
    assert_eq!(sent, expected.to_lowercase());
}

#[tokio::test]
async fn async_storage_refuses_what_it_cannot_journal_before_any_request() {
    let server = MockServer::start().await;
    let client = mnemonic_client(&server, Arc::new(YieldingStore::default()));
    let arkade = SwapCreation::ArkadeToLightning {
        destination: LightningDestination::Invoice(
            evm_to_lightning()["client_lightning_invoice"]
                .as_str()
                .unwrap()
                .into(),
        ),
    };
    let bridged = SwapOptions {
        bridge: Some(BridgeRoute {
            chain: "solana".into(),
            token_address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v".into(),
            recipient: None,
            recipient_wallet: None,
            recipient_setup: false,
        }),
        ..SwapOptions::default()
    };
    let gasless = SwapOptions {
        gasless: Some(true),
        ..SwapOptions::default()
    };
    // A build without the rail names the feature first, so the caller fixes the
    // build before the storage.
    let arkade_refusal = if cfg!(feature = "arkade") {
        "direct Lightning/EVM"
    } else {
        "this swap route needs the `arkade` feature"
    };
    for (request, options, refusal) in [
        (arkade, SwapOptions::default(), arkade_refusal),
        (sell_request(), bridged, "direct Lightning/EVM"),
        (sell_request(), gasless, "synchronous swap storage"),
    ] {
        let created = client.create_swap_request(request, options).await;
        assert!(
            matches!(&created, Err(Error::InvalidSwap(message)) if message.contains(refusal)),
            "{created:?}"
        );
    }
    assert!(server.received_requests().await.unwrap().is_empty());
}

#[cfg(feature = "gasless")]
#[tokio::test]
async fn an_async_client_connects_the_depositor_of_its_evm_source_swap() {
    let server = server().await;
    Mock::given(method("POST"))
        .and(path("/rpc"))
        .respond_with(|request: &Request| {
            let call: Value = serde_json::from_slice(&request.body).unwrap();
            assert_eq!(call["method"], "eth_chainId");
            ResponseTemplate::new(200).set_body_json(json!({
                "jsonrpc": "2.0",
                "id": call["id"],
                "result": "0xa4b1",
            }))
        })
        .mount(&server)
        .await;
    let store = Arc::new(YieldingStore::default());
    let client = mnemonic_client(&server, store.clone());
    let sell = client
        .create_swap_request(sell_request(), SwapOptions::default())
        .await
        .unwrap();
    let rpc = url::Url::parse(&format!("{}/rpc", server.uri())).unwrap();
    let wallet = client.depositor_wallet(&sell.id, Some(&rpc)).await.unwrap();
    let record = store.0.get_swap(&sell.id).unwrap().unwrap();
    let deposit = serde_json::to_value(&record.response).unwrap()["client_evm_address"]
        .as_str()
        .unwrap()
        .to_lowercase();
    assert_eq!(wallet.address().to_string().to_lowercase(), deposit);
}

fn send<T: Send>(_: T) {}

/// Compiles only while these futures are `Send`, so a host on a multi-thread
/// runtime can spawn them with an async store behind the client.
const _: fn(&Client) = async_store_futures_are_send;
#[cfg(feature = "gasless")]
const _: fn(&Client, &dyn EvmWallet, FundingOptions, EvmClaimOptions, RefundOptions) =
    async_store_evm_futures_are_send;

fn async_store_futures_are_send(client: &Client) {
    send(client.create_swap_request(sell_request(), SwapOptions::default()));
    send(client.refresh_swap("id"));
    send(client.recover_swaps(None));
    send(client.get_stored_swap_async("id"));
    send(client.list_all_swaps_async());
    send(client.update_swap_metadata_async("id", SwapMetadata::default()));
    send(client.delete_swap_async("id"));
    send(client.clear_swap_storage_async());
}

#[cfg(feature = "gasless")]
fn async_store_evm_futures_are_send(
    client: &Client,
    wallet: &dyn EvmWallet,
    funding: FundingOptions,
    claim: EvmClaimOptions,
    refund: RefundOptions,
) {
    send(client.fund_swap_with_wallet("id", wallet, funding));
    send(client.claim_evm_with_wallet("id", wallet, claim, Vec::new()));
    send(client.refund_evm_with_wallet("id", wallet, refund.clone()));
    send(client.collab_refund_evm_with_wallet("id", wallet, refund));
    send(client.depositor_wallet("id", None));
    send(client.refund_evm_htlc("id", None, std::time::Duration::ZERO));
}
