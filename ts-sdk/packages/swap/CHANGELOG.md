# @satora/swap

## 1.15.2

### Patch Changes

- e3cc891: Maintenance release: refresh bundled defaults.

## 1.15.1

### Patch Changes

- fb82bea: Seed recovery advances the key index before storing recovered swaps, so new
  swaps cannot reuse the keys of swaps that were just recovered.

## 1.15.0

### Minor Changes

- 6dc6268: Refund files for on-chain Bitcoin-funded swaps (`bitcoin_to_lightning`, `bitcoin_to_evm`, `btc_to_arkade`). `exportSwapRefundFile(swapId)` returns versioned JSON (`satora-swap-refund` v1) with that swap's own refund key, its HTLC terms, network and API URL, never the wallet mnemonic. `importSwapRefundFile(data)` checks that the keys rebuild the HTLC address and stores the swap, so `refundSwap` can refund it from any client after the timelock; a swap already stored under another key is never overwritten. `parseSwapRefundFile` checks a file without storing it, and `swapRefundTerms` returns what `buildOnchainRefundTransaction` needs, so a refund can be built from a file without a `Client` or the swap API.

### Patch Changes

- a375c44: Sync API types with backend 0.3.34.
- ca9d374: Swaps created by the Rust SDK and restored from the same seed can be claimed,
  including by auto-claim, and their EVM deposits can be exported, refunded and
  recovered. A swap whose claim address no key of the wallet controls fails with
  `ClaimAddressNotControlledError` and is handed to `onActionRequired` once
  instead of being retried.
- a828a67: Upgrade `@arkade-os/sdk` to 0.5.24. `@arkade-os/sdk` 0.5.22 removed `VHTLC` and its contract handlers, so a fresh install of `@satora/swap` that resolved `^0.5.5` to 0.5.24 failed on import with "does not provide an export named 'VHTLCContractHandler'". The swap SDK now builds and serializes its Arkade VHTLC itself, in the same format as before, and no longer imports VHTLC from `@arkade-os/sdk`. `@satora/escrow-client` now needs `@arkade-os/sdk` 0.5.24 or later as its peer.
- 86b867a: Payment funding checks and payment claims now accept Bitcoin relay floors below 1 sat/vB instead of rounding them up to 1. The relay floor is the higher of the configured Electrum server's (Satora's Fulcrum on mainnet) and the explorers' `/v1/fees/precise` minimum, so it still rises when full mempools purge; a zero answer counts as unknown. An automatic payment claim whose surplus cannot reach the target rate now pays the most the surplus allows, as long as that meets the relay floor, instead of refusing. A caller's explicit rate is never lowered.
- 4528859: The README and the on-chain to Arkade example wait for swap status with `subscribeToSwaps` instead of polling `getSwap` on a fixed interval. The README describes a polling fallback with backoff, `getBulkStatus` for many swaps, and caching quotes instead of polling them.

## 1.14.1

### Patch Changes

- 6cc8e5b: Target backend 0.3.33 in the x-satora-server-version header.

## 1.14.0

### Minor Changes

- 5a8ad33: Retry an expired gasless EVM-to-Bitcoin swap from its deposit. `createSwap` takes `fundFromSwapId`: the new swap is funded from the deposit account of an earlier swap of this client that the server expired before anything was locked, so a deposit that arrived too late counts towards the new swap. The earlier swap must be gasless, on the same chain and token, funded from an SDK-derived account, and have no funding attempt on record. Each expired swap can be retried once: it records the retry as `supersededBy`. Seed-only recovery links a retry back to the account it reuses. Sponsored gasless funding now refuses a swap that is not pending.

### Patch Changes

- 00c2dfd: Target backend 0.3.32 in the x-satora-server-version header.

## 1.13.0

### Minor Changes

- fbcc863: Add multi-recipient Bitcoin claim primitives and persist recipient commitments in swap storage. Claims preserve recipient order and committed minimums, distribute surplus in proportion to the commitments, and signal replaceability. The committed fee is a minimum: claims raise it out of surplus to meet the fee rate, so a retry at a higher rate bumps the fee, and refuse before broadcast if the surplus or the 100,000-sat fee cap cannot cover it. Recipients never drop below their committed amounts. Existing single-address claims remain unchanged.
- c200134: Create EVM-to-Bitcoin payments to several recipients. `createSwap` takes a `bitcoinPayout` payment request with nominal amounts, the claim fee and an optional payout tolerance of up to 1%. The SDK commits each recipient to its floor (nominal less the tolerance, never below dust) and asks the server for a fee-inclusive minimum payout; the server reserves DEX headroom before funding. Claims split any surplus in proportion to the commitments, so a payment funded at its nominal total pays roughly the nominal amounts. Payment claims also refuse to reveal the preimage too close to the refund expiry, use the explorer's relay minimum as a floor for the fee rate, and record a submitted claim. Payment commitments, display metadata and depositor key references persist in SQLite, and depositor keys resolve consistently for funding, refunds and continuations.
- 1f7c7a2: Add `allocateBitcoinPayout(payout, funded, fee?)`, which returns the recipient amounts a claim of the funded amount pays, using the same proportional surplus split as the claim. Export `validateBitcoinPayout` and `bitcoinNetworkOf`, so integrations can apply the claim's payout rules before storing a payout. Persist `payRequestedAmounts`, optional Pay display metadata holding the nominal amounts asked for.
- c200134: Use per-swap deposit addresses for new gasless EVM swaps. Select matching keys for Permit2 funding, refunds, CCTP settlement and recovery while retaining legacy shared-address support. Read the deposit address from the swap response or getSwapDepositorKey(swapId); getEvmAddress and getEvmDepositorKey refer only to the legacy wallet-level account. Refund continuations explicitly reuse their existing funded account.

