# Satora.Sdk (.NET)

C# / .NET bindings for the Satora SDK. Thin wrapper over a Rust
core (`../rust-sdk`) via [UniFFI](https://github.com/mozilla/uniffi-rs).

## Architecture

```
+----------------------------+
|  Satora.Sdk (C#)           |   ← idiomatic C# facade
|  Client / Version / ...    |
+----------------------------+
              │ (Task.Run wrap)
              ▼
+----------------------------+
|  Generated/                |   ← uniffi-bindgen-cs output
|  satora_sdk_ffi.cs         |     (regenerated from the cdylib)
+----------------------------+
              │ P/Invoke
              ▼
+----------------------------+
|  native/  (Rust cdylib)    |   ← UniFFI exports
|  libsatora_sdk_ffi.*       |
+----------------------------+
              │ Rust path dep
              ▼
+----------------------------+
|  ../rust-sdk               |   ← pure Rust SDK
+----------------------------+
```

## Swap storage

Swap records stay in memory for the client's lifetime, or in `swaps.sqlite`
under the `dataDirectory` given to the client. The wrapper uses the Rust SDK's
synchronous SQLite storage; the Rust `AsyncSwapStorage` API is not exposed to
.NET.

## Supported swap pairs

`Client::CreateSwapAsync` routes **EVM-stablecoin → BTC on Arkade**,
Lightning → BTC on Arkade and **on-chain Bitcoin → BTC on Arkade**; the
dispatcher in `client.rs` rejects anything else with
`Error::InvalidSwap`. EVM sources: USDC / USDT / USDT0 / WBTC on
Polygon, Arbitrum, or Ethereum (whichever pairs are wired in `TokenId`,
canonical list in `client-sdk/rust-sdk/src/types/token.rs`). Bitcoin →
Arkade also has `CreateBitcoinToArkadeSwapAsync`, and
`RefundBitcoinAsync` returns the on-chain deposit of one that did not
complete. Lightning → Arkade has `CreateLightningToArkadeSwapAsync`,
with an overload for an exact source or target amount and an invoice
description; Arkade → Lightning has `CreateArkadeToLightningSwapAsync`
(including send-max destinations) and `GetLightningSendQuoteAsync`, and
`FundArkadeSwapAsync` pays its VHTLC from the SDK's Arkade wallet.
`SettleAsync` claims or refunds any swap's Arkade VHTLC, recoverable
outputs included, `AmountsForSwapAsync` shows what the VHTLC holds, and
`IsArkadeClaimPossibleAsync` says whether a claim can still complete.
`OffboardArkadeAsync` sends the wallet's spendable sats (not its
recoverable ones, which `SettleArkadeAsync` renews first) to an on-chain
address, priced first by `GetArkadeOffboardQuoteAsync`, and keeps at
least dust (330 sats today) as Arkade change, without which arkd would
fail any batch the exit shares with others. `GetBulkStatusAsync` and
`RecoverAllSwapsAsync` cover status polling and restoring swaps from the
seed. EVM → Arkade has `CreateEvmToArkadeSwapAsync` for Polygon and
Arbitrum tokens, funded through the server relay by
`FundSwapViaRelayAsync` and resolved by `ReconcileRelayFundingAsync`;
`GetDepositorBalanceAsync`, `SweepEvmDepositAsync` and
`RefundEvmHtlcAsync` return deposits from a swap's deposit address and
refund a funded swap that failed. `SetConversionShortfallLimit` and
`SetEvmReaderAsync` let a claim accept a VHTLC funded below the target
by what the swap's EVM lock fell short of its quote, read from the
chain. The full matrix lives in the nuget README
(`Satora.Sdk/README.md`); update both in lockstep when you add a
direction.

## Prerequisites

- **Rust** — the repo's pinned toolchain (Rust 1.94, see `rust-toolchain.toml`)
- **.NET SDK 8.0+** — `dotnet` on PATH
- **`uniffi-bindgen-cs`** — installed once via `just install-bindgen`

## Quick start

```bash
just install-bindgen      # one-time, pins uniffi-bindgen-cs v0.10.0+v0.29.4
just build                # builds the cdylib + generates C# + dotnet build
just test                 # runs the native crate's tests and the xUnit tests (live tests skipped unless env set)
just test-live            # hits http://localhost:3333 by default
```

## Adding a method to the FFI surface

1. Write the function in `native/src/lib.rs` with `#[uniffi::export]`.
   Use `runtime().block_on(...)` to drive async `lendaswap-sdk` methods
   from a synchronous extern boundary.
2. `just build-native && just generate-bindings` — regenerates
   `Satora.Sdk/Generated/satora_sdk_ffi.cs`.
3. Add an idiomatic facade in `Satora.Sdk/` that wraps the generated
   binding in a `Task.Run(...)` so callers see a `Task<T>` API.
4. Add an xUnit test under `Satora.Sdk.Tests/`.

## Version pinning

`uniffi` (the Rust crate) and `uniffi-bindgen-cs` (the external code
generator) **must agree on version**. Release tags on
`uniffi-bindgen-cs` are formatted `<bindgen>+<uniffi>`; the `Justfile`
pins to `v0.10.0+v0.29.4`. When bumping `uniffi` in `native/Cargo.toml`,
bump `bindgen_tag` in the Justfile in lockstep.

## NuGet packaging

`just pack` builds a `.nupkg` against the currently-compiled native lib
(host RID only). For real publishing, CI cross-compiles
`libsatora_sdk_ffi.*` for every supported RID (`osx-arm64`,
`osx-x64`, `linux-x64`, `linux-arm64`, `win-x64`) and drops them under
`native/target/<rid>/release/` before `pack` runs. The `.csproj` packs
them under `runtimes/<rid>/native/` so the .NET host's RID-specific
asset resolution finds them at load time.

## Live integration tests

`Satora.Sdk.Tests/ClientTests.LiveVersionReturnsNonEmptyFields` hits
`LENDASWAP_API_URL` (defaults to skipped). Run `just test-live` to point
at a local server, or pass the env var explicitly:

```bash
LENDASWAP_API_URL=https://api.satora.io dotnet test
```
