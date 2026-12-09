---
"@lendasat/lendaswap-sdk-pure": patch
---

Claiming a Bitcoin, Arkade, Lightning or Spark to EVM swap signs with the SDK
key that owns the swap's recorded claim address, including the Rust SDK's
per-swap key at `m/83696968'/121923'/{index}'/60'`. When no key of the wallet
controls the claim address, the claim throws the new exported
`ClaimAddressNotControlledError` before any request is made, instead of sending
a claim signed by the wallet-level key.
