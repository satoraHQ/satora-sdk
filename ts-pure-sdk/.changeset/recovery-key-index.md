---
"@lendasat/lendaswap-sdk-pure": patch
---

Seed recovery checks the server's cursor with the Rust SDK's bounds and
advances the key index before storing recovered swaps, never lowering it, so a
failure while storing cannot leave the index behind swaps already recovered and
let a new swap reuse their keys. Without wallet storage, `getKeyIndex` returns
the index held in memory instead of 0.