### Patch Changes

- 5adc73b: Target backend 0.3.31 in the x-satora-server-version header.
- 30c242d: Count a Bitcoin HTLC funding split over two transactions, as the server does: the Bitcoin readers sum the two largest outputs paying the HTLC address instead of only the largest transaction, so a client that tops up a short payment is tracked as funded, not invalid, and claims once the server has funded.
- e041883: Backend behaviour for fixed-lock Lightning sends (`lightningInvoice` with `sourceAmountSats`), no API shape change:

  - When the lock falls a few sats short of what the invoice costs (the actual Lightning fee for that invoice came in above the `/quote` estimate), the backend may now accept the swap instead of returning a 400, depending on the route's configuration. The created swap then has a lower `fee_sats` (and, at most by the allowed loss, a lower `network_fee_sats`); `source_amount` still equals the requested lock and the invoice is paid in full.
  - When it is still refused, the 400 now reads `... request a smaller invoice (at most N sats)` instead of `(about N sats)`. An invoice of at most N sats fits the same lock unless the provider's fee quote rises in between, so one retry is enough.
  - A fixed lock smaller than the invoice amount itself is always refused.

## 1.12.0

### Minor Changes

- d7f221d: Support native Spark BTC to EVM swaps, including creation, validated HTLC funding terms, persisted recovery, tracking, and EVM claims.
- 4e3099d: Add promo codes: `promoCode` on quotes and `createSwap`; quotes priced with a code carry it as `promo`.

### Patch Changes

- b03d120: Target backend 0.3.30 in the x-satora-server-version header.

## 1.11.1

### Patch Changes

- 5dd4115: Target backend 0.3.29 in the x-satora-server-version header.
- 6d35241: Fix resuming pending Arkade claims on Taproot checkpoints. Claim retries verify the requested recipient before finalizing and report errors from the resume attempt.

## 1.11.0

### Minor Changes

- 98fd942: `fundSwapGasless` funds Arbitrum swaps itself, as one paymaster-sponsored UserOp from the depositor's own Kernel account (EIP-7702): `approve(Permit2)` + `executeAndCreateWithPermit2`, the mechanism the CCTP-inbound settlement and refund continuations already use. The server's legacy relay is no longer involved there, and a sponsorship or configuration failure surfaces as an error instead of falling back to it. The batch only approves Permit2 when the account's allowance requires it and resets a lingering smaller allowance to zero first, so tokens without EIP-2612 — including USDT-style tokens that revert a non-zero → non-zero approve — fund without a prior approval transaction. A funding this client already recorded is answered with its transaction instead of being submitted again. Chains without a sponsorship policy (Ethereum, Polygon) keep the relay, and legacy swaps whose depositor is the per-swap key are funded from that key's account.

  New `gaslessFundingPlan(chainId)` names the funding path (`sponsored` on Arbitrum, `relay` elsewhere) and throws when the sponsored path applies but the client was built without `withAa(...)` — callable before a deposit address is shown, so no deposit is requested that could not be moved afterwards.

  Integrators upgrading existing Arbitrum gasless flows must configure `withAa(...)` and call `gaslessFundingPlan(chainId)` before displaying a deposit address. The usdc2bitcoin, usdt2bitcoin and tbtc2bitcoin apps now withhold deposit instructions while this check is pending or fails; they no longer discover missing AA configuration only after a deposit arrives.

  Arbitrum sponsored funding requires a nonempty `paymasterPolicyId` as well as AA
  configuration. Tests using Alto without a paymaster must explicitly set
  `allowSelfPaidFunding: true` and provide native ETH; the funding plan reports
  `self-paid`, which deposit UIs reject.

### Patch Changes

