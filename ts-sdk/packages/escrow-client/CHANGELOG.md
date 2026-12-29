# @satora/escrow-client

## 15.0.9

### Patch Changes

- Updated dependencies [e3cc891]
  - @satora/swap@1.15.2

## 15.0.8

### Patch Changes

- Updated dependencies [fb82bea]
  - @satora/swap@1.15.1

## 15.0.7

### Patch Changes

- a828a67: Upgrade `@arkade-os/sdk` to 0.5.24. `@arkade-os/sdk` 0.5.22 removed `VHTLC` and its contract handlers, so a fresh install of `@satora/swap` that resolved `^0.5.5` to 0.5.24 failed on import with "does not provide an export named 'VHTLCContractHandler'". The swap SDK now builds and serializes its Arkade VHTLC itself, in the same format as before, and no longer imports VHTLC from `@arkade-os/sdk`. `@satora/escrow-client` now needs `@arkade-os/sdk` 0.5.24 or later as its peer.
- Updated dependencies [a375c44]
- Updated dependencies [ca9d374]
- Updated dependencies [a828a67]
- Updated dependencies [86b867a]
- Updated dependencies [4528859]
- Updated dependencies [6dc6268]
  - @satora/swap@1.15.0
  - @satora/escrow@0.1.4

## 15.0.6

### Patch Changes

- Updated dependencies [6cc8e5b]
  - @satora/swap@1.14.1

## 15.0.5

### Patch Changes

- Updated dependencies [00c2dfd]
- Updated dependencies [5a8ad33]
  - @satora/swap@1.14.0

## 15.0.4

### Patch Changes

- Updated dependencies [5adc73b]
- Updated dependencies [fbcc863]
- Updated dependencies [30c242d]
- Updated dependencies [e041883]
- Updated dependencies [c200134]
- Updated dependencies [1f7c7a2]
- Updated dependencies [c200134]
  - @satora/swap@1.13.0

## 15.0.3

### Patch Changes

- Updated dependencies [b03d120]
- Updated dependencies [d7f221d]
- Updated dependencies [4e3099d]
  - @satora/swap@1.12.0

## 15.0.2

### Patch Changes

- Updated dependencies [5dd4115]
- Updated dependencies [6d35241]
  - @satora/swap@1.11.1

## 15.0.1

### Patch Changes

- c2c5f37: `withdrawToLightning` accepts an optional `sourceAmountSats` for a BOLT11 invoice: a fixed lock that locks exactly that amount from the payout (quote with `quoteLightningWithdrawal(sourceSats)`, invoice `recipientSats`, then withdraw with `sourceAmountSats: sourceSats`). `toLightningDestination` gains a matching third argument. Passing `sourceAmountSats` with an LNURL / Lightning address throws.
- Updated dependencies [18e7df2]
- Updated dependencies [55e9016]
- Updated dependencies [fca22ab]
- Updated dependencies [449c493]
- Updated dependencies [6a0d0c2]
- Updated dependencies [98fd942]
  - @satora/swap@1.11.0

## 15.0.0

### Major Changes

- fb88287: Re-enable Lightning withdrawals on the rebuilt Arkade→Lightning swaps.

  - `withdrawToLightning` / `withdraw` (Lightning destinations) create an
    Arkade→Lightning swap and fund its VHTLC from the payout wallet again,
    instead of throwing.
  - `quoteLightningWithdrawal(sourceAmountSats, destination?)` quotes via
    `getQuote` (Arkade → Lightning); pass the destination to price the real
    Lightning send fee.
  - Breaking: `SwapClient` now also picks `createArkadeToLightningSwap` and
    `getQuote` (the swap `Client` already has both), and
    `LightningWithdrawalUnavailableError` is removed.

### Patch Changes

- Updated dependencies [7839262]
  - @satora/swap@1.10.2

## 14.0.1

### Patch Changes

- Updated dependencies [3458cbf]
  - @satora/swap@1.10.1
  - @satora/escrow@0.1.3

