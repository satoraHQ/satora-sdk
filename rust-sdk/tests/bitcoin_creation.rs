//! Bitcoin to EVM creation, including the check that the client's keys rebuild
//! the returned HTLC. A target of its own, so it needs only `bitcoin` and a build
//! without `arkade` still runs it.
#[path = "support/creation.rs"]
mod creation;
use creation::MNEMONIC;
use creation::bitcoin_htlc_response;
use lendaswap_sdk::Client;
use lendaswap_sdk::Error;
use lendaswap_sdk::types::EvmAsset;
use lendaswap_sdk::types::QuoteAmount;
use lendaswap_sdk::types::SwapCreation;
use lendaswap_sdk::types::SwapOptions;
use lendaswap_sdk::types::TokenId;
use serde_json::Value;
use wiremock::Mock;
use wiremock::MockServer;
use wiremock::ResponseTemplate;
use wiremock::matchers::method;
use wiremock::matchers::path;

fn bitcoin_to_evm() -> SwapCreation {
    SwapCreation::BitcoinToEvm {
        target: EvmAsset {
            chain_id: 137,
            token: TokenId::Other("0x1111111111111111111111111111111111111111".into()),
        },
        amount: QuoteAmount::Target(100_000),
        target_address: "0x1111111111111111111111111111111111111111".into(),
    }
}

async fn answering(response: &Value) -> (MockServer, Client) {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/swap/bitcoin/evm"))
        .respond_with(ResponseTemplate::new(200).set_body_json(response))
        .expect(1)
        .mount(&server)
        .await;
    let client = Client::builder()
        .base_url(server.uri())
        .mnemonic(MNEMONIC)
        .build()
        .unwrap();
    (server, client)
}

#[tokio::test]
async fn bitcoin_to_evm_creation_stores_a_swap_whose_htlc_our_keys_rebuild() {
    let response = bitcoin_htlc_response("bitcoin_to_evm", 0);
    let (_server, client) = answering(&response).await;
    let swap = client
        .create_swap_request(bitcoin_to_evm(), SwapOptions::default())
        .await
        .unwrap();
    assert!(client.get_stored_swap(&swap.id).unwrap().is_some());
    assert_eq!(
        client
            .bitcoin_htlc(&swap.id)
            .unwrap()
            .address()
            .unwrap()
            .to_string(),
        response["btc_htlc_address"].as_str().unwrap()
    );
}

#[tokio::test]
async fn bitcoin_to_evm_creation_refuses_an_htlc_address_our_keys_do_not_rebuild() {
    let mut response = bitcoin_htlc_response("bitcoin_to_evm", 0);
    response["btc_htlc_address"] =
        bitcoin_htlc_response("bitcoin_to_evm", 1)["btc_htlc_address"].clone();
    let (_server, client) = answering(&response).await;
    let refused = client
        .create_swap_request(bitcoin_to_evm(), SwapOptions::default())
        .await
        .unwrap_err();
    assert!(
        matches!(&refused, Error::InvalidSwap(message) if message.contains("address mismatch")),
        "{refused:?}"
    );
}