- 18e7df2: Target backend 0.3.28 in the x-satora-server-version header.
- 55e9016: Track USDC payouts on Polygon and Ethereum that the Satora server delivers itself. For these the server now calls `receiveMessage` on the destination chain instead of Circle's Forwarding Service, so the quote's `bridge_fee` carries only Circle's fast-transfer fee and no forwarding fee. `trackCctpMessage` completes such a transfer on its destination mint (Circle's API reports no forward for it) and returns that transaction as `forwardTxHash`. Before, it kept reporting `FORWARDING` until it timed out.

  The CCTP `bridge_rate` of a quote has a new `self_relayed` flag, and a claimed swap names the destination transaction in `bridge_target_txid` once the server has minted it.

  Claims that fetch their calldata from `/dex-calldata` now name the swap (`swap_id`). The server only delivers a bridged payout itself for a swap it knows bridges to that chain, and only above the minimum payout size it is configured with; anything else keeps Circle's Forwarding Service and its fee.

  A quote composed for a BTC amount prices the forwarding fee on what reaches the bridge once the BTC-side fees are off, the amount the swap is created with. A payout that only clears the server's minimum before those fees now shows Circle's forwarding fee.
- fca22ab: The default referral code set with `withReferralCode` / `withOrgCode` now also applies to the direct `create*Swap` methods (e.g. `createArkadeToLightningSwap`), so quote and create are priced with the same fees. A per-call `referralCode` still wins.
- 449c493: Arkade/Bitcoin → Lightning: allow `sourceAmountSats` together with `lightningInvoice` (and `sourceAmount` with a BOLT11 destination in `createSwap` / `getLightningSendQuote`) for a fixed lock amount. The created swap's `source_amount` is checked to equal the requested lock before it is stored.
- 6a0d0c2: Normalize Permit2 funding signatures with recovery byte 0/1 to 27/28 when account code confirms an EOA, while preserving compact and contract-wallet signatures. Add optional `EvmSigner.getCode` support for safe account classification; preserve original signatures when account code is unavailable. Direct calldata encoder consumers can supply `depositorCode` to enable normalization.

## 1.10.2

### Patch Changes

- 7839262: Target backend 0.3.27 in the x-satora-server-version header.

## 1.10.1

### Patch Changes

- 3458cbf: Escrow signing accepts the PSBTs the ark-escrow gem builds again.
  `signEscrowArkTx`, `signEscrowCheckpoints` (and in `@satora/swap` also
  `signEscrowDelegate` and `getArkTxid`) threw
  `checkScript: witnessScript without P2WSH`, because ark-core records the spend
  script as `witnessScript` on taproot inputs and `@scure/btc-signer` 2.4 rejects
  that. The helpers now drop that field from taproot inputs and parse the result
  with all checks on. The signed PSBT they return no longer carries it.

## 1.10.0

### Minor Changes

- c4af4d0: Add `Asset.CIRBTC_ETHEREUM` for Circle Wrapped Bitcoin on Ethereum and recognize cirBTC as a BTC-pegged asset for BTC/sats display.
- 44a5ced: USDC payouts on Ethereum and Polygon settle on Arbitrum and bridge over CCTP. `getQuote`, `composeQuote` and `createSwap` route a swap whose target is native USDC on either chain the way they route USDC on Base: the HTLC locks tBTC on Arbitrum, the claim swaps to Arbitrum USDC, and Circle's Forwarding Service mints it on the destination. The quote's `bridge_fee` carries the CCTP fee. Swaps funded from USDC on these chains, and every other token on them, still run on the chain directly.

  New helpers: `isCctpRoutedUsdcTarget(chain, token)` and `isBridgedTarget(chain, token)`, which is true for any target that settles on Arbitrum and bridges.

  `createSwap` now refuses a source-pinned CCTP payout whose quoted net output after the bridge fee is not positive. Before, such a swap could be funded and then never claimed, because only the claim checks the fee against the output. Circle's forwarding fee to Ethereum is over a dollar.

### Patch Changes

- 9d125fb: Arkade to Lightning and Bitcoin to Lightning creation, and recovery of a swap
  not stored before, check the lock address the user funds against one rebuilt
  from the invoice's payment hash and the swap's refund key (see the legacy SDK
  changeset).
- 800aa2f: Arkade claims, refunds, collaborative refunds and escrow releases now submit in one call (one-shot submit): checkpoints are signed up front and sent with the ark tx. Older Arkade servers still get a separate `finalizeTx`. `submitAndFinalizeEscrowRelease` now matches the server's checkpoints by txid instead of position.
- 42cc809: Use the current `@arkade-os/sdk` names (`OperatorProvider`, `RestOperatorProvider`, `Proof`, `SignedProof`, `OperatorInfo`) instead of their deprecated aliases. Type-only; no behaviour change.
- e926b23: Bump `@arkade-os/sdk` to 0.5.5.
- 6ec950a: Target backend 0.3.26 in the x-satora-server-version header.
- dc9cca9: Claims pay out to the target the swap was created with: creation refuses a
  response naming another target or claiming address, the target is stored
  with the swap, and a server refresh can no longer change a stored swap's
  payout addresses. SQLite storage now keeps the target and bridge recipient
  (see the legacy SDK changeset).
