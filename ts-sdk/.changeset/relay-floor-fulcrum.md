---
"@satora/swap": patch
---

Payment funding checks and payment claims now accept Bitcoin relay floors below 1 sat/vB instead of rounding them up to 1. The relay floor is the higher of the configured Electrum server's (Satora's Fulcrum on mainnet) and the explorers' `/v1/fees/precise` minimum, so it still rises when full mempools purge; a zero answer counts as unknown. An automatic payment claim whose surplus cannot reach the target rate now pays the most the surplus allows, as long as that meets the relay floor, instead of refusing. A caller's explicit rate is never lowered.
