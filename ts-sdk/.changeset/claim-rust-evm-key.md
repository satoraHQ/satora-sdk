---
"@satora/swap": patch
---

Swaps created by the Rust SDK and restored from the same seed can be claimed,
including by auto-claim, and their EVM deposits can be exported, refunded and
recovered. A swap whose claim address no key of the wallet controls fails with
`ClaimAddressNotControlledError` and is handed to `onActionRequired` once
instead of being retried.