- 0e154f7: A direct EVM claim refuses server calls (see the legacy SDK changeset).
- 3fa9a4c: Type the new fields `GET /swap/{id}` returns for EVM-sourced swaps (`evm_to_bitcoin`, `evm_to_lightning` and `evm_to_arkade`): `evm_htlc_locked_amount` (the amount the HTLC holds, as observed from its `SwapCreated` event) and `evm_htlc_sender` (the address the lock is keyed under), both `null` until the lock is seen. `evm_htlc_token` names the token locked in the HTLC on all three; `wbtc_address`, which carried the same value, is deprecated but still sent (and now also on `evm_to_arkade`). The SDK reads the lock token from `evm_htlc_token` (falling back to `wbtc_address` only for swaps stored before the server sent it), so relay funding now also binds `evm_to_arkade` payloads to the lock token. With these, a REST client can build a unilateral refund without parsing the creation log.
- 5178b4f: Check that a Lightning invoice pays the swap's hash lock at creation and when
  recovery stores a swap for the first time, in every Lightning direction
  except EVM-sourced ones, and keep a stored swap's hash locks, lock addresses,
  invoice payment hashes and keys from being replaced by a server refresh or
  recovery (see the legacy SDK changeset). A refused refresh still updates the
  swap's status. `SwapVerificationError` is exported.

## 1.9.0

### Minor Changes

- 00e5463: Include the internal pure SDK's code and types in @satora/swap. Consumers no longer install @lendasat/lendaswap-sdk-pure, and pure changes ship with the swap package's version and release.

## 1.8.1

### Patch Changes

- 27edee2: Target backend 0.3.24 in the x-satora-server-version header.
- 835913f: Target backend 0.3.25 in the x-satora-server-version header.
- 71f5946: Re-read the server's HTLC 1, 2, 4 and 8 seconds after a status hint says it is funded while the chain read does not show it yet. The public RPCs trail the server's node by a few blocks, so the first read often missed the lock and the auto-claim waited for the next at-risk reconcile, up to a minute.
- a8b09c7: Track a swap created with `createLightningToEvmSwap`, like every other create method, so a client with auto-claim claims it without a restart.

## 1.8.0

### Minor Changes

- 34c7de3: `getCollabRefundEvmSignature` wrapper; collaborative refunds on HTLCErc20 v7 / HTLCNative v2 go through the depositor (see `@lendasat/lendaswap-sdk-pure`).
- 34c7de3: Declare EVM HTLC protocol epoch 2, so new swaps are created on HTLCErc20 v7 / HTLCCoordinator v5 / HTLCNative v2 (see `@lendasat/lendaswap-sdk-pure`).
- 34c7de3: `getRehashEvmParams`, `signRehashEvm`, `retrySwapWithInvoice` and `retrySwapWithInvoiceWithSigner` wrappers: retry a stuck EVM → Lightning swap with a new invoice (see `@lendasat/lendaswap-sdk-pure`).
- 8fc379b: Use direct HTLC funding and claims for Rootstock. Require the payout wallet to claim, using RIF Relay when configured and wallet-paid gas otherwise. Preserve existing gasless behavior on Ethereum, Arbitrum, and Polygon.
- cf2c740: Expose native USDT payouts to Tron through the wrapped SDK, including address validation and destination-specific delivery tracking.

### Patch Changes

- f61deb6: Bump `@arkade-os/sdk` to `^0.5.1` (pulls in the Arkade claim fix from `@lendasat/lendaswap-sdk-pure`). The `@arkade-os/sdk` peer range moves from `^0.4.66` to `^0.5.1`, which is breaking for consumers still on 0.4.

  `@satora/escrow` / `@satora/escrow-client`: `escrowArkConfigFromInfo` now takes the 0.5 `ArkadeInfo`, `dispose()` returns a `Promise<void>`, and wallet roles resolve from `PathContext.walletDescriptor` (bare x-only hex or `tr(<key>)`).

- e869e8a: Target backend 0.3.23 in the x-satora-server-version header.
- 34c7de3: Delegates `getEvmFundingExpectation(swapId, pins?)`: the hash lock and funding terms the client fixed for an EVM-sourced swap, to pass as `expected` when building CCTP-inbound calldata yourself (`buildCctpInboundBatch` now requires it).
- 34c7de3: Permit2 funding on HTLCErc20 v7 / HTLCNative v2 signs the witness with the depositor as refund address (see `@lendasat/lendaswap-sdk-pure`).
- 7dcbf9a: A funded EVM swap advances as soon as `fundSwap` resolves.

  With chain-verified tracking, `fundSwap` now re-verifies the swap against the
  chain once the funding transaction has mined, so the derived action moves off
  `fund` without waiting for the server's status push. On Rootstock that push
  follows a 30 s poll plus the configured confirmations, during which the
  deposit step looked stuck. Hints-only tracking is unchanged: it has no chain
  to read.

  A swap tracked after start is put on the hint feed when it is tracked, not
  only once it emits its first action; a swap the tracker already saw finish is
  not re-subscribed. On a chain whose public RPC serves no
  `eth_getLogs` an unfunded lock cannot be classified, so such a swap emitted
  nothing and never received the server's `clientfunded` hint.

