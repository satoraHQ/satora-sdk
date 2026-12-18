---
"@satora/swap": minor
---

Refund files for on-chain Bitcoin-funded swaps (`bitcoin_to_lightning`, `bitcoin_to_evm`, `btc_to_arkade`). `exportSwapRefundFile(swapId)` returns versioned JSON (`satora-swap-refund` v1) with that swap's own refund key, its HTLC terms, network and API URL, never the wallet mnemonic. `importSwapRefundFile(data)` checks that the keys rebuild the HTLC address and stores the swap, so `refundSwap` can refund it from any client after the timelock; a swap already stored under another key is never overwritten. `parseSwapRefundFile` checks a file without storing it, and `swapRefundTerms` returns what `buildOnchainRefundTransaction` needs, so a refund can be built from a file without a `Client` or the swap API.
