---
"@satora/swap": patch
---

Fix importing `@satora/swap` on a fresh install. `@arkade-os/sdk` 0.5.22 removed the `VHTLCContractHandler` export in a patch release, so `^0.5.5` resolved to a version the package cannot load (`does not provide an export named 'VHTLCContractHandler'`). The range is now `>=0.5.5 <0.5.22`.