- 34c7de3: `refundEvmSponsored` refunds an HTLCErc20 v7 lock with the smart account's own `refund`, which the paymaster sponsors, instead of `refundFor` (see `@lendasat/lendaswap-sdk-pure`).

## 1.7.2

### Patch Changes

- 5a982d2: Target backend 0.3.22 in the x-satora-server-version header.

## 1.7.1

### Patch Changes

- 4fbf4f9: Target backend 0.3.20 in the x-satora-server-version header.
- 4e23daf: Target backend 0.3.21 in the x-satora-server-version header.

## 1.7.0

### Minor Changes

- 2e4486b: Track Bitcoin (on-chain) ↔ Lightning swaps: the client-funded BTC HTLC of
  Bitcoin → Lightning is observed like the Bitcoin → EVM one, the
  server-funded HTLC of Lightning → Bitcoin like the EVM → Bitcoin one; the
  Lightning legs have no chain leg.

  On mainnet the tracker stops recommending a claim of a Lightning → Bitcoin
  HTLC 30 minutes before its refund locktime, so a slow claim cannot reveal the
  preimage to a racing refund.

- 180bb1f: `fundSwap` funds a CCTP-inbound swap (USDC from Base, Optimism, Avalanche, … to
  Bitcoin) from a browser wallet, records the burn to resume after an
  interruption, and `recoverCctpInboundSwap` recovers the USDC if settlement
  never lands (see the legacy SDK changeset).
- 535b1c8: Send USDC from Solana: `fundSwapFromSolana` burns USDC from a Solana wallet and
  settles the swap on Arbitrum, `getSolanaUsdcBalance` reads the wallet's USDC,
  and the builder gains `withSolanaRpcUrl` (see the legacy SDK changeset).
