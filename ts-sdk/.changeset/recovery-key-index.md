---
"@satora/swap": patch
---

Seed recovery advances the key index before storing recovered swaps, so new
swaps cannot reuse the keys of swaps that were just recovered.
