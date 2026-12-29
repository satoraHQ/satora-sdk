---
"@satora/swap": patch
---

Chain-verified tracking starts faster with several open swaps: up to 8 swaps are
registered at a time instead of one after another. Stopping the tracker while it
is still starting no longer leaves listeners, a timer or watched swaps behind.