- 20d07cd: Swap a refunded EVM-sourced swap again instead of leaving the refund behind.
  `Client.refundEvmSponsored(swapId)` refunds a swap whose depositor is this client's
  key (created `gasless`, incl. CCTP-inbound) as a paymaster-sponsored UserOp on
  Arbitrum, no wallet or gas needed. `continueRefundedEvmSwap` then swaps the
  refund again: its `signer` is now optional (defaults to this client's key; any
  other owner is rejected before a swap is created), it
  takes a `target` (`"bitcoin" | "arkade" | "lightning"`, defaulting to the old
  swap's), and it can pay out to a Lightning invoice, Lightning address or LNURL.
  `getRefundedEvmSwapContinuation` accepts Lightning swaps and an optional signer.
- 8617e57: RBTC claims through RIF Relay: `getRifRelay(chainId)` and the RIF branch of
  `claimEvmWithSigner` (see the legacy SDK changeset). The auto-claim worker hands
  a swap that needs the user's wallet to `onActionRequired` once instead of
  retrying it.

### Patch Changes

- bda65c0: Target backend 0.3.18 in the x-satora-server-version header.
- 837b6ea: Target backend 0.3.19 in the x-satora-server-version header.
- 48e9524: `refundEvmSponsored` also refunds gasless swaps created by older SDK versions,
  whose depositor is the swap's own key rather than this client's key.
- c718a43: Outbound USDT0 quotes charge the LayerZero messaging fee in sats as part of
  the network fee (see the legacy SDK changeset).

## 1.6.1

### Patch Changes

- d83926d: Target backend 0.3.17 in the x-satora-server-version header.

## 1.6.0

### Minor Changes

- 033243b: Send one protocol compatibility epoch header per protocol component (`bitcoin-htlc`, `arkade-vhtlc`, `lightning`, `evm-erc20-htlc`, `evm-native-htlc`) on every request instead of the legacy server-version header.
- 208a6a9: Arkade ↔ RBTC on Rootstock: `createSwap` accepts RBTC as a source for
  Arkade, `fundSwap` funds the native lock in a single payable transaction,
  and the claim signs the native domain for an RBTC target. The tracker's
  EVM → Arkade leg now uses the swap's coordinator as the lock's sender and
  the zero asset word for a native lock.
- 101ebea: On-chain Bitcoin ↔ RBTC on Rootstock: `createSwap` accepts RBTC as a source
  for on-chain Bitcoin, `fundSwap` funds the native lock in a single payable
  transaction, and the claim signs the native domain for an RBTC target. The
  tracker's EVM → Bitcoin leg now uses the swap's coordinator as the lock's
  sender.
- c8b3c05: RBTC → Lightning swaps: `fundSwap` funds a native Rootstock lock with a single
  payable transaction, refunds pick the native contract calls, and `createSwap`
  accepts RBTC on chain `"30"` as a source. `EvmSigner` adapters should pass
  `value` through on `sendTransaction` and `call`, and may implement
  `getBalance`.
- 630b4e9: Add `client.claimEvmWithSigner(swapId, signer)`: claim an Arbitrum-hub BTC → EVM swap from the user's own wallet, which pays the gas. It publishes the same signed `redeemAndExecute` calldata as the sponsored UserOp path, so it works without AA / paymaster config and serves as the manual fallback when the automatic claim fails. `buildRedeemAndExecuteTx` and `claimViaSigner` are exported for custom integrations.

### Patch Changes

- 28e51fb: Target backend 0.3.16 in the x-satora-server-version header.
- fad103c: A gasless claim that is already on its way resolves instead of throwing.

  The server now answers a repeated claim, or one that arrives while it is
  relaying, with `200`, the swap's post-claim status and the claim transaction
  hash (empty until the relay is broadcast). The claim helpers pass that through
  as a successful claim, and still accept the `400` older servers answer with,
  so the auto-claim worker and the frontend stop retrying while the relay
  confirms.

- f79264e: Rootstock testnet (chain `"31"`). The EVM tracker knows its block cadence,
  public RPC and confirmation depth, so swaps a testnet daemon reports on
  chain `"31"` are tracked like mainnet Rootstock ones.
- bf5ea77: Claim EVM → Bitcoin and EVM → Arkade swaps whose DEX lock came in short.

  When the DEX returned less than quoted, the server accepted the lock and paid
  out a correspondingly lower amount, but chain-verified tracking marked the
  swap invalid and never claimed. It now accepts any payout the server's
  slippage rule allows.

## 1.5.0

### Minor Changes

- 4a99ca0: Let the Bitcoin confirmation depth change after the client is built.

  `setBitcoinMinConfirmations` updates the depth a server-funded Bitcoin HTLC
  needs before it reads as claimable, so callers that cache a single client can
  change it without rebuilding and orphaning tracking already in flight. It
  applies to every swap the client tracks, including ones already in flight,
  and at a depth above 1 the at-risk chain re-read runs every 15s instead of 60s
  so the claim follows the satisfying block promptly.

  Only the chain monitors read a depth, so it needs `withChainVerifiedTracking`;
  setting one without it now warns rather than silently doing nothing. A depth
  that is not a whole block count is rejected instead of stalling every read.

- d84290b: Lightning → RBTC on Rootstock.

  Follows `@lendasat/lendaswap-sdk-pure`: chain `"30"`, the native-lock claim,
  and RBTC kept on Rootstock instead of the Arbitrum hub. Chain-verified
  tracking knows Rootstock's block time (~30s) and its public HTTP RPC
  (`https://public-node.rsk.co`); override it with `withEvmRpcUrls` as for the
  other chains.

### Patch Changes

- 1519eac: Target backend 0.3.15 in the x-satora-server-version header.
- d299719: Chain-verified tracking stops recommending a claim the server already relayed.

  A server status hint of `clientredeeming`, `clientredeemed` or `serverredeemed`
  now overrides a chain view that still says "claim now". The chain still wins
  once it moves, and a refund observed on chain is never overridden. Without
  this, a chain the tracker cannot read (the public Rootstock RPCs serve no
  `eth_getLogs`) kept the frontend re-submitting claims.

  EVM log reads are chunked on chains whose providers cap the block span of
  `eth_getLogs` (Rootstock: 2000 blocks on rpc.rootstock.io).

## 1.4.0

### Minor Changes

- 151af66: Add EVM → Lightning swaps: `createEvmToLightningSwap` (invoice, lightning address or LNURL destination, funded from USDC/WBTC/tBTC on Polygon, Ethereum or Arbitrum) with tracking, and `createSwap` routing to it for Lightning destinations.

  `getLightningSendQuote` now accepts EVM sources via `sourceChain` + `sourceToken`. `sourceAmount` (the source token's smallest unit, as a string in the result) replaces `sourceAmountSats`, which stays as a deprecated alias: accepted as a param, and set on Arkade-source results.

  Tracking: a swap paying out over Lightning no longer surfaces a refund while the server's payment is in flight (`serverfunded`); the derived action is a wait, with the refund listed but blocked until the deposit's own timelock.

  `fundSwap` reports the source amount the server quoted for the attempt through a new `onQuote` option (an EVM → Lightning swap is priced afresh on every funding) and refreshes the stored swap once the funding lands. A funding that would revert now throws `SimulationRevertError`, carrying the revert reason, instead of a plain `Error`.

### Patch Changes

- 6721be5: Target backend 0.3.13 in the x-satora-server-version header.
- 6c428fc: Target backend 0.3.14 in the x-satora-server-version header.

## 1.3.3

### Patch Changes

- f401036: Target backend 0.3.12 in the x-satora-server-version header.
- b8e0b74: Pick up `@lendasat/lendaswap-sdk-pure`: every Arbitrum EVM-target claim is
  published as a paymaster-sponsored UserOp when AA config is present.

## 1.3.2

### Patch Changes

- 0f7f94f: Target backend 0.3.10 in the x-satora-server-version header and align the
  Arkade SDK dependency on 0.4.66.
- 6817e60: Target backend 0.3.11 in the x-satora-server-version header.

## 1.3.1

### Patch Changes

- e198470: Target backend 0.3.8 in the x-satora-server-version header.
- 7771b28: Target backend 0.3.9 in the x-satora-server-version header.
- 1997ca0: Pick up the pure SDK's baked-in default account-abstraction config (bundler
  URL + Gas Manager policy): CCTP-inbound swaps and sponsored UserOp claims work
  out of the box; `withAa()` still overrides.

## 1.3.0

### Minor Changes

- bc8011c: Exact Arkade → Lightning quotes: `getLightningSendQuote` and the
  `lightningDestination` option on `getQuote` are delegated from the pure
  SDK — quotes with a concrete destination (invoice / lightning address /
  LNURL) carry the provider's real Lightning send fee instead of the flat
  estimate.
- 8ef73bb: Lightning → EVM swaps: `createLightningToEvmSwap` delegation, tracker
  mapping (EVM server leg, no client leg), and action derivation (no refund
  action — the hold payment unwinds on its own).

## 1.2.1

### Patch Changes

- 36fab34: Target backend 0.3.6 in the x-satora-server-version header.
- 493a61a: Target backend 0.3.7 in the x-satora-server-version header.

## 1.2.0

### Minor Changes

- 7678afc: Tracking now runs on server status hints by default, with zero chain access
  (TEMP while the chain monitors are being fixed). A new `HintTracker` feeds the
  server's pushed `SwapStatus` straight into the action derivation; timelocks are
  evaluated against the wall clock. Chain-verified tracking remains available via
  `ClientBuilder.withChainVerifiedTracking()` and is still implied by
  `withContractManagers`.

## 1.1.0

### Minor Changes

- d50ee09: Arkade→Lightning swaps, rebuilt on the Spark provider.

  - `createArkadeToLightningSwap` is delegated to the underlying client
    (see `@lendasat/lendaswap-sdk-pure` for the API shape) and created
    swaps are tracked: the client-funded Arkade VHTLC leg is watched; the
    Lightning payout has no on-chain leg.
  - `refundSwap()` handles the direction via the shared Arkade VHTLC
    collaborative-refund flow.

- 9f3bb60: Removed the swap-back refund mode. EVM-sourced swaps now always refund
  the BTC-pegged HTLC token (tBTC/WBTC) directly to the depositor.

  The delegated refund methods (`refundSwap`, `refundEvmWithSigner`,
  `collabRefundEvmSwap`, `collabRefundEvmWithSigner`,
  `submitCollabRefundEvm`) inherit the new signatures from
  `@lendasat/lendaswap-sdk-pure` — the `mode`/`settlement` parameter is
  gone.

### Patch Changes

- f96e1f3: Target backend 0.3.5 in the x-satora-server-version header.
- e389209: Tracking readers (Electrum and Esplora) now select the funding candidate as
  the transaction paying the MOST to the HTLC address instead of the first one
  listed. The address is public, so a stray dust payment could previously be
  mistaken for the funding — observing the swap as underfunded/invalid and
  suppressing auto-claim while the real deposit sat at the address.

## 1.0.0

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

### Minor Changes

- 473eac2: Electrum-backed Bitcoin chain reader with push reconciles, on by default for
  mainnet (Satora's Fulcrum; `withElectrumWsUrl()` overrides, other networks
  stay Esplora-only unless a URL is set). The tracker's Bitcoin manager reads
  HTLC state from the Electrum server (fresher than public explorers) and
  re-verifies the moment an address's history changes via
  `blockchain.scripthash.subscribe` — so a server-funded swap claims in seconds
  instead of waiting on the poll cadence. The Esplora reader remains the
  fallback on Electrum errors. Non-mainnet deployments set
  `withBitcoinNetwork()` so Electrum address decoding uses the right parameters.

### Patch Changes

- 64e8902: Scan every Arkade spend PSBT input when extracting a matching preimage, fixing classification for multi-input VHTLC spends.
- 8dbb24f: Target backend 0.3.2 in the x-satora-server-version header.
- b77fbf9: Target backend 0.3.3 in the x-satora-server-version header.
- 1068ea3: Target backend 0.3.4 in the x-satora-server-version header.
- e305ec8: Update Arkade VHTLC tracking helpers for the strict VHTLC script version and byte-parity vectors shared with the backend and SDKs.

## 0.3.2

### Patch Changes

- 9153ac2: Fix the x-satora-server-version header value: the previous release shipped `lendaswap@0.3.1` (not valid semver), which the server rejects. Now sends `0.3.1`.

## 0.3.1

### Patch Changes

- 75f4743: Target backend lendaswap@0.3.1 in the x-satora-server-version header.

## 0.3.0

### Minor Changes

- 573eec6: Chain-derived swap tracking.

  - `WaitAction` gains `waitingOn`
    (`"client_payment" | "client_funding_confirmation" | "server_funding" | "claim_confirmation" | "refund_timelock"`)
    and terminal `NoneAction` gains `outcome`
    (`"completed" | "refunded" | "expired"`). Tracker emissions also carry
    `observations` — the raw chain facts the actions were derived from.
  - Tracking is now push-driven via the server's status WebSocket (observe mode
    included), with each pushed transition verified on-chain; background polling
    is gone. While client funds are locked on-chain, an independent watcher
    re-verifies both legs every 60s, so refund availability never depends on the
    server.
  - Bitcoin funding is treated as confirmed at 0-conf by default, so
    evm→bitcoin swaps claim immediately.
    `ClientBuilder.withBitcoinMinConfirmations(n)` restores block-depth
    policies.
  - `startTracking()` is safe to call concurrently; settled swaps persist their
    final status so later sessions skip them; a swap that stays unfunded past
    its refund locktime derives a terminal `expired`.

