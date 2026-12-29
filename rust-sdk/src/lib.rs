//! Lendaswap Client SDK.
//!
//! Hand-written, FFI-friendly Rust client for the Lendaswap HTTP API. The
//! request and response types defined here are validated against the upstream
//! `openapi.json` in the integration tests.

#![doc = include_str!("../README.md")]

#[cfg(all(feature = "bitcoin", not(target_family = "wasm")))]
pub mod actions;
#[cfg(all(feature = "bitcoin", not(target_family = "wasm")))]
pub mod bitcoin;
#[cfg(feature = "gasless")]
pub mod bridge;
pub mod client;
pub mod control;
pub mod error;
pub mod logging;
#[cfg(all(feature = "bitcoin", not(target_family = "wasm")))]
pub mod observation;
pub mod request;
pub mod signer;
pub mod storage;
#[cfg(feature = "websocket")]
#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
pub mod subscription;
#[cfg(all(feature = "bitcoin", not(target_family = "wasm")))]
pub mod tracker;
pub mod types;

// Account-abstraction: gasless EVM funding via ERC-4337 + EIP-7702.
// Feature-gated so the base SDK doesn't pull in alloy.
#[cfg(feature = "gasless")]
pub mod aa;

// Arkade VHTLC claim + balance + settle flow (offchain spend). Owns
// the boilerplate `ark-client` requires (wallet, blockchain,
// persistence impls) so consumers don't have to re-implement them.
#[cfg(all(feature = "arkade", not(target_family = "wasm")))]
pub mod arkade;

// Internal-only: wire-format structs that public types route through via
// `#[serde(into = …)] / from = …`. Crate-private so downstream callers can
// never accidentally depend on them.
mod runtime;
mod wire;

// Idempotent rustls CryptoProvider install — fired from every public
// `Client` entry so the first TLS handshake (Arkade gRPC, esplora,
// alloy node RPC) doesn't panic on rustls 0.23's missing-provider
// guard.
#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
mod crypto_init;
#[cfg(all(feature = "arkade", not(target_family = "wasm")))]
mod strict_vhtlc;

pub use client::Client;
pub use client::ClientBuilder;
pub use client::Swap;
pub use client::SwapFunding;
pub use error::Error;
pub use error::Result;
pub use logging::LogLevel;
pub use logging::LogRecord;
pub use logging::Logger;
pub use request::Endpoint;
pub use request::PayloadKind;
pub use signer::Signer;
#[cfg(all(
    feature = "sqlite",
    not(all(target_arch = "wasm32", target_os = "unknown"))
))]
pub use storage::AsyncSqliteSwapStorage;
pub use storage::AsyncSwapStorage;
pub use storage::AsyncSwapStorageHandle;
pub use storage::EvmKeySource;
pub use storage::EvmRecoveredLock;
pub use storage::EvmRehashRecord;
pub use storage::InMemorySwapStorage;
pub use storage::InMemoryWalletStorage;
#[cfg(all(
    feature = "sqlite",
    not(all(target_arch = "wasm32", target_os = "unknown"))
))]
pub use storage::SqliteSwapStorage;
#[cfg(all(
    feature = "sqlite",
    not(all(target_arch = "wasm32", target_os = "unknown"))
))]
pub use storage::SqliteWalletStorage;
pub use storage::StorageFuture;
pub use storage::StoredSwap;
pub use storage::SwapMetadata;
pub use storage::SwapStorage;
pub use storage::WalletStorage;

#[cfg(feature = "gasless")]
pub mod evm;
