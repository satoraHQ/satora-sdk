---
"@lendasat/lendaswap-sdk-pure": patch
---

Swaps created by the Rust SDK, whose EVM keys sit at
`m/83696968'/121923'/{index}'/60'`, are recognised after a seed restore:
`getSwapDepositorKey` exports their deposit key, and refunds and gasless
recovery accept it.

Claiming a Bitcoin, Arkade, Lightning or Spark to EVM swap signs with the SDK
key that owns the swap's recorded claim address, including the Rust SDK's
per-swap key. When no key of the wallet controls the claim address, the claim
throws the new exported `ClaimAddressNotControlledError` before any request is
made, instead of sending a claim signed by the wallet-level key.
