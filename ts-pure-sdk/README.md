# Lendaswap Pure TypeScript SDK

> This directory is the private implementation bundled into `@satora/swap`.
> Its code and types ship with that package; it is no longer published separately.
> Existing legacy npm versions remain available. Use `@satora/swap` for new
> releases and add changesets in `../ts-sdk/.changeset` for `@satora/swap`.

A pure TypeScript SDK for interacting with the Lendaswap API. This SDK is designed to work in all JavaScript
environments, including React Native.

## Installation

```bash
npm install @satora/swap
```

## Supported Swaps

This SDK supports the following swap directions:

### BTC to EVM

| Source    | Target                      | Status    |
| --------- | --------------------------- | --------- |
| Lightning | Ethereum, Polygon, Arbitrum | Supported |
| Arkade    | Ethereum, Polygon, Arbitrum | Supported |
| On-chain  | Ethereum, Polygon, Arbitrum | Supported |

### EVM to BTC

| Source                      | Target    | Status    |
| --------------------------- | --------- | --------- |
| Polygon, Arbitrus, Ethereum | Arkade    | Supported |
| Polygon, Arbitrus, Ethereum | Lightning | Supported |
| Polygon, Arbitrus, Ethereum | On-chain  | Supported |

**Refund support:**

- Lightning swaps: Auto-expire, no refund needed
- Arkade swaps: Off-chain refund via Arkade protocol
- On-chain BTC swaps: On-chain refund transaction after timelock
- EVM swaps: On-chain refund after timelock expires

## Usage

### Compatibility headers

SDK requests include:

- `X-Lendaswap-Client: <sdk-name>/<sdk-version>`
- `x-satora-<component>-version: <epoch>` for each protocol component: `bitcoin-htlc`, `arkade-vhtlc`, `lightning`, `evm-erc20-htlc`, `evm-native-htlc`.

Protocol epochs are integers, one per component, exported as `PROTOCOL_VERSIONS`. The server validates the components a request's swap uses and rejects a client whose epoch for one of them is older than it supports.

### Setup

```typescript
import { Client, IdbWalletStorage, IdbSwapStorage } from "@satora/swap";

// Create a client with persistent storage (browser)
const client = await Client.builder()
  .withSignerStorage(new IdbWalletStorage())
  .withSwapStorage(new IdbSwapStorage())
  .build();

// Or import an existing wallet
const client = await Client.builder()
  .withSignerStorage(new IdbWalletStorage())
  .withSwapStorage(new IdbSwapStorage())
  .withMnemonic("abandon abandon abandon ...")
  .build();

// Get the mnemonic (for backup)
const mnemonic = client.getMnemonic();
```

### API Status

```typescript
const status = await client.getStatus();
console.log(status.healthy, status.services.bitcoin.healthy);
```

### Quotes

```typescript
import { Asset } from "@satora/swap";

const quote = await client.getQuote({
  sourceChain: Asset.BTC_ARKADE.chain,      // "Arkade"
  sourceToken: Asset.BTC_ARKADE.tokenId,    // "btc"
  targetChain: Asset.USDC_POLYGON.chain,    // "137"
  targetToken: Asset.USDC_POLYGON.tokenId,  // "0x3c499c..."
  sourceAmount: 100_000,                    // sats
});
console.log(`You'll receive: ${quote.target_amount} USDC`);
```

Fetch a quote when you're about to create a swap or when the user changes the
amount. For a displayed price, cache the quote and refresh it about once a
minute rather than polling `getQuote`.

### Create a Swap

Use `createSwap` for all swap directions. The SDK routes automatically based on the source/target asset:

```typescript
// BTC → EVM: Arkade to USDC on Polygon
const result = await client.createSwap({
  source: Asset.BTC_ARKADE,
  target: Asset.USDC_POLYGON,
  sourceAmount: 100_000,         // sats
  targetAddress: "0x...",        // your EVM address
});