## 14.0.0

### Patch Changes

- 42cc809: Use the current `@arkade-os/sdk` names (`OperatorProvider`, `RestOperatorProvider`, `Proof`, `SignedProof`, `OperatorInfo`) instead of their deprecated aliases. Type-only; no behaviour change.
- e926b23: Bump `@arkade-os/sdk` to 0.5.5.
- Updated dependencies [9d125fb]
- Updated dependencies [800aa2f]
- Updated dependencies [42cc809]
- Updated dependencies [e926b23]
- Updated dependencies [6ec950a]
- Updated dependencies [c4af4d0]
- Updated dependencies [dc9cca9]
- Updated dependencies [0e154f7]
- Updated dependencies [3fa9a4c]
- Updated dependencies [5178b4f]
- Updated dependencies [44a5ced]
  - @satora/swap@1.10.0
  - @satora/escrow@0.1.2

## 13.0.0

### Patch Changes

- bc12fe9: The published package.json now records the `satoraHQ/swap` repository and directory. No code change.
- Updated dependencies [00e5463]
- Updated dependencies [bc12fe9]
  - @satora/swap@1.9.0
  - @satora/escrow@0.1.1

## 12.0.1

### Patch Changes

- Updated dependencies [27edee2]
- Updated dependencies [835913f]
- Updated dependencies [71f5946]
- Updated dependencies [a8b09c7]
  - @satora/swap@1.8.1

## 12.0.0

### Major Changes

- f61deb6: Bump `@arkade-os/sdk` to `^0.5.1` (pulls in the Arkade claim fix from `@lendasat/lendaswap-sdk-pure`). The `@arkade-os/sdk` peer range moves from `^0.4.66` to `^0.5.1`, which is breaking for consumers still on 0.4.

  `@satora/escrow` / `@satora/escrow-client`: `escrowArkConfigFromInfo` now takes the 0.5 `ArkadeInfo`, `dispose()` returns a `Promise<void>`, and wallet roles resolve from `PathContext.walletDescriptor` (bare x-only hex or `tr(<key>)`).

### Patch Changes

- Updated dependencies [f61deb6]
- Updated dependencies [e869e8a]
- Updated dependencies [34c7de3]
- Updated dependencies [34c7de3]
- Updated dependencies [34c7de3]
- Updated dependencies [34c7de3]
- Updated dependencies [34c7de3]
- Updated dependencies [7dcbf9a]
- Updated dependencies [8fc379b]
- Updated dependencies [34c7de3]
- Updated dependencies [cf2c740]
  - @satora/swap@1.8.0
  - @satora/escrow@0.1.0

## 11.0.2

### Patch Changes

- Updated dependencies [5a982d2]
  - @satora/swap@1.7.2

## 11.0.1

### Patch Changes

- Updated dependencies [4fbf4f9]
- Updated dependencies [4e23daf]
  - @satora/swap@1.7.1

## 11.0.0

### Patch Changes

- Updated dependencies [bda65c0]
- Updated dependencies [837b6ea]
- Updated dependencies [2e4486b]
- Updated dependencies [180bb1f]
- Updated dependencies [535b1c8]
- Updated dependencies [20d07cd]
- Updated dependencies [48e9524]
- Updated dependencies [8617e57]
- Updated dependencies [c718a43]
  - @satora/swap@1.7.0

## 10.0.1

### Patch Changes

- Updated dependencies [d83926d]
  - @satora/swap@1.6.1

## 10.0.0

### Patch Changes

- Updated dependencies [28e51fb]
- Updated dependencies [fad103c]
- Updated dependencies [033243b]
- Updated dependencies [208a6a9]
- Updated dependencies [101ebea]
- Updated dependencies [f79264e]
- Updated dependencies [c8b3c05]
- Updated dependencies [bf5ea77]
- Updated dependencies [630b4e9]
  - @satora/swap@1.6.0