- 31484e1: Client-funded Bitcoin HTLCs (`bitcoin_to_evm`, `btc_to_arkade`) now observe as
  `mempool` until confirmed, matching when the server acts on them — so
  `waitingOn: "client_funding_confirmation"` is actually reported instead of the
  swap jumping straight to "server funding". Server-funded legs
  (`evm_to_bitcoin`) remain claimable at 0-conf. `HtlcRef` carries an optional
  per-leg `minConfirmations` for Bitcoin legs; the reader-wide default still
  applies where a ref sets none.
- 1c027f8: Read the `key` field on `HTLCErc20` lifecycle events. The event signatures
  change, so this release reads a `VERSION 4` contract and earlier releases do
  not — ship it together with the contract it reads.

## Unreleased

### Patch Changes

- Send `x-satora-server-version` on API requests via the underlying pure SDK. The header is the semver server/API version the SDK was built against.

## 0.2.0

### Minor Changes

- e2271fe: Expose refunded EVM-source swap continuation APIs through the migrated swap SDK. `getRefundedEvmSwapContinuation` reports whether a refunded EVM-source swap has recoverable Kernel-account balance, and `continueRefundedEvmSwap` creates and funds a replacement swap from that balance.
- 9d35eee: Hint-driven auto-claim and more resilient tracking.

  - **Opt-in auto-claim** via `ClientBuilder.withAutoClaim({ onActionRequired? })`. When enabled, tracking also subscribes to the server's status WebSocket (a faster trigger than the chain poll) and, once the chain confirms a swap is claimable, claims it automatically. Actions that need the user — a manual `fund`, or a refund to confirm — are surfaced through `onActionRequired` instead of being run. Off by default, since it spends on the user's behalf.
  - **Track-on-create**: a swap created after `startTracking` is now folded into tracking (and auto-claimed) without a restart — every `create*` method routes through the hook.
  - **Unreachable chains no longer break tracking**: a swap with a leg on an unconfigured chain (e.g. an EVM chain with no RPC) is skipped at `startTracking` instead of aborting tracking for every other swap, and `create*` throws rather than letting you fund a swap that can be neither observed nor claimed.

  **Breaking:** `ContractManager` now requires a `canObserve(ref)` method. Only affects code that implements `ContractManager` directly (e.g. via `ClientBuilder.withContractManagers`); the built-in managers already provide it.

  Also fixes: the WebSocket subscription cap is now enforced client-side (overflow was silently dropped by the server), `SwapTracker.track()` rolls back a partial registration on failure, and the worker no longer surfaces the no-op `wait` action as one needing attention.