// EVM → BTC: USDC on Polygon to Arkade
const result = await client.createSwap({
  source: Asset.USDC_POLYGON,
  target: Asset.BTC_ARKADE,
  sourceAmount: 10_000_000,      // 10 USDC (6 decimals)
  targetAddress: "ark1...",      // your Arkade address
  userAddress: "0x...",          // your EVM wallet address (required for EVM-sourced swaps)
});

// Or use any token by chain + contract address
const result = await client.createSwap({
  source: {chain: "42161", tokenId: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831"}, // USDC on Arbitrum
  target: Asset.BTC_LIGHTNING,
  targetAddress: "lnbc...",      // BOLT11 invoice
});

const swapId = result.response.id;
```

### Fund EVM-Sourced Swaps

EVM-sourced swaps need to be funded after creation. The SDK handles the full Permit2 flow (allowance check, ERC-20
approval, EIP-712 signing, transaction submission) in a single call:

```typescript
// Fund with an external wallet
const {txHash} = await client.fundSwap(swapId, signer);
```

### The EvmSigner Interface

`EvmSigner` is a minimal wallet abstraction. Implement it once for your stack — the SDK stays free of EVM library
dependencies. Return the receipt's `logs` from `waitForReceipt`: refunding an EVM-sourced swap without the server
reads the locked amount off the funding transaction's `SwapCreated` log, and `fundSwap` logs a warning when they are
missing.

```typescript
import type { EvmSigner } from "@satora/swap";
```

For Permit2 funding, provide `getCode` on the signing chain so the SDK can safely normalize EOA signatures ending in 0/1. Without a successful code read, signatures remain unchanged and funding simulation determines validity. Contract and delegated-account signatures are preserved. Direct `encodeExecuteAndCreateWithPermit2` callers can pass `depositorCode` from the same chain (use `"0x"` for no code).

**wagmi / viem:**

```typescript
import { createPublicClient, http } from "viem";

const publicClient = createPublicClient({chain, transport: http()});

const signer: EvmSigner = {
  address: walletClient.account.address,
  chainId: chain.id,
  getCode: async (address) => (await publicClient.getCode({ address: address as `0x${string}` })) ?? "0x",
  signTypedData: (td) =>
    walletClient.signTypedData({...td, account: walletClient.account}),
  sendTransaction: (tx) =>
    walletClient.sendTransaction({to: tx.to, data: tx.data, chain, gas: tx.gas}),
  waitForReceipt: (hash) =>
    publicClient.waitForTransactionReceipt({hash}).then((r) => ({
      status: r.status,
      blockNumber: r.blockNumber,
      transactionHash: r.transactionHash,
      logs: r.logs,
    })),
  getTransaction: (hash) =>
    publicClient.getTransaction({hash}).then((tx) => ({
      to: tx.to ?? null, input: tx.input, from: tx.from,
    })),
  call: (tx) =>
    publicClient.call({to: tx.to, data: tx.data, account: tx.from, blockNumber: tx.blockNumber})
      .then((r) => r.data ?? "0x"),
};
```

**ethers.js v6:**

```typescript
import { isError, type TransactionReceipt, type TransactionResponse } from "ethers";

// provider.waitForTransaction does not follow a sped-up or cancelled
// replacement, so wait on the TransactionResponse when we have it.
const sent = new Map<string, TransactionResponse>();
const signer: EvmSigner = {
  address: await wallet.getAddress(),
  chainId: Number((await wallet.provider.getNetwork()).chainId),
  getCode: (address) => wallet.provider.getCode(address),
  signTypedData: (td) =>
    wallet.signTypedData(td.domain, td.types, td.message),
  sendTransaction: (tx) =>
    wallet.sendTransaction({to: tx.to, data: tx.data, gasLimit: tx.gas})
      .then((r) => { sent.set(r.hash, r); return r.hash; }),
  waitForReceipt: async (hash) => {
    let r: TransactionReceipt | null;
    try {
      r = await (sent.get(hash)?.wait(1, 180_000) ??
        wallet.provider.waitForTransaction(hash, 1, 180_000));
    } catch (e) {
      // ethers reports a replacement as an error carrying its receipt
      if (!isError(e, "TRANSACTION_REPLACED")) throw e;
      r = e.receipt;
    }
    if (!r) throw new Error(`Transaction ${hash} timed out after 180s`);
    return {
      status: r.status === 1 ? "success" : "reverted",
      blockNumber: BigInt(r.blockNumber),
      transactionHash: r.hash,
      logs: r.logs,
    };
  },
  getTransaction: (hash) =>
    wallet.provider.getTransaction(hash).then((tx) => {
      if (!tx) throw new Error(`Transaction ${hash} is unknown to the node`);
      return {to: tx.to, input: tx.data, from: tx.from};
    }),
  call: (tx) =>
    wallet.provider.call({to: tx.to, data: tx.data, from: tx.from, blockTag: tx.blockNumber}),
};
```

### Monitor Swap Status

Subscribe over WebSocket rather than polling `getSwap`. The server sends each
swap's current status when you subscribe and pushes every change after that.
One socket carries all your subscriptions.

```typescript
const unsubscribe = client.subscribeToSwaps([swapId], (id, status) => {
  console.log(`${id}: ${status}`);
  // Status flow: pending → clientfunded → serverfunded → clientredeemed → serverredeemed
  // Stop once the swap leaves the waiting states (e.g. serverfunded, expired).
  if (!["pending", "clientfundingseen", "clientfunded"].includes(status)) {
    unsubscribe();
  }
});
```

`subscribeToSwaps` needs a global `WebSocket` (browsers, React Native, Node 22+).

If you can't hold a socket open, poll with backoff instead of a fixed short
interval: start at about 5 seconds, grow to about 30 seconds while the swap
waits for funding, and stop once it leaves the waiting states (`pending`,
`clientfundingseen`, `clientfunded`). To check many swaps, use one
`getBulkStatus(ids)` call (up to 100 ids) per cycle rather than a `getSwap`
per swap:

```typescript
const { statuses, not_found } = await client.getBulkStatus(swapIds);
```

Use `getSwap(swapId)` when you need the full swap details.

### Claim

For BTC-to-EVM swaps, once the server has funded the EVM HTLC (`serverfunded`), claim your tokens:

```typescript
const result = await client.claim(swapId);
```

### Refund

If a swap times out, refund your funds:

```typescript
// BTC swaps (on-chain or Arkade)
const result = await client.refundSwap(swapId, {
  destinationAddress: "bc1q...",   // or "ark1..."
});

// EVM swaps — manual refund (after timelock expires, user pays gas)
const {txHash} = await client.refundEvmWithSigner(swapId, signer);

// EVM swaps — collaborative refund (instant, no timelock wait). On HTLCErc20 v7 /
// HTLCNative v2 the wallet sends `refundBySig` with the server's signature (it
// pays gas); on older coordinators the server submits a cosigned refund.
const {txHash} = await client.collabRefundEvmWithSigner(swapId, signer);

// EVM swaps — collaborative refund for gasless swaps (SDK key is the depositor;
// on v7 a paymaster-sponsored UserOp, Arbitrum only)
const {txHash} = await client.collabRefundEvmSwap(swapId);
```

EVM refunds always return the HTLC lock token (WBTC/tBTC) to the depositor.

```typescript
// EVM → Lightning swap the server could not pay: retry with a new invoice
// instead of refunding. The lock moves to the new invoice's payment hash
// (HTLCErc20 v7 / HTLCNative v2); the server pays it once the move confirms.
const {maxInvoiceAmountSats, minInvoiceValiditySecs} = await client.getRehashEvmParams(swapId);
const {txHash} = await client.retrySwapWithInvoiceWithSigner(swapId, newInvoice, signer);
// Gasless swaps (SDK key is the depositor), Arbitrum only:
const {txHash} = await client.retrySwapWithInvoice(swapId, newInvoice);
```

#### Refund files (on-chain BTC swaps)

When the swap runs in a customer's browser, the refund key lives only in that
browser's storage. Offer a refund file for download right before the customer
pays, so a failed swap (paid late, underpaid, invoice expired) can still be
refunded after the HTLC timelock from any SDK-based client
(`importSwapRefundFile`, then `refundSwap`). The Satora web app cannot import
refund files yet. Covers `bitcoin_to_lightning`, `bitcoin_to_evm` and
`btc_to_arkade`.

```typescript
// Before the customer pays: offer the file for download.
const json = await client.exportSwapRefundFile(swap.id);
const url = URL.createObjectURL(new Blob([json], {type: "application/json"}));
// <a href={url} download={`satora-refund-${swap.id}.json`}>Download refund file</a>

// Later, in any client (other wallet, other browser):
const file = parseSwapRefundFile(text); // optional: inspect network/apiUrl/refundLocktime first
const stored = await client.importSwapRefundFile(text);
const result = await client.refundSwap(stored.swapId, {destinationAddress: "bc1q..."});
```

The file is versioned JSON (`format: "satora-swap-refund"`, `version: 1`) with
the swap's own keys, its HTLC terms, network and API URL. It never contains the
wallet mnemonic. Import checks that the keys rebuild the HTLC address, and
never overwrites a swap stored under another key. Anyone holding the file
controls the swap: while it is live they can claim its payout, and after the
timelock they can refund the locked BTC. Treat it like a private key. The
refund itself still asks the API for the chain's median time past (`/mtp`) and
Esplora/Electrum for the funding output, so use a client pointed at the API and
network the file names.

### Storage

The SDK provides pluggable storage interfaces for persisting wallet and swap data.
Browser storage uses [Dexie](https://dexie.org/) for IndexedDB access with the database name `lendaswap-v3`.

### Auto-generated API Types

The TypeScript types in `src/generated/api.ts` are **auto-generated** from the OpenAPI specification. Do not edit this
file manually.

#### How it works

1. The Lendaswap backend generates an OpenAPI 3.0 specification (`openapi.json`)
   using [utoipa](https://github.com/juhaku/utoipa)
2. We use [openapi-typescript](https://github.com/openapi-ts/openapi-typescript) to generate TypeScript types from the
   spec
3. The [openapi-fetch](https://github.com/openapi-ts/openapi-typescript/tree/main/packages/openapi-fetch) library
   provides a type-safe HTTP client

#### Regenerating the API client

When the backend API changes:

1. Download the latest OpenAPI spec from the backend:
   ```bash
   curl -o openapi.json https://api.satora.io/api-docs/openapi.json
   ```

2. Run the generate command:
   ```bash
   npm run generate:api
   ```

This will regenerate `src/generated/api.ts` with the updated types.

### Scripts

| Command                | Description                            |
| ---------------------- | -------------------------------------- |
| `npm run build`        | Compile TypeScript to JavaScript       |
| `npm run test`         | Run tests with Vitest                  |
| `npm run lint`         | Run Biome linter                       |
| `npm run lint:fix`     | Fix linting issues                     |
| `npm run generate:api` | Regenerate API types from OpenAPI spec |

### Adding New Features

When adding new functionality:

1. **API methods**: Add convenience methods to `src/client.ts` that wrap the low-level API calls
2. **New types**: If the backend adds new endpoints, regenerate the API types first
3. **Exports**: Update `src/index.ts` to export any new public types or classes

## Native Spark BTC to EVM

Native Spark swaps use a direct BTC HTLC, not a Lightning invoice or a plain Spark transfer. The service must enable `lightning.native_spark_enabled` and the directed Spark pair. Hosted Spark operators must permit native HTLCs for the sender and receiver.

Create the swap, then fund the returned Spark address with a native BTC HTLC using the exact source amount, payment hash, and expiry duration. Keep a stable send idempotency key across retries. The client retains the preimage until claiming the EVM leg. A plain transfer cannot fund this swap. SDK creation does not send funds from a Spark wallet automatically.

The SDK validates the returned hash, Spark address/network, amount, and expiry before storing the swap. Recovery pins these terms; normal EVM tracking and claim APIs also handle `spark_to_evm`. Only Spark as the source is supported.

Use `client.createSparkToEvmSwap(options)` or generic `createSwap` with `Asset.BTC_SPARK`. The response supplies `funding.address`, `funding.expiry_duration_secs`, `hash_lock`, and `source_amount`. These APIs are also re-exported by `@satora/swap`.