## 9.0.0

### Patch Changes

- Updated dependencies [1519eac]
- Updated dependencies [4a99ca0]
- Updated dependencies [d299719]
- Updated dependencies [d84290b]
  - @satora/swap@1.5.0

## 8.0.0

### Patch Changes

- Updated dependencies [6721be5]
- Updated dependencies [6c428fc]
- Updated dependencies [151af66]
  - @satora/swap@1.4.0

## 7.0.3

### Patch Changes

- Updated dependencies [f401036]
- Updated dependencies [b8e0b74]
  - @satora/swap@1.3.3

## 7.0.2

### Patch Changes

- 0f7f94f: Target backend 0.3.10 in the x-satora-server-version header and align the
  Arkade SDK dependency on 0.4.66.
- Updated dependencies [0f7f94f]
- Updated dependencies [6817e60]
  - @satora/swap@1.3.2
  - @satora/escrow@0.0.6

## 7.0.1

### Patch Changes

- Updated dependencies [e198470]
- Updated dependencies [7771b28]
- Updated dependencies [1997ca0]
  - @satora/swap@1.3.1

## 7.0.0

### Patch Changes

- Updated dependencies [bc8011c]
- Updated dependencies [8ef73bb]
  - @satora/swap@1.3.0

## 6.0.1

### Patch Changes

- Updated dependencies [36fab34]
- Updated dependencies [493a61a]
  - @satora/swap@1.2.1

## 6.0.0

### Patch Changes

- Updated dependencies [7678afc]
  - @satora/swap@1.2.0

## 5.0.0

### Patch Changes

- Updated dependencies [d50ee09]
- Updated dependencies [f96e1f3]
- Updated dependencies [9f3bb60]
- Updated dependencies [e389209]
  - @satora/swap@1.1.0

## 4.0.0

### Major Changes

- 6866996: Lightning v2 (Spark provider), clean wire break.

  - `@satora/swap`: Lightning→Arkade tracking now reads the generic
    `target_amount` field; wrappers for the removed Arkade→Lightning and
    Lightning↔EVM directions are gone until those flows are rebuilt on the
    new provider.
  - `@satora/escrow-client`: `fundFromLightning` uses `targetAmountSats`;
    `withdrawToLightning` / `quoteLightningWithdrawal` keep their signatures
    but throw `LightningWithdrawalUnavailableError` while Arkade→Lightning
    swaps are rebuilt.

### Patch Changes

- Updated dependencies [64e8902]
- Updated dependencies [8dbb24f]
- Updated dependencies [b77fbf9]
- Updated dependencies [1068ea3]
- Updated dependencies [473eac2]
- Updated dependencies [6866996]
- Updated dependencies [e305ec8]
  - @satora/swap@1.0.0

## 3.0.2

### Patch Changes

- Updated dependencies [9153ac2]
  - @satora/swap@0.3.2

## 3.0.1

### Patch Changes

- Updated dependencies [75f4743]
  - @satora/swap@0.3.1

## 3.0.0

### Patch Changes

- Updated dependencies [573eec6]
- Updated dependencies [31484e1]
- Updated dependencies [1c027f8]
  - @satora/swap@0.3.0

## 2.0.0

### Patch Changes

- Updated dependencies [e2271fe]
- Updated dependencies [9d35eee]
  - @satora/swap@0.2.0

## 1.0.0

### Patch Changes

- Updated dependencies [1db87ef]
- Updated dependencies [80b3047]
  - @satora/swap@0.1.0

## 0.0.5

### Patch Changes

- Updated dependencies [9f4d595]
- Updated dependencies [bbba274]
  - @satora/escrow@0.0.5
  - @satora/swap@0.0.5

## 0.0.5-rc.0

### Patch Changes

- Updated dependencies [9f4d595]
- Updated dependencies [bbba274]
  - @satora/escrow@0.0.5-rc.0
  - @satora/swap@0.0.5-rc.0
