---
"@satora/swap": patch
---

Swap tracking on Ethereum, Polygon and Arbitrum reads `eth_getLogs` in ranges of at most 10,000 blocks, instead of one query from the swap's start block to the latest block. An RPC that caps the range, such as Alchemy on pay-as-you-go plans, no longer rejects the scan.
