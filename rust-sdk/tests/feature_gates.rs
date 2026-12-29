//! A build without a rail refuses that rail's routes before any request, with an
//! error naming the feature to enable.
#![cfg(not(all(feature = "bitcoin", feature = "arkade")))]
use lendaswap_sdk::Client;
use lendaswap_sdk::Error;
use lendaswap_sdk::Swap;
use lendaswap_sdk::types::Address;
use lendaswap_sdk::types::EvmAsset;
use lendaswap_sdk::types::KnownChain;
use lendaswap_sdk::types::LightningDestination;
use lendaswap_sdk::types::QuoteAmount;
use lendaswap_sdk::types::SwapCreation;
use lendaswap_sdk::types::SwapOptions;
use lendaswap_sdk::types::TokenId;
use wiremock::MockServer;

const MNEMONIC: &str =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const ARKADE_ADDRESS: &str = "tark1qqellv77udfmr20tun8dvju5vgudpf9vxe8jwhthrkn26fz96pawqfdy8nk05rsmrf8h94j26905e7n6sng8y059z8ykn2j5xcuw4xt846qj6x";
const EVM_ADDRESS: &str = "0x000000000000000000000000000000000000dEaD";

fn usdt0() -> EvmAsset {
    EvmAsset {
        chain_id: 42161,
        token: TokenId::Usdt0Arbitrum,
    }
}

fn missing(feature: &str) -> bool {
    match feature {
        "bitcoin" => !cfg!(feature = "bitcoin"),
        "arkade" => !cfg!(feature = "arkade"),
        other => panic!("not a rail: {other}"),
    }
}

/// The refusal text, after checking that nothing reached the server.
async fn refusal(server: &MockServer, result: lendaswap_sdk::Result<Swap>) -> String {
    assert!(server.received_requests().await.unwrap().is_empty());
    match result {
        Err(Error::InvalidSwap(message)) => message,
        other => panic!("expected a refusal, got {other:?}"),
    }
}

fn client(server: &MockServer) -> Client {
    Client::builder()
        .base_url(server.uri())
        .mnemonic(MNEMONIC)
        .build()
        .unwrap()
}

#[tokio::test]
async fn every_route_on_a_missing_rail_names_its_feature() {
    let routes = [
        (
            "bitcoin",
            SwapCreation::EvmToBitcoin {
                source: usdt0(),
                amount: QuoteAmount::Source(100_000_000),
                target_address: None,
            },
        ),
        (
            "bitcoin",
            SwapCreation::BitcoinToEvm {
                target: usdt0(),
                amount: QuoteAmount::Source(100_000),
                target_address: EVM_ADDRESS.into(),
            },
        ),
        (
            "arkade",
            SwapCreation::BitcoinToArkade {
                sats_receive: 100_000,
                target_address: ARKADE_ADDRESS.into(),
            },
        ),
        (
            "arkade",
            SwapCreation::LightningToArkade {
                amount: QuoteAmount::Target(100_000),
                target_address: ARKADE_ADDRESS.into(),
            },
        ),
        (
            "arkade",
            SwapCreation::ArkadeToLightning {
                destination: LightningDestination::Address {
                    address: "merchant@example.com".into(),
                    sats: 100_000,
                },
            },
        ),
        (
            "arkade",
            SwapCreation::ArkadeToEvm {
                target: usdt0(),
                amount: QuoteAmount::Source(100_000),
                target_address: EVM_ADDRESS.into(),
            },
        ),
        (
            "arkade",
            SwapCreation::EvmToArkade {
                source: usdt0(),
                amount: QuoteAmount::Source(100_000_000),
                target_address: ARKADE_ADDRESS.into(),
            },
        ),
    ];
    for (feature, request) in routes.into_iter().filter(|(feature, _)| missing(feature)) {
        let server = MockServer::start().await;
        let result = client(&server)
            .create_swap_request(request, SwapOptions::default())
            .await;
        assert_eq!(
            refusal(&server, result).await,
            format!("this swap route needs the `{feature}` feature")
        );
    }
}

/// USDC on Ethereum is paid out over CCTP, and `create_swap` quotes such a route
/// before it builds the request.
#[tokio::test]
async fn create_swap_refuses_a_missing_rail_before_the_cctp_quote() {
    for (chain, feature) in [
        (KnownChain::Bitcoin, "bitcoin"),
        (KnownChain::Arkade, "arkade"),
    ] {
        if !missing(feature) {
            continue;
        }
        let server = MockServer::start().await;
        let result = client(&server)
            .create_swap(
                chain,
                TokenId::Btc,
                TokenId::UsdcEthereum,
                QuoteAmount::Source(100_000),
                Some(Address::Evm(EVM_ADDRESS.into())),
                None,
            )
            .await;
        assert_eq!(
            refusal(&server, result).await,
            format!("this swap route needs the `{feature}` feature")
        );
    }
}

#[cfg(not(feature = "arkade"))]
#[tokio::test]
async fn create_swap_without_a_destination_needs_the_arkade_wallet() {
    let server = MockServer::start().await;
    let result = client(&server)
        .create_swap(
            KnownChain::Lightning,
            TokenId::Btc,
            TokenId::Btc,
            QuoteAmount::Target(100_000),
            None,
            None,
        )
        .await;
    assert_eq!(
        refusal(&server, result).await,
        "receive_to=None needs the internal Arkade wallet, which this build does not have; pass a destination"
    );
}