## 0.1.0

### Minor Changes

- 1db87ef: `@satora/swap` is now a standalone, drop-in swap client instead of a bare
  re-export of `@lendasat/lendaswap-sdk-pure`. `Client` and `ClientBuilder` wrap
  the underlying legacy client with the exact same public API, and this is where
  new Satora-native features will land.

  **This is the recommended swap package going forward.** We intend to deprecate
  `@lendasat/lendaswap-sdk-pure` and migrate all consumers over to `@satora/swap`.
  Migrating is a drop-in change — swap the package name in your imports, nothing
  else changes. The legacy package stays supported throughout the transition.

- 80b3047: Add a derived next-action model with observe-mode tracking, so consumers no
  longer have to re-infer UX from the raw 16-state `SwapStatus`.

  Call `client.startTracking()` and subscribe with `client.subscribeToActions(cb)`
  to receive the recommended next action for each of your swaps — `fund`, `wait`,
  `claim`, `refund`, or `none` — recomputed as the chain state changes. The state
  is derived **purely from on-chain observations** (per-ledger contract managers
  watching each HTLC), never from the server's status, so it also works for
  recovery when the API is unavailable. Each leg's funding amount, token and
  recipient are verified, so the client is never told to claim a leg funded on the
  wrong terms.

  Covers every swap direction: Arkade↔EVM, Bitcoin↔EVM, `btc_to_arkade`, and all
  four Lightning directions. Tracking is on by default (with sensible RPC, esplora,
  and Arkade endpoints) and is overridable or disableable via the `Client` builder.

## 0.0.5

### Patch Changes

- 9f4d595: Add package READMEs for `@satora/escrow` and `@satora/swap`.
- bbba274: Add package README (published to npm).

## 0.0.5-rc.0

### Patch Changes

- 9f4d595: Add package READMEs for `@satora/escrow` and `@satora/swap`.
- bbba274: Add package README (published to npm).
