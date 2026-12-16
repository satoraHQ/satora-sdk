---
"@satora/swap": patch
---

The README and the on-chain to Arkade example wait for swap status with `subscribeToSwaps` instead of polling `getSwap` on a fixed interval. The README describes a polling fallback with backoff, `getBulkStatus` for many swaps, and caching quotes instead of polling them.
