---
"@satora/swap": patch
"@satora/escrow": patch
"@satora/escrow-client": patch
---

Upgrade `@arkade-os/sdk` to 0.5.24. `@arkade-os/sdk` 0.5.22 removed `VHTLC` and its contract handlers, so a fresh install of `@satora/swap` that resolved `^0.5.5` to 0.5.24 failed on import with "does not provide an export named 'VHTLCContractHandler'". The swap SDK now builds and serializes its Arkade VHTLC itself, in the same format as before, and no longer imports VHTLC from `@arkade-os/sdk`. `@satora/escrow-client` now needs `@arkade-os/sdk` 0.5.24 or later as its peer.
