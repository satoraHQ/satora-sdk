import {
  type ApiClient,
  type ArkadeToEvmSwapResponse,
  type ArkadeToLightningSwapResponse,
  type BtcToArkadeSwapResponse,
  type BulkStatusResponse,
  type components,
  createApiClient,
  type EvmToArkadeSwapResponse,
  type EvmToBitcoinSwapResponse,
  type EvmToLightningSwapResponse,
  type GetSwapResponse,
  type LightningToArkadeSwapResponse,
  type LightningToBitcoinSwapResponse,
  type paths,
  type RedeemAndSwapResponse,
  type StatusResponse,
  type TokenInfos,
} from "./api/client.js";
import { getVhtlcAmounts, type VhtlcAmounts } from "./arkade.js";
import {
  CCTP_DOMAINS,
  type CctpChainName,
  USDC_ADDRESSES,
} from "./cctp/constants.js";
import { computeCctpFastFee, getCachedCctpFee } from "./cctp/fee.js";
import {
  cctpMetaForChainId,
  isCctpOnlySource,
} from "./cctp-inbound/chainMap.js";
import { CctpInboundClient } from "./cctp-inbound/client.js";
import type {
  CctpFundSwapResult,
  CctpProgressStep,
} from "./cctp-inbound/fundSwap.js";
import {
  type RecoverCctpInboundResult,
  type RecoveryProgress,
  recoverCctpInbound,
} from "./cctp-inbound/recover.js";
import type {
  CctpFundSwapFromSolanaResult,
  SolanaCctpProgressStep,
} from "./cctp-inbound/solana/fundSwap.js";
import type { SolanaSigner } from "./cctp-inbound/solana/types.js";
import type { AaConfig } from "./cctp-inbound/types.js";
import {
  type ComposeQuoteParams,
  composeQuote as composeQuoteHelper,
  UnsupportedComposeQuotePath,
} from "./compose-quote.js";
import {
  type ArkadeToEvmSwapOptions,
  type ArkadeToEvmSwapResult,
  type ArkadeToLightningSwapOptions,
  type ArkadeToLightningSwapResult,
  type BitcoinToArkadeSwapOptions,
  type BitcoinToArkadeSwapResult,
  type BitcoinToEvmSwapOptions,
  type BitcoinToEvmSwapResult,
  type BitcoinToLightningSwapOptions,
  type BitcoinToLightningSwapResult,
  type CreateSwapContext,
  type CreateSwapOptions,
  type CreateSwapResult,
  createArkadeToEvmSwapGeneric,
  createArkadeToLightningSwap,
  createBitcoinToArkadeSwap,
  createBitcoinToEvmSwap,
  createBitcoinToLightningSwap,
  createEvmToArkadeSwapGeneric,
  createEvmToBitcoinSwap,
  createEvmToLightningSwap,
  createLightningToArkadeSwap,
  createLightningToBitcoinSwap,
  createLightningToEvmSwap,
  createSparkToEvmSwap,
  type EvmToArkadeSwapGenericOptions,
  type EvmToArkadeSwapGenericResult,
  type EvmToBitcoinSwapOptions,
  type EvmToBitcoinSwapResult,
  type EvmToLightningSwapOptions,
  type EvmToLightningSwapResult,
  type LightningToArkadeSwapOptions,
  type LightningToArkadeSwapResult,
  type LightningToBitcoinSwapOptions,
  type LightningToBitcoinSwapResult,
  type LightningToEvmSwapOptions,
  type LightningToEvmSwapResult,
  type SparkToEvmSwapOptions,
  type SparkToEvmSwapResult,
} from "./create/index.js";
import { assertPaymentClaimWindow } from "./create/payment-safety.js";
import { delegateClaim, delegateRefund } from "./delegate.js";
import {
  ElectrumWsClient,
  electrumBroadcastTransaction,
  electrumFetchTransactionOutputs,
  electrumFindOutputByAddress,
  electrumRelayFeeRate,
  electrumWaitForOutputByAddress,
} from "./electrum-ws.js";
import {
  broadcastTransactionWithRetry,
  type EsploraUrls,
  fetchFeeRateEstimate,
  fetchMinimumRelayFeeRate,
  fetchTransactionOutputs,
  fetchWithTimeout,
  findOutputByAddress,
} from "./esplora.js";
import {
  type CheckedFunding,
  checkFundingPayload,
  type EvmFundingTerms,
  type ExpectedFunding,
  type FundingPayload,
  type FundingPins,
} from "./evm/funding-pins.js";
import {
  buildCollabRefundEvmDigest,
  buildCollabRefundEvmTypedData,
  buildEip2612PermitDigest,
  buildPermit2FundingDigest,
  buildPermit2TypedData,
  type CollabRefundEvmDigestParams,
  type CollabRefundEvmTypedData,
  decodeSwapCreatedLog,
  depositorIsSender,
  deriveEvmAddress,
  encodeApproveCallData,
  encodeDepositsCallData,
  encodeExecuteAndCreateWithPermit2,
  encodeHtlcErc20IsActiveCallData,
  encodeHtlcErc20RefundBySigCallData,
  encodeHtlcErc20RefundCallData,
  encodeHtlcErc20RehashCallData,
  encodeHtlcNativeRefundBySigCallData,
  encodeHtlcNativeRefundCallData,
  encodeHtlcNativeRehashCallData,
  encodeHtlcSwapsCallData,
  encodeNativeRefundTo,
  encodeRefundTo,
  findSwapCreated,
  findSwapRehashed,
  HTLC_SWAP_STATE,
  htlcSwapKey,
  isKernelDelegation,
  KERNEL_DELEGATION_TARGET,
  kernelErc1271Digest,
  NATIVE_TOKEN_ADDRESS,
  normalizeBytes32,
  PERMIT2_ADDRESS,
  type Permit2SignedFundingCallData,
  refundForAsOwnRefund,
  type SwapCreatedLog,
  signEvmDigest,
  signEvmMessage,
  type UnsignedPermit2FundingData,
  wrapKernelErc1271Signature,
} from "./evm/index.js";
import { keyToKernelOwnerSigner } from "./evm/key-signer.js";
import { encodeNativeCreate } from "./evm/native.js";
import { decodeRefundCall, encodeRefundCall } from "./evm/refund-call.js";
import {
  decodeUint256,
  type EvmSigner,
  encodeAllowanceCall,
  encodeBalanceOfCall,
  encodeMaxApproveData,
  gasLimitFor,
  getRevertReason,
  parseSignature,
  simulateTransaction,
  type TxReceipt,
  txTypeFor,
} from "./evm/wallet.js";
import {
  createSdkLogger,
  type Logger,
  type LogLevel,
  type SdkLogger,
} from "./logging.js";
import { PROTOCOL_HEADERS } from "./protocol.js";
import { ClaimAddressNotControlledError } from "./redeem/claim-address.js";
import { nativeHtlcKind } from "./redeem/gasless.js";
import {
  buildArkadeClaim,
  type ClaimGaslessResult,
  type ClaimResult,
  claimViaSigner,
  claimViaUserOp,
  continueArkadeClaim,
  claimViaGasless as gaslessClaim,
  claim as redeemClaim,
} from "./redeem/index.js";
import {
  claimNativeViaRifRelay,
  type RifRelayConfig,
  rifSmartWalletAddress,
  WalletClaimRequiredError,
} from "./redeem/rif-relay.js";
import {
  buildSwapRefundFile,
  onchainHtlcTerms,
  parseSwapRefundFile,
  storedSwapFromRefundFile,
} from "./refund/file.js";
import {
  type BitcoinNetwork,
  buildArkadeRefund,
  buildOnchainClaimTransaction,
  buildOnchainRefundTransaction,
  collabRefundArkadeToEvmDelegate,
  collabRefundArkadeToEvmOffchain,
  verifyHtlcAddress,
} from "./refund/index.js";
import {
  bytesToHex,
  hexToBytes,
  Signer,
  type SwapParams,
} from "./signer/index.js";
import {
  type EvmRehashRecord,
  type LightningPaymentHash,
  type StoredSwap,
  SWAP_STORAGE_VERSION,
  type SwapStorage,
  type WalletStorage,
} from "./storage/index.js";
import {
  recoveredKeysChange,
  SwapVerificationError,
  storedPayoutTarget,
  swapTermsChange,
  unboundTerms,
  withStoredTerms,
} from "./swap-verification.js";
import {
  ALL_EVM_CHAIN_IDS,
  isArkade,
  isBridgedTarget,
  isBtcOnchain,
  isEvmSwapSource,
  isEvmToken,
  isLightning,
  isNativeLockTarget,
  isSolanaToken,
  isTronToken,
  toChainName,
} from "./tokens.js";
import {
  type AppliedPromo,
  type Chain,
  type ChainConfigResponse,
  type DexQuoteAmount,
  type DexQuoteResponse,
  fromWireChainConfigResponse,
  fromWireDexQuoteResponse,
  fromWireNetworkFeesResponse,
  fromWireQuoteResponse,
  fromWireReferralFeeResponse,
  fromWireSwapPairsResponse,
  type NetworkFeesResponse,
  type QuoteResponse,
  type ReferralFeeResponse,
  type SwapPairsResponse,
  type Token,
  type WireChain,
  type WireChainConfigResponse,
  type WireDexQuoteResponse,
  type WireNetworkFeesResponse,
  type WireQuoteResponse,
  type WireReferralFeeResponse,
  type WireSwapPairsResponse,
} from "./types/index.js";
import { USDT0_ADDRESSES } from "./usdt0-bridge/constants.js";
import { isValidTronAddress } from "./usdt0-bridge/tron.js";
import {
  CLIENT_AGENT,
  DEFAULT_AA_BUNDLER_URL,
  DEFAULT_AA_POLICY_ID,
} from "./version.js";
import {
  createSwapStatusWatcher,
  type SwapStatusHandler,
  type SwapStatusWatcher,
} from "./ws.js";

// Re-export types from create module for backwards compatibility
export type {
  ArkadeToEvmSwapOptions,
  ArkadeToEvmSwapResult,
  ArkadeToLightningSwapOptions,
  ArkadeToLightningSwapResult,
  BitcoinToArkadeSwapOptions,
  BitcoinToArkadeSwapResult,
  BitcoinToEvmSwapOptions,
  BitcoinToEvmSwapResponse,
  BitcoinToEvmSwapResult,
  BitcoinToLightningSwapOptions,
  BitcoinToLightningSwapResult,
  BtcToEvmSwapOptions,
  CreateSwapOptions,
  CreateSwapResult,
  EvmChain,
  EvmToArkadeSwapGenericOptions,
  EvmToArkadeSwapGenericResult,
  EvmToArkadeSwapOptions,
  EvmToArkadeSwapResult,
  EvmToBitcoinSwapOptions,
  EvmToBitcoinSwapResult,
  EvmToLightningSwapOptions,
  EvmToLightningSwapResult,
  LightningToBitcoinSwapOptions,
  LightningToBitcoinSwapResult,
  LightningToEvmSwapOptions,
  LightningToEvmSwapResponse,
  LightningToEvmSwapResult,
  SparkToEvmSwapOptions,
  SparkToEvmSwapResponse,
  SparkToEvmSwapResult,
  UsdcBridgeParams,
} from "./create/index.js";

import { invoicePaymentHash } from "./bolt11.js";
import type {
  BitcoinToEvmSwapResponse,
  LightningToEvmSwapResponse,
  SparkToEvmSwapResponse,
} from "./create/index.js";
import type { CoordinatorCall } from "./evm/index.js";

// Re-export coordinator utilities for Arkade-to-EVM redeemAndExecute flow
export {
  buildCollabRefundEvmDigest,
  buildCollabRefundEvmTypedData,
  buildEip2612PermitDigest,
  buildPermit2FundingDigest,
  buildRedeemCalls,
  buildRedeemDigest,
  type CollabRefundEvmDigestParams,
  type CollabRefundEvmTypedData,
  type CoordinatorCall,
  type Eip2612PermitParams,
  type ExecuteAndCreateWithPermit2Params,
  encodeExecuteAndCreateWithPermit2,
  encodeRedeemAndExecute,
  encodeRefundTo,
  PERMIT2_ADDRESS,
  type Permit2FundingParams,
  type Permit2SignedFundingCallData,
  type RedeemAndExecuteCallData,
  type RedeemAndExecuteParams,
  type RedeemDigestParams,
  type RefundToParams,
} from "./evm/index.js";
// Re-export types from redeem module
export type {
  ClaimGaslessResult,
  ClaimResult,
  CoordinatorClaimData,
  EthereumClaimData,
} from "./redeem/index.js";

/** How an EVM-targeted swap has to be claimed (see `#classifyEvmClaim`). */
interface EvmClaimClassification {
  targetTokenAddr: string;
  dexSwapNeeded: boolean;
  bridgeTargetChain: string | undefined;
  bridgeTargetToken: string | undefined;
  isBridge: boolean;
  isCctpBridge: boolean;
  isSolanaBridge: boolean;
  arbitrumHubClaim: boolean;
}

/** A support agent's Nostr identity */
export interface SupportAgentInfo {
  npub: string;
}

function isStatusResponse(value: unknown): value is StatusResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "healthy" in value &&
    "services" in value
  );
}

export interface RecoverSwapsOptions {
  /** Derivation index to start scanning from. Defaults to 0 on the server. */
  startIndex?: number;
}

export interface RecoverSwapsResult {
  /** Recovered swaps stored locally. */
  swaps: StoredSwap[];
  /** @deprecated Legacy compatibility field from the API. Prefer `nextIndex`. */
  highestIndex: number;
  /** Derivation index to use for the next new swap. */
  nextIndex: number;
  /** Last derivation index scanned by the server. */
  scannedUntil: number;
  /** True when scanning stopped due to the recovery gap limit. */
  complete: boolean;
}

export interface RecoverAllSwapsOptions {
  /** Derivation index to start scanning from. Defaults to 0. */
  startIndex?: number;
}

export type RecoverAllSwapsStopReason = "complete" | "error";

export interface RecoverAllSwapsResult {
  /** Recovered swaps stored locally, de-duplicated by swap ID. */
  swaps: StoredSwap[];
  /** Derivation index to use for the next new swap. */
  nextIndex: number;
  /** Last derivation index scanned by the server, or null if no scan succeeded. */
  scannedUntil: number | null;
  /** True when recovery stopped because the server reported completion. */
  complete: boolean;
  /** Why recovery stopped. */
  stoppedReason: RecoverAllSwapsStopReason;
  /** Number of successful recovery scans performed. */
  scans: number;
  /** Error message when recovery stopped due to an error. */
  errorMessage?: string;
  /** Original error when recovery stopped due to an error. */
  error?: unknown;
}

/** Result of attempting a refund */
export interface RefundResult {
  /** Whether the refund was successful */
  success: boolean;
  /** Human-readable message about the refund status */
  message: string;
  /** Raw transaction hex (for on-chain refunds) */
  txHex?: string;
  /** Transaction ID (for on-chain refunds) */
  txId?: string;
  /** Amount being refunded in satoshis (after fees) */
  refundAmount?: bigint;
  /** Fee paid in satoshis */
  fee?: bigint;
  /** Whether the transaction was broadcast to the network */
  broadcast?: boolean;
  /** The HTLC address we computed locally (for debugging) */
  htlcAddress?: string;
  /** The HTLC address reported by the server (for debugging) */
  serverHtlcAddress?: string;
  /** EVM refund data (for evm_to_arkade and evm_to_btc swaps) */
  evmRefundData?: {
    /** Address to send the refund transaction to (coordinator or HTLC) */
    to: string;
    /** ABI-encoded calldata for the refund call */
    data: string;
    /** Whether the timelock has already expired (refund is available) */
    timelockExpired: boolean;
    /** Unix timestamp when the timelock expires */
    timelockExpiry: number;
    /**
     * Where the refund pays out: the depositor on the coordinator path,
     * which for a gasless swap is the SDK's own key, not the wallet that
     * submits the transaction.
     */
    recipient?: string;
  };
}

/** Options for on-chain refund */
export interface OnchainRefundOptions {
  /** Destination address to receive refunded BTC */
  destinationAddress: string;
  /** Fee rate in satoshis per virtual byte (default: 2) */
  feeRateSatPerVb?: number;
  /** If true, only build the transaction without broadcasting (default: false) */
  dryRun?: boolean;
}

/** Options for Arkade (off-chain) refund */
export interface ArkadeRefundOptions {
  /** Destination Arkade address to receive refunded BTC */
  destinationAddress: string;
  /** Arkade server URL (optional, uses default based on network) */
  arkadeServerUrl?: string;
}

/** Options for EVM refund via coordinator */
export interface EvmRefundOptions {
  /**
   * Whether to use collaborative refund (server cosigns + submits, gasless, no timelock wait).
   * When false/undefined, the refund requires timelock expiry and the caller submits the tx.
   * @default false
   */
  collaborative?: boolean;
  /**
   * Lets the refund be built from the chain: the locked amount is read off
   * the funding tx's `SwapCreated` log. The server is asked for another
   * funding txid only when none the client knows yields a receipt, and for
   * calldata once the chain path has failed. Its `waitForReceipt` must return
   * the receipt's logs, its `getTransaction` must reject for a hash the node
   * does not know, and it must be on the swap's chain.
   */
  signer?: EvmSigner;
}

/** The HTLC is no longer open on-chain, so no refund can be built for it. */
class HtlcNotActiveError extends Error {}

/** Attempts to write a rehash record before giving up. */
const REHASH_RECORD_ATTEMPTS = 3;
const REHASH_RECORD_RETRY_MS = 100;

/**
 * A rehash went out (and may be mined) but this client could not record
 * the terms the lock now has. A refund built without the record would
 * target the old lock; `record` is what should have been stored.
 */
export class RehashNotRecordedError extends Error {
  constructor(
    public readonly swapId: string,
    public readonly record: EvmRehashRecord,
    public readonly cause: unknown,
  ) {
    super(
      `Rehash ${record.txid} for swap ${swapId} moves the lock to ${record.hashLock} (timelock ${record.timelock}), but the swap storage refused to record it: ${errorMessage(cause)}. Keep these terms; a refund built without them targets a lock that no longer exists.`,
    );
  }
}

/** The funding tx could not be read from the chain; another txid may work. */
class FundingTxUnavailableError extends Error {}

// A funding still in the mempool has nothing to refund yet, and a mined one
// answers in one round trip, so a pending hash must not hold the refund.
const FUNDING_RECEIPT_WAIT_MS = 30_000;

/**
 * How long `fundSwap` waits for the server to take the funding hint. The
 * funding is done by then; the hint only shortens the server's detection.
 */
const FUNDING_HINT_TIMEOUT_MS = 5_000;
/**
 * How often the funding hint is re-sent while the server answers 404 "not
 * mined yet": its node may trail the client's by a block or two, or still be
 * on a competing block at the head. Three attempts, a few seconds apart.
 */
const FUNDING_HINT_ATTEMPTS = 3;
const FUNDING_HINT_RETRY_DELAY_MS = 4_000;

/**
 * The first part of an error body, for a log line. `fetchWithTimeout` only
 * bounds the headers; a body that never ends must not hang the caller, so
 * the read gets its own deadline and the text is cut short.
 */
async function readBodyBounded(
  resp: Response,
  timeoutMs: number,
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve("<body not read in time>"), timeoutMs);
  });
  try {
    const text = await Promise.race([resp.text(), deadline]);
    return text.length > 500 ? `${text.slice(0, 500)}…` : text;
  } catch (error) {
    return `<body unreadable: ${error instanceof Error ? error.message : String(error)}>`;
  } finally {
    clearTimeout(timer);
  }
}
/**
 * Gas limit for a plain native lock (`HTLCNative.create`), with
 * headroom; the unused part is not charged.
 */
const NATIVE_LOCK_GAS = 250_000n;
/**
 * Fallback gas limit for a Permit2 funding tx when the signer cannot
 * estimate. Permit2 transfer + a two-hop Uniswap V3 route + HTLC creation
 * measured ~504k on Arbitrum (the old 500k cap ran out of gas there), so
 * leave headroom for three hops.
 */
const PERMIT2_FUND_GAS = 1_000_000n;
/** Fallback gas limit for an HTLC refund when the signer cannot estimate. */
const REFUND_GAS = 500_000n;

function withDeadline<T>(
  promise: Promise<T>,
  ms: number,
  what: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(what)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

/** The Rust SDK's ceiling on a recovered next_index (rust-sdk client/api.rs). */
const RECOVERY_MAX_NEXT_INDEX = 10_000_000 + 1_000;

/** A key index the swap derivation path can take (`{index}'`). */
function isHardenedIndex(index: number): boolean {
  return Number.isSafeInteger(index) && index >= 0 && index < 0x80000000;
}

function sameEvmKey(a: string, b: string): boolean {
  return (
    a.replace(/^0x/, "").toLowerCase() === b.replace(/^0x/, "").toLowerCase()
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * A contract read must answer with exactly one ABI word; anything else means
 * the node does not hold the contract, or the transport failed.
 */
function collabRefundPath(label: string): CollabRefundEvmPath {
  if (label === "direct" || label === "coordinator") return label;
  return "unavailable";
}

function collabRefundUnavailable(
  swapId: string,
  params: CollabRefundEvmParams,
): string {
  return `Collaborative refund is not available for swap ${swapId}: it locks on ${params.htlcKind} HTLC v${params.htlcVersion}, which supports no early refund. Refund after the timelock (${new Date(params.timelock * 1000).toISOString()}) instead.`;
}

/**
 * The message the depositor signs (EIP-191 / `personal_sign`) to authorize
 * moving swap `swapId` to the invoice with `paymentHash` (0x-prefixed hex).
 * Must match the server's `rehash_evm::authorization_message`.
 */
export function rehashAuthorizationMessage(
  swapId: string,
  paymentHash: string,
): string {
  const hash = `0x${paymentHash.replace(/^0x/, "").toLowerCase()}`;
  return `Satora rehash\nswap: ${swapId}\ninvoice payment hash: ${hash}`;
}

/**
 * How much later than the advertised `newTimelock` a signed one may be: a
 * rehash signed for this invoice earlier keeps its timelock, and the clock
 * moved on since the params were fetched.
 */
const REHASH_TIMELOCK_TOLERANCE_SECS = 3600;

/**
 * The refund address the Permit2 funding witness binds: the depositor on a
 * deployment that keys locks under it (HTLCErc20 v7 / HTLCNative v2), the
 * coordinator before. Permit2 rejects a witness signed for the wrong one.
 */
/** The lock-generation context of a checked funding, for the witness. */
function checkedRefundContext(checked: CheckedFunding): {
  coordinator_address: string;
  htlc_kind?: string;
  htlc_version?: number;
} {
  return {
    coordinator_address: checked.coordinator,
    htlc_kind: checked.htlcKind,
    htlc_version: checked.htlcVersion,
  };
}

function permit2RefundAddress(
  serverData: {
    coordinator_address: string;
    htlc_kind?: string;
    htlc_version?: number;
  },
  depositorAddress: string | undefined,
): string {
  if (!depositorIsSender(serverData.htlc_kind, serverData.htlc_version)) {
    return serverData.coordinator_address;
  }
  if (!depositorAddress) {
    throw new Error(
      `This swap locks on ${serverData.htlc_kind} HTLC v${serverData.htlc_version}, whose Permit2 witness names the depositor; pass the funding wallet's address`,
    );
  }
  return depositorAddress;
}

/**
 * The depositor authorized one payment hash; the lock may move only there,
 * and only for about as long as the server advertised. A server answer for
 * any other hash, or a far longer lock, is refused before anything is sent.
 */
function ensureRehashMatchesRequest(
  signature: RehashEvmSignature,
  paymentHash: string,
  params: RehashEvmParams,
): void {
  const signed = `0x${normalizeBytes32(signature.newPreimageHash)}`;
  if (signed !== `0x${normalizeBytes32(paymentHash)}`) {
    throw new Error(
      `The server signed a rehash to ${signed}, not to the invoice's payment hash ${paymentHash}`,
    );
  }
  if (
    signature.newTimelock >
    params.newTimelock + REHASH_TIMELOCK_TOLERANCE_SECS
  ) {
    throw new Error(
      `The server signed a rehash with timelock ${signature.newTimelock}, later than the advertised ${params.newTimelock}`,
    );
  }
  if (
    signature.htlcAddress.toLowerCase() !== params.htlcAddress.toLowerCase() ||
    `0x${normalizeBytes32(signature.preimageHash)}` !==
      `0x${normalizeBytes32(params.preimageHash)}`
  ) {
    throw new Error(
      "The server signed a rehash for another lock than the swap's",
    );
  }
}

/** This swap's lock as the chain shows it, after the moves this client made. */
type OwnEvmLock = SwapCreatedLog & { htlcAddress: string; chainId: number };

/**
 * A rehash moves whichever lock its terms name. A server that named another
 * lock of the same depositor, one it can claim, would have the user move
 * that lock to the new invoice's hash; paying the small invoice would then
 * hand it the preimage. Every term the server names must be this swap's.
 */
function ensureLockIsOwn(
  lock: OwnEvmLock,
  named: {
    htlcAddress: string;
    chainId: number;
    preimageHash: string;
    amount: string;
    token: string;
    sender?: string;
    claimAddress: string;
    timelock: number;
  },
  what: string,
): void {
  const native = lock.token === NATIVE_TOKEN_ADDRESS.toLowerCase();
  const mismatches = [
    named.htlcAddress.toLowerCase() !== lock.htlcAddress.toLowerCase() &&
      "htlc address",
    named.chainId !== lock.chainId && "chain",
    `0x${normalizeBytes32(named.preimageHash)}` !== lock.preimageHash &&
      "preimage hash",
    BigInt(named.amount) !== lock.amount && "amount",
    // A native lock keys a zero asset word whatever the server calls it.
    !native && named.token.toLowerCase() !== lock.token && "token",
    named.sender !== undefined &&
      named.sender.toLowerCase() !== lock.refundAddress &&
      "sender",
    named.claimAddress.toLowerCase() !== lock.claimAddress && "claim address",
    named.timelock !== lock.timelock && "timelock",
  ].filter(Boolean);
  if (mismatches.length > 0) {
    throw new Error(
      `${what} another lock than this swap's own (${mismatches.join(", ")} differ from the lock its funding tx created); refusing to move it`,
    );
  }
}

/** `rehash` on the HTLC the server signed for, ERC20 or native. */
function rehashCallData(signature: RehashEvmSignature): {
  to: string;
  data: string;
} {
  const terms = {
    preimageHash: signature.preimageHash,
    amount: BigInt(signature.amount),
    timelock: signature.timelock,
    newPreimageHash: signature.newPreimageHash,
    newTimelock: signature.newTimelock,
    v: signature.v,
    r: signature.r,
    s: signature.s,
  };
  return signature.htlcKind === "native"
    ? encodeHtlcNativeRehashCallData(signature.htlcAddress, terms)
    : encodeHtlcErc20RehashCallData(signature.htlcAddress, {
        ...terms,
        token: signature.token,
      });
}

/** `refundBySig` on the HTLC the server signed for, ERC20 or native. */
function refundBySigCallData(signature: CollabRefundEvmSignature): {
  to: string;
  data: string;
} {
  const terms = {
    preimageHash: signature.preimageHash,
    amount: BigInt(signature.amount),
    timelock: signature.timelock,
    v: signature.v,
    r: signature.r,
    s: signature.s,
  };
  return signature.htlcKind === "native"
    ? encodeHtlcNativeRefundBySigCallData(signature.htlcAddress, terms)
    : encodeHtlcErc20RefundBySigCallData(signature.htlcAddress, {
        ...terms,
        token: signature.token,
      });
}

function decodeCallWord(result: string, what: string): bigint {
  const clean = result.replace(/^0x/i, "");
  if (clean.length !== 64) {
    throw new Error(
      `${what} returned ${clean.length === 0 ? "no data" : "malformed data"}; the node may not hold the contract`,
    );
  }
  return BigInt(`0x${clean}`);
}

function uniqueAddresses(values: (string | null | undefined)[]): string[] {
  return [
    ...new Set(values.flatMap((value) => (value ? [value.toLowerCase()] : []))),
  ];
}

/**
 * Simulates, sends and confirms one call from `signer`, returning the hash
 * that mined. `waitForReceipt` follows wallet replacements, and a cancel
 * mines with status success without running the call, so a replacement
 * counts only when it is the same call repriced.
 */
async function sendCall(
  signer: EvmSigner,
  call: { to: string; data: string },
  label: string,
  options: {
    fallbackGas?: bigint;
    /** Runs once the tx is broadcast, before waiting for its receipt. */
    onSent?: (hash: string) => Promise<void>;
  } = {},
): Promise<string> {
  await simulateTransaction(signer, call, label);
  const sent = await signer.sendTransaction({
    to: call.to,
    data: call.data,
    type: txTypeFor(signer.chainId),
    gas: await gasLimitFor(signer, call, options.fallbackGas ?? REFUND_GAS),
  });
  await options.onSent?.(sent);
  const receipt = await signer.waitForReceipt(sent);
  if (receipt.status !== "success") {
    const reason = await getRevertReason(signer, sent, receipt.blockNumber);
    throw new Error(`${label} reverted: ${reason}`);
  }
  const mined = receipt.transactionHash || sent;
  if (
    mined.toLowerCase() !== sent.toLowerCase() &&
    !(await isSameCall(signer, mined, call))
  ) {
    throw new Error(
      `${label} ${sent} was replaced by ${mined}, which is not the same call; the wallet may have cancelled it`,
    );
  }
  return mined;
}

async function isSameCall(
  signer: EvmSigner,
  hash: string,
  call: { to: string; data: string },
): Promise<boolean> {
  try {
    const tx = await signer.getTransaction(hash);
    return (
      tx?.to?.toLowerCase() === call.to.toLowerCase() &&
      tx.input.toLowerCase() === call.data.toLowerCase()
    );
  } catch {
    return false;
  }
}

function dedupeTxids(txids: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const txid of txids) {
    if (!txid || seen.has(txid.toLowerCase())) continue;
    seen.add(txid.toLowerCase());
    unique.push(txid);
  }
  return unique;
}

/** The EVM lock's hash as this client fixed it, if it has it. */
function clientHashLockOf(stored: StoredSwap): string | undefined {
  switch (stored.response.direction) {
    case "evm_to_lightning":
      return stored.lightningPaymentHash?.hash;
    case "evm_to_bitcoin":
    case "evm_to_arkade":
      return stored.preimageHash
        ? `0x${normalizeBytes32(stored.preimageHash)}`
        : undefined;
    default:
      return undefined;
  }
}

/** The EVM lock's hash as a swap response names it. */
function evmHashLockOf(swap: GetSwapResponse): string {
  const named = swap as { evm_hash_lock?: string; hash_lock?: string };
  const hash =
    swap.direction === "evm_to_bitcoin" ? named.evm_hash_lock : named.hash_lock;
  if (!hash) throw new Error(`Swap ${swap.id} names no EVM hash lock`);
  return hash;
}

function evmSourceLeg(stored: StoredSwap) {
  const rehashes = stored.evmRehashes?.length ? stored.evmRehashes : undefined;
  const swap = stored.response as
    | (EvmToArkadeSwapResponse & { direction: "evm_to_arkade" })
    | (EvmToBitcoinSwapResponse & { direction: "evm_to_bitcoin" })
    | (EvmToLightningSwapResponse & { direction: "evm_to_lightning" });
  return {
    chainId: swap.evm_chain_id,
    htlcAddress: swap.evm_htlc_address,
    // The hash the lock was created under: the one this client fixed when
    // it has it (the server's copy is only a fallback for a swap recovered
    // without it, and switches to the current hash once a rehash is
    // confirmed). The funding tx's SwapCreated is under the first hash, and
    // the rehashes are followed from there.
    hashLock:
      rehashes?.[0]?.fromHashLock ??
      clientHashLockOf(stored) ??
      (swap.direction === "evm_to_bitcoin"
        ? swap.evm_hash_lock
        : swap.hash_lock),
    claimAddress: swap.server_evm_address,
    timelock: rehashes?.at(-1)?.timelock ?? swap.evm_refund_locktime,
    // This client's own record first, then the server's copy (which names
    // the rehash tx once a rehash is confirmed; that one carries no
    // SwapCreated and is skipped as unavailable).
    fundTxids: dedupeTxids([stored.evmFundTxid, swap.evm_fund_txid]),
    rehashes,
    // The server names the coordinator on the Lightning direction only.
    coordinatorAddress:
      stored.evmCoordinatorAddress ??
      (swap.direction === "evm_to_lightning"
        ? swap.evm_coordinator_address
        : undefined),
    // Read from the creation terms first, which a server refresh cannot
    // rewrite; a swap recorded before they named the version falls back to
    // the server's copy.
    depositorIsSender:
      stored.evmFundingTerms?.htlcVersion !== undefined
        ? depositorIsSender(
            stored.evmFundingTerms.htlcKind,
            stored.evmFundingTerms.htlcVersion,
          )
        : depositorIsSender(swap.evm_htlc_kind, swap.evm_htlc_version),
  };
}

/**
 * Whether the swap's creation terms name a direct native lock: an HTLCNative
 * the wallet funds itself, with the native placeholder where a coordinator
 * would be. Older SDKs recorded that wallet as `evmCoordinatorAddress`; on
 * such a swap the record names the sender, not a coordinator, and must not
 * fail the coordinator check on a retry. Read from the creation terms, which
 * a server refresh cannot rewrite.
 */
function isDirectNativeLock(terms: EvmFundingTerms): boolean {
  return (
    terms.htlcKind === "native" &&
    terms.coordinator.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase()
  );
}

/**
 * Whether a receipt proves its tx created no lock under `hashLock`: its logs
 * are there and none is a `SwapCreated` under that hash, on any contract and
 * with any terms. A receipt without logs proves nothing.
 */
function provesNoLockUnder(receipt: TxReceipt, hashLock: string): boolean {
  if (receipt.logs === undefined) return false;
  const hash = `0x${normalizeBytes32(hashLock)}`;
  return !receipt.logs.some(
    (log) =>
      log.topics.some((topic) => `0x${normalizeBytes32(topic)}` === hash) ||
      decodeSwapCreatedLog(log)?.preimageHash === hash,
  );
}

/** Result of a collaborative EVM refund */
export interface CollabRefundEvmResult {
  /** Swap ID */
  id: string;
  /** On-chain transaction hash */
  txHash: string;
  /** Success message */
  message: string;
}

/** Parameters for building CollabRefund EIP-712 typed data (returned by getCollabRefundEvmParams) */
export interface CollabRefundEvmParams {
  /** HTLCCoordinator contract address (EIP-712 verifyingContract) */
  coordinatorAddress: string;
  /** Server's signer EOA address (the `caller` field in the EIP-712 struct) */
  serverSignerAddress: string;
  /** Preimage hash (0x-prefixed, 32-byte hex) */
  preimageHash: string;
  /** WBTC amount locked in the HTLC (decimal string) */
  amount: string;
  /** WBTC token address */
  token: string;
  /** Claim address (server's EVM address) */
  claimAddress: string;
  /** HTLC timelock (unix timestamp) */
  timelock: number;
  /** EVM chain ID */
  chainId: number;
  /** Token the depositor receives (always the BTC-pegged HTLC token, tBTC/WBTC) — the EIP-712 `sweepToken` field */
  sweepToken: string;
  /** Minimum output amount for the sweep — the EIP-712 `minAmountOut` field */
  minAmountOut: string;
  /** keccak256(abi.encode(calls)) for the exact calls array signed in CollabRefund */
  callsHash: string;
  /**
   * EIP-712 domain version of the coordinator at `coordinatorAddress`.
   * Absent on servers predating the field — treat as 3.
   */
  coordinatorVersion?: number;
  /** The HTLC the swap locks on. */
  htlcAddress: string;
  /** Its `VERSION` (HTLCErc20 v7 / HTLCNative v2 refund directly). */
  htlcVersion: number;
  /** `"erc20"` or `"native"`. */
  htlcKind: string;
  /**
   * How this swap refunds early: `"direct"` (the depositor sends
   * `refundBySig` with the server's signature), `"coordinator"` (the
   * depositor signs `CollabRefund`, the server submits), or
   * `"unavailable"` (wait for the timelock).
   */
  refundPath: CollabRefundEvmPath;
}

/** See {@link CollabRefundEvmParams.refundPath}. */
export type CollabRefundEvmPath = "direct" | "coordinator" | "unavailable";

/**
 * The server's `Refund` signature for a direct collaborative refund, with
 * the exact lock terms it covers. Only `sender` may submit it.
 */
export interface CollabRefundEvmSignature {
  id: string;
  htlcAddress: string;
  htlcVersion: number;
  htlcKind: string;
  chainId: number;
  preimageHash: string;
  amount: string;
  token: string;
  /** The depositor the signature is bound to as `msg.sender`. */
  sender: string;
  claimAddress: string;
  timelock: number;
  v: number;
  r: string;
  s: string;
}

/**
 * A stuck EVM → Lightning swap's lock, as the server would move it to a new
 * invoice (`GET /rehash-evm/params`).
 */
export interface RehashEvmParams {
  id: string;
  htlcAddress: string;
  htlcVersion: number;
  htlcKind: string;
  chainId: number;
  preimageHash: string;
  amount: string;
  token: string;
  /** The depositor the lock was created under, when the server recorded it. */
  sender?: string;
  claimAddress: string;
  timelock: number;
  /** The timelock a rehash signed now would continue under. */
  newTimelock: number;
  /** The new invoice may ask for at most this many sats. */
  maxInvoiceAmountSats: number;
  /** The new invoice must stay valid at least this long (seconds). */
  minInvoiceValiditySecs: number;
}

/**
 * The server's `Rehash` signature with the exact `rehash` arguments it is
 * valid for; only `sender` may submit it.
 */
export interface RehashEvmSignature {
  id: string;
  htlcAddress: string;
  htlcVersion: number;
  htlcKind: string;
  chainId: number;
  preimageHash: string;
  amount: string;
  token: string;
  sender: string;
  claimAddress: string;
  timelock: number;
  newPreimageHash: string;
  newTimelock: number;
  v: number;
  r: string;
  s: string;
}

/** Result of retrying a stuck EVM → Lightning swap with a new invoice. */
export interface RetrySwapWithInvoiceResult {
  id: string;
  /** The `rehash` transaction. */
  txHash: string;
  /** The payment hash of the new invoice; the lock continues under it. */
  newPreimageHash: string;
  newTimelock: number;
}

export interface ContinueRefundedEvmSwapInfo {
  eligible: boolean;
  reason?: string;
  smartAccountAddress?: string;
  token?: {
    chain: Chain;
    address: string;
    symbol: string;
    decimals: number;
  };
  amount?: string;
  balance?: string;
  oldSwap?: GetSwapResponse;
}

/** What a continued swap pays out to. */
export type ContinueTarget = "bitcoin" | "arkade" | "lightning";

export interface ContinueRefundedEvmSwapResult {
  oldSwapId: string;
  newSwapId: string;
  txHash: string;
  userOpHash: string;
  smartAccountAddress: string;
  amount: string;
  token: {
    chain: Chain;
    address: string;
    symbol: string;
    decimals: number;
  };
}

/** General refund options — the method picks the right variant based on swap type */
export type RefundOptions =
  | OnchainRefundOptions
  | ArkadeRefundOptions
  | EvmRefundOptions;

/** Options for Arkade (off-chain) claim */
export interface ArkadeClaimOptions {
  /** Destination Arkade address to receive claimed BTC */
  destinationAddress: string;
  /** Arkade server URL (optional, uses default based on network) */
  arkadeServerUrl?: string;
  /**
   * If the VTXO has not been indexed yet (status `not_funded`), keep
   * polling for up to this many milliseconds before giving up. The
   * server-funded WS update can race ahead of the Arkade indexer; a
   * short wait absorbs that lag without surfacing a transient error.
   * Set to `0` to fail immediately. Default: 30_000.
   */
  waitForVtxoMs?: number;
}

/** Options for claiming a swap */
export interface ClaimOptions {
  /** Wallet that submits an EVM claim and pays gas when sponsorship is unavailable. */
  signer?: EvmSigner;
  /**
   * @deprecated For Arkade-to-EVM swaps, the destination is now set at swap creation time
   * and stored on the server. This option is ignored for arkade_to_evm swaps.
   */
  destination?: string;
  /**
   * Bitcoin destination address for on-chain claims (evm_to_bitcoin and
   * lightning_to_bitcoin); falls back to the address the swap was created with.
   * Not allowed when the swap stores Bitcoin payout recipients: those are paid.
   */
  destinationAddress?: string;
  /**
   * Fee rate in sat/vB for on-chain Bitcoin claims (default: the explorer's
   * two-block estimate, at least 2). For a swap with stored payout recipients
   * it must be above zero; the committed fee is raised out of surplus to meet
   * it, up to the 100,000-sat payout fee cap.
   */
  feeRateSatPerVb?: number;
  /** Relay policy supplied by an operator when the explorer does not expose it. */
  minimumRelayFeeRateSatPerVb?: number;
  /**
   * For EVM-to-Bitcoin claims: if the funding (HTLC) output has not been
   * indexed by the block explorer yet, keep polling for up to this many
   * milliseconds before giving up. The server can broadcast the funding tx
   * just before the client tries to claim, so the explorer/indexer races
   * behind; a short wait absorbs that lag without surfacing a transient
   * error. Set to `0` to fail immediately. Default: 30_000.
   */
  waitForFundingMs?: number;
  /**
   * For EVM-to-Bitcoin claims: how many times to retry broadcasting the
   * claim transaction on transient failures (e.g. the broadcast node has
   * not seen the funding tx yet). Default: 5.
   */
  broadcastRetries?: number;
  /**
   * Optional non-EVM bridge recipient (e.g. a Solana base58 SPL pubkey).
   * Required when the swap's `bridge_target_chain` is non-EVM, since the
   * EIP-712 `destination` field can only carry an EVM address. Forwarded
   * to both `redeem-and-swap-calldata` and `claim-gasless` so the rebuilt
   * `calls_hash` matches.
   *
   * For Solana: this is the recipient's USDC **associated token account
   * (ATA)** — derive it from the wallet pubkey before passing.
   */
  bridgeRecipient?: string;
  /**
   * Optional Solana wallet pubkey, supplied alongside `bridgeRecipient`
   * when the recipient's USDC ATA does **not** yet exist. Triggers the
   * extended 65-byte forwarding hookData so Circle creates the ATA at
   * mint time. Omit when the ATA already exists.
   */
  bridgeRecipientWallet?: string;
}

/** Result of getting EVM funding call data */
export interface EvmFundingCallData {
  /** Call data for approving token spend (ERC20 approve) */
  approve: {
    /** Token contract address to call */
    to: string;
    /** Encoded approve(spender, amount) call data */
    data: string;
  };
  /** Call data for creating the swap (from server) */
  createSwap: {
    /** HTLC contract address to call */
    to: string;
    /** Encoded createSwap call data (from server) */
    data: string;
  };
}

/** Internal type for VHTLC claim/refund parameters extracted from a stored swap. */
interface ArkadeVhtlcParams {
  userSecretKey: string;
  userPubKey: string;
  lendaswapPubKey: string;
  arkadeServerPubKey: string;
  vhtlcAddress: string;
  refundLocktime: number;
  unilateralClaimDelay: number;
  unilateralRefundDelay: number;
  unilateralRefundWithoutReceiverDelay: number;
  network: string;
  preimage: string;
  preimageHash: string;
  arkadeHtlcScriptVersion?: number;
}

type BaseUnitAmount = bigint;
type AmountInput = number | BaseUnitAmount;

const serializeAmountInput = (
  amount: AmountInput | undefined,
): string | undefined => (amount == null ? undefined : amount.toString());

/** Parameters for {@link Client.getQuote}. */
export interface GetQuoteParams {
  /** Source blockchain (e.g. "Arkade", "Polygon", "Bitcoin"). */
  sourceChain: Chain;
  /** Source token: contract address for EVM tokens, or "btc" for BTC. */
  sourceToken: string;
  /** Target blockchain. */
  targetChain: Chain;
  /** Target token: contract address for EVM tokens, or "btc" for BTC. */
  targetToken: string;
  /** Amount in smallest unit of source token (mutually exclusive with targetAmount). */
  sourceAmount?: AmountInput;
  /** Amount in smallest unit of target token (mutually exclusive with sourceAmount). */
  targetAmount?: AmountInput;
  /** Optional referral code to apply referral pricing to the quote. */
  referralCode?: string;
  /**
   * Optional per-swap fee surcharge in basis points
   * (0..=max_extra_fee_bps configured on the matching developer key).
   * Must be passed identically here and on the corresponding createSwap
   * so the quoted fee matches what's charged.
   */
  extraFees?: number;
  /**
   * Optional promo code. Its rate replaces the base fee, and
   * its cap may lift the route maximum. Pass it identically on the quote
   * and the create. Rejected (400) when unknown, expired, used up, or the
   * swap is larger than it allows.
   */
  promoCode?: string;
  /**
   * Optional Lightning destination (BOLT11 invoice, lightning address or
   * LNURL) for Arkade/EVM → Lightning quotes. When set, the quote is served
   * by `/quote/lightning-send` and prices the swap with the provider's
   * REAL Lightning send fee for that exact payment instead of the flat
   * network-fee estimate. Invoices pin the payout (amount params are
   * ignored); addresses/LNURLs use the provided source or target amount.
   * Ignored for any other pair; on failure the quote silently falls back
   * to the estimate.
   */
  lightningDestination?: string;
  /**
   * Optional ATA-existence hint for non-EVM CCTP destinations
   * (Solana). `true` = recipient has no USDC ATA yet, `false` =
   * recipient already holds USDC. Omit to let the backend fall back
   * to its conservative default.
   */
  bridgeRecipientSetup?: boolean;
}

/** Source chains `/quote/lightning-send` can price. */
export type LightningSendSourceChain =
  | "Arkade"
  | "Bitcoin"
  | "1"
  | "137"
  | "42161"
  | "30"
  | "31";

/**
 * Parameters for {@link Client.getLightningSendQuote}. Exactly one of the
 * destination fields must be set; `lightningAddress`/`lnurl` additionally
 * require exactly one of the amount fields.
 */
export interface GetLightningSendQuoteParams {
  /**
   * Source chain of the swap: "Arkade" (default), "Bitcoin" (on-chain)
   * or an EVM chain id ("137", "1", "42161"). EVM sources also need
   * `sourceToken`.
   */
  sourceChain?: LightningSendSourceChain;
  /** ERC-20 contract address of the source token (EVM sources only). */
  sourceToken?: string;
  /**
   * Total to lock on the source chain, in the source token's smallest
   * unit (sats for Arkade and Bitcoin, token units for EVM); mutually
   * exclusive with `targetAmountSats`. With `lightningAddress`/`lnurl`
   * fees are deducted from the Lightning payout (send-max). With
   * `lightningInvoice` (Arkade and Bitcoin only) it is a fixed lock: the
   * quote shows the split create would persist, surplus over invoice +
   * fees charged as network fee, or fails like create would.
   */
  sourceAmount?: bigint | number | string;
  /**
   * @deprecated Use `sourceAmount`. Arkade-only spelling of the source
   * amount in sats; ignored when `sourceAmount` is given.
   */
  sourceAmountSats?: number;
  /**
   * BOLT11 invoice the user wants paid; its amount pins the payout.
   * Combine with `sourceAmount` for a fixed lock.
   */
  lightningInvoice?: string;
  /** Lightning address (`user@domain`). */
  lightningAddress?: string;
  /** LNURL-pay string (`lnurl1...`). */
  lnurl?: string;
  /**
   * Amount the recipient should receive over Lightning in satoshis; fees
   * are added on top. With `lightningInvoice` it must match the invoice.
   */
  targetAmountSats?: number;
  /** Optional referral code (falls back to the client default). */
  referralCode?: string;
  /**
   * Optional per-swap fee surcharge in basis points
   * (0..=max_extra_fee_bps configured on the matching developer key).
   * Must be passed identically on the corresponding createSwap.
   */
  extraFees?: number;
  /**
   * Optional promo code. Its rate replaces the base fee, and
   * its cap may lift the route maximum. Pass it identically on the quote
   * and the create. Rejected (400) when unknown, expired, used up, or the
   * swap is larger than it allows.
   */
  promoCode?: string;
}

/**
 * Exact quote for a swap paying out over Lightning. Amounts in sats unless
 * noted.
 */
export interface LightningSendQuote {
  /**
   * Total the user locks on the source chain (payout + fees), in the
   * source token's smallest unit: sats for Arkade, token units for EVM.
   */
  sourceAmount: string;
  /**
   * @deprecated Use `sourceAmount`. Set only for Arkade sources, where the
   * source unit is sats; `undefined` for EVM sources (token units).
   */
  sourceAmountSats?: number;
  /** Paid out on the Lightning invoice. */
  targetAmountSats: number;
  /** Protocol fee. */
  protocolFeeSats: number;
  /**
   * Network fee: the provider-quoted Lightning send fee (plus the server's
   * HTLC claim gas for EVM sources).
   */
  networkFeeSats: number;
  /** Protocol fee rate (as decimal, e.g. 0.003 = 0.30%). */
  protocolFeeRate: number;
  /** Minimum payout for this route, in sats. */
  minAmountSats: number;
  /** Maximum payout for this route, in sats. */
  maxAmountSats: number;
  /**
   * Source tokens (human-readable units) per 1 BTC locked, as `/quote`
   * reports it. "1" for Arkade and Bitcoin sources, where the source is
   * already sats.
   */
  exchangeRate: string;
  /**
   * The promo code this quote was priced with, when `promoCode` was passed.
   * `protocolFeeRate` and `maxAmountSats` already include it.
   */
  promo?: AppliedPromo;
}

/**
 * Classify a raw Lightning destination string. Addresses contain `@`,
 * LNURLs are bech32 strings with the `lnurl` HRP, and anything else
 * starting with `ln` is treated as a BOLT11 invoice.
 */
function classifyLightningDestination(
  destination: string,
): "invoice" | "address" | "lnurl" | undefined {
  const d = destination.trim().toLowerCase();
  if (d.includes("@")) return "address";
  if (d.startsWith("lnurl1")) return "lnurl";
  if (d.startsWith("ln")) return "invoice";
  return undefined;
}

/**
 * Options for a sats-denominated (Arkade or on-chain Bitcoin) → Lightning
 * create from the generic `createSwap` inputs. A BOLT11 invoice pins the
 * payout (`targetAmount` is an optional cross-check; `sourceAmount` makes
 * it a fixed lock of exactly that many sats); an LNURL or lightning
 * address takes exactly one of the two.
 */
function satsToLightningOptions(
  options: CreateSwapOptions,
  sourceName: string,
): ArkadeToLightningSwapOptions {
  const destination = options.targetAddress;
  const kind = classifyLightningDestination(destination);
  const common = {
    referralCode: options.referralCode,
    extraFees: options.extraFees,
    promoCode: options.promoCode,
  };
  if (kind === "invoice") {
    if (options.sourceAmount != null && options.targetAmount != null) {
      throw new Error(
        "Provide at most one of sourceAmount (fixed lock) or targetAmount with a BOLT11 invoice destination",
      );
    }
    if (options.sourceAmount != null) {
      return {
        lightningInvoice: destination,
        sourceAmountSats: Number(options.sourceAmount),
        ...common,
      };
    }
    return {
      lightningInvoice: destination,
      ...(options.targetAmount != null
        ? { targetAmountSats: Number(options.targetAmount) }
        : {}),
      ...common,
    };
  }
  if ((options.sourceAmount == null) === (options.targetAmount == null)) {
    throw new Error(
      `Provide exactly one of sourceAmount (sats to lock on ${sourceName}) or targetAmount (sats to receive over Lightning) for ${sourceName} → Lightning swaps`,
    );
  }
  const amount =
    options.sourceAmount != null
      ? { sourceAmountSats: Number(options.sourceAmount) }
      : { targetAmountSats: Number(options.targetAmount) };
  if (kind === "lnurl") {
    return { lnurl: destination, ...amount, ...common };
  }
  return { lightningAddress: destination, ...amount, ...common };
}

const DEFAULT_BASE_URL = "https://api.satora.io/";

/**
 * Default Esplora URLs by network. Each list is tried in order, so an
 * outage of the primary explorer fails over to the next one.
 */
const DEFAULT_ESPLORA_URLS: Record<string, string[]> = {
  mainnet: ["https://mempool.space/api", "https://blockstream.info/api"],
  signet: ["https://mutinynet.com/api"],
  regtest: ["http://localhost:3000"],
};

/**
 * Default Electrum WebSocket endpoints by network — Satora's own Fulcrum for
 * mainnet, nothing elsewhere. Used when no `electrumWsUrl` is configured, so
 * Bitcoin lookups get push-driven funding detection out of the box; Esplora
 * remains the automatic fallback on any Electrum failure, so an outage of
 * this endpoint degrades to plain Esplora behavior rather than breaking.
 */
export const DEFAULT_ELECTRUM_WS_URLS: Record<string, string> = {
  mainnet: "wss://electrs.satora.io",
};

/** Configuration options for the Lendaswap client. */
export interface ClientConfig {
  /** The base URL of the Lendaswap API. */
  baseUrl: string;
  /**
   * Optional default referral code (`referral_id` on the swap backend).
   * If set, every quote (`getQuote`, `composeQuote`,
   * `getLightningSendQuote`) and every create (`createSwap` and the
   * direct `create*Swap` methods) that doesn't pass its own `referralCode`
   * uses this value, so quote and create are priced with the same fees.
   * Useful for SDK consumers that always attribute swaps to the same
   * developer key.
   */
  referralCode?: string;
  /** Optional default headers to send with SDK API requests. */
  defaultHeaders?: Record<string, string>;
  /**
   * Optional Esplora API URL(s) for Bitcoin lookups and broadcasting.
   * When a list is given, each URL is tried in order (fallback on failure).
   */
  esploraUrl?: string | string[];
  /**
   * Optional Electrum server WebSocket URL (e.g. "wss://electrs.satora.io").
   * Bitcoin lookups, broadcasts, and funding waits go to this server first —
   * with `blockchain.scripthash.subscribe` push notifications replacing
   * polling for funding detection. Esplora remains the fallback whenever the
   * Electrum server is unreachable or errors. Unset, mainnet defaults to
   * Satora's Fulcrum (see `DEFAULT_ELECTRUM_WS_URLS`); other networks stay
   * Esplora-only.
   */
  electrumWsUrl?: string;
  /** Optional Arkade server URL (e.g. "https://arkade.computer"). Falls back to network-based defaults. */
  arkadeServerUrl?: string;
  /**
   * Optional account-abstraction config (bundler + Gas Manager policy).
   * Required when using the CCTP-inbound flow; a clear error is thrown
   * on first CCTP API call if omitted.
   */
  aa?: AaConfig;
  /**
   * Optional Solana JSON-RPC URL, used to build and confirm the USDC burn of
   * a swap funded from Solana ({@link Client.fundSwapFromSolana}).
   */
  solanaRpcUrl?: string;
  /** Optional logger sink. The SDK is silent by default. */
  logger?: Logger;
  /** Minimum log level to emit. Defaults to `silent`. */
  logLevel?: LogLevel;
}

/**
 * Account-abstraction config baked into official npm builds (sponsored gas
 * for CCTP-inbound settlement and UserOp claims).
 */
function defaultAaConfig(): AaConfig | undefined {
  if (!DEFAULT_AA_BUNDLER_URL) return undefined;
  return {
    bundlerUrl: DEFAULT_AA_BUNDLER_URL,
    ...(DEFAULT_AA_POLICY_ID
      ? { paymasterPolicyId: DEFAULT_AA_POLICY_ID }
      : {}),
  };
}

/**
 * Builder for creating a Lendaswap client with a fluent API.
 *
 * The `build()` method is async and returns a fully initialized client.
 *
 * @example
 * ```ts
 * // Create client with new wallet (generates mnemonic)
 * const client = await Client.builder()
 *   .withSignerStorage(new IdbWalletStorage())
 *   .build();
 *
 * // Create client with existing mnemonic
 * const client = await Client.builder()
 *   .withSignerStorage(new IdbWalletStorage())
 *   .withMnemonic("abandon abandon abandon ...")
 *   .build();
 *
 * // Create client from a BIP32 extended private key (ephemeral — never persisted).
 * // Useful when the secret lives in an env var, KMS, or external secure store.
 * const client = await Client.builder()
 *   .withXprv("xprv9s21ZrQH143K...")
 *   .build();
 *
 * // Create client without storage (stateless, generates new mnemonic)
 * const client = await Client.builder().build();
 * ```
 */
export class ClientBuilder {
  #baseUrl: string = DEFAULT_BASE_URL;
  #referralCode?: string;
  #defaultHeaders?: Record<string, string>;
  #esploraUrl?: string | string[];
  #electrumWsUrl?: string;
  #arkadeServerUrl?: string;
  #signerStorage?: WalletStorage;
  #swapStorage?: SwapStorage;
  #mnemonic?: string;
  #xprv?: string;
  #aa?: AaConfig;
  #solanaRpcUrl?: string;
  #logger?: Logger;
  #logLevel?: LogLevel;

  /**
   * Sets the base URL for the API.
   * @param baseUrl - The base URL of the Lendaswap API.
   * @returns The builder instance for chaining.
   */
  withBaseUrl(baseUrl: string): this {
    this.#baseUrl = baseUrl;
    return this;
  }

  /**
   * Sets a default referral code for every quote (`getQuote`,
   * `composeQuote`, `getLightningSendQuote`) and every create
   * (`createSwap` and the direct `create*Swap` methods), so quote and
   * create are priced with the same fees. Per-call `referralCode` always
   * wins.
   * @returns The builder instance for chaining.
   */
  withReferralCode(referralCode: string): this {
    this.#referralCode = referralCode;
    return this;
  }

  /**
   * @deprecated Use {@link withReferralCode}. Kept as a backwards-compat
   * alias for SDK consumers that haven't migrated from the old
   * `X-Org-Code` model — both sides flow through the same per-call
   * `referral_code` plumbing now, so the default applies to every quote
   * and create exactly like {@link withReferralCode}.
   */
  withOrgCode(orgCode: string): this {
    return this.withReferralCode(orgCode);
  }

  /**
   * Sets default headers to send with SDK API requests.
   * @param headers - Headers merged into API requests made by the SDK.
   * @returns The builder instance for chaining.
   */
  withDefaultHeaders(headers: Record<string, string>): this {
    this.#defaultHeaders = {
      ...this.#defaultHeaders,
      ...headers,
    };
    return this;
  }

  /**
   * Sets the Esplora API URL(s) for Bitcoin lookups and broadcasting.
   *
   * Pass a list to enable fallback: each URL is tried in order until one
   * responds. If not set, network-based defaults are used.
   *
   * @param esploraUrl - Esplora API base URL, or a list tried in order.
   * @returns The builder instance for chaining.
   */
  withEsploraUrl(esploraUrl: string | string[]): this {
    this.#esploraUrl = esploraUrl;
    return this;
  }

  /**
   * Sets an Electrum server WebSocket URL (Fulcrum `ws`/`wss` port) for
   * Bitcoin chain access. It is preferred over Esplora for lookups and
   * broadcasts, and funding waits become push-driven via
   * `blockchain.scripthash.subscribe`. Esplora stays as the fallback.
   * If not set, mainnet defaults to Satora's Fulcrum
   * (see {@link DEFAULT_ELECTRUM_WS_URLS}); other networks stay Esplora-only.
   *
   * @param electrumWsUrl - e.g. `wss://electrs.satora.io`
   * @returns The builder instance for chaining.
   */
  withElectrumWsUrl(electrumWsUrl: string): this {
    this.#electrumWsUrl = electrumWsUrl;
    return this;
  }

  /**
   * Sets the Arkade server URL for VHTLC operations (claim, refund, amounts).
   *
   * If not set, defaults are used based on the network:
   * - bitcoin: https://arkade.computer
   * - signet: wa
   *
   * @param arkadeServerUrl - The Arkade server base URL.
   * @returns The builder instance for chaining.
   */
  withArkadeServerUrl(arkadeServerUrl: string): this {
    this.#arkadeServerUrl = arkadeServerUrl;
    return this;
  }

  /**
   * Sets the storage backend for signer data (mnemonic and key index).
   * @param storage - The storage implementation to use.
   * @returns The builder instance for chaining.
   */
  withSignerStorage(storage: WalletStorage): this {
    this.#signerStorage = storage;
    return this;
  }

  /**
   * Sets the storage backend for swap data.
   *
   * When configured, swaps will be automatically persisted after creation.
   *
   * @param storage - The swap storage implementation to use.
   * @returns The builder instance for chaining.
   */
  withSwapStorage(storage: SwapStorage): this {
    this.#swapStorage = storage;
    return this;
  }

  /**
   * Sets the mnemonic phrase to use for the signer.
   *
   * If provided, this mnemonic will be used instead of loading from storage
   * or generating a new one. The mnemonic will be persisted to storage if
   * storage is configured.
   *
   * @param mnemonic - The BIP39 mnemonic phrase (12, 15, 18, 21, or 24 words).
   * @returns The builder instance for chaining.
   */
  withMnemonic(mnemonic: string): this {
    this.#mnemonic = mnemonic;
    return this;
  }

  /**
   * Sets a BIP32 extended private key (xprv) to use for the signer.
   *
   * The xprv is treated as ephemeral: it is **never** persisted to signer
   * storage, even if storage is configured. The caller is responsible for
   * supplying it on every `build()` (e.g. from an env var, KMS, or vault).
   * Storage, if configured, is still used for the swap key index counter.
   *
   * Cannot be combined with `withMnemonic()`.
   *
   * @param xprv - The base58check-encoded extended private key.
   * @returns The builder instance for chaining.
   * @throws Error if `xprv` is empty or whitespace-only — fail fast on a
   *         misconfigured secret rather than silently falling back to storage.
   */
  withXprv(xprv: string): this {
    if (typeof xprv !== "string" || xprv.trim().length === 0) {
      throw new Error("withXprv() requires a non-empty xprv string");
    }
    this.#xprv = xprv;
    return this;
  }

  /**
   * Sets the account-abstraction config (bundler + Gas Manager policy).
   *
   * Official npm builds ship a baked-in default (Satora's sponsored
   * bundler + policy, the same values the hosted frontend uses); calling
   * this overrides it. Local/dev builds have no default, so this is
   * required when using the CCTP-inbound swap flow (any non-Arbitrum
   * EVM chain as the source). The settlement UserOp — `receiveMessage`
   * + `USDC.approve(Permit2)` + `executeAndCreateWithPermit2` — is
   * submitted via the Kernel smart account owned by the consumer's
   * connected wallet, sponsored by the Gas Manager so users need no
   * ETH on Arbitrum.
   *
   * @param aa - Bundler URL + paymaster policy id.
   * @returns The builder instance for chaining.
   */
  withAa(aa: AaConfig): this {
    this.#aa = aa;
    return this;
  }

  /**
   * Sets the Solana JSON-RPC URL used to fund swaps from Solana
   * ({@link Client.fundSwapFromSolana}): it fetches the blockhash, simulates
   * the USDC burn and confirms it. Public endpoints rate-limit hard; use a
   * dedicated one in production.
   */
  withSolanaRpcUrl(url: string): this {
    this.#solanaRpcUrl = url;
    return this;
  }

  /**
   * Sets the logger sink used by the SDK.
   *
   * The SDK is silent by default. Pair this with `withLogLevel()` to opt in
   * to runtime logs.
   */
  withLogger(logger: Logger): this {
    this.#logger = logger;
    return this;
  }

  /**
   * Sets the minimum log level emitted by the SDK.
   *
   * Defaults to `silent`.
   */
  withLogLevel(logLevel: LogLevel): this {
    this.#logLevel = logLevel;
    return this;
  }

  /**
   * Builds and returns a fully initialized Client instance.
   *
   * Initialization order:
   * 1. If `withXprv()` was called, use that xprv (ephemeral, never stored)
   * 2. Else if `withMnemonic()` was called, use that mnemonic
   * 3. Else if storage is configured and contains a mnemonic, load it
   * 4. Else generate a new mnemonic
   *
   * The mnemonic is persisted to storage if storage is configured. An xprv
   * is never persisted.
   *
   * @returns A promise that resolves to a fully initialized Client.
   * @throws Error if the provided mnemonic or xprv is invalid, or if both
   *         `withMnemonic()` and `withXprv()` were called.
   */
  async build(): Promise<Client> {
    if (this.#xprv && this.#mnemonic) {
      throw new Error(
        "withMnemonic() and withXprv() are mutually exclusive — pick one",
      );
    }

    let signer: Signer;

    if (this.#xprv) {
      // Ephemeral xprv — never touch signer storage for the secret
      signer = Signer.fromXprv(this.#xprv);
    } else if (this.#mnemonic) {
      // Use provided mnemonic
      signer = Signer.fromMnemonic(this.#mnemonic);
      if (this.#signerStorage) {
        await this.#signerStorage.setMnemonic(this.#mnemonic);
      }
    } else if (this.#signerStorage) {
      // Try to load from storage
      const storedMnemonic = await this.#signerStorage.getMnemonic();
      if (storedMnemonic) {
        signer = Signer.fromMnemonic(storedMnemonic);
      } else {
        // Generate new and persist
        signer = Signer.generate();
        // Signer.generate() always populates mnemonic
        await this.#signerStorage.setMnemonic(signer.mnemonic as string);
      }
    } else {
      // No storage, generate new (stateless mode)
      signer = Signer.generate();
    }

    return new Client(
      {
        baseUrl: this.#baseUrl.replace(/\/+$/, ""),
        referralCode: this.#referralCode,
        defaultHeaders: this.#defaultHeaders,
        esploraUrl: Array.isArray(this.#esploraUrl)
          ? this.#esploraUrl.map((url) => url.replace(/\/+$/, ""))
          : this.#esploraUrl?.replace(/\/+$/, ""),
        electrumWsUrl: this.#electrumWsUrl?.replace(/\/+$/, ""),
        arkadeServerUrl: this.#arkadeServerUrl?.replace(/\/+$/, ""),
        aa: this.#aa ?? defaultAaConfig(),
        solanaRpcUrl: this.#solanaRpcUrl,
        logger: this.#logger,
        logLevel: this.#logLevel,
      },
      signer,
      this.#signerStorage,
      this.#swapStorage,
    );
  }
}

/**
 * Main client for interacting with the Lendaswap API.
 *
 * The client manages:
 * - API communication
 * - Signer (HD wallet) for key derivation
 * - Storage for persisting mnemonic and key index
 *
 * Use `Client.builder()` to create a new instance.
 *
 * @example
 * ```ts
 * const client = await Client.builder()
 *   .withSignerStorage(new IdbWalletStorage())
 *   .build();
 *
 * // Get mnemonic (for backup)
 * const mnemonic = client.getMnemonic();
 *
 * // Derive swap parameters
 * const params = await client.deriveSwapParams();
 * ```
 */
/**
 * Chain the AA config (bundler, paymaster, 7702 Kernel delegation) applies
 * to. Must match `createSwapSmartAccountClient` in `cctp-inbound/smartAccount.ts`.
 */
const AA_CHAIN_ID = 42161;

const gaslessFundingInFlight = new Set<string>();

export class Client {
  readonly #apiClient: ApiClient;
  readonly #config: ClientConfig;
  #signer: Signer;
  /**
   * Short-TTL memo for `composeQuote`'s session-static primitives
   * (`/swap-pairs`, `/chain-config`, `/referral-fee`) so a keystroke-driven UI
   * doesn't re-fetch them on every recompute. Keyed by request; caches the
   * in-flight promise so concurrent recomputes share one round-trip, and evicts
   * on rejection so errors aren't sticky. `/network-fees` is intentionally not
   * cached — it tracks live gas.
   */
  readonly #composeStaticCache = new Map<
    string,
    { promise: Promise<unknown>; expiry: number }
  >();
  readonly #signerStorage?: WalletStorage;
  readonly #swapStorage?: SwapStorage;
  #ephemeralKeyIndex = 0;
  #statusWatcher: SwapStatusWatcher | null = null;
  #cctpInbound: CctpInboundClient | null = null;
  #electrumWs: ElectrumWsClient | null = null;
  readonly #logger: SdkLogger;

  /**
   * Creates a new Client instance.
   *
   * Use `Client.builder()` instead of calling this constructor directly.
   *
   * @internal
   */
  constructor(
    config: ClientConfig,
    signer: Signer,
    signerStorage?: WalletStorage,
    swapStorage?: SwapStorage,
  ) {
    this.#config = config;
    this.#apiClient = createApiClient({
      baseUrl: config.baseUrl,
      defaultHeaders: config.defaultHeaders,
    });
    this.#signer = signer;
    this.#signerStorage = signerStorage;
    this.#swapStorage = swapStorage;
    this.#logger = createSdkLogger({
      logger: config.logger,
      logLevel: config.logLevel,
    });
  }

  #apiHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      "X-Lendaswap-Client": CLIENT_AGENT,
      ...PROTOCOL_HEADERS,
      ...(this.#config.defaultHeaders ?? {}),
      ...(extra ?? {}),
    };
  }

  /**
   * Subscribe to status updates for one or more swaps over a shared WebSocket.
   * The socket is opened lazily on first call and closed automatically when
   * the last subscriber unsubscribes.
   *
   * @param swapIds Swap ids to watch.
   * @param onUpdate Fires with `(swapId, status)` for every status change of
   *                 any id in the set.
   * @returns Unsubscribe function that removes `onUpdate` from all of the
   *          passed ids at once.
   */
  subscribeToSwaps(swapIds: string[], onUpdate: SwapStatusHandler): () => void {
    if (!this.#statusWatcher) {
      this.#statusWatcher = createSwapStatusWatcher(this.#config.baseUrl);
    }
    return this.#statusWatcher.subscribe(swapIds, onUpdate);
  }

  /**
   * Remove `onUpdate` from the given swap ids.
   */
  unsubscribeFromSwaps(swapIds: string[], onUpdate: SwapStatusHandler): void {
    this.#statusWatcher?.unsubscribe(swapIds, onUpdate);
  }

  /** Force-close the shared swap-status socket. */
  closeSwapStatusSocket(): void {
    this.#statusWatcher?.close();
    this.#statusWatcher = null;
  }

  /**
   * Creates a new ClientBuilder for fluent configuration.
   * @returns A new ClientBuilder instance.
   */
  static builder(): ClientBuilder {
    return new ClientBuilder();
  }

  /** The underlying typed API client for direct API access. */
  get api(): ApiClient {
    return this.#apiClient;
  }

  /** The base URL of the API. */
  get baseUrl(): string {
    return this.#config.baseUrl;
  }

  /**
   * Namespace for CCTP-inbound swap primitives (source-chain burn,
   * IRIS attestation, settlement UserOp). Requires `withAa(...)` on
   * the builder — throws with a clear error otherwise.
   *
   * For simple integrations prefer `Client.fundSwap(swapId, signer)`
   * which auto-dispatches to the CCTP path when needed; drop down to
   * `client.cctpInbound.*` when you need step-by-step progress control.
   */
  get cctpInbound(): CctpInboundClient {
    if (!this.#cctpInbound) {
      if (!this.#config.aa) {
        throw new Error(
          "CCTP-inbound flow requires AA config. Call `.withAa({ bundlerUrl, paymasterPolicyId })` on the ClientBuilder before `.build()`.",
        );
      }
      this.#cctpInbound = new CctpInboundClient({
        apiClient: this.#apiClient,
        aa: this.#config.aa,
        logger: this.#config.logger,
        logLevel: this.#config.logLevel,
      });
    }
    return this.#cctpInbound;
  }

  /** The swap storage, if configured. */
  get swapStorage(): SwapStorage | undefined {
    return this.#swapStorage;
  }

  // =========================================================================
  // Signer Methods
  // =========================================================================

  /**
   * Gets the mnemonic phrase.
   *
   * Store this securely - it's the only way to recover the wallet.
   *
   * @returns The BIP39 mnemonic phrase.
   * @throws Error if the wallet was initialized from an xprv (no mnemonic exists).
   */
  getMnemonic(): string {
    const mnemonic = this.#signer.mnemonic;
    if (!mnemonic) {
      throw new Error(
        "No mnemonic available — wallet was initialized from an xprv",
      );
    }
    return mnemonic;
  }

  /**
   * Loads a mnemonic phrase, replacing the current signer.
   *
   * The new mnemonic is persisted to storage if storage is configured.
   *
   * @param mnemonic - The BIP39 mnemonic phrase to load.
   * @throws Error if the mnemonic is invalid.
   */
  async loadMnemonic(mnemonic: string): Promise<void> {
    this.#signer = Signer.fromMnemonic(mnemonic);
    if (this.#signerStorage) {
      await this.#signerStorage.setMnemonic(mnemonic);
    }
  }

  /**
   * Derives a deterministic Nostr private key from the wallet mnemonic.
   *
   * Uses the NIP-06 derivation path so the same mnemonic always produces
   * the same Nostr identity.
   *
   * @returns The 32-byte Nostr private key as a hex string.
   */
  getNostrKeyHex(): string {
    return this.#signer.deriveNostrKeyHex();
  }

  /**
   * Gets the user ID extended public key for wallet recovery.
   *
   * This can be shared with the server for recovering swap history.
   *
   * @returns The hex-encoded user ID xpub.
   */
  getUserIdXpub(): string {
    return this.#signer.getUserIdXpubString();
  }

  /**
   * Derives swap parameters at the next available index.
   *
   * Automatically increments the key index in storage (if configured).
   *
   * @returns The derived swap parameters.
   */
  async deriveSwapParams(): Promise<SwapParams> {
    let index = this.#ephemeralKeyIndex++;
    if (this.#signerStorage) {
      index = await this.#signerStorage.incrementKeyIndex();
    }
    return this.#signer.deriveSwapParams(index);
  }

  /**
   * Derives swap parameters at a specific index.
   *
   * Does not modify the stored key index. Useful for recovery scenarios.
   *
   * @param index - The key index to derive.
   * @returns The derived swap parameters.
   */
  deriveSwapParamsAtIndex(index: number): SwapParams {
    return this.#signer.deriveSwapParams(index);
  }

  /**
   * Get the deterministic EVM address for this SDK key.
   *
   * Legacy wallet-level address. New gasless swaps use their own deposit
   * address; read it from the swap response or getSwapDepositorKey(swapId).
   *
   * @returns Checksummed EVM address (0x-prefixed).
   */
  getEvmAddress(): string {
    const { secretKey } = this.#signer.deriveEvmKey();
    return deriveEvmAddress(secretKey);
  }

  /**
   * Get the EVM signing key, derived deterministically from the mnemonic.
   *
   * @internal
   */
  #getEvmSigningKey(): string {
    return bytesToHex(this.#signer.deriveEvmKey().secretKey);
  }

  /** The Rust SDK's per-swap deposit key at a valid index, else none. */
  #rustSwapEvmKeys(index: number): string[] {
    if (!isHardenedIndex(index)) return [];
    return [bytesToHex(this.#signer.deriveRustSwapEvmKey(index).secretKey)];
  }

  /** Every SDK per-swap deposit key derived at `index`, TypeScript first. */
  #swapEvmKeysAt(index: number): string[] {
    if (!isHardenedIndex(index)) return [];
    return [
      bytesToHex(this.deriveSwapParamsAtIndex(index).secretKey),
      ...this.#rustSwapEvmKeys(index),
    ];
  }

  /**
   * Sign an EIP-712 digest (Permit2 witness or EIP-2612 permit) with the
   * SDK-controlled EVM key in the format the verifying contract will
   * accept for `depositor`.
   *
   * A sponsored UserOp claim delegates the SDK's EVM address to Kernel V3.3
   * via EIP-7702. From then on the address has code, so Permit2 verifies
   * through Kernel's `isValidSignature` instead of `ecrecover`. In that case
   * this returns Kernel's ERC-1271 envelope (66 bytes: `0x00 || sig` over
   * the `Kernel(bytes32 hash)` wrapper). Otherwise a plain 65-byte
   * `r || s || v` signature. `delegated` comes from
   * {@link Client.#isKernelDelegated}.
   */
  #signDepositorDigest(
    evmKey: string,
    depositor: string,
    chainId: number,
    digest: string,
    delegated: boolean,
  ): string {
    const toSign = delegated
      ? kernelErc1271Digest(digest, depositor, chainId)
      : digest;
    const sig = signEvmDigest(evmKey, toSign);
    const compact = `0x${sig.r.replace(/^0x/, "")}${sig.s.replace(/^0x/, "")}${sig.v
      .toString(16)
      .padStart(2, "0")}`;
    return delegated ? wrapKernelErc1271Signature(compact) : compact;
  }

  /**
   * Whether the depositor must sign in Kernel's ERC-1271 envelope on
   * `chainId`.
   *
   * `serverHint` is the calldata endpoint's `depositor_delegation`: the
   * EIP-7702 target the depositor's code points at on the source chain,
   * `null` for a plain EOA. A delegation is per chain and this SDK holds
   * no RPC for most chains, so the server's view is authoritative. Only
   * when an older server omits the field do we fall back to probing the
   * AA RPC, which is Arbitrum-only.
   *
   * A delegation to anything other than Kernel V3.3 cannot be signed for
   * by this SDK (Permit2 would hand the signature to unknown code), so it
   * throws rather than let the relayer dry-run explain it.
   */
  /**
   * The calldata endpoint's `depositor_delegation` describes the swap's
   * recorded `client_evm_address`. For gasless swaps that is the SDK's own
   * key; for non-gasless swaps it is the user's wallet, which may differ
   * from the key this SDK signs Permit2 with. Only hand the hint on when
   * it was looked up for the address we actually sign for; otherwise the
   * caller falls back to probing.
   */
  #delegationHintFor(
    swap: { client_evm_address?: string | null },
    depositor: string,
    hint: string | null | undefined,
  ): string | null | undefined {
    const hinted = swap.client_evm_address?.toLowerCase();
    return hinted && hinted === depositor.toLowerCase() ? hint : undefined;
  }

  async #isKernelDelegated(
    address: string,
    chainId: number,
    serverHint: string | null | undefined,
  ): Promise<boolean> {
    if (serverHint !== undefined) {
      if (serverHint === null) return false;
      if (serverHint.toLowerCase() === KERNEL_DELEGATION_TARGET.toLowerCase()) {
        return true;
      }
      throw new Error(
        `Depositor ${address} is EIP-7702-delegated to ${serverHint} on chain ${chainId}, ` +
          `which this SDK cannot sign for. Expected Kernel V3.3 (${KERNEL_DELEGATION_TARGET}) ` +
          `or a plain EOA. Revoke the delegation or use a separate key for gasless deposits.`,
      );
    }
    if (chainId !== AA_CHAIN_ID) return false;
    const rpcUrl = this.#config.aa?.rpcUrl ?? this.#config.aa?.bundlerUrl;
    if (!rpcUrl) return false;
    const { createPublicClient, http } = await import("viem");
    const publicClient = createPublicClient({ transport: http(rpcUrl) });
    try {
      const code = await publicClient.getCode({
        address: address as `0x${string}`,
      });
      return isKernelDelegation(code);
    } catch (e) {
      // Fall back to the plain signature; if the address is in fact
      // delegated the server's pre-broadcast dry-run rejects it with a
      // clear reason instead of burning gas.
      this.#logger.warn({
        event: "client.isKernelDelegated.codeLookupFailed",
        message:
          "could not read code to detect Kernel delegation; assuming plain EOA",
        data: { address, error: e instanceof Error ? e.message : String(e) },
      });
      return false;
    }
  }

  /**
   * The SDK key that signs the claim of an inbound (BTC / Arkade / Lightning /
   * Spark → EVM) swap: the one whose address is the recorded claim address.
   * That is the swap key, the Rust SDK's per-swap key, or for swaps created
   * before per-swap claim keys the wallet-level key. Any other key would send
   * the preimage with a claim the server rejects, so none is guessed.
   */
  #getClaimEvmSigningKey(storedSwap: StoredSwap): string {
    const response = storedSwap.response as {
      client_evm_address?: string;
      evm_chain_id: number;
    };
    const claimAddress = response.client_evm_address?.toLowerCase();
    const key = [
      storedSwap.secretKey,
      ...this.#rustSwapEvmKeys(storedSwap.keyIndex),
      this.#getEvmSigningKey(),
    ].find(
      (candidate) => deriveEvmAddress(candidate).toLowerCase() === claimAddress,
    );
    if (!key)
      throw new ClaimAddressNotControlledError(storedSwap.swapId, claimAddress);
    return key;
  }

  async #getFundingEvmSigningKey(
    storedSwap: StoredSwap,
    gasless: boolean | undefined,
  ): Promise<string> {
    const depositor = storedSwap.evmFundingTerms?.depositor;
    if (depositor) {
      const { privateKey } = await this.getSwapDepositorKey(storedSwap.swapId);
      if (
        deriveEvmAddress(privateKey).toLowerCase() !== depositor.toLowerCase()
      ) {
        throw new Error("Funding key does not match the pinned depositor.");
      }
      return privateKey;
    }
    return gasless
      ? this.#getCollabRefundEvmSigningKey(storedSwap)
      : this.#getEvmSigningKey();
  }

  /**
   * Select the SDK-controlled EVM key that matches the swap's recorded depositor.
   *
   * New gasless EVM-sourced swaps use their per-swap key; existing swaps
   * may still use the deterministic wallet-level EVM key. Non-gasless SDK-funded
   * swaps still use the per-swap key even though client_evm_address may point at
   * the user's wallet rather than the later Permit2 depositor.
   */
  async #getCollabRefundEvmSigningKey(
    storedSwap: StoredSwap,
    _walletMethod = "collabRefundEvmWithSigner",
  ): Promise<string> {
    if (
      !storedSwap.evmFundingTerms?.depositor &&
      !(storedSwap.response as { gasless?: boolean }).gasless &&
      storedSwap.evmDepositorKeyIndex === undefined &&
      !storedSwap.evmDepositorSecretKey
    )
      return storedSwap.secretKey;
    return (await this.getSwapDepositorKey(storedSwap.swapId)).privateKey;
  }

  /**
   * Gets the next key index.
   * @returns The index from wallet storage, or the one held in memory if no
   * wallet storage is configured.
   */
  async getKeyIndex(): Promise<number> {
    if (this.#signerStorage) {
      return this.#signerStorage.getKeyIndex();
    }
    // Without wallet storage the next index is held in memory.
    return this.#ephemeralKeyIndex;
  }

  /**
   * Sets the key index in storage.
   *
   * Useful for recovery scenarios where you need to set the index
   * to a specific value.
   *
   * @param index - The new key index.
   * @throws Error if no storage is configured.
   */
  async setKeyIndex(index: number): Promise<void> {
    if (!this.#signerStorage) {
      throw new Error("No signer storage configured");
    }
    await this.#signerStorage.setKeyIndex(index);
  }

  // =========================================================================
  // Health & Info
  // =========================================================================

  /**
   * Gets the aggregated status of the API and its external dependencies.
   *
   * Returns the status body for both healthy (200) and unhealthy (503) responses.
   * @throws Error if the status response is missing or malformed.
   */
  async getStatus(): Promise<StatusResponse> {
    const { data, error } = await this.#apiClient.GET("/status");

    if (error) {
      // openapi-fetch puts non-2xx response bodies in `error`.
      // /status returns StatusResponse for both 200 and expected 503 responses.
      if (isStatusResponse(error)) {
        return error;
      }

      throw new Error(`Failed to get status: ${JSON.stringify(error)}`);
    }

    return data;
  }

  /**
   * Checks the health status of the API.
   * @deprecated Use {@link getStatus} for detailed dependency health.
   * @returns A promise that resolves to "ok" if the API is healthy.
   * @throws Error if the health check fails.
   */
  async healthCheck(): Promise<string> {
    const { data, error } = await this.#apiClient.GET("/health");
    if (error) {
      throw new Error(`Health check failed: ${JSON.stringify(error)}`);
    }
    return data ?? "ok";
  }

  /**
   * Gets the version information of the API.
   * @returns A promise that resolves to the version info containing tag and commit hash.
   * @throws Error if the request fails.
   */
  async getVersion(): Promise<{ tag: string; commit_hash: string }> {
    const { data, error } = await this.#apiClient.GET("/version");
    if (error) {
      throw new Error(`Failed to get version: ${JSON.stringify(error)}`);
    }
    if (!data) {
      throw new Error("No version data returned");
    }
    return data;
  }

  /**
   * Gets the list of support agent npubs from the backend config.
   * @returns A promise that resolves to an array of support agent info objects.
   * @throws Error if the request fails.
   */
  async getSupportAgents(): Promise<SupportAgentInfo[]> {
    const baseUrl = this.#config.baseUrl.replace(/\/$/, "");
    const resp = await fetch(`${baseUrl}/support-agents`, {
      headers: this.#apiHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Failed to get support agents: ${resp.status}`);
    }
    const data: { agents: SupportAgentInfo[] } = await resp.json();
    return data.agents;
  }

  /**
   * Gets the current Median Time Past (MTP) and tip block height.
   * @returns A promise that resolves to the MTP timestamp and tip height.
   * @throws Error if the request fails or MTP is not yet available.
   */
  async getMtp(): Promise<{ mtp: number; tip_height: number }> {
    const { data, error } = await this.#apiClient.GET("/mtp");
    if (error) {
      throw new Error(`Failed to get MTP: ${JSON.stringify(error)}`);
    }
    if (!data) {
      throw new Error("MTP not available yet");
    }
    return data;
  }

  // =========================================================================
  // Tokens & Asset Pairs
  // =========================================================================

  /**
   * Gets the list of supported tokens.
   * @returns A promise that resolves to an array of token information.
   * @throws Error if the request fails.
   */
  async getTokens(): Promise<TokenInfos> {
    const { data, error } = await this.#apiClient.GET("/tokens");
    if (error || !data) {
      throw new Error(`Failed to get tokens: ${JSON.stringify(error)}`);
    }
    return data;
  }

  /**
   * Gets all supported swap pairs with their limits (in satoshis) and base fee percentages.
   * @returns A promise that resolves to all swap pairs with limits and fees.
   * @throws Error if the request fails.
   */
  async getSwapPairs(): Promise<SwapPairsResponse> {
    const { data, error } = await this.#apiClient.GET("/swap-pairs");
    if (error || !data) {
      throw new Error(`Failed to get swap pairs: ${JSON.stringify(error)}`);
    }
    return fromWireSwapPairsResponse(data as WireSwapPairsResponse);
  }

  /**
   * Per-EVM-chain configuration — BTC-pegged pivot token today, HTLC
   * and coordinator contract addresses planned. Static at the
   * timescale of an SDK session; callers should fetch once and cache.
   */
  async getChainConfig(): Promise<ChainConfigResponse> {
    const { data, error } = await this.#apiClient.GET("/chain-config");
    if (error || !data) {
      throw new Error(`Failed to get chain config: ${JSON.stringify(error)}`);
    }
    return fromWireChainConfigResponse(data as WireChainConfigResponse);
  }

  /**
   * The RIF Relay a native lock on EVM chain `chainId` is claimed through,
   * or `undefined` when no relay is configured. A swap claimed through
   * RIF Relay needs the receiving wallet to sign: `claimEvmWithSigner`.
   */
  async getRifRelay(chainId: number): Promise<RifRelayConfig | undefined> {
    const config = await this.#composeStatic("chain-config", () =>
      this.getChainConfig(),
    );
    return config.chains.find((c) => String(c.chain) === String(chainId))
      ?.rif_relay;
  }

  /**
   * The claim address of a native lock on a chain that claims through RIF
   * Relay: the recipient's smart wallet, which only the recipient's wallet
   * can claim from (the server rejects any other). `undefined` elsewhere.
   */
  async #rifClaimAddress(options: {
    targetAddress: string;
    tokenAddress: string;
    evmChainId: number;
    bridgeParams?: unknown;
  }): Promise<string | undefined> {
    if (options.bridgeParams != null) return undefined;
    if (!isNativeLockTarget(String(options.evmChainId), options.tokenAddress)) {
      return undefined;
    }
    const relay = await this.getRifRelay(options.evmChainId);
    return relay
      ? rifSmartWalletAddress(relay, options.targetAddress)
      : undefined;
  }

  /** The RIF Relay a swap's claim must go through, if it is a native lock there. */
  async #rifRelayForClaim(
    swap: ArkadeToEvmSwapResponse,
  ): Promise<RifRelayConfig | undefined> {
    if (!nativeHtlcKind(swap)) return undefined;
    return this.getRifRelay(swap.evm_chain_id);
  }

  /**
   * The referral/extra-fee delta for a referral code — a decimal fraction to
   * add on top of `getSwapPairs()`'s per-pair `fee_percentage` when composing
   * a quote. The fourth composition primitive; the server resolves the key's
   * default/cap logic (and 400s if `extraFees` exceeds the key's cap), so the
   * client never handles bps.
   */
  async getReferralFee(params: {
    referralCode?: string;
    extraFees?: number;
    /**
     * Optional promo code. Its rate replaces the base fee, and
     * its cap may lift the route maximum. Pass it identically on the quote
     * and the create. Rejected (400) when unknown, expired, used up, or the
     * swap is larger than it allows.
     */
    promoCode?: string;
  }): Promise<ReferralFeeResponse> {
    const { data, error } = await this.#apiClient.GET("/referral-fee", {
      params: {
        query: {
          ref: params.referralCode,
          extra_fees: params.extraFees,
          promo_code: params.promoCode,
        },
      },
    });
    if (error || !data) {
      throw new Error(`Failed to get referral fee: ${JSON.stringify(error)}`);
    }
    return fromWireReferralFeeResponse(data as WireReferralFeeResponse);
  }

  /**
   * Per-pair network-fee estimates in sats at current gas/mining prices.
   *
   * One of three primitives a client combines to compose an end-to-end
   * quote (alongside `getSwapPairs()` and `getDexQuote()`). The values
   * come from the server's gas cache, which refreshes every ~15s;
   * clients can poll at the same cadence.
   */
  async getNetworkFees(): Promise<NetworkFeesResponse> {
    const { data, error } = await this.#apiClient.GET("/network-fees");
    if (error || !data) {
      throw new Error(`Failed to get network fees: ${JSON.stringify(error)}`);
    }
    return fromWireNetworkFeesResponse(data as WireNetworkFeesResponse);
  }

  /**
   * Price-discovery quote for the EVM leg of a foreign-target swap.
   *
   * Companion to `/dex-calldata`: same request shape minus the
   * execution-time fields. The response carries a `cache_ttl_seconds`
   * hint clients should honour as their cache window.
   *
   * @param params.from         Source asset (`Token::Evm` today; `Solana` rejected).
   * @param params.to           Target asset.
   * @param params.amount       `{ kind: "exact_in" | "exact_out", value: string }` — `value` is a
   *   stringified `u256` in smallest units.
   * @param params.slippageBps  Slippage tolerance the SDK will use at execution. Bounded
   *   server-side; out-of-range values throw.
   */
  async getDexQuote(params: {
    from: Token;
    to: Token;
    amount: DexQuoteAmount;
    slippageBps: number;
    /**
     * `true` when the CCTP recipient's USDC account doesn't exist yet (fresh
     * non-EVM recipient, e.g. Solana) — folds the higher ATA-setup flat fee.
     */
    recipientSetup?: boolean;
  }): Promise<DexQuoteResponse> {
    const { data, error } = await this.#apiClient.POST("/dex-quote", {
      body: {
        from: params.from,
        to: params.to,
        amount: params.amount,
        slippage_bps: params.slippageBps,
        cctp_recipient_setup: params.recipientSetup,
      },
    });
    if (error || !data) {
      throw new Error(`Failed to get DEX quote: ${JSON.stringify(error)}`);
    }
    return fromWireDexQuoteResponse(data as WireDexQuoteResponse);
  }

  /**
   * Compose an end-to-end `QuoteResponse` from the three primitives
   * (`/swap-pairs` + `/network-fees` + `/dex-quote`) instead of hitting
   * the server-composed `/quote`.
   *
   * Drop-in compatible with the subset of `getQuote()` it supports.
   * Throws `UnsupportedComposeQuotePath` for paths v0 doesn't handle
   * (bridges, target-amount-pinned, Lightning/Arkade pivots, etc.) —
   * callers should fall back to `getQuote()` for those.
   *
   * Fetches `/swap-pairs` and `/network-fees` on each call. Hot loops
   * can use {@link composeQuote} directly (in `compose-quote.ts`),
   * which takes pre-fetched primitives as a dependency object.
   */
  async composeQuote(params: ComposeQuoteParams): Promise<QuoteResponse> {
    // Per-call referral wins; fall back to the client default, like getQuote.
    params = {
      ...params,
      referralCode: params.referralCode ?? this.#config.referralCode,
    };
    // Only fetch the referral delta when a referral / extra-fee is in play —
    // otherwise it's a guaranteed-zero round-trip. It's session-static per
    // (code, extraFees), so cache it like the other primitives.
    // A promo code is fetched fresh every time: it can be used up or revoked
    // at any moment, and a cached rate would quote a fee create won't charge.
    const fetchReferralFee = () =>
      this.getReferralFee({
        referralCode: params.referralCode,
        extraFees: params.extraFees,
        promoCode: params.promoCode,
      });
    const referralFee =
      params.promoCode != null
        ? fetchReferralFee()
        : params.referralCode != null || params.extraFees != null
          ? this.#composeStatic(
              `referral-fee|${params.referralCode ?? ""}|${params.extraFees ?? ""}`,
              fetchReferralFee,
            )
          : Promise.resolve(undefined);
    // `/swap-pairs` and `/chain-config` are static at the session timescale —
    // cache them so keystroke-driven recomputes don't re-fetch. `/network-fees`
    // tracks live gas, so it's always fetched fresh.
    const [swapPairs, networkFees, chainConfig, referral] = await Promise.all([
      this.#composeStatic("swap-pairs", () => this.getSwapPairs()),
      this.getNetworkFees(),
      this.#composeStatic("chain-config", () => this.getChainConfig()),
      referralFee,
    ]);
    return composeQuoteHelper(params, {
      swapPairs,
      networkFees,
      chainConfig,
      referralExtraFeeRate: referral?.extra_fee_rate,
      referralBaseFeeRate: referral?.base_fee_rate,
      referralPromo: referral?.promo,
      getDexQuote: (p) => this.getDexQuote(p),
    });
  }

  /** TTL window for `composeQuote`'s static-primitive memo. */
  static readonly #COMPOSE_STATIC_TTL_MS = 60_000;

  /**
   * Memoize a session-static compose primitive for {@link Client.#COMPOSE_STATIC_TTL_MS}.
   * Caches the in-flight promise (so concurrent recomputes share one round-trip)
   * and evicts on rejection (so a transient failure isn't cached).
   */
  #composeStatic<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    const hit = this.#composeStaticCache.get(key);
    if (hit && hit.expiry > Date.now()) {
      return hit.promise as Promise<T>;
    }
    const promise = fetcher();
    const entry = {
      promise,
      expiry: Date.now() + Client.#COMPOSE_STATIC_TTL_MS,
    };
    this.#composeStaticCache.set(key, entry);
    promise.catch(() => {
      // Evict only if this exact entry is still current, so we don't clobber a
      // newer successful fetch that replaced it.
      if (this.#composeStaticCache.get(key) === entry) {
        this.#composeStaticCache.delete(key);
      }
    });
    return promise;
  }

  // =========================================================================
  // Quotes
  // =========================================================================

  /**
   * Gets a quote for swapping between two tokens.
   *
   * Composes the quote client-side from the `/swap-pairs` + `/network-fees` +
   * `/dex-quote` primitives when it can — BTC↔EVM both directions, direct
   * (hub chains) or bridged (via Arbitrum/CCTP/OFT), including EURe and the
   * accurate Lightning routing fee. Falls back to the server-composed `/quote`
   * for anything compose can't faithfully serve: referral / extra-fee pricing
   * (only the server applies those), Solana destinations, and any path
   * `composeQuote` doesn't handle. The returned shape is identical either way.
   *
   * @param params - Quote parameters.
   * @returns A promise that resolves to the quote response with pricing details.
   * @throws Error if the request fails.
   */
  async getQuote(params: GetQuoteParams): Promise<QuoteResponse> {
    // Arkade/Bitcoin/EVM → Lightning with a concrete destination: serve the
    // quote from /quote/lightning-send, which prices the provider's real
    // send fee for that exact payment. Fall back to the estimate paths on
    // any failure (bad destination, LNURL service down, ...): a create
    // would surface the real error.
    if (
      params.lightningDestination &&
      params.targetChain === "Lightning" &&
      (params.sourceChain === "Arkade" ||
        params.sourceChain === "Bitcoin" ||
        isEvmSwapSource(params.sourceChain, params.sourceToken))
    ) {
      try {
        return await this.#lightningSendQuoteAsQuote(
          params,
          params.lightningDestination,
        );
      } catch (err) {
        this.#logger.warn({
          event: "client.getQuote.lightningSendFallback",
          message:
            "exact lightning send quote failed; falling back to estimate",
          data: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    }
    if (this.#canComposeQuote(params)) {
      try {
        return await this.composeQuote({
          sourceChain: params.sourceChain,
          sourceToken: params.sourceToken,
          targetChain: params.targetChain,
          targetToken: params.targetToken,
          sourceAmount: params.sourceAmount,
          targetAmount: params.targetAmount,
          // Per-call referral wins; fall back to the client default.
          referralCode: params.referralCode ?? this.#config.referralCode,
          extraFees: params.extraFees,
          promoCode: params.promoCode,
          bridgeRecipientSetup: params.bridgeRecipientSetup,
        });
      } catch (err) {
        if (!(err instanceof UnsupportedComposeQuotePath)) {
          // UnsupportedComposeQuotePath is the expected "not my path" signal —
          // fall through silently. Any other error is unexpected; a transient
          // compose failure shouldn't break a quote the server can still
          // serve, so log it and fall back rather than propagate.
          this.#logger.warn({
            event: "client.getQuote.composeFallback",
            message: "composeQuote failed; falling back to server /quote",
            data: { error: err instanceof Error ? err.message : String(err) },
          });
        }
      }
    }
    return this.#getQuoteFromServer(params);
  }

  /**
   * Exact quote for an Arkade, Bitcoin or EVM → Lightning swap, from a
   * concrete destination (BOLT11 invoice, lightning address or LNURL).
   *
   * Unlike {@link getQuote}, whose network fee for Lightning targets is an
   * estimate, this resolves the destination and prices the swap with the
   * provider's actual Lightning send fee — the same numbers `createSwap`
   * persists. Informational only: create re-quotes the fee, which can move
   * between the two calls.
   *
   * @param params - Destination plus pinned amount (see
   *   {@link GetLightningSendQuoteParams} for the field rules).
   * @returns The exact quote, all amounts in sats.
   * @throws Error if the request fails or the parameters are invalid.
   */
  async getLightningSendQuote(
    params: GetLightningSendQuoteParams,
  ): Promise<LightningSendQuote> {
    const destinations = [
      params.lightningInvoice,
      params.lightningAddress,
      params.lnurl,
    ].filter((d) => d !== undefined);
    if (destinations.length !== 1) {
      throw new Error(
        "Provide exactly one of lightningInvoice, lightningAddress or lnurl",
      );
    }

    const sourceAmount = params.sourceAmount ?? params.sourceAmountSats;
    const { data, error } = await this.#apiClient.GET("/quote/lightning-send", {
      params: {
        query: {
          source_chain: params.sourceChain,
          source_token: params.sourceToken,
          source_amount:
            sourceAmount === undefined ? undefined : sourceAmount.toString(),
          lightning_invoice: params.lightningInvoice,
          lightning_address: params.lightningAddress,
          lnurl: params.lnurl,
          target_amount_sats: params.targetAmountSats,
          // Per-call referral wins; fall back to the client default.
          ref: params.referralCode ?? this.#config.referralCode,
          extra_fees: params.extraFees,
          promo_code: params.promoCode,
        },
      },
    });
    if (error) {
      throw new Error(
        `Failed to get lightning send quote: ${JSON.stringify(error)}`,
      );
    }
    if (!data) {
      throw new Error("No lightning send quote data returned");
    }

    const evmSource = isEvmSwapSource(
      params.sourceChain ?? "Arkade",
      params.sourceToken ?? "",
    );
    return {
      sourceAmount: data.source_amount,
      sourceAmountSats: evmSource ? undefined : Number(data.source_amount),
      targetAmountSats: data.target_amount_sats,
      protocolFeeSats: data.protocol_fee_sats,
      networkFeeSats: data.network_fee_sats,
      protocolFeeRate: data.protocol_fee_rate,
      minAmountSats: data.min_amount_sats,
      maxAmountSats: data.max_amount_sats,
      exchangeRate: data.exchange_rate,
      promo: data.promo ?? undefined,
    };
  }

  /**
   * Serve an Arkade/Bitcoin/EVM → Lightning `getQuote` from
   * `/quote/lightning-send`, adapted to the `QuoteResponse` shape (the
   * server's rate: 1:1 for Arkade and Bitcoin, DEX-derived for EVM
   * sources; net amounts carry the exact lock/payout including the
   * provider's real send fee).
   */
  async #lightningSendQuoteAsQuote(
    params: GetQuoteParams,
    destination: string,
  ): Promise<QuoteResponse> {
    const kind = classifyLightningDestination(destination);
    if (!kind) {
      throw new Error(`unrecognized lightning destination: ${destination}`);
    }
    const evmSource = isEvmSwapSource(params.sourceChain, params.sourceToken);
    // The invoice pins the payout itself; only address/LNURL flows take a
    // pinned amount (in the source token's smallest unit: sats for Arkade,
    // token units for EVM).
    const sourcePinned = kind !== "invoice" && params.sourceAmount != null;
    const sourceAmount = sourcePinned ? String(params.sourceAmount) : undefined;
    const targetAmountSats =
      kind !== "invoice" && !sourcePinned && params.targetAmount != null
        ? Number(params.targetAmount)
        : undefined;

    const q = await this.getLightningSendQuote({
      sourceChain:
        evmSource || params.sourceChain === "Bitcoin"
          ? (params.sourceChain as LightningSendSourceChain)
          : undefined,
      sourceToken: evmSource ? params.sourceToken : undefined,
      sourceAmount,
      lightningInvoice: kind === "invoice" ? destination : undefined,
      lightningAddress: kind === "address" ? destination : undefined,
      lnurl: kind === "lnurl" ? destination : undefined,
      targetAmountSats,
      referralCode: params.referralCode,
      extraFees: params.extraFees,
      promoCode: params.promoCode,
    });

    // Arkade and Bitcoin are 1:1, so the pinned side carries the pre-fee
    // amount on both sides (mirroring the server's /quote for those
    // routes). EVM sources are DEX-priced: the source side is the token
    // amount create persists.
    const sourceAmountOut = evmSource
      ? q.sourceAmount
      : sourcePinned
        ? q.sourceAmount
        : String(q.targetAmountSats);
    const targetAmountOut =
      !evmSource && sourcePinned ? q.sourceAmount : String(q.targetAmountSats);
    return {
      exchange_rate: q.exchangeRate,
      network_fee: q.networkFeeSats,
      gasless_network_fee: 0,
      protocol_fee: q.protocolFeeSats,
      protocol_fee_rate: q.protocolFeeRate,
      min_amount: q.minAmountSats,
      max_amount: q.maxAmountSats,
      source_amount: sourceAmountOut,
      target_amount: targetAmountOut,
      net_source_amount: q.sourceAmount,
      net_target_amount: String(q.targetAmountSats),
      promo: q.promo,
    };
  }

  /**
   * Whether `getQuote` can serve `params` via client-side `composeQuote`.
   *
   * Compose now covers BTC↔EVM both directions — direct (hub chains) or
   * bridged (via Arbitrum/CCTP/OFT, with `bridge_fee` surfaced), the BTC side
   * Bitcoin/Arkade/Lightning, referral/extra-fee pricing (via `/referral-fee`),
   * and BTC→Solana CCTP (incl. the `bridgeRecipientSetup` ATA surcharge). The
   * response shape is identical to `/quote`; some *values* are more accurate
   * (e.g. the Lightning Boltz fee, EURe), which is fine — only the API contract
   * must stay stable.
   *
   * Stays on `/quote` (compose can't price these):
   *   - foreign EVM↔EVM (neither side BTC).
   */
  #canComposeQuote(params: GetQuoteParams): boolean {
    if (isTronToken(params.sourceChain) || isTronToken(params.targetChain))
      return false;
    const sourceIsBtc = params.sourceToken.toLowerCase() === "btc";
    const targetIsBtc = params.targetToken.toLowerCase() === "btc";
    if (sourceIsBtc === targetIsBtc) return false; // need exactly one BTC side
    // Solana is a CCTP-only *target* — base58 token, allowed for BTC→Solana.
    if (sourceIsBtc && isSolanaToken(params.targetChain)) return true;
    const evmToken = sourceIsBtc ? params.targetToken : params.sourceToken;
    return evmToken.startsWith("0x"); // hex EVM token (rules out Solana base58)
  }

  /**
   * Server-composed quote via `/quote` — the fallback path for requests
   * `composeQuote` can't serve (see {@link getQuote}).
   */
  async #getQuoteFromServer(params: GetQuoteParams): Promise<QuoteResponse> {
    // If the target is a bridge-only chain (e.g. USDC on Base), remap the
    // quote request to the token on Arbitrum (source chain the backend knows).
    // Pass bridge_target_chain so the backend includes the bridge fee.
    if (isTronToken(params.sourceChain))
      throw new Error("Tron is a payout-only destination");
    if (
      isTronToken(params.targetChain) &&
      params.targetToken !== USDT0_ADDRESSES.Tron
    ) {
      throw new Error("Tron payouts require native USDT");
    }
    let targetChain = params.targetChain;
    let targetToken = params.targetToken;
    let bridgeTargetChain: string | undefined;
    if (isBridgedTarget(targetChain, targetToken)) {
      bridgeTargetChain = toChainName(targetChain);
      // Determine if this is a USDT0 or USDC bridge token by checking
      // if the target token matches a known USDT0 address on the destination.
      const isUsdt0 = Object.values(USDT0_ADDRESSES).some(
        (addr) => addr.toLowerCase() === params.targetToken.toLowerCase(),
      );
      // Remap to Arbitrum for the DEX quote (cheapest gas, good liquidity).
      targetChain = "42161" as Chain;
      targetToken = isUsdt0
        ? USDT0_ADDRESSES.Arbitrum
        : USDC_ADDRESSES.Arbitrum;
    }

    // CCTP-only source (USDC on Optimism / Base / Linea / …): the quote
    // endpoint expects the source chain/token the DEX actually runs on
    // (Arbitrum + native USDC), plus `bridge_source_chain` + address so
    // the backend can apply the CCTPv2 fast-transfer fee. All gross-vs-net
    // math happens server-side.
    let sourceChain = params.sourceChain;
    let sourceToken = params.sourceToken;
    let bridgeSourceChain: string | undefined;
    let bridgeSourceTokenAddress: string | undefined;
    const parsedSourceChainId = Number.parseInt(params.sourceChain, 10);
    if (
      !Number.isNaN(parsedSourceChainId) &&
      isCctpOnlySource(parsedSourceChainId)
    ) {
      const source = cctpMetaForChainId(parsedSourceChainId);
      if (params.sourceToken.toLowerCase() !== source.usdc.toLowerCase()) {
        throw new Error(
          `Quote on ${source.name} requires native USDC (${source.usdc}); got ${params.sourceToken}. Only USDC is bridgeable via CCTP.`,
        );
      }
      bridgeSourceChain = source.name;
      bridgeSourceTokenAddress = source.usdc;
      sourceChain = "42161" as Chain;
      sourceToken = USDC_ADDRESSES.Arbitrum;
    }
    if (isSolanaToken(params.sourceChain)) {
      if (params.sourceToken !== USDC_ADDRESSES.Solana) {
        throw new Error(
          `Quote on Solana requires native USDC (${USDC_ADDRESSES.Solana}); got ${params.sourceToken}. Only USDC is bridgeable via CCTP.`,
        );
      }
      bridgeSourceChain = "Solana";
      bridgeSourceTokenAddress = USDC_ADDRESSES.Solana;
      sourceChain = "42161" as Chain;
      sourceToken = USDC_ADDRESSES.Arbitrum;
    }

    const query = {
      // Bridge targets have already been remapped to a hub chain above (with
      // the destination carried in `bridge_target_chain`), so the value is a
      // WireChain by construction — narrow it back for the server request.
      source_chain: sourceChain as WireChain,
      source_token: sourceToken,
      target_chain: targetChain as WireChain,
      target_token: targetToken,
      source_amount: serializeAmountInput(params.sourceAmount),
      target_amount: serializeAmountInput(params.targetAmount),
      bridge_target_chain: bridgeTargetChain,
      bridge_source_chain: bridgeSourceChain,
      bridge_source_token_address: bridgeSourceTokenAddress,
      bridge_recipient_setup: params.bridgeRecipientSetup,
      // Per-call referralCode wins; fall back to the client config default
      // (set via withReferralCode / withOrgCode).
      ref: params.referralCode ?? this.#config.referralCode,
      extra_fees: params.extraFees,
      promo_code: params.promoCode,
    };
    const { data, error } = await this.#apiClient.GET("/quote", {
      params: {
        query:
          query as unknown as paths["/quote"]["get"]["parameters"]["query"],
      },
    });
    if (error) {
      throw new Error(`Failed to get quote: ${JSON.stringify(error)}`);
    }
    if (!data) {
      throw new Error("No quote data returned");
    }

    return fromWireQuoteResponse(data as WireQuoteResponse);
  }

  // =========================================================================
  // Swap Status
  // =========================================================================

  /**
   * Gets the status and details of a swap by its ID.
   * @param id - The UUID of the swap.
   * @param options - Optional settings.
   * @param options.updateStorage - If true, updates the swap in storage after
   *   fetching. A stored swap is only replaced by a copy whose hash locks,
   *   lock addresses and invoice payment hashes equal the stored ones, whose
   *   `bolt11_invoice`, if any, pays the stored preimage hash, and whose
   *   `hash_lock` is the payment hash of its `client_lightning_invoice`, if
   *   any. A copy that fails those checks is logged as
   *   `client.get_swap.terms_changed`, and stored and returned with the
   *   stored copy's hash locks, lock addresses and invoices in place of its
   *   own.
   * @returns A promise that resolves to the swap details.
   * @throws Error if the request fails or swap is not found.
   */
  async getSwap(
    id: string,
    options?: { updateStorage?: boolean },
  ): Promise<GetSwapResponse> {
    const { data, error } = await this.#apiClient.GET("/swap/{id}", {
      params: { path: { id } },
    });
    if (error) {
      throw new Error(`Failed to get swap: ${JSON.stringify(error)}`);
    }
    if (!data) {
      throw new Error("No swap data returned");
    }

    // Rust's UUID parser accepts these equivalent representations. Keep
    // non-UUID identifiers exact rather than stripping arbitrary characters.
    const comparableId = (value: string): string => {
      const uuid = value.match(
        /^(?:([0-9a-f]{32})|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})|\{([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\}|urn:uuid:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))$/i,
      );
      return uuid
        ? uuid
            .slice(1)
            .find((part) => part !== undefined)!
            .replace(/-/g, "")
            .toLowerCase()
        : value;
    };
    if (comparableId(data.id) !== comparableId(id)) {
      throw new Error(`Requested swap ${id}, but server returned ${data.id}`);
    }

    if (options?.updateStorage && this.#swapStorage) {
      // No compare-and-swap around the update: a concurrent getSwap or
      // recovery runs the same checks before it writes, so it cannot change
      // the compared fields between this read and this write.
      const stored = await this.#swapStorage.get(id);
      const changed = stored ? swapTermsChange(stored, data) : undefined;
      if (stored && changed) {
        // Throwing would lock the caller out of a swap's status for good, as
        // a stored copy of terms that never bound fails every refresh.
        this.#logger.warn({
          event: "client.get_swap.terms_changed",
          message: changed.message,
          swapId: id,
          data: { field: changed.field },
        });
        const kept = withStoredTerms(stored, data, changed);
        await this.#swapStorage.update(id, kept);
        return kept;
      }
      await this.#swapStorage.update(id, data);
    }

    return data;
  }

  /**
   * Gets the status of multiple swaps in a single request.
   *
   * Returns only each swap's status (not the full details) so the whole batch
   * is served by one database query. Use {@link getSwap} when you need full
   * details for a specific swap.
   *
   * Unknown IDs are returned in `not_found` rather than throwing, so one bad ID
   * does not fail the whole call. Duplicate IDs are de-duplicated server-side.
   *
   * @param ids - The UUIDs of the swaps to look up (max 100 per request).
   * @returns A promise resolving to `{ statuses, not_found }`.
   * @throws Error if the request fails (e.g. more than 100 IDs, or a network/server error).
   */
  async getBulkStatus(ids: string[]): Promise<BulkStatusResponse> {
    const { data, error } = await this.#apiClient.POST("/swap/bulk-status", {
      body: { ids },
    });
    if (error) {
      throw new Error(`Failed to get swap statuses: ${JSON.stringify(error)}`);
    }
    if (!data) {
      throw new Error("No swap data returned");
    }

    return data;
  }

  /**
   * Gets a swap from local storage without making a server request.
   *
   * Use this when you need swap data but don't need the latest status
   * from the server. The stored swap includes the preimage, keys, and
   * the last known swap response.
   *
   * @param id - The UUID of the swap.
   * @returns The stored swap data, or null if not found.
   *
   * @example
   * ```ts
   * const stored = await client.getStoredSwap(swapId);
   * if (stored) {
   *   console.log("Target:", stored.response.target_token);
   *   console.log("Status:", stored.response.status);
   * }
   * ```
   */
  async getStoredSwap(id: string): Promise<StoredSwap | null> {
    if (!this.#swapStorage) {
      return null;
    }
    return this.#swapStorage.get(id);
  }

  /**
   * Gets all stored swaps from local storage.
   *
   * @returns Array of all stored swap data, or empty array if no storage is configured.
   */
  async listAllSwaps(): Promise<StoredSwap[]> {
    if (!this.#swapStorage) {
      return [];
    }
    return this.#swapStorage.getAll();
  }

  /**
   * Exports a refund file for one on-chain Bitcoin-funded swap
   * (`bitcoin_to_evm`, `btc_to_arkade`, `bitcoin_to_lightning`).
   *
   * The file is versioned JSON holding the swap's own refund key and the
   * terms needed to rebuild its HTLC, plus the network and API URL. It does
   * **not** contain the wallet mnemonic, so it exposes no other swap. Offer
   * it for download before the customer pays: if the swap fails, loading
   * it with {@link importSwapRefundFile} into any client lets the customer
   * refund with {@link refundSwap} once the timelock has passed.
   *
   * Anyone holding the file can refund the locked BTC to an address of
   * their choice after the timelock. Treat it like a private key.
   *
   * @param swapId - The swap to export.
   * @returns The refund file as a JSON string.
   * @throws Error if no swap storage is configured, the swap is not stored,
   *   or it is not funded through an on-chain Bitcoin HTLC.
   *
   * @example
   * ```ts
   * const json = await client.exportSwapRefundFile(swap.id);
   * const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
   * // <a href={url} download={`satora-refund-${swap.id}.json`}>Download refund file</a>
   * ```
   */
  async exportSwapRefundFile(swapId: string): Promise<string> {
    if (!this.#swapStorage) {
      throw new Error(
        "Swap storage is not configured. Cannot export a refund file.",
      );
    }
    const stored = await this.#swapStorage.get(swapId);
    if (!stored) {
      throw new Error(`Swap ${swapId} not found in local storage.`);
    }
    return JSON.stringify(
      buildSwapRefundFile(stored, this.#config.baseUrl),
      null,
      2,
    );
  }

  /**
   * Restores a swap from a refund file made by {@link exportSwapRefundFile},
   * so {@link refundSwap} can refund it from this client.
   *
   * The file is checked first (see {@link parseSwapRefundFile}): its keys
   * must rebuild the HTLC address it names. Nothing is fetched from the
   * server. A swap already stored under the same refund key is kept as it is
   * (it may hold newer state); one stored under another key is an error and
   * is never overwritten.
   *
   * The file's API URL is not enforced: refund from a client pointed at the
   * same API (and Bitcoin network) the file names.
   *
   * @param data - The file content (JSON string) or the parsed object.
   * @returns The stored swap.
   * @throws Error if no swap storage is configured, the file is invalid, or
   *   the swap is already stored with a different key.
   *
   * @example
   * ```ts
   * const stored = await client.importSwapRefundFile(await file.text());
   * const result = await client.refundSwap(stored.swapId, {
   *   destinationAddress: "bc1q...",
   * });
   * ```
   */
  async importSwapRefundFile(data: string | unknown): Promise<StoredSwap> {
    if (!this.#swapStorage) {
      throw new Error(
        "Swap storage is not configured. Cannot import a refund file.",
      );
    }
    const file = parseSwapRefundFile(data);
    const restored = storedSwapFromRefundFile(file);
    const existing = await this.#swapStorage.get(file.swapId);
    if (existing) {
      if (existing.secretKey.toLowerCase() !== restored.secretKey) {
        throw new Error(
          `Swap ${file.swapId} is already stored with a different refund key. Nothing was overwritten.`,
        );
      }
      return existing;
    }
    await this.#swapStorage.store(restored);
    this.#logger.info({
      event: "client.refund_file.imported",
      message: "Restored swap from refund file",
      swapId: file.swapId,
      data: { direction: file.direction, network: file.network },
    });
    return restored;
  }

  async deleteSwap(id: string): Promise<void> {
    if (!this.#swapStorage) {
      return;
    }
    await this.#swapStorage.delete(id);
  }

  async clearSwapStorage(): Promise<void> {
    if (!this.#swapStorage) {
      return;
    }
    await this.#swapStorage.clear();
  }

  /**
   * Recovers all swaps associated with the current wallet from the server.
   *
   * Sends the user's xpub to the server, which returns all swaps belonging
   * to that wallet. For each recovered swap, re-derives the keys using the
   * swap's derivation index and stores it locally.
   *
   * The key index is raised to the server's `next_index` before any recovered
   * swap is stored, and never lowered, so that new swaps don't reuse derivation
   * indices even if storing fails.
   *
   * A swap already stored keeps its stored copy if the server's index derives
   * other keys than the stored ones, or if the server's copy fails the checks
   * `getSwap` makes with `updateStorage`. A swap not stored yet is stored only
   * if a Lightning to X invoice pays the hash of the secret derived at the
   * server's index, an X to Lightning hash lock is the payment hash of an
   * invoice for the swap's payout, and an Arkade or Bitcoin to Lightning lock,
   * on a script version this client can refund, rebuilds to its address from
   * that hash and the refund key derived at the server's index. Other
   * directions' lock addresses are not rebuilt. A swap that fails is left out
   * of storage and of the result, with a warning logged.
   *
   * @returns Recovery metadata and the recovered swaps stored locally.
   */
  async recoverSwaps(
    options: RecoverSwapsOptions = {},
  ): Promise<RecoverSwapsResult> {
    const xpub = this.getUserIdXpub();
    this.#logger.info({
      event: "client.recover.start",
      message: "Recovering swaps for wallet",
      data: { xpub, startIndex: options.startIndex },
    });

    const { data, error } = await this.#apiClient.POST("/swap/recover", {
      body: { xpub, start_index: options.startIndex },
    });
    if (error) {
      throw new Error(`Failed to recover swaps: ${JSON.stringify(error)}`);
    }
    if (!data) {
      throw new Error("No recovery data returned");
    }

    // The cursor moves the key index, so it is checked before anything is
    // written, with the bounds the Rust SDK applies.
    const start = options.startIndex ?? 0;
    const cursorValid =
      [data.next_index, data.scanned_until].every(Number.isSafeInteger) &&
      data.scanned_until >= start &&
      data.scanned_until < 2 ** 31 &&
      data.next_index >= start &&
      data.next_index <= data.scanned_until + 1 &&
      data.next_index <= RECOVERY_MAX_NEXT_INDEX &&
      data.swaps.every(
        ({ index }) =>
          Number.isSafeInteger(index) &&
          index >= start &&
          index < data.next_index,
      );
    if (!cursorValid) throw new Error("Invalid recovery cursor");

    // Advance the key index before storing anything, so a failure further on
    // cannot leave it behind the recovered swaps, and never regress it:
    // recovery from an old startIndex can return a lower next_index.
    if (this.#signerStorage) {
      const currentKeyIndex = await this.getKeyIndex();
      if (data.next_index > currentKeyIndex)
        await this.setKeyIndex(data.next_index);
    } else {
      this.#ephemeralKeyIndex = Math.max(
        this.#ephemeralKeyIndex,
        data.next_index,
      );
    }

    const storedSwaps: StoredSwap[] = [];
    this.#logger.debug({
      event: "client.recover.response",
      message: "Recovered swap data from server",
      data: {
        recoveredSwapCount: data.swaps.length,
        highestIndex: data.highest_index,
        nextIndex: data.next_index,
        scannedUntil: data.scanned_until,
        complete: data.complete,
      },
    });

    for (const recoveredSwap of data.swaps) {
      const { index, ...response } = recoveredSwap;
      const swapParams = this.deriveSwapParamsAtIndex(index);

      // No compare-and-swap, as in getSwap: a concurrent getSwap or recovery
      // runs the same checks before it writes.
      const existing = await this.getStoredSwap(response.id);
      const refused = existing
        ? (recoveredKeysChange(
            existing,
            index,
            bytesToHex(swapParams.preimageHash),
          ) ?? swapTermsChange(existing, response))
        : unboundTerms(response, swapParams);
      if (refused) {
        this.#logger.warn({
          event: existing
            ? "client.recover.terms_changed"
            : "client.recover.terms_refused",
          message: refused.message,
          swapId: response.id,
          data: {
            field:
              refused instanceof SwapVerificationError
                ? refused.field
                : undefined,
          },
        });
      } else {
        await this.#storeSwap(response.id, swapParams, response);
      }

      const stored = await this.getStoredSwap(response.id);
      if (stored) {
        storedSwaps.push(stored);
      }
    }

    if (this.#swapStorage) {
      const recovered = await this.#swapStorage.getAll();
      // Deriving an index's keys costs milliseconds and does not depend on the
      // swap looking for its account, so each index is derived once per pass.
      const lendableKeys = new Map<
        number,
        { secretKey: string; address: string }[]
      >();
      for (const current of recovered) {
        if (current.evmFundingTerms?.depositor || current.evmDepositorSecretKey)
          continue;
        const response = current.response as {
          client_evm_address?: string;
          gasless?: boolean;
        };
        const depositor = response.client_evm_address?.toLowerCase();
        if (
          !depositor ||
          deriveEvmAddress(current.secretKey).toLowerCase() === depositor ||
          this.#rustSwapEvmKeys(current.keyIndex).some(
            (key) => deriveEvmAddress(key).toLowerCase() === depositor,
          )
        )
          continue;
        // A refund continuation reuses a refunded swap's account; a gasless
        // retry reuses an expired one's (fundFromSwapId). Only a record whose
        // key this seed derives at its index can lend its account.
        const reusable = response.gasless
          ? ["expired", "clientrefunded", "clientrefundedserverrefunded"]
          : ["clientrefunded", "clientrefundedserverrefunded"];
        let lent: { keyIndex: number; secretKey: string } | undefined;
        for (const candidate of recovered) {
          if (
            candidate.swapId === current.swapId ||
            !reusable.includes(candidate.response.status) ||
            !isHardenedIndex(candidate.keyIndex) ||
            candidate.keyIndex >= current.keyIndex
          )
            continue;
          let keys = lendableKeys.get(candidate.keyIndex);
          if (!keys) {
            keys = this.#swapEvmKeysAt(candidate.keyIndex).map((secretKey) => ({
              secretKey,
              address: deriveEvmAddress(secretKey).toLowerCase(),
            }));
            lendableKeys.set(candidate.keyIndex, keys);
          }
          const secretKey = keys.find(
            (key) => key.address === depositor,
          )?.secretKey;
          if (secretKey && sameEvmKey(keys[0].secretKey, candidate.secretKey)) {
            lent = { keyIndex: candidate.keyIndex, secretKey };
            break;
          }
        }
        if (!lent) continue;
        // Write onto a fresh copy, not the snapshot: storage only replaces
        // whole records, and the scan above is slow enough for a funding hash
        // or burn to land meanwhile. A write between this read and the store
        // can still be lost.
        const latest = await this.#swapStorage.get(current.swapId);
        if (
          !latest ||
          latest.evmFundingTerms?.depositor ||
          latest.evmDepositorSecretKey
        )
          continue;
        const updated = {
          ...latest,
          evmDepositorSecretKey: lent.secretKey,
          evmDepositorKeyIndex: lent.keyIndex,
        };
        await this.#swapStorage.store(updated);
        const index = storedSwaps.findIndex(
          (swap) => swap.swapId === current.swapId,
        );
        if (index >= 0) storedSwaps[index] = updated;
      }
    }

    return {
      swaps: storedSwaps,
      highestIndex: data.highest_index,
      nextIndex: data.next_index,
      scannedUntil: data.scanned_until,
      complete: data.complete,
    };
  }

  /**
   * Recovers every swap discoverable for the current wallet.
   *
   * This repeatedly calls `recoverSwaps`, continuing from the last scanned
   * derivation index, until the server reports that recovery is complete or a
   * recovery scan fails. On failure, it returns the progress made so far instead
   * of throwing.
   *
   * Use this for fresh wallets that cannot rely on local recovery state.
   *
   * @returns Aggregated recovery metadata and all recovered swaps stored locally.
   */
  async recoverAllSwaps(
    options: RecoverAllSwapsOptions = {},
  ): Promise<RecoverAllSwapsResult> {
    let startIndex = options.startIndex ?? 0;
    let scans = 0;

    const swapsById = new Map<string, StoredSwap>();

    let nextIndex = startIndex;
    let scannedUntil: number | null = null;

    while (true) {
      let result: RecoverSwapsResult;
      try {
        result = await this.recoverSwaps({ startIndex });
      } catch (error) {
        return {
          swaps: [...swapsById.values()],
          nextIndex,
          scannedUntil,
          complete: false,
          stoppedReason: "error",
          scans,
          errorMessage: error instanceof Error ? error.message : String(error),
          error,
        };
      }

      scans += 1;

      for (const swap of result.swaps) {
        swapsById.set(swap.swapId, swap);
      }

      nextIndex = Math.max(nextIndex, result.nextIndex);
      scannedUntil = result.scannedUntil;

      if (result.complete) {
        return {
          swaps: [...swapsById.values()],
          nextIndex,
          scannedUntil,
          complete: true,
          stoppedReason: "complete",
          scans,
        };
      }

      startIndex = result.scannedUntil + 1;
    }
  }

  /**
   * Gets VHTLC amounts for an Arkade swap.
   *
   * Queries the Arkade indexer for spendable, spent, and recoverable balances
   * at the VHTLC address associated with a swap. Works for:
   * - BTC → EVM swaps where the source asset is Arkade
   * - EVM → BTC swaps where the target asset is Arkade
   *
   * Reads swap data from local storage (does not contact the server).
   *
   * @param id - The UUID of the swap.
   * @returns The VHTLC amounts in satoshis.
   */
  async amountsForSwap(id: string): Promise<VhtlcAmounts> {
    const stored = await this.getStoredSwap(id);
    if (!stored) {
      throw new Error(`Swap not found in local storage: ${id}`);
    }

    const swap = stored.response;

    if (
      swap.direction !== "btc_to_arkade" &&
      swap.direction !== "arkade_to_evm" &&
      swap.direction !== "evm_to_arkade" &&
      swap.direction !== "lightning_to_arkade" &&
      swap.direction !== "arkade_to_lightning"
    ) {
      throw new Error(
        `amountsForSwap only applies to VHTLC-based swaps, got ${swap.direction}`,
      );
    }

    // Get VHTLC address based on swap direction
    let vhtlcAddress: string | undefined;
    if (swap.direction === "btc_to_arkade") {
      vhtlcAddress = (swap as BtcToArkadeSwapResponse).arkade_vhtlc_address;
    } else if (swap.direction === "lightning_to_arkade") {
      vhtlcAddress = (swap as LightningToArkadeSwapResponse)
        .arkade_vhtlc_address;
    } else if (swap.direction === "arkade_to_lightning") {
      vhtlcAddress = (swap as ArkadeToLightningSwapResponse)
        .arkade_vhtlc_address;
    } else if (
      swap.direction === "arkade_to_evm" ||
      swap.direction === "evm_to_arkade"
    ) {
      vhtlcAddress = (
        swap as
          | (ArkadeToEvmSwapResponse & { direction: "arkade_to_evm" })
          | (EvmToArkadeSwapResponse & { direction: "evm_to_arkade" })
      ).btc_vhtlc_address;
    }

    if (!vhtlcAddress) {
      throw new Error("Swap does not have an Arkade VHTLC address");
    }

    return getVhtlcAmounts({
      vhtlcAddress,
      network: swap.network,
      arkadeServerUrl: this.#config.arkadeServerUrl,
    });
  }

  // =========================================================================
  // Redeem
  // =========================================================================

  /**
   * Claims a swap by revealing the preimage.
   *
   * Reads swap data and preimage from local storage. The claim method
   * depends on the swap direction and target chain:
   * - **Arkade/Lightning-to-EVM**: Gasless claim via server
   * - **Other EVM swaps**: Returns call data for manual claiming
   * - **Arkade**: Claims via Arkade protocol
   *
   * @param id - The UUID of the swap.
   * @param options - For Arkade/Lightning-to-EVM, destination is set at swap creation.
   * @returns A ClaimResult with the outcome.
   *
   * @example
   * ```ts
   * // Arkade-to-EVM (gasless via server, uses stored target address)
   * const result = await client.claim(swapId);
   *
   * // Other swap types
   * const result = await client.claim(swapId);
   * if (result.success) {
   *   console.log("Claim TX:", result.txHash);
   * }
   * ```
   */
  async claim(id: string, options?: ClaimOptions): Promise<ClaimResult> {
    // Check swap storage is configured
    if (!this.#swapStorage) {
      return {
        success: false,
        message:
          "Swap storage is not configured. Cannot retrieve swap data needed for claim.",
      };
    }

    // Get stored swap data (contains preimage, keys, and swap response)
    const storedSwap = await this.#swapStorage.get(id);
    if (!storedSwap) {
      return {
        success: false,
        message: `Swap ${id} not found in local storage. Cannot claim without stored data.`,
      };
    }

    const swap = storedSwap.response;
    const secret = storedSwap.preimage;

    // EVM-targeted swaps: use gasless claim via server (SDK signs internally)
    // The destination is the target this client sent at creation, never the
    // server's copy of it.
    if (
      swap.direction === "arkade_to_evm" ||
      swap.direction === "bitcoin_to_evm" ||
      swap.direction === "lightning_to_evm" ||
      swap.direction === "spark_to_evm"
    ) {
      const evmSwap = swap as (
        | ArkadeToEvmSwapResponse
        | BitcoinToEvmSwapResponse
        | LightningToEvmSwapResponse
        | SparkToEvmSwapResponse
      ) & {
        direction: string;
      };
      const bridgeTargetChain = (evmSwap as { bridge_target_chain?: string })
        .bridge_target_chain;
      const isSolanaBridge = bridgeTargetChain === "Solana";
      const isTronBridge = bridgeTargetChain === "Tron";

      const destination = this.#resolveEvmClaimDestination(storedSwap);

      if (!destination) {
        return {
          success: false,
          message:
            "Gasless claim failed: no target address found. " +
            "This swap may have been created before target address storage was implemented.",
        };
      }
      // Explicit claim options win; otherwise fall back to the recipient
      // pinned on the stored swap at create time — this is what lets a bare
      // `claim(swapId)` (e.g. the background auto-claim worker) route the
      // CCTP burn correctly.
      const bridgeRecipient =
        options?.bridgeRecipient ??
        storedSwap.bridgeRecipient ??
        (isTronBridge ? storedPayoutTarget(storedSwap) : undefined);
      const bridgeRecipientWallet =
        options?.bridgeRecipient !== undefined
          ? options?.bridgeRecipientWallet
          : storedSwap.bridgeRecipientWallet;
      if (isSolanaBridge && !bridgeRecipient) {
        return {
          success: false,
          message:
            "Solana bridge claim requires `bridgeRecipient` (the recipient's USDC ATA) " +
            "in claim options. Derive it via `deriveSolanaUsdcAta` before calling claim.",
        };
      }
      const gaslessResult =
        (swap.evm_chain_id === 30 || swap.evm_chain_id === 31) &&
        options?.signer
          ? await this.claimEvmWithSigner(id, options.signer, {
              bridgeRecipient,
              bridgeRecipientWallet,
            })
          : await this.claimViaGasless(id, destination, {
              bridgeRecipient,
              bridgeRecipientWallet,
            });
      return {
        success: true,
        message: gaslessResult.message,
        txHash: gaslessResult.txHash,
      };
    }

    // Server-funded on-chain HTLC: the user claims BTC with the preimage
    if (
      swap.direction === "evm_to_bitcoin" ||
      swap.direction === "lightning_to_bitcoin"
    ) {
      return this.#claimOnchainBtc(id, options);
    }

    // Check if target is Arkade (handle both string "btc_arkade" and TokenInfo object)
    const isArkadeTarget = swap.target_token.chain === "Arkade";

    if (isArkadeTarget) {
      // Determine destination address based on swap direction
      // The target this client sent at creation, never a fresh server answer.
      const destinationAddress =
        swap.direction === "btc_to_arkade" ||
        swap.direction === "evm_to_arkade" ||
        swap.direction === "lightning_to_arkade"
          ? storedPayoutTarget(storedSwap)
          : undefined;

      if (!destinationAddress) {
        return {
          success: false,
          message:
            "No Arkade destination address found in swap. Use claimArkade() with explicit destinationAddress.",
        };
      }

      const arkadeResult = await this.claimArkade(id, { destinationAddress });

      // Convert to ClaimResult format
      return {
        success: arkadeResult.success,
        message: arkadeResult.message,
        chain: "arkade",
        txHash: arkadeResult.txId,
      };
    }

    // For EVM chains, use the existing claim logic
    return redeemClaim(id, secret, {
      apiClient: this.#apiClient,
      getSwap: () => Promise.resolve(swap),
    });
  }

  /** Loads the stored swap + fresh server state for an EVM-targeted claim. */
  async #loadEvmClaimSwap(id: string): Promise<{
    stored: StoredSwap;
    swap: ArkadeToEvmSwapResponse & { direction: string };
  }> {
    if (!this.#swapStorage) {
      throw new Error(
        "Swap storage is not configured. Cannot retrieve preimage needed for the claim.",
      );
    }
    const stored = await this.#swapStorage.get(id);
    if (!stored) {
      throw new Error(`Swap ${id} not found in local storage.`);
    }
    const swap = (await this.getSwap(id, {
      updateStorage: true,
    })) as ArkadeToEvmSwapResponse & {
      direction: string;
    };
    if (
      swap.direction !== "arkade_to_evm" &&
      swap.direction !== "bitcoin_to_evm" &&
      swap.direction !== "lightning_to_evm" &&
      swap.direction !== "spark_to_evm"
    ) {
      throw new Error(
        `Expected an EVM-targeted swap (arkade_to_evm, bitcoin_to_evm or lightning_to_evm), got ${swap.direction}.`,
      );
    }
    return { stored, swap };
  }

  /**
   * The EVM address an EVM-targeted claim's Redeem pays out to, from what
   * creation recorded (see {@link storedPayoutTarget}).
   *
   * For Solana and Tron bridge targets the target is not an EVM address and
   * can't satisfy the EIP-712 `address destination` field, so the Redeem pays
   * the swap's claiming key (`client_evm_address`, checked at creation) and
   * the actual destination rides on `bridgeRecipient`. Legacy swaps without a
   * target fall back to the claiming key too.
   */
  #resolveEvmClaimDestination(stored: StoredSwap): string | undefined {
    const swap = stored.response as {
      bridge_target_chain?: string | null;
      client_evm_address?: string | null;
    };
    const bridgeTargetChain = swap.bridge_target_chain;
    if (bridgeTargetChain === "Solana" || bridgeTargetChain === "Tron") {
      return swap.client_evm_address ?? undefined;
    }
    return storedPayoutTarget(stored) ?? swap.client_evm_address ?? undefined;
  }

  /** Static facts about how an EVM-targeted swap has to be claimed. */
  #classifyEvmClaim(
    swap: ArkadeToEvmSwapResponse & { direction: string },
  ): EvmClaimClassification {
    const targetTokenAddr = String(swap.target_token.token_id);
    const dexSwapNeeded =
      targetTokenAddr.toLowerCase() !== swap.wbtc_address.toLowerCase();
    const bridgeSwap = swap as {
      bridge_target_chain?: string | null;
      bridge_target_token_address?: string | null;
    };
    const bridgeTargetChain = bridgeSwap.bridge_target_chain || undefined;
    const bridgeTargetToken =
      bridgeSwap.bridge_target_token_address || undefined;
    const isBridge = bridgeTargetChain != null;
    // A USDT0 target token is a LayerZero OFT bridge; everything else CCTP.
    const isOftBridge =
      isBridge &&
      bridgeTargetToken != null &&
      Object.values(USDT0_ADDRESSES).some(
        (a) => a.toLowerCase() === bridgeTargetToken.toLowerCase(),
      );
    const isCctpBridge = isBridge && !isOftBridge && bridgeTargetToken != null;
    const isSolanaBridge = isBridge && isSolanaToken(bridgeTargetChain);

    // TODO: this needs some refactoring, this function is ugly as a naked cat
    // The sponsored path exists for the Arbitrum hub only (Ethereum/Polygon
    // claims and OFT bridges stay on the server-submitted path).
    const arbitrumHubClaim =
      swap.evm_chain_id === 42161 && (!isBridge || isCctpBridge);
    return {
      targetTokenAddr,
      dexSwapNeeded,
      bridgeTargetChain,
      bridgeTargetToken,
      isBridge,
      isCctpBridge,
      isSolanaBridge,
      arbitrumHubClaim,
    };
  }

  /**
   * The coordinator calls (DEX / CCTP legs from `/dex-calldata/fund`) and
   * the sweep floor for an Arbitrum-hub claim. Shared by the sponsored
   * UserOp path and the wallet-paid path so both publish identical calldata.
   */
  async #fetchArbitrumHubCalls(
    swap: ArkadeToEvmSwapResponse & { direction: string },
    destination: string,
    cls: EvmClaimClassification,
    {
      bridgeRecipient,
      bridgeRecipientWallet,
    }: { bridgeRecipient?: string; bridgeRecipientWallet?: string },
  ): Promise<{ calls: CoordinatorCall[]; minAmountOut: bigint }> {
    const {
      targetTokenAddr,
      dexSwapNeeded,
      bridgeTargetChain,
      bridgeTargetToken,
      isBridge,
      isCctpBridge,
      isSolanaBridge,
    } = cls;
    let calls: CoordinatorCall[] = [];
    let minAmountOut = BigInt(swap.evm_expected_sats);
    if (dexSwapNeeded) {
      // The swap leg always runs on Arbitrum. For a CCTP target the `to` Token
      // names the destination (USDC on the dest chain / Solana) — the server
      // reads the bridge from it; for same-chain it's the hub target itself.
      const toToken = !isBridge
        ? { kind: "evm" as const, chain_id: 42161, address: targetTokenAddr }
        : isSolanaBridge
          ? { kind: "solana" as const, address: bridgeTargetToken as string }
          : {
              kind: "evm" as const,
              chain_id: Number(ALL_EVM_CHAIN_IDS[bridgeTargetChain as string]),
              address: bridgeTargetToken as string,
            };
      // A Solana bridge target's mint recipient is its USDC ATA, which only
      // rides on `bridgeRecipient` — reject a missing one here with an
      // actionable error instead of round-tripping "" to the server (which
      // fails opaquely in `solana_pubkey_to_bytes32`).
      if (isCctpBridge && isSolanaBridge && !bridgeRecipient) {
        throw new Error(
          "Solana bridge claim requires `bridgeRecipient` (the recipient's USDC ATA).",
        );
      }
      // CCTP mint recipient: the user's address for EVM (same address cross-
      // chain), the recipient ATA (+ optional wallet for ATA-setup) for Solana.
      const bridgeRecipientParam = !isCctpBridge
        ? undefined
        : isSolanaBridge
          ? {
              kind: "solana" as const,
              address: bridgeRecipient ?? "",
              wallet: bridgeRecipientWallet,
            }
          : { kind: "evm" as const, address: destination };

      // Mirror the per-direction slippage floor the legacy server path uses;
      // the coordinator's `_sweep` enforces `min_amount_out` on-chain.
      const slippageBps = swap.direction === "bitcoin_to_evm" ? 200 : 100;
      const fundResp = await this.#apiClient.POST("/dex-calldata/fund", {
        body: {
          from: {
            kind: "evm",
            chain_id: swap.evm_chain_id,
            address: swap.wbtc_address,
          },
          to: toToken,
          amount: { kind: "exact_in", value: String(swap.evm_expected_sats) },
          sender: swap.evm_coordinator_address,
          slippage_bps: slippageBps,
          bridge_recipient: bridgeRecipientParam,
          // Names the swap so the server can deliver its bridged payout
          // itself instead of charging Circle's forwarding fee.
          swap_id: swap.id,
        },
      });
      if (fundResp.error || !fundResp.data) {
        throw new Error(
          `Failed to fetch /dex-calldata/fund: ${JSON.stringify(fundResp.error)}`,
        );
      }
      const payload = fundResp.data.payload;
      if (payload.kind !== "evm") {
        throw new Error(
          `Unexpected /dex-calldata payload kind: ${payload.kind}`,
        );
      }
      calls = payload.calls.map((c) => ({
        target: c.target,
        value: BigInt(c.value),
        data: c.data,
      }));
      // A CCTP bridge claim's `_sweep` is a no-op (USDC is forwarded), so the
      // floor is 0; a same-chain claim sweeps the swapped token to destination.
      minAmountOut = isBridge ? 0n : BigInt(fundResp.data.estimated_amount_out);
    }
    return { calls, minAmountOut };
  }

  /**
   * Claims an EVM-targeted swap from the user's own wallet, paying gas.
   *
   * Uses the exact `redeemAndExecute` calldata the sponsored UserOp path
   * would publish - the swap's derived key signs the redeem, the wallet only
   * broadcasts - so it works without any AA / paymaster configuration and is
   * the manual fallback when the automatic claim fails. Native claims call
   * HTLCNative directly and require the payout wallet to submit.
   *
   * @param id - Swap ID.
   * @param signer - A connected wallet on the swap's EVM chain.
   * @param options - Bridge recipient details for non-EVM (Solana) targets.
   */
  async claimEvmWithSigner(
    id: string,
    signer: EvmSigner,
    options: { bridgeRecipient?: string; bridgeRecipientWallet?: string } = {},
  ): Promise<ClaimGaslessResult> {
    const { stored, swap } = await this.#loadEvmClaimSwap(id);
    const destination = this.#resolveEvmClaimDestination(stored);
    if (!destination) {
      throw new Error(
        "No target address found for this swap; cannot build the claim.",
      );
    }
    if (signer.chainId !== swap.evm_chain_id) {
      throw new Error(
        `Wallet is on chain ${signer.chainId}; switch it to chain ${swap.evm_chain_id} to claim.`,
      );
    }
    const rifRelay = await this.#rifRelayForClaim(swap);
    if (rifRelay) {
      // The lock's claim address is the recipient's smart wallet: only the
      // recipient's wallet can sign its claim, and it receives the coin.
      const result = await claimNativeViaRifRelay({
        swap,
        preimage: stored.preimage,
        signer,
        relay: rifRelay,
      });
      await this.getSwap(id, { updateStorage: true }).catch(() => undefined);
      return result;
    }
    const claimKey = hexToBytes(this.#getClaimEvmSigningKey(stored));
    const cls = this.#classifyEvmClaim(swap);
    const native =
      (swap as { evm_htlc_kind?: string }).evm_htlc_kind === "native";
    if (!native && !cls.arbitrumHubClaim) {
      throw new Error(
        "Wallet-paid claims are only supported for Rootstock and Arbitrum-hub swaps (same-chain or CCTP targets).",
      );
    }
    const bridgeRecipient = options.bridgeRecipient ?? stored.bridgeRecipient;
    const bridgeRecipientWallet =
      options.bridgeRecipient !== undefined
        ? options.bridgeRecipientWallet
        : stored.bridgeRecipientWallet;
    const { calls, minAmountOut } = native
      ? { calls: [], minAmountOut: BigInt(swap.evm_expected_sats) }
      : await this.#fetchArbitrumHubCalls(swap, destination, cls, {
          bridgeRecipient,
          bridgeRecipientWallet,
        });
    const result = await claimViaSigner({
      preimage: stored.preimage,
      secretKey: claimKey,
      swap,
      destination,
      calls,
      minAmountOut,
      signer,
    });
    // Refresh the stored status so callers see `clientredeemed` right away.
    await this.getSwap(id, { updateStorage: true }).catch(() => undefined);
    return result;
  }

  /** Whether an EVM claim can use the existing automatic sponsorship path. */
  canSponsorClaim(swap: GetSwapResponse): boolean {
    return (
      (swap.direction === "arkade_to_evm" ||
        swap.direction === "bitcoin_to_evm" ||
        swap.direction === "lightning_to_evm" ||
        swap.direction === "spark_to_evm") &&
      swap.evm_chain_id !== 30 &&
      swap.evm_chain_id !== 31
    );
  }

  /**
   * Claims through the existing server relay or configured Arbitrum UserOp.
   * Rootstock requires the payout wallet, using RIF Relay when configured.
   *
   * @param id - The UUID of the swap.
   * @param destination - The EVM address where tokens should be sent.
   * @returns The gasless claim result with transaction hash.
   *
   * @example
   * ```ts
   * const result = await client.claimViaGasless(swapId, "0xYourAddress");
   * console.log("Claimed! TX:", result.txHash);
   * ```
   */
  async claimViaGasless(
    id: string,
    destination: string,
    {
      bridgeRecipient,
      bridgeRecipientWallet,
    }: {
      bridgeRecipient?: string;
      bridgeRecipientWallet?: string;
    } = {},
  ): Promise<ClaimGaslessResult> {
    const { stored, swap } = await this.#loadEvmClaimSwap(id);
    if (
      (swap as { bridge_target_chain?: string }).bridge_target_chain === "Tron"
    ) {
      bridgeRecipient ??= stored.bridgeRecipient ?? storedPayoutTarget(stored);
      if (!bridgeRecipient || !isValidTronAddress(bridgeRecipient)) {
        throw new Error(
          "A valid Tron bridge recipient is required to claim this swap",
        );
      }
    }

    // Where clients claim through RIF Relay the server does not relay the
    // claim, and the receiving wallet has to sign it.
    if (await this.#rifRelayForClaim(swap)) {
      throw new WalletClaimRequiredError(id, swap.evm_chain_id);
    }

    if (swap.evm_chain_id === 30 || swap.evm_chain_id === 31) {
      throw new WalletClaimRequiredError(
        id,
        swap.evm_chain_id,
        "Rootstock RIF sponsorship is not configured. Call claimEvmWithSigner() with the payout wallet; the user pays claim gas.",
      );
    }
    // Before any request: an unmatched claim address must not reach the
    // bundler or the server relay with the preimage.
    const claimKey = hexToBytes(this.#getClaimEvmSigningKey(stored));

    // Client-side claim via a paymaster-sponsored UserOp. Covers Arbitrum-hub
    // DEX swaps (e.g. EURe — LI.FI-only, broken on the legacy fixed-gas Uniswap
    // path) and CCTP bridge targets (USDC → Optimism/Base/Solana, all settled on
    // the Arbitrum hub). The SDK fetches the LI.FI swap + CCTP legs from
    // `/dex-calldata/fund` (driven by the `to` Token) and publishes the UserOp
    // itself; the bundler estimates gas and the Gas Manager sponsors it.
    //
    // OFT/USDT0 bridges stay on the legacy path for now (their native LayerZero
    // fee needs an ETH self-fund leg). A swap this path *is* meant to handle must
    // NOT silently degrade to legacy when AA is unconfigured — that legacy path
    // is exactly what's broken — so we throw an actionable error instead.
    //
    // Plain (no-DEX) Arbitrum claims also ride the sponsored UserOp when AA
    // config is present: it takes the server's gas EOA out of the claim path
    // entirely. Unlike DEX/CCTP claims they have a working legacy fallback, so
    // a missing AA config or a failed publish degrades to the
    // server-submitted path instead of throwing.
    const cls = this.#classifyEvmClaim(swap);
    const { arbitrumHubClaim, dexSwapNeeded } = cls;
    if (arbitrumHubClaim && dexSwapNeeded && this.#config.aa == null) {
      throw new Error(
        "Claiming an Arbitrum EVM DEX/CCTP swap requires AA config for the " +
          "sponsored UserOp. Call `.withAa({ bundlerUrl, paymasterPolicyId })` " +
          "on the ClientBuilder before `.build()`.",
      );
    }
    if (arbitrumHubClaim && this.#config.aa != null) {
      // Direct claim default: no DEX leg — the coordinator redeems and
      // sweeps the locked token itself, so the sweep floor is the full HTLC
      // amount.
      const { calls, minAmountOut } = await this.#fetchArbitrumHubCalls(
        swap,
        destination,
        cls,
        { bridgeRecipient, bridgeRecipientWallet },
      );
      try {
        return await claimViaUserOp({
          preimage: stored.preimage,
          secretKey: claimKey,
          swap,
          destination,
          calls,
          minAmountOut,
          aa: this.#config.aa,
        });
      } catch (e) {
        // DEX/CCTP targets have no working legacy path — surface the failure.
        if (dexSwapNeeded) throw e;
        console.warn(
          `Sponsored UserOp claim failed; falling back to the server-submitted path: ${e}`,
        );
      }
    }

    // Always fetch redeem calldata from the server to get calls_hash.
    // For non-WBTC targets this also returns DEX calldata.
    // bridge_recipient is forwarded for non-EVM bridge targets (e.g.
    // Solana) so the server's calls_hash matches what claim-gasless
    // will rebuild below.
    const calldataResponse = await this.#apiClient.GET(
      "/swap/{id}/redeem-and-swap-calldata",
      {
        params: {
          path: { id },
          query: {
            destination,
            ...(bridgeRecipient ? { bridge_recipient: bridgeRecipient } : {}),
            ...(bridgeRecipientWallet
              ? { bridge_recipient_wallet: bridgeRecipientWallet }
              : {}),
          } as {
            destination: string;
            bridge_recipient?: string;
            bridge_recipient_wallet?: string;
          },
        },
      },
    );
    if (calldataResponse.error) {
      throw new Error(
        `Failed to fetch redeem calldata: ${calldataResponse.error.error}`,
      );
    }

    // Cast to the updated response shape (includes calls_hash and optional dex_calldata).
    // The generated API types may lag behind the server; this will align after regeneration.
    const responseData = calldataResponse.data as RedeemAndSwapResponse;

    const targetTokenAddress = String(swap.target_token.token_id);
    const needsDexSwap =
      targetTokenAddress.toLowerCase() !== swap.wbtc_address.toLowerCase();

    let dexCalldata: { to: string; data: string; value: string } | undefined;
    if (needsDexSwap && responseData?.dex_calldata) {
      dexCalldata = {
        to: responseData.dex_calldata.to,
        data: responseData.dex_calldata.data,
        value: responseData.dex_calldata.value,
      };
    }

    const callsHash = responseData.calls_hash;
    const minAmountOut = BigInt(responseData.min_amount_out);

    return gaslessClaim({
      baseUrl: this.#config.baseUrl,
      preimage: stored.preimage,
      secretKey: claimKey,
      swap,
      destination,
      dexCalldata,
      minAmountOut,
      callsHash,
      bridgeRecipient,
      bridgeRecipientWallet,
    });
  }

  /**
   * Claims an Arkade (off-chain) VHTLC swap by revealing the preimage.
   *
   * Automatically selects the best claim method based on VTXO status:
   * - **spendable** VTXOs → offchain spend (submitTx/finalizeTx)
   * - **recoverable** or **mixed** VTXOs → delegated settlement via backend
   *
   * This is used for EVM-to-Arkade and BTC-to-Arkade swaps where the user
   * claims BTC on Arkade after the server has funded the VHTLC.
   *
   * @param id - The UUID of the swap.
   * @param options - Claim options including destination address.
   * @returns The claim result with transaction ID and amount.
   *
   * @example
   * ```ts
   * const result = await client.claimArkade(swapId, {
   *   destinationAddress: "ark1q...", // Where to receive BTC
   * });
   * if (result.success) {
   *   console.log("Claim TX:", result.txId);
   *   console.log("Amount:", result.claimAmount);
   * }
   * ```
   */
  async claimArkade(
    id: string,
    options: ArkadeClaimOptions,
  ): Promise<{
    success: boolean;
    message: string;
    txId?: string;
    claimAmount?: bigint;
  }> {
    // Validate options
    if (!options?.destinationAddress) {
      return {
        success: false,
        message:
          "Destination address is required for Arkade claims. " +
          'Provide it via the options parameter: { destinationAddress: "ark1..." }',
      };
    }

    // Check swap storage is configured
    if (!this.#swapStorage) {
      return {
        success: false,
        message:
          "Swap storage is not configured. Cannot retrieve the preimage needed for claim.",
      };
    }

    // Get stored swap data (contains preimage and secret key)
    const storedSwap = await this.#swapStorage.get(id);
    if (!storedSwap) {
      return {
        success: false,
        message: `Swap ${id} not found in local storage. The preimage is required to claim.`,
      };
    }

    const swap = storedSwap.response;

    // Ensure we have an Arkade-target swap
    if (
      swap.direction !== "btc_to_arkade" &&
      swap.direction !== "evm_to_arkade" &&
      swap.direction !== "lightning_to_arkade"
    ) {
      return {
        success: false,
        message: `Expected btc_to_arkade, lightning_to_arkade or evm_to_arkade swap, got ${swap.direction}. claimArkade is for swaps targeting Arkade.`,
      };
    }

    // Extract common VHTLC parameters
    const claimParams = this.#extractArkadeClaimParams(id, storedSwap);

    // Query VTXO status to determine claim method, polling briefly while
    // the Arkade indexer catches up if the funding tx hasn't been seen yet.
    const vtxoStatus = await this.#waitForVtxoStatus(
      id,
      options.waitForVtxoMs ?? 30_000,
    );

    if (vtxoStatus === "not_funded") {
      return {
        success: false,
        message: `No VTXOs found at the VHTLC address ${claimParams.vhtlcAddress}. The swap may not have been funded yet.`,
      };
    }

    if (vtxoStatus === "spent") {
      // A submitted-but-not-finalized Arkade offchain tx can make the original
      // VHTLC inputs look spent. Resume it and surface any finalization error.
      return this.#continueArkadeClaim(claimParams, options);
    }

    // Route based on VTXO status:
    // - spendable: offchain spend (faster, no backend dependency)
    // - recoverable/mixed: delegated settlement (handles expired batches)
    if (vtxoStatus === "spendable") {
      return this.#claimArkadeOffchain(claimParams, options);
    }

    // recoverable or mixed → delegate
    return this.#claimArkadeDelegate(id, claimParams, options);
  }

  /**
   * Poll `amountsForSwap` until the VTXO status leaves `not_funded` or
   * the timeout elapses. Returns the most recent status observed.
   *
   * Uses an exponential-ish backoff capped at 2s between probes so the
   * usual case (indexer catches up within a few seconds) feels snappy
   * without hammering the server.
   */
  /**
   * Lazy Electrum-over-WebSocket connection. An explicitly configured
   * `electrumWsUrl` applies on any network; otherwise the per-network
   * default is used (mainnet only — see {@link DEFAULT_ELECTRUM_WS_URLS}),
   * and null means "no Electrum for this network, use Esplora". The
   * underlying client connects on first use and closes itself when idle.
   */
  #getElectrumWs(network: BitcoinNetwork): ElectrumWsClient | null {
    const url = this.#config.electrumWsUrl ?? DEFAULT_ELECTRUM_WS_URLS[network];
    if (!url) return null;
    this.#electrumWs ??= new ElectrumWsClient(url, {
      onLog: (level, event, message, data) =>
        this.#logger[level]({ event, message, data }),
    });
    return this.#electrumWs;
  }

  /**
   * Locate the on-chain HTLC funding output once.
   *
   * Tries the configured Electrum server first, then Esplora — both prefer
   * the funding txid/vout from the API response (works before the tx is
   * confirmed) before falling back to an address UTXO lookup. Returns null
   * (rather than throwing) when the output is not visible yet, so callers
   * can poll.
   */
  async #findOnchainHtlcOutput(
    esploraUrls: EsploraUrls,
    network: BitcoinNetwork,
    address: string,
    fundTxid: string | undefined,
    fundVout: number | undefined,
  ): Promise<{ txid: string; vout: number; amount: bigint } | null> {
    const electrum = this.#getElectrumWs(network);
    if (electrum) {
      try {
        if (fundTxid && fundVout !== undefined) {
          const txData = await electrumFetchTransactionOutputs(
            electrum,
            fundTxid,
          );
          if (txData?.vout?.[fundVout]) {
            return {
              txid: fundTxid,
              vout: fundVout,
              amount: BigInt(txData.vout[fundVout].value),
            };
          }
        }
        const output = await electrumFindOutputByAddress(
          electrum,
          address,
          network,
        );
        if (output) return output;
        // Not found on our Electrum server: still consult Esplora below.
        // The tx may have propagated to a public explorer's node first.
      } catch (error) {
        this.#logger.warn({
          event: "client.electrum.lookupFailed",
          message:
            "Electrum HTLC output lookup failed, falling back to Esplora",
          data: {
            address,
            error: error instanceof Error ? error.message : String(error),
          },
        });
      }
    }
    return this.#findOnchainHtlcOutputEsplora(
      esploraUrls,
      address,
      fundTxid,
      fundVout,
    );
  }

  /** Esplora-only variant of {@link Client.#findOnchainHtlcOutput}. */
  async #findOnchainHtlcOutputEsplora(
    esploraUrls: EsploraUrls,
    address: string,
    fundTxid: string | undefined,
    fundVout: number | undefined,
  ): Promise<{ txid: string; vout: number; amount: bigint } | null> {
    // Prefer funding info from the API response (works before confirmation).
    if (fundTxid && fundVout !== undefined) {
      const txData = await fetchTransactionOutputs(esploraUrls, fundTxid);
      if (txData?.vout?.[fundVout]) {
        return {
          txid: fundTxid,
          vout: fundVout,
          amount: BigInt(txData.vout[fundVout].value),
        };
      }
    }

    // Fallback: query the explorer for UTXOs at the HTLC address.
    try {
      return await findOutputByAddress(esploraUrls, address);
    } catch (error) {
      // Every configured explorer failed — treat as "not found yet" so the
      // caller keeps polling, but surface it so a dead explorer isn't
      // mistaken for an unfunded HTLC.
      this.#logger.warn({
        event: "client.esplora.lookupFailed",
        message: "All Esplora endpoints failed for HTLC output lookup",
        data: {
          address,
          error: error instanceof Error ? error.message : String(error),
        },
      });
      return null;
    }
  }

  /**
   * Wait for the on-chain HTLC funding output until it appears or the
   * timeout elapses.
   *
   * With an Electrum server configured the wait is push-driven
   * (`blockchain.scripthash.subscribe`), so it resolves the moment the
   * server sees the funding tx. Without one — or if the subscription
   * fails — it falls back to polling Esplora with an exponential-ish
   * backoff capped at 2s (first probe immediate).
   */
  async #waitForOnchainHtlcOutput(
    esploraUrls: EsploraUrls,
    network: BitcoinNetwork,
    address: string,
    fundTxid: string | undefined,
    fundVout: number | undefined,
    timeoutMs: number,
  ): Promise<{ txid: string; vout: number; amount: bigint } | null> {
    const deadline = Date.now() + Math.max(0, timeoutMs);

    const electrum = this.#getElectrumWs(network);
    if (electrum) {
      try {
        const output = await electrumWaitForOutputByAddress(
          electrum,
          address,
          network,
          timeoutMs,
        );
        if (output) return output;
        // Timed out without our server seeing it. One last Esplora check
        // covers a tx that reached a public explorer's node but not ours.
        return await this.#findOnchainHtlcOutputEsplora(
          esploraUrls,
          address,
          fundTxid,
          fundVout,
        );
      } catch (error) {
        this.#logger.warn({
          event: "client.electrum.waitFailed",
          message:
            "Electrum funding subscription failed, falling back to Esplora polling",
          data: {
            address,
            error: error instanceof Error ? error.message : String(error),
          },
        });
        // Fall through to the Esplora poll loop for the remaining budget.
      }
    }

    let delayMs = 500;
    while (true) {
      const output = await this.#findOnchainHtlcOutputEsplora(
        esploraUrls,
        address,
        fundTxid,
        fundVout,
      );
      if (output) return output;
      if (Date.now() >= deadline) return null;
      const remaining = deadline - Date.now();
      const sleepMs = Math.min(delayMs, remaining);
      if (sleepMs <= 0) return null;
      await new Promise((resolve) => setTimeout(resolve, sleepMs));
      delayMs = Math.min(delayMs * 2, 2_000);
    }
  }

  /**
   * The Bitcoin relay minimum in sat/vB: the higher of the configured
   * Electrum server's (our Fulcrum on mainnet) and the explorers'. Electrum
   * reports the node's fixed `minrelaytxfee`; the explorers' `minimumFee`
   * also rises when full mempools purge, so neither alone is enough. Either
   * stands in when the other fails; undefined when neither answers.
   */
  async #minimumRelayFeeRate(
    esploraUrls: EsploraUrls,
    network: BitcoinNetwork,
  ): Promise<number | undefined> {
    const electrum = this.#getElectrumWs(network);
    const [fromElectrum, fromExplorer] = await Promise.all([
      electrum
        ? electrumRelayFeeRate(electrum).catch((error: unknown) => {
            this.#logger.warn({
              event: "client.electrum.relayFeeFailed",
              message: "Electrum relay fee lookup failed, using Esplora only",
              data: {
                error: error instanceof Error ? error.message : String(error),
              },
            });
            return undefined;
          })
        : undefined,
      fetchMinimumRelayFeeRate(esploraUrls),
    ]);
    const rates = [fromElectrum, fromExplorer].filter(
      (rate): rate is number => rate !== undefined,
    );
    return rates.length > 0 ? Math.max(...rates) : undefined;
  }

  /**
   * Broadcast a Bitcoin transaction, preferring the configured Electrum
   * server and falling back to Esplora (with its transient-error retry
   * loop). Re-broadcasting the same tx to both backends is harmless — the
   * network dedupes by txid.
   */
  async #broadcastBtcTx(
    esploraUrls: EsploraUrls,
    network: BitcoinNetwork,
    txHex: string,
    retries = 5,
  ): Promise<string> {
    const electrum = this.#getElectrumWs(network);
    if (electrum) {
      try {
        return await electrumBroadcastTransaction(electrum, txHex);
      } catch (error) {
        this.#logger.warn({
          event: "client.electrum.broadcastFailed",
          message: "Electrum broadcast failed, falling back to Esplora",
          data: {
            error: error instanceof Error ? error.message : String(error),
          },
        });
      }
    }
    return broadcastTransactionWithRetry(esploraUrls, txHex, retries);
  }

  async #waitForVtxoStatus(
    id: string,
    timeoutMs: number,
  ): Promise<VhtlcAmounts["vtxoStatus"]> {
    const deadline = Date.now() + Math.max(0, timeoutMs);
    let delayMs = 500;
    // First probe is immediate; subsequent probes back off.
    while (true) {
      const amounts = await this.amountsForSwap(id);
      if (amounts.vtxoStatus !== "not_funded") return amounts.vtxoStatus;
      if (Date.now() >= deadline) return amounts.vtxoStatus;
      const remaining = deadline - Date.now();
      const sleepMs = Math.min(delayMs, remaining);
      if (sleepMs <= 0) return amounts.vtxoStatus;
      await new Promise((resolve) => setTimeout(resolve, sleepMs));
      delayMs = Math.min(delayMs * 2, 2_000);
    }
  }

  /**
   * Continue (finalize) a pending Arkade claim.
   *
   * For Arkade-destination swaps (EVM/Bitcoin/Lightning → Arkade), this
   * fetches pending transactions from the Arkade server and finalizes them.
   * Use this when `claimArkade` submitted a claim but it wasn't finalized
   * (e.g. due to a page reload or network interruption).
   *
   * @param id - The UUID of the swap
   * @returns Result with txId and claimAmount on success
   */
  async continueArkadeClaimSwap(id: string): Promise<{
    success: boolean;
    message: string;
    txId?: string;
    claimAmount?: bigint;
  }> {
    if (!this.#swapStorage) {
      return {
        success: false,
        message: "Swap storage is not configured.",
      };
    }

    const storedSwap = await this.#swapStorage.get(id);
    if (!storedSwap) {
      return {
        success: false,
        message: `Swap ${id} not found in local storage.`,
      };
    }

    const swap = storedSwap.response;
    if (
      swap.direction !== "btc_to_arkade" &&
      swap.direction !== "evm_to_arkade" &&
      swap.direction !== "lightning_to_arkade"
    ) {
      return {
        success: false,
        message: `Expected an Arkade-destination swap, got ${swap.direction}.`,
      };
    }

    return this.#continueArkadeClaim(
      this.#extractArkadeClaimParams(id, storedSwap),
    );
  }

  async #continueArkadeClaim(
    claimParams: ArkadeVhtlcParams,
    options?: ArkadeClaimOptions,
  ): Promise<{
    success: boolean;
    message: string;
    txId?: string;
    claimAmount?: bigint;
  }> {
    try {
      const result = await continueArkadeClaim({
        ...claimParams,
        destinationAddress: options?.destinationAddress,
        arkadeServerUrl:
          options?.arkadeServerUrl ?? this.#config.arkadeServerUrl,
        logger: this.#config.logger,
        logLevel: this.#config.logLevel,
      });
      return {
        success: true,
        message: `Arkade claim finalized: ${result.txId}`,
        txId: result.txId,
        claimAmount: result.claimAmount,
      };
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Extracts VHTLC claim parameters from a stored swap.
   * @internal
   */
  #extractArkadeClaimParams(
    _id: string,
    storedSwap: StoredSwap,
  ): ArkadeVhtlcParams {
    const swap = storedSwap.response;
    const fullPubKey = storedSwap.publicKey;
    const userPubKey =
      fullPubKey.length === 66 ? fullPubKey.slice(2) : fullPubKey;

    let lendaswapPubKey: string;
    let arkadeServerPubKey: string;
    let vhtlcAddress: string;
    let refundLocktime: number;
    let unilateralClaimDelay: number;
    let unilateralRefundDelay: number;
    let unilateralRefundWithoutReceiverDelay: number;
    let network: string;
    let arkadeHtlcScriptVersion: number | undefined;

    if (swap.direction === "btc_to_arkade") {
      const s = swap as BtcToArkadeSwapResponse & {
        direction: "btc_to_arkade";
      };
      lendaswapPubKey = s.server_vhtlc_pk;
      arkadeServerPubKey = s.arkade_server_pk;
      vhtlcAddress = s.arkade_vhtlc_address;
      refundLocktime = s.vhtlc_refund_locktime;
      unilateralClaimDelay = s.unilateral_claim_delay;
      unilateralRefundDelay = s.unilateral_refund_delay;
      unilateralRefundWithoutReceiverDelay =
        s.unilateral_refund_without_receiver_delay;
      network = s.network;
      arkadeHtlcScriptVersion = s.arkade_htlc_script_version;
    } else if (swap.direction === "evm_to_arkade") {
      const s = swap as {
        sender_pk: string;
        arkade_server_pk: string;
        btc_vhtlc_address: string;
        vhtlc_refund_locktime: number;
        unilateral_claim_delay: number;
        unilateral_refund_delay: number;
        unilateral_refund_without_receiver_delay: number;
        network: string;
        arkade_htlc_script_version?: number;
      };
      lendaswapPubKey = s.sender_pk;
      arkadeServerPubKey = s.arkade_server_pk;
      vhtlcAddress = s.btc_vhtlc_address;
      refundLocktime = s.vhtlc_refund_locktime;
      unilateralClaimDelay = s.unilateral_claim_delay;
      unilateralRefundDelay = s.unilateral_refund_delay;
      unilateralRefundWithoutReceiverDelay =
        s.unilateral_refund_without_receiver_delay;
      network = s.network;
      arkadeHtlcScriptVersion = s.arkade_htlc_script_version;
    } else if (swap.direction === "lightning_to_arkade") {
      lendaswapPubKey = swap.sender_pk;
      arkadeServerPubKey = swap.arkade_server_pk;
      vhtlcAddress = swap.arkade_vhtlc_address;
      refundLocktime = swap.vhtlc_refund_locktime;
      unilateralClaimDelay = swap.unilateral_claim_delay;
      unilateralRefundDelay = swap.unilateral_refund_delay;
      unilateralRefundWithoutReceiverDelay =
        swap.unilateral_refund_without_receiver_delay;
      network = swap.network;
      arkadeHtlcScriptVersion = swap.arkade_htlc_script_version;
    } else {
      throw Error(`Unsupported direction for Arkade claim: ${swap.direction}`);
    }

    return {
      userSecretKey: storedSwap.secretKey,
      userPubKey,
      lendaswapPubKey,
      arkadeServerPubKey,
      vhtlcAddress,
      refundLocktime,
      unilateralClaimDelay,
      unilateralRefundDelay,
      unilateralRefundWithoutReceiverDelay,
      network,
      preimage: storedSwap.preimage,
      preimageHash: storedSwap.preimageHash,
      arkadeHtlcScriptVersion,
    };
  }

  /**
   * Claims via the offchain submitTx/finalizeTx path (spendable VTXOs only).
   * @internal
   */
  async #claimArkadeOffchain(
    params: ArkadeVhtlcParams,
    options: ArkadeClaimOptions,
  ): Promise<{
    success: boolean;
    message: string;
    txId?: string;
    claimAmount?: bigint;
  }> {
    try {
      const result = await buildArkadeClaim({
        ...params,
        destinationAddress: options.destinationAddress,
        arkadeServerUrl:
          options.arkadeServerUrl ?? this.#config.arkadeServerUrl,
        logger: this.#config.logger,
        logLevel: this.#config.logLevel,
      });

      return {
        success: true,
        message: "Arkade claim executed successfully via offchain spend!",
        txId: result.txId,
        claimAmount: result.claimAmount,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message: `Failed to execute offchain Arkade claim: ${message}`,
      };
    }
  }

  /**
   * Claims via the delegated settlement path (works for all VTXO states).
   * @internal
   */
  async #claimArkadeDelegate(
    swapId: string,
    params: ArkadeVhtlcParams,
    options: ArkadeClaimOptions,
  ): Promise<{
    success: boolean;
    message: string;
    txId?: string;
    claimAmount?: bigint;
  }> {
    try {
      const result = await delegateClaim({
        ...params,
        destinationAddress: options.destinationAddress,
        lendaswapApiUrl: this.#config.baseUrl,
        arkadeServerUrl:
          options.arkadeServerUrl ?? this.#config.arkadeServerUrl,
        swapId,
        logger: this.#config.logger,
        logLevel: this.#config.logLevel,
      });

      return {
        success: true,
        message: "Arkade claim executed successfully via delegated settlement!",
        txId: result.commitmentTxid,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message: `Failed to execute delegated Arkade claim: ${message}`,
      };
    }
  }

  // =========================================================================
  // Refund
  // =========================================================================

  /**
   * Attempts to refund a swap.
   *
   * Refund behavior depends on the swap type:
   * - **Lightning to EVM**: Cannot refund - Lightning swaps auto-expire if not completed.
   *   The invoice will simply expire and no funds are locked.
   * - **Arkade to EVM**: Off-chain refund via Arkade server
   * - **Bitcoin (on-chain) to EVM**: Builds a signed refund transaction that the user
   *   must broadcast to reclaim their funds after the locktime.
   *
   * @param id - The UUID of the swap to refund.
   * @param options - Options for on-chain refunds (required for btc_onchain swaps).
   * @returns A RefundResult with the transaction details (for on-chain) or status message.
   * @throws Error if the swap cannot be found, storage is not configured, params are
   *   invalid, or an EVM signer is on another chain than the swap.
   *
   * @example
   * ```ts
   * // For on-chain swaps
   * const result = await client.refundSwap(swapId, {
   *   destinationAddress: "bc1q...",
   *   feeRateSatPerVb: 5,
   * });
   * if (result.success) {
   *   console.log("Broadcast this transaction:", result.txHex);
   *   console.log("Transaction ID:", result.txId);
   * }
   * ```
   */
  async refundSwap(id: string, options?: RefundOptions): Promise<RefundResult> {
    // Get the swap to determine its type
    const storedSwap = await this.getStoredSwap(id);
    if (!storedSwap) {
      throw Error("Swap not found");
    }
    const swap = storedSwap.response;

    // Use direction to determine refund method (source_token may be a TokenSummary object)
    const direction = swap.direction;

    // Arkade-funded swaps require off-chain refund
    if (direction === "arkade_to_evm" || direction === "arkade_to_lightning") {
      return this.#buildArkadeRefund(id, swap, options as ArkadeRefundOptions);
    }

    // Bitcoin on-chain swaps require on-chain refund transaction
    if (
      direction === "bitcoin_to_evm" ||
      direction === "btc_to_arkade" ||
      direction === "bitcoin_to_lightning"
    ) {
      return this.#buildOnchainRefund(
        id,
        swap,
        options as OnchainRefundOptions | undefined,
      );
    }

    // EVM-sourced swaps: collaborative refund or timelock-based refund
    if (
      direction === "evm_to_arkade" ||
      direction === "evm_to_bitcoin" ||
      direction === "evm_to_lightning"
    ) {
      const evmOptions = options as EvmRefundOptions | undefined;

      if (evmOptions?.collaborative) {
        return this.#collabRefundEvm(id);
      }

      return this.#buildEvmSourceRefund(id, storedSwap, evmOptions?.signer);
    }

    return {
      success: false,
      message: `Refund not supported for direction: ${direction}.`,
    };
  }

  /**
   * Claims BTC from a server-funded on-chain Taproot HTLC (EVM-to-Bitcoin
   * and Lightning-to-Bitcoin).
   *
   * The user reveals the preimage to spend from the hashlock script path;
   * on Lightning-to-Bitcoin that spend is also what settles the hold
   * invoice the user paid.
   * @internal
   */
  async #claimOnchainBtc(
    id: string,
    options?: ClaimOptions,
  ): Promise<ClaimResult> {
    if (!this.#swapStorage) {
      return {
        success: false,
        message:
          "Swap storage is not configured. Cannot retrieve preimage and keys needed for claim.",
      };
    }

    const storedSwap = await this.#swapStorage.get(id);
    if (!storedSwap) {
      return {
        success: false,
        message: `Swap ${id} not found in local storage.`,
      };
    }

    // Fetch the latest swap state from API
    const swap = (await this.getSwap(id, {
      updateStorage: false,
    })) as (EvmToBitcoinSwapResponse | LightningToBitcoinSwapResponse) & {
      direction: "evm_to_bitcoin" | "lightning_to_bitcoin";
    };

    if (
      swap.direction !== "evm_to_bitcoin" &&
      swap.direction !== "lightning_to_bitcoin"
    ) {
      return {
        success: false,
        message: `Expected evm_to_bitcoin or lightning_to_bitcoin swap, got ${swap.direction}`,
      };
    }

    // Extract BTC HTLC parameters
    const btcHtlcAddress = swap.btc_htlc_address;
    const btcHashLock = swap.btc_hash_lock;
    const btcRefundLocktime = swap.btc_refund_locktime;
    const networkStr = swap.network;

    // Get server refund pk (needed to reconstruct the Taproot tree)
    const serverRefundPkRaw = (swap as { btc_server_refund_pk?: string })
      .btc_server_refund_pk;
    if (!serverRefundPkRaw) {
      return {
        success: false,
        message:
          "Server refund public key not available. The API response may need to be updated.",
      };
    }

    // Map network string
    const networkMap: Record<string, BitcoinNetwork> = {
      bitcoin: "mainnet",
      mainnet: "mainnet",
      testnet: "testnet",
      signet: "signet",
      regtest: "regtest",
    };
    const network = networkMap[networkStr];
    if (!network) {
      return {
        success: false,
        message: `Unknown Bitcoin network: ${networkStr}`,
      };
    }

    // Get user's x-only public key (32 bytes from 33-byte compressed)
    const fullPubKey = storedSwap.publicKey;
    const userClaimPk =
      fullPubKey.length === 66 ? fullPubKey.slice(2) : fullPubKey;

    // Strip compressed key prefix if present
    const serverRefundPk =
      serverRefundPkRaw.length === 66
        ? serverRefundPkRaw.slice(2)
        : serverRefundPkRaw;

    const btcHtlcScriptVersion = (swap as { btc_htlc_script_version?: number })
      .btc_htlc_script_version;

    // Verify HTLC address matches our reconstruction
    const addressMatches = verifyHtlcAddress(
      btcHtlcAddress,
      btcHashLock,
      userClaimPk, // claimer = user (goes in hashlock position)
      serverRefundPk, // refunder = server (goes in timelock position)
      btcRefundLocktime,
      network,
      btcHtlcScriptVersion,
    );

    if (!addressMatches) {
      return {
        success: false,
        message:
          `HTLC address mismatch. Computed address does not match server's (${btcHtlcAddress}). ` +
          `Parameters: hashLock='${btcHashLock}', userPk='${userClaimPk}', ` +
          `serverPk='${serverRefundPk}', locktime='${btcRefundLocktime}', network='${network}'`,
      };
    }

    // Get the HTLC output info - prefer API data over Esplora lookup
    const esploraUrls =
      this.#config.esploraUrl ?? DEFAULT_ESPLORA_URLS[network];
    if (!esploraUrls || esploraUrls.length === 0) {
      return {
        success: false,
        message: `No Esplora URL configured for network ${network}.`,
      };
    }

    // Try to use funding info from the API response (faster, works before confirmation)
    const btcFundTxid = (swap as { btc_fund_txid?: string }).btc_fund_txid;
    const btcFundVout = (swap as { btc_fund_vout?: number }).btc_fund_vout;

    // Poll for the funding output: the server can broadcast the funding tx
    // just before the client claims, so the explorer/indexer may race behind.
    const waitForFundingMs = options?.waitForFundingMs ?? 30_000;
    const htlcOutput = await this.#waitForOnchainHtlcOutput(
      esploraUrls,
      network,
      btcHtlcAddress,
      btcFundTxid,
      btcFundVout,
      waitForFundingMs,
    );

    if (!htlcOutput) {
      return {
        success: false,
        message: `Could not find UTXO at HTLC address ${btcHtlcAddress} after waiting ${waitForFundingMs}ms. The server may not have funded the HTLC yet.`,
      };
    }

    // A stored payout pays its committed recipients; an explicit destination
    // would be silently ignored, so it is refused rather than accepted.
    const bitcoinPayout = storedSwap.bitcoinPayout;
    if (bitcoinPayout !== undefined && options?.destinationAddress) {
      return {
        success: false,
        message:
          "This swap pays stored Bitcoin recipients; destinationAddress cannot override them.",
      };
    }
    // Otherwise prefer the explicit option, then the target this client sent
    // at creation; never the fresh server copy fetched above.
    const destinationAddress =
      bitcoinPayout !== undefined
        ? ""
        : (options?.destinationAddress ?? storedPayoutTarget(storedSwap));
    if (bitcoinPayout === undefined && !destinationAddress) {
      return {
        success: false,
        message:
          "Destination address is required to claim BTC. " +
          'Provide it via options: { destinationAddress: "bc1p..." }',
      };
    }

    // The claim reveals the preimage and has to confirm before the server
    // can refund, so it pays for a two-block confirmation. A recipient payout
    // treats its committed fee as a minimum and raises it out of surplus to
    // meet this rate (or the caller's, which must be above zero), so calling
    // claim again bumps the fee. Without a caller's rate it settles for the
    // most the surplus and fee cap allow while that meets the relay minimum,
    // since creation only checked the committed fee against that minimum.
    // Otherwise it refuses before broadcast; recipients are never reduced.
    let minimumFeeRateSatPerVb: number | undefined;
    let feeRateSatPerVb =
      options?.feeRateSatPerVb ??
      Math.max(2, (await fetchFeeRateEstimate(esploraUrls, 2)) ?? 0);

    if (bitcoinPayout !== undefined) {
      const requested = options?.feeRateSatPerVb;
      if (
        requested !== undefined &&
        (!Number.isFinite(requested) || requested <= 0)
      )
        return {
          success: false,
          message:
            "Failed to build claim transaction: Fee rate must be a positive number of sat/vB",
        };
      // A claim below the node's relay minimum never propagates but still
      // reveals the preimage to whoever sees it, so the relay minimum is a
      // floor for the rate the fee is raised to.
      const relayFloor =
        options?.minimumRelayFeeRateSatPerVb ??
        (network === "regtest"
          ? 0
          : await this.#minimumRelayFeeRate(esploraUrls, network));
      if (
        relayFloor === undefined ||
        !Number.isFinite(relayFloor) ||
        relayFloor < 0
      )
        return {
          success: false,
          message:
            "Could not verify Bitcoin relay policy. Retry when the explorer is available or supply minimumRelayFeeRateSatPerVb.",
        };
      feeRateSatPerVb = Math.max(feeRateSatPerVb, relayFloor);
      if (requested === undefined)
        minimumFeeRateSatPerVb = Math.max(relayFloor, Number.MIN_VALUE);
      try {
        assertPaymentClaimWindow(
          network,
          btcRefundLocktime,
          !!storedSwap.bitcoinClaimBroadcast,
        );
      } catch (error) {
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    }

    try {
      const result = buildOnchainClaimTransaction({
        bitcoinPayout,
        fundingTxId: htlcOutput.txid,
        fundingVout: htlcOutput.vout,
        htlcAmount: htlcOutput.amount,
        hashLock: btcHashLock,
        userClaimPubKey: userClaimPk,
        serverRefundPubKey: serverRefundPk,
        userSecretKey: storedSwap.secretKey,
        preimage: storedSwap.preimage,
        refundLocktime: btcRefundLocktime,
        // Unused when a payout is stored; checked above otherwise.
        destinationAddress: destinationAddress ?? "",
        feeRateSatPerVb,
        minimumFeeRateSatPerVb,
        network,
        btcHtlcScriptVersion,
      });

      // Broadcast, retrying transient failures (e.g. the broadcast node has
      // not seen the funding tx yet).
      try {
        if (bitcoinPayout !== undefined && this.#swapStorage) {
          const latest = await this.#swapStorage.get(storedSwap.swapId);
          await this.#swapStorage.store({
            ...(latest ?? storedSwap),
            // Once submitted, even a timeout can mean the preimage is public.
            bitcoinClaimBroadcast: result.txId,
          });
        }
        await this.#broadcastBtcTx(
          esploraUrls,
          network,
          result.txHex,
          options?.broadcastRetries ?? 5,
        );
        return {
          success: true,
          message: "BTC claim transaction broadcast successfully!",
          txHash: result.txId,
          // chain: "bitcoin" — not in ClaimChain type
        };
      } catch (broadcastError) {
        const msg =
          broadcastError instanceof Error
            ? broadcastError.message
            : String(broadcastError);
        return {
          success: false,
          message: `Claim transaction built but broadcast failed: ${msg}. TxHex: ${result.txHex}`,
          txHash: result.txId,
          // chain: "bitcoin" — not in ClaimChain type
        };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message: `Failed to build claim transaction: ${msg}`,
      };
    }
  }

  /**
   * Builds an on-chain Bitcoin refund transaction.
   * @internal
   */
  async #buildOnchainRefund(
    id: string,
    swap: GetSwapResponse,
    options?: OnchainRefundOptions,
  ): Promise<RefundResult> {
    // Validate options
    if (!options?.destinationAddress) {
      return {
        success: false,
        message:
          "Destination address is required for on-chain refunds. " +
          'Provide it via the options parameter: { destinationAddress: "bc1q..." }',
      };
    }

    // Check swap storage is configured
    if (!this.#swapStorage) {
      return {
        success: false,
        message:
          "Swap storage is not configured. Cannot retrieve the secret key needed for refund.",
      };
    }

    // Get stored swap data (contains secret key)
    const storedSwap = await this.#swapStorage.get(id);
    if (!storedSwap) {
      return {
        success: false,
        message: `Swap ${id} not found in local storage. The secret key is required to sign the refund transaction.`,
      };
    }

    // Ensure we have an on-chain funded swap
    if (
      swap.direction !== "bitcoin_to_evm" &&
      swap.direction !== "btc_to_arkade" &&
      swap.direction !== "bitcoin_to_lightning"
    ) {
      return {
        success: false,
        message: `Expected bitcoin_to_evm, btc_to_arkade or bitcoin_to_lightning swap, got ${swap.direction}`,
      };
    }

    // btc_to_arkade names the on-chain HTLC fields differently from the
    // other directions; onchainHtlcTerms reads either.
    const {
      htlcAddress: btcHtlcAddress,
      refundLocktime: btcRefundLocktime,
      hashLock,
      serverPubKey: serverPubKeyFull,
      network: networkStr,
    } = onchainHtlcTerms(swap);

    // Check the refund locktime against the chain's median time past, which is
    // what CLTV is evaluated against — not the local clock. A clock running fast
    // would pass this check and then have the node reject the transaction as
    // non-final; one running slow would withhold a refund the chain already
    // accepts. Neither is the caller's to diagnose.
    const { mtp } = await this.getMtp();
    if (mtp < btcRefundLocktime) {
      const remainingSeconds = btcRefundLocktime - mtp;
      const remainingMinutes = Math.ceil(remainingSeconds / 60);
      return {
        success: false,
        message:
          `Refund is not yet available. The locktime expires in ${remainingMinutes} minutes ` +
          `of chain time (at ${new Date(btcRefundLocktime * 1000).toISOString()}); ` +
          `the chain's median time is currently ${new Date(mtp * 1000).toISOString()}.`,
      };
    }

    // Map network string to BitcoinNetwork type
    const networkMap: Record<string, BitcoinNetwork> = {
      bitcoin: "mainnet",
      mainnet: "mainnet",
      testnet: "testnet",
      signet: "signet",
      regtest: "regtest",
    };
    const network = networkMap[networkStr];
    if (!network) {
      return {
        success: false,
        message: `Unknown Bitcoin network: ${networkStr}`,
      };
    }

    // Get user's x-only public key (32 bytes) from stored swap
    // The stored publicKey is the full compressed pubkey (33 bytes)
    // We need to extract the x-only portion (drop the first byte prefix)
    const fullPubKey = storedSwap.publicKey;
    const userPubKey =
      fullPubKey.length === 66 ? fullPubKey.slice(2) : fullPubKey;

    // Strip compressed key prefix if present (33-byte → 32-byte x-only)
    const serverXOnlyPubKey =
      serverPubKeyFull.length === 66
        ? serverPubKeyFull.slice(2)
        : serverPubKeyFull;

    const btcHtlcScriptVersion = (swap as { btc_htlc_script_version?: number })
      .btc_htlc_script_version;

    // Verify that our computed HTLC address matches the server's address
    const addressMatches = verifyHtlcAddress(
      btcHtlcAddress,
      hashLock,
      serverXOnlyPubKey,
      userPubKey,
      btcRefundLocktime,
      network,
      btcHtlcScriptVersion,
    );

    if (!addressMatches) {
      return {
        success: false,
        message:
          `HTLC address mismatch. The computed address does not match the server's address (${btcHtlcAddress}). ` +
          `This could indicate different script construction. ` +
          `Parameters: \nhashLock='${hashLock}', \nserverPk='${serverPubKeyFull}', ` +
          `\nuserPk='${userPubKey}', \nlocktime='${btcRefundLocktime}',` +
          `\nnetwork='${network}'`,
      };
    }

    // Get the HTLC output info - prefer API data over Esplora lookup
    const esploraUrls =
      this.#config.esploraUrl ?? DEFAULT_ESPLORA_URLS[network];
    if (!esploraUrls || esploraUrls.length === 0) {
      return {
        success: false,
        message: `No Esplora URL configured for network ${network}. Cannot look up funding transaction.`,
      };
    }

    // Try to use funding info from the API response (faster, works before confirmation)
    const btcFundTxid = (swap as { btc_fund_txid?: string }).btc_fund_txid;
    const btcFundVout = (swap as { btc_fund_vout?: number }).btc_fund_vout;

    const htlcOutput = await this.#findOnchainHtlcOutput(
      esploraUrls,
      network,
      btcHtlcAddress,
      btcFundTxid,
      btcFundVout,
    );

    if (!htlcOutput) {
      return {
        success: false,
        message:
          `Could not find UTXO at HTLC address ${btcHtlcAddress}. ` +
          `The address may not have been funded yet.`,
      };
    }

    try {
      // Build the refund transaction
      const result = buildOnchainRefundTransaction({
        fundingTxId: htlcOutput.txid,
        fundingVout: htlcOutput.vout,
        htlcAmount: htlcOutput.amount,
        hashLock,
        serverPubKey: serverXOnlyPubKey,
        userPubKey,
        userSecretKey: storedSwap.secretKey,
        refundLocktime: btcRefundLocktime,
        destinationAddress: options.destinationAddress,
        feeRateSatPerVb: options.feeRateSatPerVb ?? 2,
        network,
        btcHtlcScriptVersion,
      });

      // If dry run, just return the transaction without broadcasting
      if (options.dryRun) {
        return {
          success: true,
          message:
            "Refund transaction built successfully (dry run - not broadcast).",
          txHex: result.txHex,
          txId: result.txId,
          refundAmount: result.refundAmount,
          fee: result.fee,
          broadcast: false,
          htlcAddress: result.htlcAddress,
          serverHtlcAddress: btcHtlcAddress,
        };
      }

      // Broadcast the transaction
      const broadcastEsploraUrls =
        this.#config.esploraUrl ?? DEFAULT_ESPLORA_URLS[network];
      if (!broadcastEsploraUrls || broadcastEsploraUrls.length === 0) {
        return {
          success: true,
          message:
            "Refund transaction built successfully. No Esplora URL configured for broadcast. " +
            "Broadcast the txHex manually to the Bitcoin network.",
          txHex: result.txHex,
          txId: result.txId,
          refundAmount: result.refundAmount,
          fee: result.fee,
          broadcast: false,
          htlcAddress: result.htlcAddress,
          serverHtlcAddress: btcHtlcAddress,
        };
      }

      try {
        await this.#broadcastBtcTx(
          broadcastEsploraUrls,
          network,
          result.txHex,
          0,
        );
        return {
          success: true,
          message: "Refund transaction broadcast successfully!",
          txHex: result.txHex,
          txId: result.txId,
          refundAmount: result.refundAmount,
          fee: result.fee,
          broadcast: true,
          htlcAddress: result.htlcAddress,
          serverHtlcAddress: btcHtlcAddress,
        };
      } catch (broadcastError) {
        const broadcastMessage =
          broadcastError instanceof Error
            ? broadcastError.message
            : String(broadcastError);
        return {
          success: true,
          message:
            `Transaction built but broadcast failed: ${broadcastMessage}. ` +
            "You can broadcast the txHex manually.",
          txHex: result.txHex,
          txId: result.txId,
          refundAmount: result.refundAmount,
          fee: result.fee,
          broadcast: false,
          htlcAddress: result.htlcAddress,
          serverHtlcAddress: btcHtlcAddress,
        };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message: `Failed to build refund transaction: ${message}`,
      };
    }
  }

  /**
   * Builds and executes an Arkade (off-chain) VHTLC refund.
   *
   * Automatically selects the best refund method based on VTXO status:
   * - **spendable** VTXOs → offchain spend (submitTx/finalizeTx)
   * - **recoverable** or **mixed** VTXOs → delegated settlement via backend
   *
   * @internal
   */
  async #buildArkadeRefund(
    id: string,
    swap: GetSwapResponse,
    options?: ArkadeRefundOptions,
  ): Promise<RefundResult> {
    // Validate options
    if (!options?.destinationAddress) {
      return {
        success: false,
        message:
          "Destination address is required for Arkade refunds. " +
          'Provide it via the options parameter: { destinationAddress: "ark1..." }',
      };
    }

    // Check swap storage is configured
    if (!this.#swapStorage) {
      return {
        success: false,
        message:
          "Swap storage is not configured. Cannot retrieve the secret key needed for refund.",
      };
    }

    // Get stored swap data (contains secret key)
    const storedSwap = await this.#swapStorage.get(id);
    if (!storedSwap) {
      return {
        success: false,
        message: `Swap ${id} not found in local storage. The secret key is required to sign the refund transaction.`,
      };
    }

    // Ensure we have an arkade_to_evm swap
    if (
      swap.direction !== "arkade_to_evm" &&
      swap.direction !== "arkade_to_lightning"
    ) {
      return {
        success: false,
        message: `Expected an Arkade-funded swap, got ${swap.direction}`,
      };
    }

    // Both directions share the client-funded VHTLC shape; only the
    // address field name differs.
    const s =
      swap.direction === "arkade_to_evm"
        ? {
            ...(swap as ArkadeToEvmSwapResponse & {
              direction: "arkade_to_evm";
            }),
            vhtlc_address: (swap as ArkadeToEvmSwapResponse).btc_vhtlc_address,
          }
        : {
            ...(swap as ArkadeToLightningSwapResponse & {
              direction: "arkade_to_lightning";
            }),
            vhtlc_address: (swap as ArkadeToLightningSwapResponse)
              .arkade_vhtlc_address,
          };

    const fullPubKey = storedSwap.publicKey;
    const userPubKey =
      fullPubKey.length === 66 ? fullPubKey.slice(2) : fullPubKey;

    const hashLock = s.hash_lock.startsWith("0x")
      ? s.hash_lock.slice(2)
      : s.hash_lock;

    // Query VTXO status to determine refund method
    const amounts = await this.amountsForSwap(id);
    const vtxoStatus = amounts.vtxoStatus;

    if (vtxoStatus === "not_funded" || vtxoStatus === "spent") {
      return {
        success: false,
        message:
          vtxoStatus === "not_funded"
            ? "No VTXOs found at the VHTLC address."
            : "All VTXOs have already been spent.",
      };
    }

    const refundParams = {
      userSecretKey: storedSwap.secretKey,
      userPubKey,
      lendaswapPubKey: s.receiver_pk,
      arkadeServerPubKey: s.arkade_server_pk,
      hashLock,
      vhtlcAddress: s.vhtlc_address,
      refundLocktime: s.vhtlc_refund_locktime,
      unilateralClaimDelay: s.unilateral_claim_delay,
      unilateralRefundDelay: s.unilateral_refund_delay,
      unilateralRefundWithoutReceiverDelay:
        s.unilateral_refund_without_receiver_delay,
      destinationAddress: options.destinationAddress,
      network: s.network,
      arkadeHtlcScriptVersion: s.arkade_htlc_script_version,
    };

    // Try collaborative refund first (instant, no locktime wait).
    // Falls back to non-collab refund if the server rejects (e.g. unsafe state).
    const collabParams = {
      ...refundParams,
      swapId: id,
      apiClient: this.#apiClient,
      arkadeServerUrl: options.arkadeServerUrl ?? this.#config.arkadeServerUrl,
      logger: this.#config.logger,
      logLevel: this.#config.logLevel,
    };

    try {
      if (vtxoStatus === "spendable") {
        const result = await collabRefundArkadeToEvmOffchain(collabParams);
        return {
          success: true,
          message:
            "Arkade refund executed successfully via collaborative offchain spend!",
          txId: result.txId,
          refundAmount: result.refundAmount,
          broadcast: true,
        };
      }
      // recoverable or mixed → collab delegate
      const result = await collabRefundArkadeToEvmDelegate(collabParams);
      return {
        success: true,
        message:
          "Arkade refund executed successfully via collaborative delegated settlement!",
        txId: result.commitmentTxid,
        broadcast: true,
      };
    } catch (collabError) {
      const collabMsg =
        collabError instanceof Error
          ? collabError.message
          : String(collabError);
      this.#logger.warn({
        event: "arkade.refund.collab_failed",
        message:
          "Collaborative refund failed, falling back to non-collaborative refund",
        swapId: id,
        data: { reason: collabMsg },
        error: collabError,
      });
    }

    // Fallback: non-collaborative refund (requires locktime to have expired)
    const now = Math.floor(Date.now() / 1000);
    if (now < s.vhtlc_refund_locktime) {
      const remainingSeconds = s.vhtlc_refund_locktime - now;
      const remainingMinutes = Math.ceil(remainingSeconds / 60);
      return {
        success: false,
        message:
          `Collaborative refund was rejected by the server and non-collaborative refund ` +
          `is not yet available. The VHTLC locktime expires in ${remainingMinutes} minutes ` +
          `(at ${new Date(s.vhtlc_refund_locktime * 1000).toISOString()}).`,
      };
    }

    if (vtxoStatus === "spendable") {
      return this.#refundArkadeOffchain(refundParams, options);
    }

    // recoverable or mixed → delegate
    return this.#refundArkadeDelegate(refundParams, options);
  }

  /**
   * Refunds via the offchain submitTx/finalizeTx path (spendable VTXOs only).
   * @internal
   */
  async #refundArkadeOffchain(
    params: {
      userSecretKey: string;
      userPubKey: string;
      lendaswapPubKey: string;
      arkadeServerPubKey: string;
      hashLock: string;
      vhtlcAddress: string;
      refundLocktime: number;
      unilateralClaimDelay: number;
      unilateralRefundDelay: number;
      unilateralRefundWithoutReceiverDelay: number;
      destinationAddress: string;
      network: string;
      arkadeHtlcScriptVersion?: number;
    },
    options: ArkadeRefundOptions,
  ): Promise<RefundResult> {
    try {
      const result = await buildArkadeRefund({
        ...params,
        arkadeServerUrl:
          options.arkadeServerUrl ?? this.#config.arkadeServerUrl,
        logger: this.#config.logger,
        logLevel: this.#config.logLevel,
      });

      return {
        success: true,
        message: "Arkade refund executed successfully via offchain spend!",
        txId: result.txId,
        refundAmount: result.refundAmount,
        broadcast: true,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message: `Failed to execute offchain Arkade refund: ${message}`,
      };
    }
  }

  /**
   * Refunds via the delegated settlement path (works for all VTXO states).
   * @internal
   */
  async #refundArkadeDelegate(
    params: {
      userSecretKey: string;
      userPubKey: string;
      lendaswapPubKey: string;
      arkadeServerPubKey: string;
      hashLock: string;
      vhtlcAddress: string;
      refundLocktime: number;
      unilateralClaimDelay: number;
      unilateralRefundDelay: number;
      unilateralRefundWithoutReceiverDelay: number;
      destinationAddress: string;
      network: string;
      arkadeHtlcScriptVersion?: number;
    },
    options: ArkadeRefundOptions,
  ): Promise<RefundResult> {
    try {
      const result = await delegateRefund({
        ...params,
        lendaswapApiUrl: this.#config.baseUrl,
        arkadeServerUrl:
          options.arkadeServerUrl ?? this.#config.arkadeServerUrl,
        logger: this.#config.logger,
        logLevel: this.#config.logLevel,
      });

      return {
        success: true,
        message:
          "Arkade refund executed successfully via delegated settlement!",
        txId: result.commitmentTxid,
        broadcast: true,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message: `Failed to execute delegated Arkade refund: ${message}`,
      };
    }
  }

  /**
   * Builds unilateral refund data for an EVM-sourced swap (EVM → Arkade,
   * Bitcoin or Lightning).
   *
   * Every EVM-source funding is created by the HTLCCoordinator, which locks
   * with itself as the HTLC sender and records the depositor. The HTLC's
   * refund key binds that sender, so the wallet must call the coordinator's
   * `refundTo` (which pays the recorded depositor) — a direct `HTLCErc20.refund`
   * from the wallet computes a different key and reverts. That holds for a
   * BTC-pegged source (tBTC, WBTC) just as for a DEX-swapped one: the
   * coordinator is the sender either way. The server's calldata endpoint
   * targets the actual locked amount, which covers the gasless relay fee.
   *
   * @internal
   */
  async #buildCoordinatorRefund(
    id: string,
    leg: ReturnType<typeof evmSourceLeg>,
    check: {
      signer?: EvmSigner;
      /** Who the refund may pay: this client's addresses and the depositor. */
      expectedDepositors: readonly string[];
    },
  ): Promise<RefundResult> {
    const response = await this.#apiClient.GET(
      "/swap/{id}/refund-and-swap-calldata",
      {
        params: {
          path: { id },
        },
      },
    );

    if (response.error) {
      return {
        success: false,
        message: `Failed to fetch refund calldata: ${response.error.error || "Unknown error"}`,
      };
    }

    let refund: {
      to: string;
      data: string;
      timelock: number;
      recipient?: string;
    };
    try {
      refund = await this.#bindServerRefund(
        {
          to: response.data.coordinator_address,
          data: response.data.calldata,
        },
        leg,
        check,
      );
    } catch (error) {
      return {
        success: false,
        message: `Refused the server's refund calldata: ${errorMessage(error)}`,
      };
    }
    const timelock = refund.timelock;
    const timelockExpired = Math.floor(Date.now() / 1000) >= timelock;
    return {
      success: true,
      message: timelockExpired
        ? "EVM refund calldata ready. Submit this transaction with your EVM wallet."
        : `Timelock has not expired yet. Refund will be available at ${new Date(timelock * 1000).toISOString()}.`,
      evmRefundData: {
        to: refund.to,
        data: refund.data,
        timelockExpired,
        timelockExpiry: timelock,
        recipient: refund.recipient,
      },
    };
  }

  /**
   * The server's refund call, checked and re-encoded by this client. It must
   * be one of the refund calls the server builds (`refundFor` on the HTLC,
   * `refund` on a native HTLC, `refundTo` on the coordinator), on this swap's
   * HTLC or recorded coordinator, for a lock the server claims, and it must
   * pay one of `expectedDepositors`. With a signer the chain is asked too:
   * the lock must be active, and a coordinator must hold its deposit for one
   * of them. The bytes sent are this client's encoding of the checked terms,
   * never the server's.
   */
  async #bindServerRefund(
    server: { to: string; data: string },
    leg: ReturnType<typeof evmSourceLeg>,
    check: { signer?: EvmSigner; expectedDepositors: readonly string[] },
  ): Promise<{
    to: string;
    data: string;
    timelock: number;
    recipient?: string;
  }> {
    const call = decodeRefundCall(server.data);
    const to = server.to.toLowerCase();
    const htlc = leg.htlcAddress.toLowerCase();
    const coordinator = leg.coordinatorAddress?.toLowerCase();
    const signer = check.signer;
    let lockSender: string | undefined;
    let recipient: string | undefined;
    switch (call.kind) {
      case "refundFor":
      case "nativeRefundFor":
        if (to !== htlc) {
          throw new Error(
            `The server's refund targets ${server.to}, not this swap's HTLC ${leg.htlcAddress}`,
          );
        }
        lockSender = call.sender;
        recipient = call.sender;
        break;
      case "nativeRefund":
        // refund pays msg.sender's own lock back to msg.sender.
        if (to !== htlc) {
          throw new Error(
            `The server's refund targets ${server.to}, not this swap's HTLC ${leg.htlcAddress}`,
          );
        }
        lockSender = signer?.address.toLowerCase();
        recipient = lockSender;
        break;
      case "refundTo":
      case "nativeRefundTo":
        // refundTo pays whoever the coordinator recorded as depositor. A
        // coordinator this client recorded pins the target; without one the
        // server's is taken, since refundTo moves nothing on any other
        // contract, and with a signer its deposit is checked below.
        if (coordinator !== undefined && to !== coordinator) {
          throw new Error(
            `The server's refund targets ${server.to}, not this swap's coordinator ${leg.coordinatorAddress}`,
          );
        }
        if (to === htlc) {
          throw new Error(
            `The server's refundTo targets the HTLC ${leg.htlcAddress} itself`,
          );
        }
        lockSender = to;
        break;
    }
    if (call.claimAddress !== leg.claimAddress.toLowerCase()) {
      throw new Error(
        `The server's refund is for a lock claimed by ${call.claimAddress}, not by this swap's server ${leg.claimAddress}`,
      );
    }
    if (
      recipient !== undefined &&
      !check.expectedDepositors.includes(recipient)
    ) {
      throw new Error(
        `The server's refund would pay ${recipient}, which is none of this client's addresses (${check.expectedDepositors.join(", ")})`,
      );
    }
    // The chain backs these checks up where it answers; a node that cannot
    // read the contract leaves the call as checked above, which already
    // pays only the lock's own sender or depositor.
    const read = async (
      tx: { to: string; data: string },
      what: string,
    ): Promise<bigint | undefined> => {
      try {
        return decodeCallWord(await (signer as EvmSigner).call(tx), what);
      } catch {
        return undefined;
      }
    };
    if (signer && lockSender !== undefined) {
      const terms = {
        preimageHash: call.preimageHash,
        amount: call.amount,
        token: call.token,
        refundAddress: lockSender,
        claimAddress: call.claimAddress,
        timelock: call.timelock,
      };
      const active = await read(
        encodeHtlcErc20IsActiveCallData(leg.htlcAddress, terms),
        "isActive",
      );
      if (active === 0n) {
        throw new Error(
          `The server's refund names a lock (hash lock ${call.preimageHash}) that is not active on ${leg.htlcAddress}`,
        );
      }
      if (call.kind === "refundTo" || call.kind === "nativeRefundTo") {
        const deposit = await read(
          encodeDepositsCallData(to, htlcSwapKey(terms)),
          "deposits",
        );
        if (deposit !== undefined) {
          const depositor = `0x${deposit.toString(16).padStart(40, "0")}`;
          if (deposit === 0n || !check.expectedDepositors.includes(depositor)) {
            throw new Error(
              `${server.to} would refund the lock to ${depositor}, which is none of this client's addresses (${check.expectedDepositors.join(", ")})`,
            );
          }
          recipient = depositor;
        }
      }
    }
    return {
      ...encodeRefundCall(server.to, call),
      timelock: call.timelock,
      recipient,
    };
  }

  /**
   * The hash lock an EVM-sourced swap's lock must use, as this client fixed
   * it: its own preimage hash for EVM → Bitcoin / Arkade, the payment hash
   * it recorded at creation for EVM → Lightning. A lock under any other
   * hash may be one whose preimage the server already knows, which it could
   * claim without paying. Throws when the swap has no such record here
   * (recovered onto this device, or created by an older SDK).
   */
  #clientHashLock(
    swapId: string,
    stored: StoredSwap | null | undefined,
  ): string {
    if (!stored) {
      throw new Error(
        `Swap ${swapId} is not in local storage, so the hash its lock must use is unknown; refusing to fund or move it`,
      );
    }
    const direction = stored.response.direction;
    if (direction === "evm_to_lightning") {
      if (!stored.lightningPaymentHash) {
        throw new Error(
          `Swap ${swapId} has no payment hash recorded by this client at creation (it was recovered, or created by an older SDK), so the server's hash lock cannot be checked; refusing to fund or move it. Refund it instead.`,
        );
      }
      return `0x${normalizeBytes32(stored.lightningPaymentHash.hash)}`;
    }
    if (direction === "evm_to_bitcoin" || direction === "evm_to_arkade") {
      return `0x${normalizeBytes32(stored.preimageHash)}`;
    }
    throw new Error(`Swap ${swapId} is ${direction}, not EVM-sourced`);
  }

  /**
   * What a funding of an EVM-sourced swap must match: the hash lock this
   * client fixed at creation (its own preimage hash, or the Lightning
   * invoice's payment hash) and the funding terms it recorded from the
   * creation response (coordinator, HTLC, claimer, timelock, tokens,
   * input). Pass it as `expected` when building CCTP-inbound calldata
   * yourself (`buildCctpInboundBatch`). Throws for a swap without them here.
   */
  async getEvmFundingExpectation(
    swapId: string,
    pins?: FundingPins,
  ): Promise<ExpectedFunding> {
    return {
      ...this.#fundingExpectation(swapId, await this.getStoredSwap(swapId)),
      pins,
    };
  }

  #fundingExpectation(
    swapId: string,
    stored: StoredSwap | null | undefined,
  ): ExpectedFunding {
    const hashLock = this.#clientHashLock(swapId, stored);
    const terms = stored?.evmFundingTerms;
    if (!terms) {
      throw new Error(
        `Swap ${swapId} has no funding terms recorded by this client at creation (it was recovered, or created by an older SDK), so the server's funding payload cannot be checked; refusing to fund it. Refund it instead.`,
      );
    }
    if (
      stored.evmCoordinatorAddress &&
      stored.evmCoordinatorAddress.toLowerCase() !==
        terms.coordinator.toLowerCase() &&
      !isDirectNativeLock(terms)
    ) {
      throw new Error(
        `Swap ${swapId} was funded through coordinator ${stored.evmCoordinatorAddress}, not the ${terms.coordinator} it was created with`,
      );
    }
    return { hashLock, terms };
  }

  /**
   * A server funding payload checked against the swap's recorded terms and
   * hash lock (see {@link checkFundingPayload}), on the swap's chain.
   */
  async #checkedFunding(
    swapId: string,
    payload: FundingPayload,
    chainId: number,
    pins?: FundingPins,
  ): Promise<CheckedFunding> {
    const { hashLock, terms } = this.#fundingExpectation(
      swapId,
      await this.getStoredSwap(swapId),
    );
    if (chainId !== terms.chainId) {
      throw new Error(
        `Swap ${swapId} locks on chain ${terms.chainId}, not ${chainId}`,
      );
    }
    return checkFundingPayload(terms, hashLock, payload, pins);
  }

  /** Throws unless `hash` is the one {@link #clientHashLock} fixed. */
  async #ensureClientHashLock(
    swapId: string,
    hash: string,
    what: string,
  ): Promise<void> {
    const expected = this.#clientHashLock(
      swapId,
      await this.getStoredSwap(swapId),
    );
    if (`0x${normalizeBytes32(hash)}` !== expected) {
      throw new Error(
        `The server's ${what} locks under hash ${hash}, not this swap's ${expected}; refusing to sign or send it`,
      );
    }
  }

  /**
   * What this client learned when it funded the swap, kept beside the stored
   * `response` because every server refresh replaces that copy.
   */
  async #recordEvmFunding(
    swapId: string,
    funding: { txid: string; coordinatorAddress?: string },
  ): Promise<void> {
    if (!this.#swapStorage) return;
    try {
      const stored = await this.#swapStorage.get(swapId);
      if (!stored) return;
      await this.#swapStorage.store({
        ...stored,
        evmFundTxid: funding.txid,
        evmCoordinatorAddress:
          funding.coordinatorAddress ?? stored.evmCoordinatorAddress,
        updatedAt: Date.now(),
      });
    } catch (error) {
      // The funding is on-chain either way. A bookkeeping failure must not
      // make it look as if it were not, or a caller could fund the swap twice.
      this.#logger.warn({
        event: "client.fundSwap.recordFailed",
        message: "could not record the funding tx on the stored swap",
        swapId,
        error,
      });
    }
  }

  /**
   * Drops the recorded funding tx `txid`, which provably did not fund the
   * swap. Best effort: a record left behind only makes a retry check it.
   */
  async #forgetEvmFunding(swapId: string, txid: string): Promise<void> {
    if (!this.#swapStorage) return;
    try {
      const stored = await this.#swapStorage.get(swapId);
      if (stored?.evmFundTxid?.toLowerCase() !== txid.toLowerCase()) return;
      await this.#swapStorage.store({
        ...stored,
        evmFundTxid: undefined,
        updatedAt: Date.now(),
      });
    } catch (error) {
      this.#logger.warn({
        event: "client.fundSwap.forgetFailed",
        message: "could not drop the failed funding tx from the stored swap",
        swapId,
        error,
      });
    }
  }

  /**
   * The Kernel owner for a swap's sponsored UserOps on Arbitrum (the
   * CCTP-inbound settlement, a sponsored refund, a continuation). The owner's
   * address is the account the funds sit in and must be the swap's depositor,
   * which the paymaster checks before sponsoring. A swap created gasless has the
   * SDK's own key as depositor; that key can sign the EIP-7702 authorization a
   * browser wallet usually cannot. Otherwise the wallet itself is the owner.
   * `hint` is appended to the error when neither is.
   */
  async #depositorOwnerSigner(
    swapResponse: GetSwapResponse,
    walletSigner?: EvmSigner,
    hint?: string,
  ): Promise<EvmSigner> {
    const stored = await this.getStoredSwap(swapResponse.id);
    const depositor = (
      stored?.evmFundingTerms?.depositor ??
      (swapResponse as { client_evm_address?: string }).client_evm_address
    )?.toLowerCase();
    if (walletSigner && depositor === walletSigner.address.toLowerCase())
      return walletSigner;
    if (depositor === this.getEvmAddress().toLowerCase())
      return keyToKernelOwnerSigner(
        this.#signer.deriveEvmKey().secretKey,
        42161,
      );
    try {
      const { privateKey, address } = await this.getSwapDepositorKey(
        swapResponse.id,
      );
      if (address.toLowerCase() === depositor)
        return keyToKernelOwnerSigner(
          hexToBytes(privateKey.replace(/^0x/, "")),
          42161,
        );
    } catch {
      // No matching local key; require the depositor wallet.
    }
    throw new Error(
      `Swap ${swapResponse.id} was created for a depositor which is neither this client's key nor the given wallet; use refundEvmWithSigner.${hint ? ` ${hint}` : ""}`,
    );
  }

  /**
   * Record the source-chain CCTP burn of a CCTP-inbound swap. From the moment
   * it is broadcast the USDC has left the source chain, and this hash is what
   * resuming the settlement or recovering the USDC needs, so it is kept beside
   * the stored `response` (every server refresh replaces that copy).
   * `undefined` clears it: the burn reverted or the wallet cancelled it, so
   * nothing left the source chain and the next attempt must burn again.
   * A Solana burn also records the last block height it can land at.
   */
  async #recordCctpBurn(
    swapId: string,
    burnTxHash: string | undefined,
    lastValidBlockHeight?: number,
  ): Promise<void> {
    if (!this.#swapStorage) return;
    try {
      const stored = await this.#swapStorage.get(swapId);
      if (!stored) return;
      await this.#swapStorage.store({
        ...stored,
        cctpBurnTxid: burnTxHash,
        cctpBurnLastValidBlockHeight: lastValidBlockHeight,
        updatedAt: Date.now(),
      });
    } catch (error) {
      // The burn is on-chain either way; a bookkeeping failure must not abort
      // the settlement that follows it.
      this.#logger.warn({
        event: "client.fundSwap.recordCctpBurnFailed",
        message: "could not record the CCTP burn tx on the stored swap",
        swapId,
        data: { burnTxHash },
        error,
      });
    }
  }

  /**
   * Refund calldata for an EVM-sourced swap. With a signer it is built from
   * the funding tx's `SwapCreated` log, since the DEX swap inside that tx
   * decides the locked amount; the log's sender picks `refundTo` on the
   * coordinator or a direct `HTLCErc20.refund`. The server is asked for
   * another txid only when no recorded one yields a receipt, and for the
   * calldata once the chain path has failed.
   */
  async #buildEvmSourceRefund(
    id: string,
    stored: StoredSwap,
    signer?: EvmSigner,
  ): Promise<RefundResult> {
    const leg = evmSourceLeg(stored);
    const ready = (
      refund: { to: string; data: string; recipient: string },
      timelock: number,
      payoutNote: string,
    ): RefundResult => {
      // Wall-clock, like the server path: EvmSigner has no block-time read,
      // and refundEvmWithSigner simulates before sending, so chain time is
      // enforced where a transaction is at stake.
      const timelockExpired = Math.floor(Date.now() / 1000) >= timelock;
      const status = timelockExpired
        ? "EVM refund calldata ready. Submit this transaction with your EVM wallet."
        : `Timelock has not expired yet. Refund will be available at ${new Date(timelock * 1000).toISOString()}.`;
      return {
        success: true,
        message: status + payoutNote,
        evmRefundData: {
          to: refund.to,
          data: refund.data,
          recipient: refund.recipient,
          timelockExpired,
          timelockExpiry: timelock,
        },
      };
    };

    const chainFailures: string[] = [];
    // Who a refund may pay: the wallet, the SDK's gasless keys, or the
    // depositor the server recorded, which is all a device without the
    // funding mnemonic knows.
    const sdkAddresses = uniqueAddresses([
      this.getEvmAddress(),
      stored.secretKey ? deriveEvmAddress(stored.secretKey) : undefined,
      stored.evmDepositorSecretKey
        ? deriveEvmAddress(stored.evmDepositorSecretKey)
        : undefined,
      ...this.#rustSwapEvmKeys(stored.keyIndex).map(deriveEvmAddress),
    ]);
    const expectedDepositors = uniqueAddresses([
      signer?.address,
      ...sdkAddresses,
      (stored.response as { client_evm_address?: string | null })
        .client_evm_address,
    ]);
    if (signer) {
      if (signer.chainId !== leg.chainId) {
        throw new Error(
          `Signer is on chain ${signer.chainId} but swap ${id} was funded on chain ${leg.chainId}`,
        );
      }
      // From v7 the HTLC's refundFor pays the depositor; before, the
      // coordinator's refundTo did.
      const payer = leg.depositorIsSender ? "The HTLC" : "The coordinator";
      const payoutNote = (recipient: string): string => {
        if (recipient === signer.address.toLowerCase()) return "";
        return sdkAddresses.includes(recipient)
          ? ` ${payer} pays the refund to ${recipient}, this SDK's gasless key; run recoverGaslessFunds afterwards to move the tokens.`
          : ` ${payer} pays the refund to the depositor ${recipient}, not to the submitting wallet.`;
      };
      const tried: string[] = [];
      // Only a receipt that could not be read leaves room for another txid.
      let receiptUnavailable = true;
      const fromFundingTx = async (
        fundTxid: string,
      ): Promise<RefundResult | undefined> => {
        tried.push(fundTxid.toLowerCase());
        try {
          const refund = await this.#refundFromFundingTx(signer, {
            ...leg,
            fundTxid,
            expectedDepositors,
          });
          // A coordinator the chain just proved is worth keeping: with it on
          // record, only its own SwapCreated counts next time. From v7 the
          // sender is the depositor, never the coordinator.
          const coordinatorProved =
            !leg.depositorIsSender &&
            refund.sender !== signer.address.toLowerCase() &&
            stored.evmCoordinatorAddress === undefined;
          if (
            fundTxid.toLowerCase() !== stored.evmFundTxid?.toLowerCase() ||
            coordinatorProved
          ) {
            await this.#recordEvmFunding(id, {
              txid: fundTxid,
              coordinatorAddress: coordinatorProved ? refund.sender : undefined,
            });
          }
          return ready(refund, refund.timelock, payoutNote(refund.recipient));
        } catch (error) {
          if (error instanceof HtlcNotActiveError) {
            return { success: false, message: error.message };
          }
          receiptUnavailable = error instanceof FundingTxUnavailableError;
          chainFailures.push(`${fundTxid}: ${errorMessage(error)}`);
          return undefined;
        }
      };
      for (const fundTxid of leg.fundTxids) {
        const result = await fromFundingTx(fundTxid);
        if (result) return result;
        if (!receiptUnavailable) break;
      }
      if (receiptUnavailable) {
        // The wallet may have replaced the recorded tx; the server's monitor
        // saw the one that mined.
        const serverTxid = await this.#serverFundTxid(id).catch(
          () => undefined,
        );
        if (serverTxid && !tried.includes(serverTxid.toLowerCase())) {
          const result = await fromFundingTx(serverTxid);
          if (result) return result;
        }
        if (tried.length === 0) {
          chainFailures.push("no funding tx is known for this swap");
        }
      }
    }

    let server: RefundResult;
    try {
      server = await this.#buildCoordinatorRefund(id, leg, {
        signer,
        expectedDepositors,
      });
    } catch (error) {
      server = {
        success: false,
        message: `Failed to fetch refund calldata: ${errorMessage(error)}`,
      };
    }
    if (server.success || chainFailures.length === 0) return server;
    return {
      success: false,
      message: `Refund could not be built from the chain (${chainFailures.join("; ")}); ${server.message}`,
    };
  }

  /**
   * The server's copy of the funding txid. The stored copy is refreshed on
   * the way, but failing to write it must not cost the txid itself.
   */
  async #serverFundTxid(id: string): Promise<string | undefined> {
    const fresh = await this.getSwap(id);
    try {
      await this.#swapStorage?.update(id, fresh);
    } catch (error) {
      this.#logger.warn({
        event: "client.refundSwap.refreshNotStored",
        message: "could not store the refreshed swap",
        swapId: id,
        error,
      });
    }
    return (
      (fresh as { evm_fund_txid?: string | null }).evm_fund_txid ?? undefined
    );
  }

  async #refundFromFundingTx(
    signer: EvmSigner,
    leg: {
      fundTxid: string;
      htlcAddress: string;
      hashLock: string;
      claimAddress: string;
      coordinatorAddress?: string;
      /** HTLCErc20 v7 / HTLCNative v2: the depositor is the lock's sender. */
      depositorIsSender: boolean;
      expectedDepositors: readonly string[];
      /** Rehashes this client sent, oldest first; the lock continues under the last. */
      rehashes?: readonly EvmRehashRecord[];
    },
  ): Promise<{
    to: string;
    data: string;
    timelock: number;
    sender: string;
    recipient: string;
  }> {
    const self = signer.address.toLowerCase();
    const coordinator = leg.coordinatorAddress?.toLowerCase();
    // Only a lock this client funded counts. From v7 the depositor is the
    // sender, and only it (directly, or through the coordinator's
    // non-reentrant create with its Permit2 signature) can create a lock
    // under its own address. Before, the coordinator was the sender, and
    // its DEX calls cannot target the HTLC, so no decoy can name it either.
    const senders = leg.depositorIsSender
      ? uniqueAddresses([self, ...leg.expectedDepositors])
      : coordinator === undefined
        ? undefined
        : [self, coordinator];
    const { created, terms, hashLock } = await this.#lockFromFundingTx(signer, {
      ...leg,
      senders,
    });
    const active = decodeCallWord(
      await signer.call(
        encodeHtlcErc20IsActiveCallData(leg.htlcAddress, terms),
      ),
      "isActive",
    );
    if (active === 0n) {
      await this.#ensureSettled(signer, leg.htlcAddress, terms);
    }
    // A zero asset word is a native lock (`HTLCNative`), whose refund and
    // coordinator `refundTo` take no token parameter.
    const native = created.token === NATIVE_TOKEN_ADDRESS.toLowerCase();
    if (leg.depositorIsSender) {
      // The permissionless `refundFor` pays the lock's sender whoever submits
      // it, so any of this client's wallets can refund the depositor's lock,
      // rehashed or not. It is also what the server builds.
      const { to, data } = encodeRefundCall(leg.htlcAddress, {
        kind: native ? "nativeRefundFor" : "refundFor",
        preimageHash: terms.preimageHash,
        amount: terms.amount,
        token: terms.token,
        sender: created.refundAddress,
        claimAddress: terms.claimAddress,
        timelock: terms.timelock,
      });
      return {
        to,
        data,
        timelock: terms.timelock,
        sender: created.refundAddress,
        recipient: created.refundAddress,
      };
    }
    const ownHtlc = created.refundAddress === self;
    let recipient = self;
    if (!ownHtlc && leg.rehashes !== undefined) {
      throw new Error(
        `The HTLC for hash lock ${hashLock} was created by ${created.refundAddress} and rehashed; only that sender can refund it`,
      );
    }
    if (!ownHtlc) {
      // refundTo pays whoever the sender recorded as depositor, and anyone
      // may call it: this checks which HTLC was picked, not who may refund.
      const deposit = decodeCallWord(
        await signer.call(
          encodeDepositsCallData(created.refundAddress, created.key),
        ),
        "deposits",
      );
      if (deposit === 0n) {
        throw new Error(
          `${created.refundAddress} created the HTLC for hash lock ${hashLock} but holds no deposit for it, so it is not a coordinator this client can refund through`,
        );
      }
      const depositor = `0x${deposit.toString(16).padStart(40, "0")}`;
      if (!leg.expectedDepositors.includes(depositor)) {
        throw new Error(
          `${created.refundAddress} would refund the HTLC for hash lock ${hashLock} to ${depositor}, which is none of this client's addresses (${leg.expectedDepositors.join(", ")})`,
        );
      }
      recipient = depositor;
    }
    const { to, data } = ownHtlc
      ? native
        ? encodeHtlcNativeRefundCallData(leg.htlcAddress, terms)
        : encodeHtlcErc20RefundCallData(leg.htlcAddress, terms)
      : native
        ? encodeNativeRefundTo(created.refundAddress, terms)
        : encodeRefundTo(created.refundAddress, terms);
    return {
      to,
      data,
      timelock: terms.timelock,
      sender: created.refundAddress,
      recipient,
    };
  }

  /**
   * The lock the funding tx `leg.fundTxid` created, by its `SwapCreated`
   * log, and the terms it continues under after the recorded rehashes.
   */
  async #lockFromFundingTx(
    signer: EvmSigner,
    leg: {
      fundTxid: string;
      htlcAddress: string;
      hashLock: string;
      claimAddress: string;
      coordinatorAddress?: string;
      /** Who may have created the lock; anyone when omitted. */
      senders?: readonly string[];
      rehashes?: readonly EvmRehashRecord[];
    },
  ): Promise<{
    created: SwapCreatedLog;
    terms: SwapCreatedLog;
    hashLock: string;
  }> {
    // A hash the node does not know would keep waitForReceipt polling until
    // its timeout, or forever on an adapter without one; a known but
    // pending one is bounded below.
    let known: unknown;
    try {
      known = await signer.getTransaction(leg.fundTxid);
    } catch {
      known = null;
    }
    if (!known) {
      throw new FundingTxUnavailableError(
        `Funding tx ${leg.fundTxid} is unknown to the node`,
      );
    }
    let receipt: Awaited<ReturnType<EvmSigner["waitForReceipt"]>>;
    try {
      receipt = await withDeadline(
        signer.waitForReceipt(leg.fundTxid),
        FUNDING_RECEIPT_WAIT_MS,
        `not mined within ${FUNDING_RECEIPT_WAIT_MS / 1000}s`,
      );
    } catch (error) {
      throw new FundingTxUnavailableError(
        `Funding tx ${leg.fundTxid}: ${errorMessage(error)}`,
      );
    }
    if (receipt.status !== "success") {
      throw new FundingTxUnavailableError(
        `Funding tx ${leg.fundTxid} reverted`,
      );
    }
    if (!receipt.logs) {
      throw new Error(
        "Reading the lock from the chain needs the funding receipt's logs, which this signer's waitForReceipt does not return",
      );
    }
    const hashLock = `0x${normalizeBytes32(leg.hashLock)}`;
    const matches = findSwapCreated(receipt.logs, {
      htlcAddress: leg.htlcAddress,
      hashLock,
      claimAddress: leg.claimAddress,
      senders: leg.senders,
    });
    if (matches.length === 0) {
      // This tx did not fund the swap, so another one may have.
      throw new FundingTxUnavailableError(
        `Funding tx ${leg.fundTxid} carries no SwapCreated log for hash lock ${hashLock} on ${leg.htlcAddress}${
          leg.senders === undefined
            ? ""
            : ` created by ${leg.senders.join(" or ")}`
        }`,
      );
    }
    if (matches.length > 1) {
      throw new Error(
        `Funding tx ${leg.fundTxid} carries ${matches.length} SwapCreated logs for hash lock ${hashLock}; refusing to guess which HTLC to refund`,
      );
    }
    const created = matches[0];
    // After a rehash the lock lives under the new hash and timelock, with
    // the amount, token and parties of the original SwapCreated.
    const terms =
      leg.rehashes === undefined
        ? created
        : await this.#rehashedTerms(
            signer,
            leg.htlcAddress,
            created,
            leg.rehashes,
          );
    return { created, terms, hashLock };
  }

  /**
   * Throws for terms that are no longer active. Only a redeemed or
   * refunded lock is settled; a rehashed one moved to terms this client has
   * no record of (another device, or a move whose record is pending), so
   * that error is not final and the server's view of the lock is tried.
   */
  async #ensureSettled(
    signer: EvmSigner,
    htlcAddress: string,
    terms: SwapCreatedLog,
  ): Promise<never> {
    const state = await this.#swapState(signer, htlcAddress, terms.key);
    if (
      state === undefined ||
      state === HTLC_SWAP_STATE.Redeemed ||
      state === HTLC_SWAP_STATE.Refunded
    ) {
      throw new HtlcNotActiveError(
        `The HTLC for hash lock ${terms.preimageHash} on ${htlcAddress} is no longer active; it was already redeemed or refunded`,
      );
    }
    throw new Error(
      state === HTLC_SWAP_STATE.Rehashed
        ? `The HTLC for hash lock ${terms.preimageHash} on ${htlcAddress} was rehashed to terms this client has no record of`
        : `No HTLC is open under hash lock ${terms.preimageHash} and timelock ${terms.timelock} on ${htlcAddress}; this client's record of the lock is stale`,
    );
  }

  /**
   * `swaps(key)` on HTLCErc20 v7 / HTLCNative v2; undefined where the
   * contract does not answer it (older generations, which never rehash).
   */
  async #swapState(
    signer: EvmSigner,
    htlcAddress: string,
    key: string,
  ): Promise<bigint | undefined> {
    try {
      return decodeCallWord(
        await signer.call(encodeHtlcSwapsCallData(htlcAddress, key)),
        "swaps",
      );
    } catch {
      return undefined;
    }
  }

  /**
   * The terms the lock created as `created` continues under after the
   * recorded rehashes: each rehash tx's receipt must carry `SwapRehashed`
   * for the lock's key at that point, moving it to the recorded hash, and
   * the next rehash starts from the key that one produced. Anything else
   * means the record is stale, and the refund is left to the server's view.
   */
  async #rehashedTerms(
    signer: EvmSigner,
    htlcAddress: string,
    created: SwapCreatedLog,
    rehashes: readonly EvmRehashRecord[],
  ): Promise<SwapCreatedLog> {
    let terms = created;
    for (const rehash of rehashes) {
      // A move recorded without its tx is followed only through the receipt
      // its UserOp hash leads to: that the lock left its key, or that a lock
      // exists under the recorded terms, proves nothing (another attempt, or
      // anyone creating a lock under those terms, explains either).
      const txid =
        rehash.txid === "" ? await this.#pendingRehashTx(rehash) : rehash.txid;
      if (txid === undefined) continue;
      let receipt: Awaited<ReturnType<EvmSigner["waitForReceipt"]>>;
      try {
        receipt = await withDeadline(
          signer.waitForReceipt(txid),
          FUNDING_RECEIPT_WAIT_MS,
          `not mined within ${FUNDING_RECEIPT_WAIT_MS / 1000}s`,
        );
      } catch (error) {
        throw new Error(`Rehash tx ${txid}: ${errorMessage(error)}`);
      }
      // A rehash recorded on broadcast may have reverted or been replaced
      // by a cancel: mined, but the lock did not move. It is skipped; the
      // lock is still under the terms before it.
      if (receipt.status !== "success") continue;
      if (!receipt.logs) {
        throw new Error(
          `Rehash tx ${txid} has no readable logs, so the lock's current terms cannot be verified from the chain`,
        );
      }
      const moved = findSwapRehashed(receipt.logs, {
        htlcAddress,
        key: terms.key,
      });
      if (moved.length === 0) continue;
      const hashLock = `0x${normalizeBytes32(rehash.hashLock)}`;
      if (moved.length !== 1 || moved[0].newPreimageHash !== hashLock) {
        throw new Error(
          `Rehash tx ${txid} moved the HTLC for hash lock ${terms.preimageHash} elsewhere than the recorded ${hashLock}`,
        );
      }
      terms = {
        ...terms,
        preimageHash: hashLock,
        timelock: rehash.timelock,
        key: moved[0].newKey,
      };
    }
    return terms;
  }

  /**
   * Fetches the EIP-712 parameters for collaborative EVM HTLC refund.
   *
   * Returns the addresses and values needed to build the `CollabRefund`
   * EIP-712 typed data that the depositor signs.
   *
   * @param swapId - Swap ID
   * @returns CollabRefund parameters
   */
  async getCollabRefundEvmParams(
    swapId: string,
  ): Promise<CollabRefundEvmParams> {
    const response = await this.#apiClient.GET(
      "/api/swap/{id}/collab-refund-evm/params",
      {
        params: {
          path: { id: swapId },
        },
      },
    );

    if (response.error) {
      throw new Error(
        `Failed to fetch collab refund params: ${response.error.error || "Unknown error"}`,
      );
    }

    const d = response.data;
    return {
      coordinatorAddress: d.coordinator_address,
      serverSignerAddress: d.server_signer_address,
      preimageHash: d.preimage_hash,
      amount: d.amount,
      token: d.token,
      claimAddress: d.claim_address,
      timelock: d.timelock,
      chainId: d.chain_id,
      sweepToken: d.sweep_token,
      minAmountOut: d.min_amount_out,
      callsHash: d.calls_hash,
      coordinatorVersion: d.coordinator_version,
      htlcAddress: d.htlc_address,
      htlcVersion: d.htlc_version,
      htlcKind: d.htlc_kind,
      refundPath: collabRefundPath(d.refund_path),
    };
  }

  /**
   * Fetches the server's `Refund` signature for a direct collaborative
   * refund (`refundPath === "direct"`), bound to `depositorAddress` as the
   * HTLC sender. The server signs only in states where it will not fund,
   * and only for the lock's recorded terms; it submits nothing.
   *
   * @param swapId - Swap ID
   * @param depositorAddress - The address that funded the lock and will send `refundBySig`
   */
  async getCollabRefundEvmSignature(
    swapId: string,
    depositorAddress: string,
  ): Promise<CollabRefundEvmSignature> {
    const response = await this.#apiClient.POST(
      "/api/swap/{id}/collab-refund-evm/signature",
      {
        params: { path: { id: swapId } },
        body: { depositor_address: depositorAddress },
      },
    );
    if (response.error) {
      throw new Error(
        `Failed to fetch the collab refund signature: ${response.error.error || "Unknown error"}`,
      );
    }
    const d = response.data;
    return {
      id: d.id,
      htlcAddress: d.htlc_address,
      htlcVersion: d.htlc_version,
      htlcKind: d.htlc_kind,
      chainId: d.chain_id,
      preimageHash: d.preimage_hash,
      amount: d.amount,
      token: d.token,
      sender: d.sender,
      claimAddress: d.claim_address,
      timelock: d.timelock,
      v: d.v,
      r: d.r,
      s: d.s,
    };
  }

  /**
   * Builds the EIP-712 typed data for collaborative EVM refund.
   *
   * The depositor signs this with their wallet (via `eth_signTypedData_v4`
   * or the SDK's `signEvmDigest`) to authorize the server to submit the
   * refund on-chain.
   *
   * @param swapId - Swap ID
   * @returns Typed data and digest for signing
   */
  async buildCollabRefundEvmTypedData(swapId: string): Promise<{
    typedData: CollabRefundEvmTypedData;
    digest: string;
    params: CollabRefundEvmParams;
  }> {
    const params = await this.getCollabRefundEvmParams(swapId);

    const digestParams: CollabRefundEvmDigestParams = {
      coordinatorAddress: params.coordinatorAddress,
      chainId: params.chainId,
      preimageHash: params.preimageHash,
      amount: BigInt(params.amount),
      token: params.token,
      claimAddress: params.claimAddress,
      timelock: params.timelock,
      caller: params.serverSignerAddress,
      sweepToken: params.sweepToken,
      minAmountOut: BigInt(params.minAmountOut),
      callsHash: params.callsHash,
      coordinatorVersion: params.coordinatorVersion,
    };

    const typedData = buildCollabRefundEvmTypedData(digestParams);
    const digest = buildCollabRefundEvmDigest(digestParams);

    return { typedData, digest, params };
  }

  /**
   * Performs a collaborative EVM refund using the SDK's embedded wallet.
   *
   * The SDK signs the EIP-712 `CollabRefund` digest with the depositor's
   * derived EVM key and POSTs to the server, which cosigns and submits
   * the transaction on-chain. Gasless for the client — no timelock wait.
   *
   * @param swapId - Swap ID
   * @returns Refund result with transaction hash
   */
  async collabRefundEvmSwap(swapId: string): Promise<CollabRefundEvmResult> {
    // The SDK-controlled EVM key that matches the on-chain depositor.
    const storedSwap = await this.getStoredSwap(swapId);
    if (!storedSwap?.secretKey) {
      throw new Error(
        "No secret key found for this swap. Cannot sign collab refund.",
      );
    }
    const evmKey = await this.#getCollabRefundEvmSigningKey(storedSwap);

    const { digest, params } = await this.buildCollabRefundEvmTypedData(swapId);
    if (params.refundPath === "direct") {
      return this.#collabRefundEvmSponsored(swapId, params, evmKey);
    }
    if (params.refundPath !== "coordinator") {
      throw new Error(collabRefundUnavailable(swapId, params));
    }
    const sig = signEvmDigest(evmKey, digest);

    // Derive the on-chain depositor address from the selected EVM signing key.
    const depositorAddress = deriveEvmAddress(evmKey);

    // POST to the server
    const response = await this.#apiClient.POST(
      "/api/swap/{id}/collab-refund-evm",
      {
        params: { path: { id: swapId } },
        body: {
          v: sig.v,
          r: sig.r,
          s: sig.s,
          depositor_address: depositorAddress,
        },
      },
    );

    if (response.error) {
      throw new Error(
        `Collaborative EVM refund failed: ${response.error.error || "Unknown error"}`,
      );
    }

    return {
      id: response.data.id,
      txHash: response.data.tx_hash,
      message: response.data.message,
    };
  }

  /**
   * Submits a pre-signed collaborative EVM refund.
   *
   * Use this when an external wallet (e.g. MetaMask) signs the EIP-712
   * `CollabRefund` digest instead of the SDK's embedded key.
   * Call {@link buildCollabRefundEvmTypedData} first to obtain the typed data
   * for the wallet to sign, then pass the resulting signature here.
   *
   * @param swapId - Swap ID
   * @param body   - Signed refund request (signature + refund parameters)
   * @returns Refund result with transaction hash
   */
  async submitCollabRefundEvm(
    swapId: string,
    body: {
      v: number;
      r: string;
      s: string;
      depositor_address: string;
    },
  ): Promise<CollabRefundEvmResult> {
    const response = await this.#apiClient.POST(
      "/api/swap/{id}/collab-refund-evm",
      {
        params: { path: { id: swapId } },
        body,
      },
    );

    if (response.error) {
      throw new Error(
        `Collaborative EVM refund failed: ${response.error.error || "Unknown error"}`,
      );
    }

    return {
      id: response.data.id,
      txHash: response.data.tx_hash,
      message: response.data.message,
    };
  }

  /**
   * Direct collaborative refund from the SDK key: `refundBySig` as a
   * paymaster-sponsored UserOp from the key's own (EIP-7702) account, so
   * `msg.sender` is the depositor. Arbitrum only, where the paymaster runs.
   */
  async #collabRefundEvmSponsored(
    swapId: string,
    params: CollabRefundEvmParams,
    evmKey: string,
  ): Promise<CollabRefundEvmResult> {
    if (params.chainId !== 42161) {
      throw new Error(
        `Swap ${swapId} locks on HTLC v${params.htlcVersion} on chain ${params.chainId}, where the depositor sends the collaborative refund itself and no paymaster sponsors it. Refund after the timelock with refundSwap, or from the depositor key's wallet with collabRefundEvmWithSigner.`,
      );
    }
    const owner = keyToKernelOwnerSigner(
      hexToBytes(evmKey.replace(/^0x/, "")),
      params.chainId,
    );
    const signature = await this.getCollabRefundEvmSignature(
      swapId,
      owner.address,
    );
    const call = refundBySigCallData(signature);
    const { txHash, userOpHash } = await this.#sponsoredUserOp(owner, call);
    this.#logger.info({
      event: "client.collabRefundEvm.direct",
      message: "refundBySig submitted as a sponsored UserOp",
      swapId,
      data: { txHash, userOpHash },
    });
    return {
      id: swapId,
      txHash,
      message: "Collaborative refund submitted by the depositor",
    };
  }

  /**
   * Sends one call as a paymaster-sponsored UserOp from `owner`'s Kernel
   * account and waits for it to land; a UserOp that is included but reverts
   * fails rather than reporting its tx hash.
   */
  async #sponsoredUserOp(
    owner: EvmSigner,
    callOrBuilder:
      | { to: string; data: string }
      | ((account: string) => { to: string; data: string }),
    hooks: {
      /**
       * With this hook the UserOp is prepared (gas, paymaster) and signed
       * first, and the hook runs with its hash right before it is sent:
       * a failure before the hook proves it was never sent, one after it
       * does not (the bundler may have taken it and the answer been lost).
       * The hash is undefined if it could not be computed locally.
       */
      onSigned?: (userOpHash: string | undefined) => Promise<void>;
      /** Runs once the bundler took the UserOp, before waiting for it. */
      onSubmitted?: (userOpHash: string) => Promise<void>;
      /** Runs once it is included, whether or not its call succeeded. */
      onIncluded?: (txHash: string, userOpHash: string) => Promise<void>;
    } = {},
  ): Promise<{ txHash: string; userOpHash: string }> {
    if (!this.#config.aa) {
      throw new Error(
        "A sponsored UserOp requires AA config. Call `.withAa({ bundlerUrl, paymasterPolicyId })` on the ClientBuilder before `.build()`.",
      );
    }
    const { client, accountAddress } =
      await this.cctpInbound.createSmartAccountClient({
        signer: owner,
      });
    const call =
      typeof callOrBuilder === "function"
        ? callOrBuilder(accountAddress)
        : callOrBuilder;
    const calls = [
      {
        to: call.to as `0x${string}`,
        data: call.data as `0x${string}`,
        value: 0n,
      },
    ];
    let userOpHash: string;
    if (hooks.onSigned) {
      // What sendUserOperation does, split so the send itself is the only
      // step whose failure leaves it open whether the UserOp went out.
      const { formatUserOperationRequest, getUserOperationHash } = await import(
        "viem/account-abstraction"
      );
      const raw = client as unknown as {
        prepareUserOperation(args: {
          calls: typeof calls;
        }): Promise<Record<string, unknown>>;
        account: {
          signUserOperation(userOperation: unknown): Promise<string>;
          entryPoint: {
            address: `0x${string}`;
            version: "0.6" | "0.7" | "0.8";
          };
        };
        request(
          args: { method: "eth_sendUserOperation"; params: unknown[] },
          options?: { retryCount?: number },
        ): Promise<string>;
      };
      const prepared = await raw.prepareUserOperation({ calls });
      const signed = {
        ...prepared,
        signature: await raw.account.signUserOperation(prepared),
      };
      const entryPoint = raw.account.entryPoint;
      let computed: string | undefined;
      try {
        computed = getUserOperationHash({
          chainId: owner.chainId,
          entryPointAddress: entryPoint.address,
          entryPointVersion: entryPoint.version,
          userOperation: signed as never,
        });
      } catch {
        computed = undefined;
      }
      await hooks.onSigned(computed);
      userOpHash = await raw.request(
        {
          method: "eth_sendUserOperation",
          params: [
            formatUserOperationRequest(signed as never),
            entryPoint.address,
          ],
        },
        { retryCount: 0 },
      );
    } else {
      userOpHash = await client.sendUserOperation({ calls });
    }
    await hooks.onSubmitted?.(userOpHash);
    const { receipt, success, reason } =
      await client.waitForUserOperationReceipt({
        hash: userOpHash as `0x${string}`,
      });
    await hooks.onIncluded?.(receipt.transactionHash, userOpHash);
    if (!success) {
      throw new Error(
        `Sponsored UserOp ${userOpHash} reverted on-chain${
          reason ? `: ${reason}` : ""
        }`,
      );
    }
    return { txHash: receipt.transactionHash, userOpHash };
  }

  // =========================================================================
  // Rehash: retry a stuck EVM -> Lightning swap with a new invoice
  // =========================================================================

  /**
   * The lock's terms and the constraints a replacement invoice must meet
   * for a stuck EVM → Lightning swap (`GET /api/swap/{id}/rehash-evm/params`).
   */
  async getRehashEvmParams(swapId: string): Promise<RehashEvmParams> {
    const response = await this.#apiClient.GET(
      "/api/swap/{id}/rehash-evm/params",
      { params: { path: { id: swapId } } },
    );
    if (response.error) {
      throw new Error(
        `Failed to fetch rehash params: ${response.error.error || "Unknown error"}`,
      );
    }
    const d = response.data;
    return {
      id: d.id,
      htlcAddress: d.htlc_address,
      htlcVersion: d.htlc_version,
      htlcKind: d.htlc_kind,
      chainId: d.chain_id,
      preimageHash: d.preimage_hash,
      amount: d.amount,
      token: d.token,
      sender: d.sender ?? undefined,
      claimAddress: d.claim_address,
      timelock: d.timelock,
      newTimelock: d.new_timelock,
      maxInvoiceAmountSats: d.max_invoice_amount_sats,
      minInvoiceValiditySecs: d.min_invoice_validity_secs,
    };
  }

  /**
   * Asks the server to sign the lock's move to `invoice`. The depositor
   * proves it asked with an EIP-191 signature over
   * {@link rehashAuthorizationMessage}; the server validates the invoice
   * (amount, validity, routability), records it and returns the `rehash`
   * arguments. Signing the same invoice again returns the same signature.
   */
  async signRehashEvm(
    swapId: string,
    request: {
      invoice: string;
      depositorAddress: string;
      /** 65-byte EIP-191 signature by the depositor, 0x-prefixed hex. */
      depositorSignature: string;
    },
  ): Promise<RehashEvmSignature> {
    const response = await this.#apiClient.POST("/api/swap/{id}/rehash-evm", {
      params: { path: { id: swapId } },
      body: {
        invoice: request.invoice,
        depositor_address: request.depositorAddress,
        depositor_signature: request.depositorSignature,
      },
    });
    if (response.error) {
      throw new Error(
        `Rehash refused: ${response.error.error || "Unknown error"}`,
      );
    }
    const d = response.data;
    return {
      id: d.id,
      htlcAddress: d.htlc_address,
      htlcVersion: d.htlc_version,
      htlcKind: d.htlc_kind,
      chainId: d.chain_id,
      preimageHash: d.preimage_hash,
      amount: d.amount,
      token: d.token,
      sender: d.sender,
      claimAddress: d.claim_address,
      timelock: d.timelock,
      newPreimageHash: d.new_preimage_hash,
      newTimelock: d.new_timelock,
      v: d.v,
      r: d.r,
      s: d.s,
    };
  }

  /**
   * Retry a stuck EVM → Lightning swap with a new invoice from the
   * depositor's wallet. The server failed to pay the old invoice and gave
   * up (`ServerWontFund`); instead of refunding, the lock moves to the new
   * invoice's payment hash and the server pays that one once the move is
   * confirmed. The user keeps their position: no second DEX round trip.
   *
   * The wallet signs the authorization message (`personal_sign`, so the
   * signer needs `signMessage`) and sends `rehash`; it pays gas.
   *
   * @param swapId - The UUID of the swap
   * @param invoice - A BOLT 11 invoice for at most the swap's payout, valid
   *   for at least `minInvoiceValiditySecs` from {@link getRehashEvmParams}
   * @param signer - An {@link EvmSigner} wrapping the depositor's wallet
   */
  async retrySwapWithInvoiceWithSigner(
    swapId: string,
    invoice: string,
    signer: EvmSigner,
  ): Promise<RetrySwapWithInvoiceResult> {
    if (!signer.signMessage) {
      throw new Error(
        "Retrying with a new invoice needs the signer's `signMessage` (personal_sign) to authorize the rehash",
      );
    }
    const params = await this.getRehashEvmParams(swapId);
    const paymentHash = invoicePaymentHash(invoice);
    const lock = await this.#ownLockForRehash(swapId, signer);
    ensureLockIsOwn(lock, params, "The server describes");
    const message = rehashAuthorizationMessage(swapId, paymentHash);
    const depositorSignature = await signer.signMessage({
      raw: `0x${bytesToHex(new TextEncoder().encode(message))}`,
    });
    const signature = await this.signRehashEvm(swapId, {
      invoice,
      depositorAddress: signer.address,
      depositorSignature,
    });
    ensureRehashMatchesRequest(signature, paymentHash, params);
    ensureLockIsOwn(lock, signature, "The server signed a rehash of");
    // Recorded as soon as it is broadcast: a receipt wait that gives up on
    // a tx that mines anyway must not lose the terms the lock now has.
    let sent: string | undefined;
    const txHash = await sendCall(
      signer,
      rehashCallData(signature),
      "Rehash transaction",
      {
        onSent: async (hash) => {
          sent = hash;
          await this.#recordEvmRehash(swapId, signature, hash);
        },
      },
    );
    if (sent !== undefined && txHash.toLowerCase() !== sent.toLowerCase()) {
      const replaced = sent.toLowerCase();
      await this.#recordEvmRehash(swapId, signature, txHash, {
        replaces: (entry) => entry.txid.toLowerCase() === replaced,
      });
    }
    return {
      id: swapId,
      txHash,
      newPreimageHash: signature.newPreimageHash,
      newTimelock: signature.newTimelock,
    };
  }

  /**
   * Remembers the terms a rehash moved the lock to, so a later refund is
   * built for the lock that exists rather than the one the server still
   * reports until its monitor confirms the move.
   */
  async #recordEvmRehash(
    swapId: string,
    signature: RehashEvmSignature,
    txid: string,
    options: {
      /** The entry this record supersedes; the last match is replaced. */
      replaces?: (entry: EvmRehashRecord) => boolean;
      userOpHash?: string;
    } = {},
  ): Promise<void> {
    if (!this.#swapStorage) return;
    const record: EvmRehashRecord = {
      txid,
      fromHashLock: signature.preimageHash,
      hashLock: signature.newPreimageHash,
      timelock: signature.newTimelock,
      ...(options.userOpHash === undefined
        ? {}
        : { userOpHash: options.userOpHash }),
    };
    let lastError: unknown;
    for (let attempt = 0; attempt < REHASH_RECORD_ATTEMPTS; attempt++) {
      try {
        const stored = await this.#swapStorage.get(swapId);
        if (!stored) return;
        // The server's copy names the rehash tx as the funding tx once it
        // has confirmed the move; the original is what the refund starts
        // from, so it goes on record now if this client never recorded it.
        const serverFundTxid = (
          stored.response as { evm_fund_txid?: string | null }
        ).evm_fund_txid;
        const history = stored.evmRehashes ?? [];
        let replaced = -1;
        if (options.replaces !== undefined) {
          for (let i = history.length - 1; i >= 0; i--) {
            if (options.replaces(history[i])) {
              replaced = i;
              break;
            }
          }
        }
        await this.#swapStorage.store({
          ...stored,
          evmFundTxid: stored.evmFundTxid ?? serverFundTxid ?? undefined,
          evmRehashes:
            replaced === -1
              ? [...history, record]
              : history.map((entry, i) => (i === replaced ? record : entry)),
          updatedAt: Date.now(),
        });
        return;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) =>
          setTimeout(resolve, REHASH_RECORD_RETRY_MS),
        );
      }
    }
    // The lock moves on chain regardless; the caller must know that this
    // client no longer knows under which terms, or a later refund would be
    // built for the old lock.
    this.#logger.error({
      event: "client.retrySwapWithInvoice.notRecorded",
      message: "could not record the rehash in swap storage",
      swapId,
      error: lastError,
    });
    throw new RehashNotRecordedError(swapId, record, lastError);
  }

  /**
   * Fills in a recorded rehash once more of it is known. The pending entry
   * already keeps a refund on the right lock, so failing to write this is
   * logged rather than failing a move that went out.
   */
  async #updateEvmRehash(
    swapId: string,
    signature: RehashEvmSignature,
    txid: string,
    options: {
      replaces: (entry: EvmRehashRecord) => boolean;
      userOpHash: string;
    },
  ): Promise<void> {
    try {
      await this.#recordEvmRehash(swapId, signature, txid, options);
    } catch (error) {
      this.#logger.warn({
        event: "client.retrySwapWithInvoice.recordNotUpdated",
        message: "could not update the pending rehash record",
        swapId,
        data: { txid, userOpHash: options.userOpHash },
        error,
      });
    }
  }

  /**
   * The tx a pending sponsored rehash landed in, asked of the bundler by
   * its UserOp hash; undefined when that cannot be told (no hash recorded,
   * no AA config, not included, or the bundler cannot be reached).
   */
  async #pendingRehashTx(rehash: EvmRehashRecord): Promise<string | undefined> {
    const bundlerUrl = this.#config.aa?.bundlerUrl;
    if (!rehash.userOpHash || !bundlerUrl) return undefined;
    try {
      const response = await fetch(bundlerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getUserOperationReceipt",
          params: [rehash.userOpHash],
        }),
      });
      const json = (await response.json()) as {
        result?: { receipt?: { transactionHash?: string } } | null;
      };
      return json.result?.receipt?.transactionHash ?? undefined;
    } catch {
      return undefined;
    }
  }

  /** Removes the last pending rehash record matching `pending`, best effort. */
  async #dropPendingRehash(
    swapId: string,
    pending: (entry: EvmRehashRecord) => boolean,
  ): Promise<void> {
    if (!this.#swapStorage) return;
    try {
      const stored = await this.#swapStorage.get(swapId);
      const history = stored?.evmRehashes;
      if (!stored || !history) return;
      let index = -1;
      for (let i = history.length - 1; i >= 0; i--) {
        if (pending(history[i])) {
          index = i;
          break;
        }
      }
      if (index === -1) return;
      const rest = history.filter((_, i) => i !== index);
      await this.#swapStorage.store({
        ...stored,
        evmRehashes: rest.length > 0 ? rest : undefined,
        updatedAt: Date.now(),
      });
    } catch (error) {
      // A pending record that never landed is skipped on the next read: the
      // lock's state shows no key under its terms.
      this.#logger.warn({
        event: "client.retrySwapWithInvoice.pendingNotDropped",
        message: "could not drop a rehash the bundler never took",
        swapId,
        error,
      });
    }
  }

  /**
   * This swap's lock as the chain shows it, anchored on what this client
   * holds: the payment hash it fixed at creation. A funding receipt from any
   * source (this device's record, the relay's answer, the server's copy)
   * counts only for a `SwapCreated` on the swap's HTLC under that hash,
   * created by the depositor `reader` speaks for, followed through the
   * rehashes recorded here, and still active. Another lock of the same
   * depositor has another hash, and a lock under the user's own hash is
   * one only the user's invoice can unlock, so no server answer can make
   * this a lock the server could claim. Without the recorded hash the
   * rehash is refused.
   */
  async #ownLockForRehash(
    swapId: string,
    reader: EvmSigner,
  ): Promise<OwnEvmLock> {
    const stored = await this.getStoredSwap(swapId);
    if (!stored) {
      throw new Error(
        `Swap ${swapId} is not in local storage, so the lock to move cannot be checked`,
      );
    }
    if (stored.response.direction !== "evm_to_lightning") {
      throw new Error(
        `Swap ${swapId} is ${stored.response.direction}; only an EVM -> Lightning swap retries with a new invoice`,
      );
    }
    const ownHash = this.#clientHashLock(swapId, stored);
    const leg = evmSourceLeg(stored);
    const firstFrom = leg.rehashes?.[0]?.fromHashLock;
    if (
      firstFrom !== undefined &&
      `0x${normalizeBytes32(firstFrom)}` !== ownHash
    ) {
      throw new Error(
        `The rehash history of swap ${swapId} starts from ${firstFrom}, not from the payment hash this client fixed (${ownHash})`,
      );
    }
    if (reader.chainId !== leg.chainId) {
      throw new Error(
        `Swap ${swapId} locks on chain ${leg.chainId}, but the signer is connected to chain ${reader.chainId}`,
      );
    }
    const failures: string[] = [];
    const tried = new Set<string>();
    const fromReceipt = async (
      txid: string | undefined,
    ): Promise<OwnEvmLock | undefined> => {
      if (!txid || tried.has(txid.toLowerCase())) return undefined;
      tried.add(txid.toLowerCase());
      try {
        const { terms } = await this.#lockFromFundingTx(reader, {
          ...leg,
          fundTxid: txid,
          hashLock: ownHash,
          // On the generations that rehash, the depositor is the sender.
          senders: [reader.address.toLowerCase()],
        });
        const active = decodeCallWord(
          await reader.call(
            encodeHtlcErc20IsActiveCallData(leg.htlcAddress, terms),
          ),
          "isActive",
        );
        if (active === 0n) {
          failures.push(
            `${txid}: the lock under ${terms.preimageHash} is no longer active`,
          );
          return undefined;
        }
        return { ...terms, htlcAddress: leg.htlcAddress, chainId: leg.chainId };
      } catch (error) {
        failures.push(`${txid}: ${errorMessage(error)}`);
        return undefined;
      }
    };
    for (const txid of leg.fundTxids) {
      const lock = await fromReceipt(txid);
      if (lock) return lock;
    }
    // A funding this device did not see (CCTP settlement, a wallet that
    // sent the calldata itself): the server's monitor indexed it.
    const lock = await fromReceipt(
      await this.#serverFundTxid(swapId).catch(() => undefined),
    );
    if (lock) return lock;
    throw new Error(
      `No funding of swap ${swapId} shows an active lock under its payment hash ${ownHash} created by ${reader.address}${
        failures.length > 0 ? ` (${failures.join("; ")})` : ""
      }; refusing to rehash`,
    );
  }

  /**
   * `owner` with chain reads over the AA RPC, for a key whose own signer
   * does not read the chain. Arbitrum only, like the paymaster.
   */
  async #aaChainReader(owner: EvmSigner): Promise<EvmSigner> {
    const rpcUrl = this.#config.aa?.rpcUrl ?? this.#config.aa?.bundlerUrl;
    if (!rpcUrl) {
      throw new Error(
        "A sponsored rehash reads the lock over the AA RPC; call `.withAa({ bundlerUrl, paymasterPolicyId })` on the ClientBuilder before `.build()`.",
      );
    }
    const { createPublicClient, http } = await import("viem");
    const { arbitrum } = await import("viem/chains");
    const publicClient = createPublicClient({
      chain: arbitrum,
      transport: http(rpcUrl),
    });
    return {
      ...owner,
      getTransaction: async (hash) => {
        const tx = await publicClient.getTransaction({
          hash: hash as `0x${string}`,
        });
        return { to: tx.to ?? null, input: tx.input, from: tx.from };
      },
      // Only mined txs are read here (the funding tx and recorded rehashes).
      waitForReceipt: async (hash) => {
        const receipt = await publicClient.getTransactionReceipt({
          hash: hash as `0x${string}`,
        });
        return {
          status: receipt.status,
          blockNumber: receipt.blockNumber,
          transactionHash: receipt.transactionHash,
          logs: receipt.logs.map((log) => ({
            address: log.address,
            topics: [...log.topics],
            data: log.data,
          })),
        };
      },
      call: async ({ to, data }) =>
        (
          await publicClient.call({
            to: to as `0x${string}`,
            data: data as `0x${string}`,
          })
        ).data ?? "0x",
    };
  }

  /**
   * Retry a stuck EVM → Lightning swap with a new invoice when the SDK's
   * key is the depositor (gasless swaps): the key signs the authorization
   * and `rehash` goes out as a paymaster-sponsored UserOp from the key's
   * own account, so no wallet and no gas. Arbitrum only, where the
   * paymaster runs. See {@link retrySwapWithInvoiceWithSigner}.
   */
  async retrySwapWithInvoice(
    swapId: string,
    invoice: string,
  ): Promise<RetrySwapWithInvoiceResult> {
    const storedSwap = await this.getStoredSwap(swapId);
    if (!storedSwap?.secretKey) {
      throw new Error(
        "No secret key found for this swap. Cannot authorize the rehash.",
      );
    }
    const evmKey = await this.#getCollabRefundEvmSigningKey(
      storedSwap,
      "retrySwapWithInvoiceWithSigner",
    );
    const params = await this.getRehashEvmParams(swapId);
    if (params.chainId !== 42161) {
      throw new Error(
        `Swap ${swapId} locks on chain ${params.chainId}, where no paymaster sponsors the depositor's rehash. Retry from the depositor key's wallet with retrySwapWithInvoiceWithSigner, or refund.`,
      );
    }
    const owner = keyToKernelOwnerSigner(
      hexToBytes(evmKey.replace(/^0x/, "")),
      params.chainId,
    );
    const paymentHash = invoicePaymentHash(invoice);
    const lock = await this.#ownLockForRehash(
      swapId,
      await this.#aaChainReader(owner),
    );
    ensureLockIsOwn(lock, params, "The server describes");
    const message = rehashAuthorizationMessage(swapId, paymentHash);
    const signature = await this.signRehashEvm(swapId, {
      invoice,
      depositorAddress: owner.address,
      depositorSignature: signEvmMessage(evmKey, message),
    });
    ensureRehashMatchesRequest(signature, paymentHash, params);
    ensureLockIsOwn(lock, signature, "The server signed a rehash of");
    // Recorded before it is submitted, without its tx: a bundler answer or
    // receipt wait that is lost must not lose the terms the lock may now
    // have. A refund reads the lock's state to settle a pending record.
    const newHash = `0x${normalizeBytes32(signature.newPreimageHash)}`;
    const isThisPending = (entry: EvmRehashRecord) =>
      entry.txid === "" &&
      entry.userOpHash === undefined &&
      `0x${normalizeBytes32(entry.hashLock)}` === newHash;
    await this.#recordEvmRehash(swapId, signature, "");
    let sending = false;
    let signedHash: string | undefined;
    const isThisSigned = (entry: EvmRehashRecord) =>
      entry.txid === "" &&
      (signedHash === undefined
        ? isThisPending(entry)
        : entry.userOpHash === signedHash);
    let sponsored: { txHash: string; userOpHash: string };
    try {
      sponsored = await this.#sponsoredUserOp(
        owner,
        rehashCallData(signature),
        {
          onSigned: async (hash) => {
            sending = true;
            if (hash === undefined) return;
            await this.#updateEvmRehash(swapId, signature, "", {
              replaces: isThisPending,
              userOpHash: hash,
            });
            signedHash = hash;
          },
          onSubmitted: (hash) =>
            this.#updateEvmRehash(swapId, signature, "", {
              replaces: isThisSigned,
              userOpHash: hash,
            }),
          onIncluded: (hash, opHash) =>
            this.#updateEvmRehash(swapId, signature, hash, {
              replaces: (entry) => entry.userOpHash === opHash,
              userOpHash: opHash,
            }),
        },
      );
    } catch (error) {
      // Failed while preparing or signing: it was never sent and cannot
      // land, so the record goes. Once sent, even a lost answer may mean the
      // bundler took it; the record stays, and is followed only through the
      // receipt its UserOp hash leads to.
      if (!sending) await this.#dropPendingRehash(swapId, isThisPending);
      throw error;
    }
    const { txHash, userOpHash } = sponsored;
    this.#logger.info({
      event: "client.retrySwapWithInvoice.sponsored",
      message: "rehash submitted as a sponsored UserOp",
      swapId,
      data: { txHash, userOpHash },
    });
    return {
      id: swapId,
      txHash,
      newPreimageHash: signature.newPreimageHash,
      newTimelock: signature.newTimelock,
    };
  }

  /**
   * Collaborative EVM refund — internal method called by refundSwap.
   * @internal
   */
  async #collabRefundEvm(id: string): Promise<RefundResult> {
    try {
      const result = await this.collabRefundEvmSwap(id);
      return {
        success: true,
        message: `${result.message} (tx: ${result.txHash})`,
      };
    } catch (error) {
      return {
        success: false,
        message: `Collaborative EVM refund failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  // =========================================================================
  // Swap Creation - BTC to EVM
  // =========================================================================

  /**
   * Gets the context object for swap creation functions.
   * @internal
   */
  #getCreateContext(): CreateSwapContext {
    return {
      apiClient: this.#apiClient,
      baseUrl: this.#config.baseUrl,
      deriveSwapParams: () => this.deriveSwapParams(),
      evmAddress: this.getEvmAddress(),
      referralCode: this.#config.referralCode,
      logger: this.#config.logger,
      logLevel: this.#config.logLevel,
      skipKeyIndices: async (n: number) => {
        if (this.#signerStorage) {
          const current = await this.#signerStorage.getKeyIndex();
          await this.#signerStorage.setKeyIndex(current + n);
        }
      },
      storeSwap: (
        swapId,
        swapParams,
        response,
        targetAddress,
        bridge,
        commitments,
      ) =>
        this.#storeSwap(
          swapId,
          swapParams,
          response,
          targetAddress,
          bridge,
          commitments,
        ),
    };
  }

  /**
   * Stores a swap in the configured swap storage.
   * @internal
   */
  async #storeSwap(
    swapId: string,
    swapParams: SwapParams,
    response: Record<string, unknown>,
    targetAddress?: string,
    bridge?: { recipient?: string; recipientWallet?: string },
    commitments?: {
      lightningPaymentHash?: LightningPaymentHash;
      evmFundingTerms?: EvmFundingTerms;
      bitcoinPayout?: StoredSwap["bitcoinPayout"];
      /** A depositor key other than the swap's own, as a retry reuses. */
      evmDepositor?: { keyIndex?: number; secretKey: string };
    },
  ): Promise<void> {
    if (!this.#swapStorage) return;

    // Recovery rebuilds a swap that may already be here; what its funding
    // recorded must survive that.
    const existing = await this.#swapStorage.get(swapId);
    const storedSwap: StoredSwap = {
      version: SWAP_STORAGE_VERSION,
      swapId,
      keyIndex: swapParams.keyIndex,
      response: response as GetSwapResponse,
      publicKey: bytesToHex(swapParams.publicKey),
      preimage: bytesToHex(swapParams.preimage),
      preimageHash: bytesToHex(swapParams.preimageHash),
      secretKey: bytesToHex(swapParams.secretKey),
      storedAt: Date.now(),
      updatedAt: Date.now(),
      // The payout this client asked for; claims pay here, never to a
      // server answer. Recovery rebuilding the swap keeps it.
      targetAddress: targetAddress ?? existing?.targetAddress,
      bitcoinPayout: commitments?.bitcoinPayout ?? existing?.bitcoinPayout,
      payRecipientNames: existing?.payRecipientNames,
      payRequestedAmounts: existing?.payRequestedAmounts,
      payUsdRate: existing?.payUsdRate,
      bitcoinClaimBroadcast: existing?.bitcoinClaimBroadcast,
      evmDepositorKeyIndex:
        commitments?.evmDepositor?.keyIndex ?? existing?.evmDepositorKeyIndex,
      evmDepositorSecretKey:
        commitments?.evmDepositor?.secretKey ?? existing?.evmDepositorSecretKey,
      supersededBy: existing?.supersededBy,
      bridgeRecipient: bridge?.recipient,
      bridgeRecipientWallet: bridge?.recipientWallet,
      evmFundTxid: existing?.evmFundTxid,
      evmFundingUserOpHash: existing?.evmFundingUserOpHash,
      // Fixed at creation and never taken from a server answer: recovery
      // rebuilding the swap keeps it, and a fresh device has none.
      lightningPaymentHash:
        commitments?.lightningPaymentHash ?? existing?.lightningPaymentHash,
      evmFundingTerms:
        commitments?.evmFundingTerms ?? existing?.evmFundingTerms,
      evmCoordinatorAddress: existing?.evmCoordinatorAddress,
      // The rehashes this client sent are what let a refund find the lock
      // that exists; the server's copy names only the current hash.
      evmRehashes: existing?.evmRehashes,
      // A CCTP-inbound burn is the only way to resume or recover once the
      // USDC has left the source chain.
      cctpBurnTxid: existing?.cctpBurnTxid,
      cctpBurnLastValidBlockHeight: existing?.cctpBurnLastValidBlockHeight,
    };

    await this.#swapStorage.store(storedSwap);
    if (storedSwap.bitcoinPayout) {
      const persisted = await this.#swapStorage.get(swapId);
      if (
        JSON.stringify(persisted?.bitcoinPayout) !==
        JSON.stringify(storedSwap.bitcoinPayout)
      )
        throw new Error("Swap storage did not preserve the payment recipients");
    }
  }

  /**
   * Creates a swap by routing to the correct direction-specific method
   * based on `sourceAsset.chain` and `targetAsset.chain`.
   *
   * Supported directions:
   * - Arkade → EVM
   * - Lightning → EVM
   * - Bitcoin (on-chain) → EVM
   * - Bitcoin (on-chain) → Arkade
   * - Bitcoin (on-chain) → Lightning
   * - Lightning → Bitcoin (on-chain)
   * - EVM → Arkade
   * - EVM → Bitcoin (on-chain)
   * - EVM → Lightning
   *
   * @param options - The swap options including source/target assets, amounts, and addresses.
   * @returns The swap result (response + swapParams).
   * @throws {SwapVerificationError} for a Lightning direction, if the server's
   *   terms fail the checks that direction's create method documents. Nothing
   *   is stored; do not pay or fund the swap.
   * @throws Error if the swap direction is unsupported or required fields are missing.
   */
  async createSwap(options: CreateSwapOptions): Promise<CreateSwapResult> {
    // Apply config-level referralCode (set via withReferralCode /
    // withOrgCode) as a fallback when the caller didn't pass one. Per-call
    // value always wins.
    options = {
      ...options,
      referralCode: options.referralCode ?? this.#config.referralCode,
    };

    // Resolve source/target from either the new Asset form or the legacy TokenInfo form
    const src = options.source ?? options.sourceAsset;
    const tgt = options.target ?? options.targetAsset;
    if (!src || !tgt) {
      throw new Error(
        "source and target are required (use Asset constants or { chain, tokenId })",
      );
    }

    // Normalize to a common shape with .chain and .token_id
    const sourceAsset: { chain: string; token_id: string } =
      "token_id" in src
        ? { chain: src.chain, token_id: src.token_id }
        : { chain: src.chain, token_id: src.tokenId };
    const targetAsset: { chain: string; token_id: string } =
      "token_id" in tgt
        ? { chain: tgt.chain, token_id: tgt.token_id }
        : { chain: tgt.chain, token_id: tgt.tokenId };

    if (
      options.bitcoinPayout &&
      (!this.#swapStorage || !isBtcOnchain(targetAsset))
    )
      throw new Error(
        "Bitcoin payments require persistent storage and a Bitcoin onchain target",
      );

    if (isTronToken(sourceAsset.chain))
      throw new Error("Tron is a payout-only destination");
    const isTronTarget =
      isTronToken(targetAsset.chain) ||
      options.bridgeParams?.targetChain === "Tron";
    if (isTronTarget) {
      if (
        isTronToken(targetAsset.chain) &&
        targetAsset.token_id !== USDT0_ADDRESSES.Tron
      ) {
        throw new Error("Tron payouts require native USDT");
      }
      if (!isValidTronAddress(options.targetAddress))
        throw new Error("Invalid Tron payout address");
    }
    let sourceChain = sourceAsset.chain;
    let sourceTokenId = sourceAsset.token_id;
    let targetChain = targetAsset.chain;
    let tokenAddress = targetAsset.token_id;

    // If the target is a bridge-only chain (e.g. USDC on Base), automatically
    // remap to the token on Arbitrum for the DEX swap and populate bridgeParams
    // so the backend knows to bridge after. This keeps the remapping logic
    // in one place — SDK consumers just pass their desired target.
    let bridgeParams = options.bridgeParams;
    if (!bridgeParams && isBridgedTarget(targetChain, tokenAddress)) {
      const chainName = toChainName(targetChain as Chain);
      if (chainName) {
        const isUsdt0 = Object.values(USDT0_ADDRESSES).some(
          (addr) => addr.toLowerCase() === tokenAddress.toLowerCase(),
        );
        bridgeParams = {
          targetChain: chainName,
          targetTokenAddress: isUsdt0
            ? USDT0_ADDRESSES[chainName]
            : USDC_ADDRESSES[chainName],
          recipientSetup: options.bridgeRecipientSetup,
          recipient: options.bridgeRecipient,
          recipientWallet: options.bridgeRecipientWallet,
        };
        targetChain = "42161"; // Arbitrum
        tokenAddress = isUsdt0
          ? USDT0_ADDRESSES.Arbitrum
          : USDC_ADDRESSES.Arbitrum;
      }
    } else if (bridgeParams) {
      // Caller supplied `bridgeParams` — fold in any top-level hints it
      // didn't set itself (recipientSetup, and the pinned claim recipient).
      bridgeParams = {
        ...bridgeParams,
        recipientSetup:
          bridgeParams.recipientSetup ?? options.bridgeRecipientSetup,
        recipient: bridgeParams.recipient ?? options.bridgeRecipient,
        recipientWallet:
          bridgeParams.recipientWallet ?? options.bridgeRecipientWallet,
      };
    }

    if (isTronTarget && bridgeParams) {
      bridgeParams = { ...bridgeParams, recipient: options.targetAddress };
    }

    // A CCTP payout pays Circle's fee out of the bridged USDC, and only the
    // claim checks the fee against the output. On a source-pinned swap a
    // small amount can leave nothing to deliver (Ethereum's forwarding fee is
    // over a dollar), so the swap would be funded and never claimable. Refuse
    // it before anything is created. Target-pinned swaps gross the fee up.
    const cctpPayout =
      !options.bridgeParams &&
      bridgeParams != null &&
      bridgeParams.targetTokenAddress?.toLowerCase() ===
        USDC_ADDRESSES[bridgeParams.targetChain]?.toLowerCase();
    if (cctpPayout && options.sourceAmount != null) {
      const quote = await this.getQuote({
        sourceChain: sourceAsset.chain as Chain,
        sourceToken: sourceAsset.token_id,
        targetChain: targetAsset.chain as Chain,
        targetToken: targetAsset.token_id,
        sourceAmount: options.sourceAmount,
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        bridgeRecipientSetup: options.bridgeRecipientSetup,
      });
      if (BigInt(quote.net_target_amount) <= 0n) {
        throw new Error(
          `Amount too small to bridge to ${bridgeParams?.targetChain}: the CCTP fee ` +
            `(${quote.bridge_fee ?? "unknown"} USDC units) leaves nothing to deliver. ` +
            "Increase the amount.",
        );
      }
    }

    // Mirror of the outbound remap for CCTP-inbound sources: when the user
    // provides USDC on a chain the backend doesn't accept as a direct swap
    // source (Optimism, Base, Linea, …), rewrite to Arbitrum USDC and
    // populate `inboundBridgeParams` so the backend accounts for the
    // CCTPv2 fast-transfer fee at quote + UserOp-calldata time.
    let inboundBridgeParams = options.inboundBridgeParams;
    const parsedSourceChainId = Number.parseInt(sourceChain, 10);
    if (
      !inboundBridgeParams &&
      !Number.isNaN(parsedSourceChainId) &&
      isCctpOnlySource(parsedSourceChainId)
    ) {
      const source = cctpMetaForChainId(parsedSourceChainId);
      if (sourceTokenId.toLowerCase() !== source.usdc.toLowerCase()) {
        throw new Error(
          `createSwap on ${source.name} requires native USDC (${source.usdc}); got ${sourceTokenId}. Only USDC is bridgeable via CCTP.`,
        );
      }
      inboundBridgeParams = {
        sourceChain: source.name,
        sourceTokenAddress: source.usdc,
      };
      sourceChain = "42161";
      sourceTokenId = USDC_ADDRESSES.Arbitrum;
    }
    // USDC on Solana: the same CCTP hop, burned from a Solana wallet (see
    // `fundSwapFromSolana`). A Solana wallet has no EVM account to settle
    // with on Arbitrum, so the swap must use this client's key (gasless).
    if (!inboundBridgeParams && isSolanaToken(sourceChain)) {
      if (sourceTokenId !== USDC_ADDRESSES.Solana) {
        throw new Error(
          `createSwap on Solana requires native USDC (${USDC_ADDRESSES.Solana}); got ${sourceTokenId}. Only USDC is bridgeable via CCTP.`,
        );
      }
      if (!options.gasless) {
        throw new Error(
          "Swaps funded from Solana must be created with `gasless: true`: they settle on Arbitrum with this client's key.",
        );
      }
      inboundBridgeParams = {
        sourceChain: "Solana",
        sourceTokenAddress: USDC_ADDRESSES.Solana,
      };
      sourceChain = "42161";
      sourceTokenId = USDC_ADDRESSES.Arbitrum;
    }

    if (
      options.fundFromSwapId &&
      !(
        isEvmSwapSource(sourceChain, sourceTokenId) && isBtcOnchain(targetAsset)
      )
    )
      throw new Error("fundFromSwapId is supported for EVM to Bitcoin only");

    if (options.bitcoinPayout && !isEvmSwapSource(sourceChain, sourceTokenId)) {
      throw new Error(
        "Bitcoin payments require an EVM or bridged USDC funding source",
      );
    }

    // Arkade → EVM
    if (isArkade(sourceAsset) && isEvmToken(targetChain)) {
      return this.createArkadeToEvmSwapGeneric({
        targetAddress: options.targetAddress,
        tokenAddress,
        evmChainId: Number(targetChain),
        sourceAmount: options.sourceAmount
          ? BigInt(options.sourceAmount)
          : undefined,
        targetAmount: options.targetAmount
          ? BigInt(options.targetAmount)
          : undefined,
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        bridgeParams,
      });
    }

    // Arkade → Lightning. `targetAddress` carries the Lightning
    // destination: a BOLT11 invoice ("ln..."), an LNURL ("lnurl1..."),
    // or a lightning address ("user@domain").
    if (isArkade(sourceAsset) && isLightning(targetAsset)) {
      return this.createArkadeToLightningSwap(
        satsToLightningOptions(options, "Arkade"),
      );
    }
    // Bitcoin (on-chain) → Lightning: the same destination and amount
    // rules, with the lock in an on-chain HTLC.
    if (isBtcOnchain(sourceAsset) && isLightning(targetAsset)) {
      return this.createBitcoinToLightningSwap(
        satsToLightningOptions(options, "Bitcoin"),
      );
    }

    // Lightning → Arkade
    if (isLightning(sourceAsset) && isArkade(targetAsset)) {
      if ((options.sourceAmount == null) === (options.targetAmount == null)) {
        throw new Error(
          "Provide exactly one of sourceAmount (invoice sats) or targetAmount (sats to receive on Arkade) for Lightning → Arkade swaps",
        );
      }
      return this.createLightningToArkadeSwap({
        // The runtime check above guarantees exactly one amount is set;
        // branch so each arm satisfies the XOR options type.
        ...(options.sourceAmount != null
          ? { sourceAmountSats: Number(options.sourceAmount) }
          : { targetAmountSats: Number(options.targetAmount) }),
        targetAddress: options.targetAddress,
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
      });
    }

    // Lightning → Bitcoin (on-chain). `targetAddress` is where the HTLC
    // claim pays out.
    if (isLightning(sourceAsset) && isBtcOnchain(targetAsset)) {
      if ((options.sourceAmount == null) === (options.targetAmount == null)) {
        throw new Error(
          "Provide exactly one of sourceAmount (invoice sats) or targetAmount (sats to receive on-chain) for Lightning → Bitcoin swaps",
        );
      }
      return this.createLightningToBitcoinSwap({
        ...(options.sourceAmount != null
          ? { sourceAmountSats: Number(options.sourceAmount) }
          : { targetAmountSats: Number(options.targetAmount) }),
        targetAddress: options.targetAddress,
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
      });
    }

    // Lightning → EVM
    if (isLightning(sourceAsset) && isEvmToken(targetChain)) {
      if ((options.sourceAmount == null) === (options.targetAmount == null)) {
        throw new Error(
          "Provide exactly one of sourceAmount (sats over Lightning) or targetAmount (token units to receive) for Lightning → EVM swaps",
        );
      }
      return this.createLightningToEvmSwap({
        targetAddress: options.targetAddress,
        tokenAddress,
        evmChainId: Number(targetChain),
        sourceAmount:
          options.sourceAmount == null
            ? undefined
            : Number(options.sourceAmount),
        targetAmount:
          options.targetAmount == null
            ? undefined
            : BigInt(options.targetAmount),
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        bridgeParams,
      });
    }

    // Spark → EVM
    if (sourceAsset.chain === "Spark" && isEvmToken(targetChain)) {
      if ((options.sourceAmount == null) === (options.targetAmount == null)) {
        throw new Error(
          "Provide exactly one of sourceAmount (sats on Spark) or targetAmount (token units to receive) for Spark → EVM swaps",
        );
      }
      return this.createSparkToEvmSwap({
        targetAddress: options.targetAddress,
        tokenAddress,
        evmChainId: Number(targetChain),
        sourceAmount:
          options.sourceAmount == null
            ? undefined
            : Number(options.sourceAmount),
        targetAmount:
          options.targetAmount == null
            ? undefined
            : BigInt(options.targetAmount),
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        bridgeParams,
      });
    }

    // Bitcoin (on-chain) → EVM
    if (isBtcOnchain(sourceAsset) && isEvmToken(targetChain)) {
      return this.createBitcoinToEvmSwap({
        targetAddress: options.targetAddress,
        tokenAddress,
        evmChainId: Number(targetChain),
        sourceAmount:
          options.sourceAmount == null
            ? undefined
            : Number(options.sourceAmount),
        targetAmount:
          options.targetAmount == null
            ? undefined
            : BigInt(options.targetAmount),
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        bridgeParams,
      });
    }

    // Bitcoin (on-chain) → Arkade
    if (isBtcOnchain(sourceAsset) && isArkade(targetAsset)) {
      if (options.targetAmount == null) {
        throw new Error(
          "targetAmount (sats to receive on Arkade) is required for Bitcoin → Arkade swaps",
        );
      }
      return this.createBitcoinToArkadeSwap({
        satsReceive: Number(options.targetAmount),
        targetAddress: options.targetAddress,
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
      });
    }

    // EVM → Lightning. `targetAddress` carries the Lightning destination:
    // a BOLT11 invoice ("ln..."), an LNURL ("lnurl1..."), or a lightning
    // address ("user@domain").
    if (
      isEvmSwapSource(sourceChain, sourceTokenId) &&
      isLightning(targetAsset)
    ) {
      if (!options.userAddress && !options.gasless) {
        throw new Error(
          "userAddress is required for EVM → Lightning swaps (unless gasless)",
        );
      }
      const destination = options.targetAddress;
      const lower = destination.toLowerCase();
      const common = {
        tokenAddress: sourceTokenId,
        evmChainId: Number(sourceChain),
        userAddress: options.userAddress,
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        gasless: options.gasless,
        inboundBridgeParams,
      };

      if (!lower.startsWith("lnurl") && lower.startsWith("ln")) {
        if (options.sourceAmount != null) {
          throw new Error(
            "sourceAmount cannot be combined with a BOLT11 invoice destination (the invoice fixes the payout)",
          );
        }
        return this.createEvmToLightningSwap({
          lightningInvoice: destination,
          ...(options.targetAmount != null
            ? { targetAmountSats: Number(options.targetAmount) }
            : {}),
          ...common,
        });
      }

      if ((options.sourceAmount == null) === (options.targetAmount == null)) {
        throw new Error(
          "Provide exactly one of sourceAmount (token units to lock) or targetAmount (sats to receive over Lightning) for EVM → Lightning swaps",
        );
      }
      const amount =
        options.sourceAmount != null
          ? { sourceAmount: BigInt(options.sourceAmount) }
          : { targetAmountSats: Number(options.targetAmount) };

      if (lower.startsWith("lnurl")) {
        return this.createEvmToLightningSwap({
          lnurl: destination,
          ...amount,
          ...common,
        });
      }
      return this.createEvmToLightningSwap({
        lightningAddress: destination,
        ...amount,
        ...common,
      });
    }

    // EVM → Arkade
    if (isEvmSwapSource(sourceChain, sourceTokenId) && isArkade(targetAsset)) {
      if (!options.userAddress && !options.gasless) {
        throw new Error(
          "userAddress is required for EVM → Arkade swaps (unless gasless)",
        );
      }
      return this.createEvmToArkadeSwapGeneric({
        targetAddress: options.targetAddress,
        tokenAddress: sourceTokenId,
        evmChainId: Number(sourceChain),
        userAddress: options.userAddress ?? "",
        sourceAmount: options.sourceAmount
          ? BigInt(options.sourceAmount)
          : undefined,
        targetAmount:
          options.targetAmount == null
            ? undefined
            : Number(options.targetAmount),
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        gasless: options.gasless,
        inboundBridgeParams,
      });
    }

    // EVM → Bitcoin (on-chain)
    if (
      isEvmSwapSource(sourceChain, sourceTokenId) &&
      isBtcOnchain(targetAsset)
    ) {
      if (!options.userAddress && !options.gasless) {
        throw new Error(
          "userAddress is required for EVM → Bitcoin swaps (unless gasless)",
        );
      }
      return this.createEvmToBitcoinSwap({
        bitcoinPayout: options.bitcoinPayout,
        fundFromSwapId: options.fundFromSwapId,
        minimumRelayFeeRateSatPerVb: options.minimumRelayFeeRateSatPerVb,
        tokenAddress: sourceTokenId,
        evmChainId: Number(sourceChain),
        userAddress: options.userAddress ?? "",
        targetAddress: options.targetAddress,
        sourceAmount: options.sourceAmount
          ? BigInt(options.sourceAmount)
          : undefined,
        targetAmount:
          options.targetAmount == null
            ? undefined
            : Number(options.targetAmount),
        referralCode: options.referralCode,
        extraFees: options.extraFees,
        promoCode: options.promoCode,
        gasless: options.gasless,
        inboundBridgeParams,
      });
    }

    throw new Error(
      `Unsupported swap direction: ${sourceChain} → ${targetChain}`,
    );
  }

  /**
   * Creates a new Arkade-to-EVM swap via the generic chain-agnostic endpoint.
   *
   * Uses the `/swap/arkade/evm` endpoint which supports any ERC-20 token
   * reachable through 1inch aggregation. Returns coordinator address and
   * optional 1inch calldata for the redeem-and-swap flow.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * const result = await client.createArkadeToEvmSwapGeneric({
   *   targetAddress: "0x1234...",
   *   tokenAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC on Polygon
   *   evmChainId: 137,
   *   sourceAmount: 100000, // 100k sats
   * });
   * console.log("Fund:", result.response.btc_vhtlc_address);
   * console.log("Coordinator:", result.response.evm_coordinator_address);
   * ```
   */
  async createArkadeToEvmSwapGeneric(
    options: ArkadeToEvmSwapOptions,
  ): Promise<ArkadeToEvmSwapResult> {
    return createArkadeToEvmSwapGeneric(
      options,
      this.#getCreateContext(),
      await this.#rifClaimAddress(options),
    );
  }

  /**
   * Creates a new Bitcoin (on-chain) to EVM swap.
   *
   * Automatically derives swap parameters and increments the key index.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * const result = await client.createBitcoinToEvmSwap({
   *   targetAddress: "0x1234...",
   *   tokenAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC on Polygon
   *   evmChainId: 137,
   *   sourceAmount: 100000, // 100k sats
   * });
   * console.log("Send BTC to:", result.response.btc_htlc_address);
   * ```
   */
  async createBitcoinToEvmSwap(
    options: BitcoinToEvmSwapOptions,
  ): Promise<BitcoinToEvmSwapResult> {
    return createBitcoinToEvmSwap(
      options,
      this.#getCreateContext(),
      await this.#rifClaimAddress(options),
    );
  }

  // =========================================================================
  // Swap Creation - Bitcoin (on-chain) to Arkade
  // =========================================================================

  /**
   * Creates a new Bitcoin (on-chain) to Arkade swap.
   *
   * The user sends on-chain BTC to a Taproot HTLC address and receives
   * Arkade VTXOs after the server funds the Arkade VHTLC.
   *
   * Automatically derives swap parameters and increments the key index.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * const result = await client.createBitcoinToArkadeSwap({
   *   satsReceive: 100000, // 100k sats to receive on Arkade
   *   targetAddress: "ark1q...", // Arkade address
   * });
   * console.log("Send BTC to:", result.response.btc_htlc_address);
   * console.log("Amount to send:", result.response.source_amount, "sats");
   * ```
   */
  async createBitcoinToArkadeSwap(
    options: BitcoinToArkadeSwapOptions,
  ): Promise<BitcoinToArkadeSwapResult> {
    return createBitcoinToArkadeSwap(options, this.#getCreateContext());
  }

  // =========================================================================
  // Swap Creation - Lightning to Arkade
  // =========================================================================

  /**
   * Creates a new Lightning to Arkade swap.
   *
   * The user pays a Lightning invoice and receives Arkade VTXOs
   * after the server funds the Arkade VHTLC.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws {SwapVerificationError} if the server's invoice does not pay
   *   this swap's hash lock; do not pay it.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * // Provide exactly one of targetAmountSats (receive amount, fees added
   * // on top) or sourceAmountSats (invoice amount, fees deducted from it).
   * const result = await client.createLightningToArkadeSwap({
   *   targetAmountSats: 100000, // 100k sats to receive on Arkade
   *   targetAddress: "ark1q...", // Arkade address
   * });
   * console.log("Pay this invoice:", result.response.bolt11_invoice);
   * ```
   */
  async createLightningToArkadeSwap(
    options: LightningToArkadeSwapOptions,
  ): Promise<LightningToArkadeSwapResult> {
    return createLightningToArkadeSwap(options, this.#getCreateContext());
  }

  // =========================================================================
  // Swap Creation - Lightning to Bitcoin
  // =========================================================================

  /**
   * Creates a new Lightning to Bitcoin (on-chain) swap.
   *
   * The user pays a hold invoice; the server funds an on-chain HTLC that
   * `claim()` sweeps to `targetAddress`, which settles the invoice.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws {SwapVerificationError} if the server's hold invoice does not pay
   *   the hash of this swap's own secret. Nothing is stored; do not pay it.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * // Provide exactly one of targetAmountSats (receive amount, fees added
   * // on top) or sourceAmountSats (invoice amount, fees deducted from it).
   * const result = await client.createLightningToBitcoinSwap({
   *   targetAmountSats: 100000, // 100k sats to receive on-chain
   *   targetAddress: "bc1q...", // Bitcoin address
   * });
   * console.log("Pay this invoice:", result.response.bolt11_invoice);
   * ```
   */
  async createLightningToBitcoinSwap(
    options: LightningToBitcoinSwapOptions,
  ): Promise<LightningToBitcoinSwapResult> {
    return createLightningToBitcoinSwap(options, this.#getCreateContext());
  }

  // =========================================================================
  // Swap Creation - Lightning to EVM
  // =========================================================================

  /**
   * Creates a new Lightning to EVM swap.
   *
   * The user pays a hold invoice; the server funds an HTLCErc20 with the
   * same hash lock, and claiming it (gasless) reveals the preimage that
   * settles the held payment. If the swap fails before the claim, the
   * held payment is automatically returned when the hold expires — there
   * is no client-side refund action on this route.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws {SwapVerificationError} if the server's invoice does not pay
   *   this swap's hash lock; do not pay it.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * const result = await client.createLightningToEvmSwap({
   *   targetAddress: "0x1234...",
   *   tokenAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC on Polygon
   *   evmChainId: 137,
   *   sourceAmount: 100000, // 100k sats over Lightning
   * });
   * console.log("Pay this invoice:", result.response.bolt11_invoice);
   * ```
   */
  async createLightningToEvmSwap(
    options: LightningToEvmSwapOptions,
  ): Promise<LightningToEvmSwapResult> {
    return createLightningToEvmSwap(
      options,
      this.#getCreateContext(),
      await this.#rifClaimAddress(options),
    );
  }
  async createSparkToEvmSwap(
    options: SparkToEvmSwapOptions,
  ): Promise<SparkToEvmSwapResult> {
    return createSparkToEvmSwap(
      options,
      this.#getCreateContext(),
      await this.#rifClaimAddress(options),
    );
  }

  // =========================================================================
  // Swap Creation - Arkade to Lightning
  // =========================================================================

  /**
   * Creates a new Arkade to Lightning swap.
   *
   * The user locks Arkade VTXOs in the returned VHTLC
   * (`arkade_vhtlc_address`, `source_amount` sats); the server pays the
   * Lightning invoice and claims the VHTLC. On failure the locked VTXOs
   * come back via `refundSwap()` (collaborative, no locktime wait).
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws {SwapVerificationError} if the server's hash lock, invoice or
   *   VHTLC does not match: a hash lock that is not the payment hash of the
   *   invoice it pays, an invoice other than the supplied `lightningInvoice`,
   *   a VHTLC address that does not lock to that hash and this swap's refund
   *   key, or a script version this client cannot refund. Nothing is stored;
   *   do not fund the VHTLC.
   * @throws Error if `lightningInvoice` is not a BOLT11 invoice (before any
   *   request is made), or if the swap creation fails.
   *
   * @example
   * ```ts
   * // Destination is one of lightningInvoice (amount pinned by the
   * // invoice), or lightningAddress/lnurl plus one of sourceAmountSats
   * // (send-max) or targetAmountSats (exact payout).
   * const result = await client.createArkadeToLightningSwap({
   *   lightningAddress: "user@wallet.com",
   *   targetAmountSats: 100000,
   * });
   * console.log("Fund:", result.response.arkade_vhtlc_address);
   * console.log("Lock amount:", result.response.source_amount);
   * ```
   */
  async createArkadeToLightningSwap(
    options: ArkadeToLightningSwapOptions,
  ): Promise<ArkadeToLightningSwapResult> {
    return createArkadeToLightningSwap(options, this.#getCreateContext());
  }

  // =========================================================================
  // Swap Creation - Bitcoin to Lightning
  // =========================================================================

  /**
   * Creates a new Bitcoin (on-chain) to Lightning swap.
   *
   * The user sends `source_amount` sats to the returned HTLC address
   * (`btc_htlc_address`); after one confirmation the server pays the
   * Lightning invoice and claims the HTLC. On failure the coins come back
   * via `refundSwap()` once the HTLC's refund locktime has passed.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws {SwapVerificationError} if the server's hash lock, invoice or HTLC
   *   does not match: a hash lock that is not the payment hash of the invoice
   *   it pays, an invoice other than the supplied `lightningInvoice`, or an
   *   HTLC that does not lock to that hash and this swap's refund key on a
   *   script version this client can refund. Nothing is stored; do not fund
   *   the HTLC.
   * @throws Error if `lightningInvoice` is not a BOLT11 invoice (before any
   *   request is made), or if the swap creation fails.
   *
   * @example
   * ```ts
   * // Destination is one of lightningInvoice (amount pinned by the
   * // invoice), or lightningAddress/lnurl plus one of sourceAmountSats
   * // (send-max) or targetAmountSats (exact payout).
   * const result = await client.createBitcoinToLightningSwap({
   *   lightningAddress: "user@wallet.com",
   *   targetAmountSats: 100000,
   * });
   * console.log("Send BTC to:", result.response.btc_htlc_address);
   * console.log("Amount to send:", result.response.source_amount);
   * ```
   */
  async createBitcoinToLightningSwap(
    options: BitcoinToLightningSwapOptions,
  ): Promise<BitcoinToLightningSwapResult> {
    return createBitcoinToLightningSwap(options, this.#getCreateContext());
  }

  // =========================================================================
  // Swap Creation - EVM to Arkade
  // =========================================================================

  /**
   * Creates a new EVM-to-Arkade swap via the generic endpoint.
   *
   * Uses the chain-agnostic `/swap/evm/arkade` endpoint which supports any
   * ERC-20 token reachable through 1inch aggregation.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * const result = await client.createEvmToArkadeSwapGeneric({
   *   targetAddress: "ark1q...",
   *   tokenAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC on Polygon
   *   evmChainId: 137,
   *   userAddress: "0x1234...",
   *   sourceAmount: 100000000, // 100 USDC (6 decimals)
   * });
   * console.log("HTLC:", result.response.evm_htlc_address);
   * ```
   */
  async createEvmToArkadeSwapGeneric(
    options: EvmToArkadeSwapGenericOptions,
  ): Promise<EvmToArkadeSwapGenericResult> {
    return createEvmToArkadeSwapGeneric(options, this.#getCreateContext());
  }

  // =========================================================================
  // Swap Creation - EVM to Lightning
  // =========================================================================

  /**
   * Creates a new EVM-to-Lightning swap.
   *
   * The user locks an ERC-20 token in an HTLCErc20 (via the coordinator,
   * `fundSwap` / `fundSwapGasless`) locked to the invoice's payment hash;
   * the server pays the Lightning invoice and claims the HTLC with the
   * revealed preimage. On failure the locked tokens come back via
   * `refundSwap()` (collaborative, no locktime wait).
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws {SwapVerificationError} if the server's hash lock or invoice does
   *   not match the invoice supplied or resolved. Nothing is stored; do not
   *   fund it.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * // Destination is one of lightningInvoice (amount pinned by the
   * // invoice), or lightningAddress/lnurl plus one of sourceAmount
   * // (send-max, token units) or targetAmountSats (exact payout).
   * const result = await client.createEvmToLightningSwap({
   *   lightningAddress: "user@wallet.com",
   *   targetAmountSats: 100000,
   *   tokenAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC on Polygon
   *   evmChainId: 137,
   *   userAddress: "0x1234...",
   * });
   * console.log("HTLC:", result.response.evm_htlc_address);
   * console.log("Lock amount:", result.response.source_amount);
   * ```
   */
  async createEvmToLightningSwap(
    options: EvmToLightningSwapOptions,
  ): Promise<EvmToLightningSwapResult> {
    return createEvmToLightningSwap(options, this.#getCreateContext());
  }

  /**
   * Creates a new EVM-to-Bitcoin (on-chain) swap.
   *
   * Uses the chain-agnostic `/swap/evm/bitcoin` endpoint which supports any
   * ERC-20 token reachable through 1inch aggregation. The user locks tokens
   * in an EVM HTLC and receives BTC to an on-chain Taproot HTLC.
   *
   * @param options - The swap options.
   * @returns The swap response and parameters for storage.
   * @throws Error if the swap creation fails.
   *
   * @example
   * ```ts
   * const result = await client.createEvmToBitcoinSwap({
   *   tokenAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC on Polygon
   *   evmChainId: 137,
   *   userAddress: "0x1234...",
   *   sourceAmount: 100000000n, // 100 USDC (6 decimals)
   * });
   * console.log("EVM HTLC:", result.response.evm_htlc_address);
   * console.log("BTC HTLC:", result.response.btc_htlc_address);
   * ```
   */
  async createEvmToBitcoinSwap(
    options: EvmToBitcoinSwapOptions,
  ): Promise<EvmToBitcoinSwapResult> {
    if (options.bitcoinPayout && !this.#swapStorage)
      throw new Error("Bitcoin payments require persistent storage");
    const reused = options.fundFromSwapId
      ? await this.#expiredDepositAccount(options.fundFromSwapId, options)
      : undefined;
    const createOptions = { ...options, gaslessDepositor: reused?.address };
    const context = this.#getCreateContext();
    const created = await createEvmToBitcoinSwap(createOptions, {
      ...context,
      storeSwap: async (
        id,
        swapParams,
        response,
        target,
        bridge,
        commitments,
      ) => {
        if (options.bitcoinPayout) {
          const r = response as unknown as EvmToBitcoinSwapResult["response"];
          const network = (
            r.network === "bitcoin" ? "mainnet" : r.network
          ) as BitcoinNetwork;
          assertPaymentClaimWindow(network, r.btc_refund_locktime);
          const urls = this.#config.esploraUrl ?? DEFAULT_ESPLORA_URLS[network];
          const relayFloor =
            options.minimumRelayFeeRateSatPerVb ??
            (network === "regtest"
              ? 0
              : await this.#minimumRelayFeeRate(urls, network));
          if (
            relayFloor === undefined ||
            !Number.isFinite(relayFloor) ||
            relayFloor < 0
          )
            throw new Error(
              "Cannot verify Bitcoin relay policy before funding. Configure a relay-policy explorer or minimumRelayFeeRateSatPerVb.",
            );
          // Simulate the worst case the server may fund: the committed floors
          // plus the fee, with no surplus to raise the fee from. If the
          // committed fee cannot meet the relay minimum then, a claim might
          // never propagate, so refuse before anything is funded.
          const committed = commitments?.bitcoinPayout;
          if (!committed) throw new Error("Payment commitments are missing");
          const minimum =
            BigInt(committed.feeSats) +
            committed.recipients.reduce(
              (sum, recipient) => sum + BigInt(recipient.amountSats),
              0n,
            );
          try {
            buildOnchainClaimTransaction({
              fundingTxId: "00".repeat(32),
              fundingVout: 0,
              htlcAmount: minimum,
              hashLock: r.btc_hash_lock,
              userClaimPubKey: bytesToHex(swapParams.publicKey).slice(2),
              serverRefundPubKey: r.btc_server_refund_pk.replace(
                /^(02|03)(?=[0-9a-fA-F]{64}$)/,
                "",
              ),
              userSecretKey: bytesToHex(swapParams.secretKey),
              preimage: bytesToHex(swapParams.preimage),
              refundLocktime: r.btc_refund_locktime,
              destinationAddress: options.targetAddress,
              bitcoinPayout: committed,
              // The builder needs a positive rate; regtest has no relay floor.
              feeRateSatPerVb: Math.max(relayFloor, Number.MIN_VALUE),
              network,
              btcHtlcScriptVersion: r.btc_htlc_script_version,
            });
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            if (message.startsWith("Surplus cannot cover"))
              throw new Error(
                `Bitcoin payment fee is below the relay minimum of ${relayFloor} sat/vB. Increase it before funding.`,
              );
            throw error;
          }
        }
        // A reused account's key is pinned in the same write as the swap, as
        // a refund continuation does, so funding and refunds sign with it.
        await context.storeSwap(id, swapParams, response, target, bridge, {
          ...commitments,
          evmDepositor: reused && {
            keyIndex: reused.keyIndex,
            secretKey: reused.privateKey,
          },
        });
        // One retry per expired swap: a second would share the deposit.
        if (reused && options.fundFromSwapId && this.#swapStorage) {
          const old = await this.#swapStorage.get(options.fundFromSwapId);
          if (old) await this.#swapStorage.store({ ...old, supersededBy: id });
        }
      },
    });
    return created;
  }

  /**
   * The deposit account of an expired, never-funded gasless swap, for
   * {@link EvmToBitcoinSwapOptions.fundFromSwapId}. It must be this client's
   * per-swap account on the same chain and token, and no lock may exist.
   */
  async #expiredDepositAccount(
    swapId: string,
    options: EvmToBitcoinSwapOptions,
  ): Promise<{ address: string; privateKey: string; keyIndex?: number }> {
    if (!options.gasless)
      throw new Error("Only a gasless swap can reuse a deposit account");
    if (!this.#swapStorage)
      throw new Error("Reusing a deposit account requires persistent storage");
    const local = await this.#swapStorage.get(swapId);
    if (!local) throw new Error(`Swap ${swapId} is not stored by this client`);
    if (local.supersededBy)
      throw new Error(
        `Swap ${swapId} was already retried as ${local.supersededBy}; continue that payment instead`,
      );
    // A funding this client sent may still land; its deposit is not idle.
    if (local.evmFundingUserOpHash || local.evmFundTxid)
      throw new Error(`Swap ${swapId} has a funding attempt on record`);
    if (options.inboundBridgeParams)
      throw new Error("A bridged swap cannot reuse a deposit account");
    const old = await this.getSwap(swapId);
    const terms = local.evmFundingTerms;
    const source = (
      old as { source_token?: { token_id?: string; chain?: string } }
    ).source_token;
    if (
      !("gasless" in old) ||
      !old.gasless ||
      source?.token_id?.toLowerCase() !== options.tokenAddress.toLowerCase() ||
      String(source?.chain) !== String(options.evmChainId) ||
      (terms &&
        (terms.sourceToken.toLowerCase() !==
          options.tokenAddress.toLowerCase() ||
          terms.chainId !== options.evmChainId))
    )
      throw new Error(
        `Swap ${swapId} is not a gasless swap of the same token and chain`,
      );
    // Only an expired swap that nothing locked: its deposit is still idle.
    if (
      old.status !== "expired" ||
      ("evm_fund_txid" in old && old.evm_fund_txid)
    )
      throw new Error(`Swap ${swapId} has not expired unfunded`);
    const account = await this.getSwapDepositorKey(swapId);
    if (account.keyIndex === undefined)
      throw new Error(
        `Swap ${swapId} was funded from a shared or external account`,
      );
    return account;
  }

  // =========================================================================
  // Coordinator Funding (EVM-to-BTC via DEX + HTLC)
  // =========================================================================

  /**
   * Gets Permit2-based call data to fund an EVM-to-BTC swap via the HTLCCoordinator.
   *
   * Uses Permit2 for gasless token approval: the user signs an off-chain EIP-712
   * message instead of submitting a separate `approve` tx to the source token.
   *
   * The returned `approve` is a one-time max approval of the source token to the
   * Permit2 contract (can be skipped if already approved). The `executeAndCreate`
   * calldata includes the Permit2 signature and can be submitted by anyone (relayer).
   *
   * @param swapId - The UUID of the swap
   * @param chainId - The EVM chain ID (e.g. 137 for Polygon, 1 for Ethereum)
   * @returns The approve (token → Permit2) and executeAndCreateWithPermit2 call data
   *
   * @example
   * ```ts
   * const funding = await client.getCoordinatorFundingCallDataPermit2(swap.response.id, 137);
   *
   * // Step 1: One-time approve source token to Permit2 (can skip if already done)
   * await wallet.sendTransaction({ to: funding.approve.to, data: funding.approve.data });
   *
   * // Step 2: Execute swap + create HTLC (signed via Permit2)
   * await wallet.sendTransaction({ to: funding.executeAndCreate.to, data: funding.executeAndCreate.data });
   * ```
   */
  async getCoordinatorFundingCallDataPermit2(
    swapId: string,
    chainId: number,
    options?: {
      /** Pins on top of the swap's recorded funding terms. */
      funding?: FundingPins;
    },
  ): Promise<Permit2SignedFundingCallData> {
    // 1. Look up stored swap to get the secret key for signing
    const storedSwap = await this.getStoredSwap(swapId);
    if (!storedSwap) {
      throw new Error(
        `Swap ${swapId} not found in local storage. Cannot sign Permit2 message without the secret key.`,
      );
    }

    const swap = await this.getSwap(swapId);

    if (
      swap.direction !== "evm_to_arkade" &&
      swap.direction !== "evm_to_bitcoin" &&
      swap.direction !== "evm_to_lightning"
    ) {
      throw new Error(
        `Expected an EVM-sourced swap, got ${swap.direction}. Permit2 fund method is for EVM-sourced swaps.`,
      );
    }

    // 2. Fetch Permit2 funding data from server
    const baseUrl = this.#config.baseUrl.replace(/\/$/, "");
    const url = `${baseUrl}/swap/${swapId}/swap-and-lock-calldata-permit2`;

    const resp = await fetch(url, {
      headers: this.#apiHeaders(),
    });
    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(
        `Failed to get Permit2 funding data: ${resp.status} ${body}`,
      );
    }

    const serverData = (await resp.json()) as {
      coordinator_address: string;
      htlc_kind?: string;
      htlc_version?: number;
      permit2_address: string;
      source_token_address: string;
      source_amount: string;
      lock_token_address: string;
      preimage_hash: string;
      claim_address: string;
      timelock: number;
      calls: Array<{ target: string; value: string; call_data: string }>;
      calls_hash: string;
      depositor_delegation?: string | null;
    };
    // Spender, lock, tokens, amount and calls are bound to the swap's
    // recorded terms before anything is signed, and signed from them.
    const checked = await this.#checkedFunding(
      swapId,
      serverData,
      chainId,
      options?.funding,
    );

    // 3. Generate random Permit2 nonce and deadline
    const nonceBytes = new Uint8Array(32);
    crypto.getRandomValues(nonceBytes);
    const nonce = BigInt(
      `0x${Array.from(nonceBytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")}`,
    );
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60); // 30 minutes

    const sourceAmount = checked.sourceAmount;

    // 4. Build the EIP-712 digest. The witness binds the lock's refund
    // address: the depositor from HTLCErc20 v7 / HTLCNative v2, the
    // coordinator before.
    const evmKey = await this.#getFundingEvmSigningKey(
      storedSwap,
      (swap as { gasless?: boolean }).gasless,
    );
    const depositorAddress = deriveEvmAddress(evmKey);
    const digest = buildPermit2FundingDigest({
      chainId,
      coordinatorAddress: checked.coordinator,
      sourceToken: checked.sourceToken,
      sourceAmount,
      preimageHash: checked.preimageHash,
      lockToken: checked.lockToken,
      claimAddress: checked.claimAddress,
      refundAddress: permit2RefundAddress(
        checkedRefundContext(checked),
        depositorAddress,
      ),
      timelock: checked.timelock,
      callsHash: checked.callsHash,
      nonce,
      deadline,
    });

    // 5. Sign with the key belonging to this deposit (including legacy shared accounts).
    // Kernel-delegated depositors get the ERC-1271 envelope, plain EOAs a
    // compact r || s || v signature.
    const delegated = await this.#isKernelDelegated(
      depositorAddress,
      chainId,
      this.#delegationHintFor(
        swap as { client_evm_address?: string | null },
        depositorAddress,
        serverData.depositor_delegation,
      ),
    );
    const compactSignature = this.#signDepositorDigest(
      evmKey,
      depositorAddress,
      chainId,
      digest,
      delegated,
    );

    // 6. Build calls array for the coordinator
    const calls = checked.calls;

    // 7. Encode executeAndCreateWithPermit2 calldata
    const encoded = encodeExecuteAndCreateWithPermit2(checked.coordinator, {
      calls,
      preimageHash: checked.preimageHash,
      token: checked.lockToken,
      claimAddress: checked.claimAddress,
      timelock: checked.timelock,
      depositor: depositorAddress,
      sourceToken: checked.sourceToken,
      sourceAmount,
      nonce,
      deadline,
      signature: compactSignature,
    });

    // 8. Build approve: source token → Permit2 (max uint256, one-time)
    const maxUint256 = BigInt(
      "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
    );
    const approve = encodeApproveCallData(
      checked.sourceToken,
      PERMIT2_ADDRESS,
      maxUint256,
    );

    return {
      approve: {
        to: approve.to,
        data: approve.data,
      },
      executeAndCreate: {
        to: encoded.to,
        data: encoded.data,
      },
    };
  }

  /**
   * Get unsigned Permit2 funding parameters for the sovereign flow.
   *
   * Returns the EIP-712 typed data structure and all parameters needed
   * for the user's browser wallet to sign via `signTypedData` and then
   * encode + submit the `executeAndCreateWithPermit2` transaction.
   *
   * Unlike `getCoordinatorFundingCallDataPermit2`, this method does NOT
   * sign the Permit2 message — the caller is responsible for obtaining
   * the signature from the user's wallet.
   *
   * @param swapId - The UUID of the swap
   * @param chainId - The EVM chain ID
   * @returns Unsigned Permit2 funding data including typed data for signing
   *
   * @example
   * ```ts
   * const params = await client.getPermit2FundingParamsUnsigned(swapId, chainId);
   *
   * // In the browser with wagmi/viem:
   * const signature = await walletClient.signTypedData(params.typedData);
   *
   * // Encode the final calldata
   * const calldata = encodeExecuteAndCreateWithPermit2(
   *   params.coordinatorAddress,
   *   {
   *     calls: params.calls,
   *     preimageHash: params.preimageHash,
   *     token: params.lockTokenAddress,
   *     claimAddress: params.claimAddress,
   *     timelock: params.timelock,
   *     depositor: userWalletAddress,
   *     sourceToken: params.sourceTokenAddress,
   *     sourceAmount: params.sourceAmount,
   *     nonce: params.nonce,
   *     deadline: params.deadline,
   *     signature,
   *     depositorCode: (await publicClient.getCode({ address: userWalletAddress })) ?? "0x",
   *   },
   * );
   * ```
   */
  async getPermit2FundingParamsUnsigned(
    swapId: string,
    chainId: number,
    /**
     * The address that will sign the Permit2 and fund the lock. Required on
     * HTLCErc20 v7 / HTLCNative v2, whose witness binds it as the lock's
     * refund address; older deployments bind the coordinator and ignore it.
     */
    depositorAddress?: string,
    options?: {
      /** Pins on top of the swap's recorded funding terms. */
      funding?: FundingPins;
    },
  ): Promise<UnsignedPermit2FundingData> {
    const swap = await this.getSwap(swapId);

    if (
      swap.direction !== "evm_to_arkade" &&
      swap.direction !== "evm_to_bitcoin" &&
      swap.direction !== "evm_to_lightning"
    ) {
      throw new Error(
        `Expected an EVM-sourced swap, got ${swap.direction}. Permit2 fund method is for EVM-sourced swaps.`,
      );
    }

    // Fetch Permit2 funding data from server
    const baseUrl = this.#config.baseUrl.replace(/\/$/, "");
    const url = `${baseUrl}/swap/${swapId}/swap-and-lock-calldata-permit2`;

    const resp = await fetch(url, {
      headers: this.#apiHeaders(),
    });
    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(
        `Failed to get Permit2 funding data: ${resp.status} ${body}`,
      );
    }

    const serverData = (await resp.json()) as {
      coordinator_address: string;
      htlc_kind?: string;
      htlc_version?: number;
      permit2_address: string;
      source_token_address: string;
      source_amount: string;
      lock_token_address: string;
      preimage_hash: string;
      claim_address: string;
      timelock: number;
      calls: Array<{ target: string; value: string; call_data: string }>;
      calls_hash: string;
    };
    // Bound to the swap's recorded terms; what is returned is built from
    // them, so a caller signing it signs only for this swap's lock.
    const checked = await this.#checkedFunding(
      swapId,
      serverData,
      chainId,
      options?.funding,
    );

    // Generate random Permit2 nonce and deadline
    const nonceBytes = new Uint8Array(32);
    crypto.getRandomValues(nonceBytes);
    const nonce = BigInt(
      `0x${Array.from(nonceBytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")}`,
    );
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60); // 30 minutes

    const sourceAmount = checked.sourceAmount;
    const calls = checked.calls;

    // Build EIP-712 typed data for wallet signing
    const lockSender = permit2RefundAddress(
      checkedRefundContext(checked),
      depositorAddress,
    );
    const fundingParams = {
      chainId,
      coordinatorAddress: checked.coordinator,
      sourceToken: checked.sourceToken,
      sourceAmount,
      preimageHash: checked.preimageHash,
      lockToken: checked.lockToken,
      claimAddress: checked.claimAddress,
      refundAddress: lockSender,
      timelock: checked.timelock,
      callsHash: checked.callsHash,
      nonce,
      deadline,
    };

    const typedData = buildPermit2TypedData(fundingParams);

    return {
      coordinatorAddress: checked.coordinator,
      /** The lock's sender: the depositor on HTLCErc20 v7 / HTLCNative v2, the coordinator before. */
      lockSender,
      htlcAddress: checked.htlcAddress,
      sourceTokenAddress: checked.sourceToken,
      sourceAmount,
      lockTokenAddress: checked.lockToken,
      preimageHash: checked.preimageHash,
      claimAddress: checked.claimAddress,
      timelock: checked.timelock,
      calls,
      callsHash: checked.callsHash,
      nonce,
      deadline,
      typedData,
    };
  }

  /**
   * Fund an EVM-sourced swap using an external wallet (e.g. MetaMask).
   *
   * Handles the full flow:
   * 1. Check ERC-20 allowance to Permit2 — approve if insufficient
   * 2. Sign the Permit2 EIP-712 typed data
   * 3. Encode and send the `executeAndCreateWithPermit2` transaction
   * 4. Wait for the transaction receipt
   *
   * @param swapId - The UUID of the swap
   * @param signer - An {@link EvmSigner} wrapping the user's wallet
   * @param options - Optional CCTP-path tuning: `maxFee` caps the
   *                  CCTP fast-transfer fee (defaults to the
   *                  IRIS-quoted value); `onProgress` receives
   *                  per-phase updates during the CCTP flow;
   *                  `signal` aborts the attestation wait. All
   *                  three are ignored when the swap takes the
   *                  direct-Permit2 path.
   * @returns The funding transaction hash, plus an optional `cctp`
   *          object with `burnTxHash`, `userOpHash`, and
   *          `smartAccountAddress` when the CCTP path ran.
   *
   * @example
   * ```ts
   * // Wrap wagmi/viem into an EvmSigner
   * const signer: EvmSigner = {
   *   address: walletClient.account.address,
   *   chainId: walletClient.chain.id,
   *   getCode: async (address) => (await publicClient.getCode({ address })) ?? "0x",
   *   signTypedData: (td) => walletClient.signTypedData({ ...td, account: walletClient.account }),
   *   sendTransaction: (tx) => walletClient.sendTransaction({ to: tx.to, data: tx.data, value: tx.value, type: tx.type, chain, gas: tx.gas }),
   *   waitForReceipt: (hash) => publicClient.waitForReceipt({ hash }),
   *   getTransaction: (hash) => publicClient.getTransaction({ hash }),
   *   call: (tx) => publicClient.call(tx),
   *   getBalance: (address) => publicClient.getBalance({ address }),
   * };
   *
   * const { txHash } = await client.fundSwap(swapId, signer);
   * ```
   */
  async fundSwap(
    swapId: string,
    signer: EvmSigner,
    options?: {
      /** CCTP fast-transfer fee cap in USDC units. Only consulted on
       *  the CCTP path; defaults to the IRIS-quoted fee. */
      maxFee?: bigint;
      /** Progress callback for the CCTP flow. Ignored on direct path. */
      onProgress?: (step: CctpProgressStep) => void;
      /** Abort signal — cancels the CCTP attestation wait. */
      signal?: AbortSignal;
      /**
       * Reports the source amount the server quoted for this attempt, in the
       * source token's smallest unit, before the wallet prompts for the
       * Permit2 signature (and again should the server re-quote between the
       * approval and the signature). A payout-pinned EVM → Lightning swap is
       * priced afresh on every attempt, so this can differ from the amount
       * stored on the swap. Ignored on the CCTP path.
       */
      onQuote?: (quote: {
        sourceAmount: bigint;
        sourceTokenAddress: string;
      }) => void;
      /**
       * Pins on top of the swap's recorded funding terms: allowed call
       * targets, a higher input limit, a relay fee cap (default 0).
       */
      funding?: FundingPins;
    },
  ): Promise<{ txHash: string; cctp?: CctpFundSwapResult }> {
    // A native lock (RBTC on Rootstock) is one payable transaction to the
    // native HTLC: no token approval, no Permit2, no server calldata.
    // The lock family is pinned on the swap at creation.
    {
      const stored = await this.#swapStorage?.get(swapId);
      const response =
        stored?.response ??
        (await this.getSwap(swapId, { updateStorage: true }));
      if (
        (response.direction === "evm_to_lightning" ||
          response.direction === "evm_to_arkade" ||
          response.direction === "evm_to_bitcoin") &&
        response.evm_htlc_kind === "native"
      ) {
        const txHash = await this.#fundNativeLock(
          swapId,
          response,
          signer,
          options?.onQuote,
        );
        return { txHash };
      }
      // Burning on Solana needs a Solana wallet, not an EVM signer.
      if (
        (response as { bridge_source_chain?: string }).bridge_source_chain ===
        "Solana"
      ) {
        throw new Error(
          `Swap ${swapId} is funded from Solana; use fundSwapFromSolana with a Solana wallet.`,
        );
      }
    }

    // Dispatch the CCTP-inbound path only for chains the backend does
    // NOT accept as a direct swap source (Optimism, Base, Linea, …).
    // Ethereum / Polygon / Arbitrum fund via Permit2 on the source
    // chain even though they're CCTP-supported. Source asset must be
    // native USDC for the chain — otherwise CCTP isn't viable and we
    // surface a clear error instead of silently burning the wrong
    // token through TokenMessenger.
    if (isCctpOnlySource(signer.chainId)) {
      const stored = await this.#swapStorage?.get(swapId);
      const swapResponse =
        stored?.response ??
        (await this.getSwap(swapId, { updateStorage: true }));
      const source = cctpMetaForChainId(signer.chainId);
      // Checked before anything is burned: the settlement refuses calldata
      // locking under any other hash, and USDC burned for it would be left
      // in the account.
      const expected = {
        ...this.#fundingExpectation(swapId, stored),
        pins: options?.funding,
      };
      await this.#ensureClientHashLock(
        swapId,
        evmHashLockOf(swapResponse),
        "swap",
      );

      // CCTP-inbound swaps are stored against post-hop Arbitrum USDC
      // (`source_token` reports the Arbitrum address), so we validate
      // against the `bridge_source_*` fields the backend sets when the
      // swap was created through the CCTP path. If those are missing
      // the swap wasn't created for a CCTP-inbound flow — reject rather
      // than silently burn USDC through the TokenMessenger.
      const bridgeSourceChain = (
        swapResponse as { bridge_source_chain?: string }
      ).bridge_source_chain;
      const bridgeSourceToken = (
        swapResponse as { bridge_source_token_address?: string }
      ).bridge_source_token_address;
      if (!bridgeSourceChain || !bridgeSourceToken) {
        throw new Error(
          `fundSwap on chain ${signer.chainId} expects a CCTP-inbound swap but the swap has no bridge_source_chain set. ` +
            `Was the swap created against native USDC on a CCTP-only chain?`,
        );
      }
      if (bridgeSourceChain !== source.name) {
        throw new Error(
          `fundSwap signer is on ${source.name} but the swap was created for bridge source ${bridgeSourceChain}.`,
        );
      }
      if (bridgeSourceToken.toLowerCase() !== source.usdc.toLowerCase()) {
        throw new Error(
          `fundSwap on ${source.name} requires native USDC (${source.usdc}), but swap's bridge_source_token_address is ${bridgeSourceToken}. ` +
            `Only native USDC is bridgeable via CCTP.`,
        );
      }

      const rawAmount = (swapResponse as { source_amount?: number | string })
        .source_amount;
      if (rawAmount === undefined) {
        throw new Error(
          `Swap ${swapId} has no source_amount — cannot route CCTP fund.`,
        );
      }
      const amount = BigInt(rawAmount);

      const destination = cctpMetaForChainId(42161);

      // A burn recorded by an interrupted attempt: resume at the
      // attestation instead of burning the USDC a second time. The swap must
      // still be unfunded, or the settlement already landed.
      const recordedBurn = stored?.cctpBurnTxid as `0x${string}` | undefined;
      if (recordedBurn) {
        const fresh = await this.getSwap(swapId, { updateStorage: true });
        if (fresh.status !== "pending") {
          throw new Error(
            `Swap ${swapId} is already ${fresh.status}; its CCTP burn ${recordedBurn} was settled.`,
          );
        }
      }

      // Only a new burn uses the fee, so resuming one must not depend on the
      // fee service being reachable.
      const maxFee = recordedBurn
        ? 0n
        : (options?.maxFee ??
          computeCctpFastFee(
            await getCachedCctpFee({
              sourceDomain: source.domain,
              destinationDomain: destination.domain,
            }),
            amount,
          ));

      const cctp = await this.cctpInbound.fundSwap({
        swapId,
        expected,
        signer,
        ownerSigner: await this.#depositorOwnerSigner(
          swapResponse,
          signer,
          "Create the swap with `gasless: true` to settle through the SDK's key.",
        ),
        burnTxHash: recordedBurn,
        onBurn: (burnTxHash) => this.#recordCctpBurn(swapId, burnTxHash),
        amount,
        maxFee,
        onProgress: options?.onProgress,
        signal: options?.signal,
      });
      // A hint for a later refund or rehash, which check its receipt.
      if (cctp.transactionHash) {
        await this.#recordEvmFunding(swapId, { txid: cctp.transactionHash });
      }
      return { txHash: cctp.transactionHash ?? cctp.userOpHash, cctp };
    }

    // Direct Permit2 path — Ethereum, Polygon, Arbitrum, or any other
    // chain `signer.chainId` specifies. Unchanged from the original
    // behaviour.

    // 1. Fetch Permit2 funding params
    const funding = await this.getPermit2FundingParamsUnsigned(
      swapId,
      signer.chainId,
      signer.address,
      { funding: options?.funding },
    );
    options?.onQuote?.({
      sourceAmount: funding.sourceAmount,
      sourceTokenAddress: funding.sourceTokenAddress,
    });

    const tokenAddress = funding.sourceTokenAddress;
    const permit2 = PERMIT2_ADDRESS;

    // 2. Check balance — fail early before burning gas on approve/execute
    const balanceCall = encodeBalanceOfCall(tokenAddress, signer.address);
    const balanceResult = await signer.call({
      to: balanceCall.to,
      data: balanceCall.data,
    });
    const balance = decodeUint256(balanceResult);
    if (balance < funding.sourceAmount) {
      throw new Error(
        `Insufficient token balance: have ${balance}, need ${funding.sourceAmount}`,
      );
    }

    // 3. Check allowance to Permit2 — approve if insufficient
    const allowanceCall = encodeAllowanceCall(
      tokenAddress,
      signer.address,
      permit2,
    );
    const allowanceResult = await signer.call({
      to: allowanceCall.to,
      data: allowanceCall.data,
    });
    const allowance = decodeUint256(allowanceResult);

    if (allowance < funding.sourceAmount) {
      // Send approve(Permit2, max)
      const approveData = encodeMaxApproveData(tokenAddress, permit2);
      const approveTxHash = await signer.sendTransaction({
        to: approveData.to,
        data: approveData.data,
        gas: 100_000n,
      });

      const approveReceipt = await signer.waitForReceipt(approveTxHash);
      if (approveReceipt.status !== "success") {
        const reason = await getRevertReason(
          signer,
          approveTxHash,
          approveReceipt.blockNumber,
        );
        throw new Error(`Token approval failed: ${reason}`);
      }
    }

    // 4. Re-fetch fresh funding params (1inch quotes expire quickly)
    const freshFunding = await this.getPermit2FundingParamsUnsigned(
      swapId,
      signer.chainId,
      signer.address,
      { funding: options?.funding },
    );
    if (freshFunding.sourceAmount !== funding.sourceAmount) {
      options?.onQuote?.({
        sourceAmount: freshFunding.sourceAmount,
        sourceTokenAddress: freshFunding.sourceTokenAddress,
      });
    }

    // 5. Sign the Permit2 EIP-712 typed data
    const signature = await signer.signTypedData(freshFunding.typedData);

    // Only parity-form signatures need classification. Unknown code must not
    // reject or rewrite opaque ERC-1271 bytes; simulation remains authoritative.
    let depositorCode: string | undefined;
    if (/^0x[0-9a-fA-F]{128}0[01]$/.test(signature) && signer.getCode) {
      try {
        depositorCode = await signer.getCode(signer.address);
      } catch {
        // Preserve the original signature when the optional reader is unavailable.
        // Do not mask a subsequent funding simulation error with a code-read error.
      }
    }

    // 6. Encode executeAndCreateWithPermit2 calldata
    const encoded = encodeExecuteAndCreateWithPermit2(
      freshFunding.coordinatorAddress,
      {
        calls: freshFunding.calls,
        preimageHash: freshFunding.preimageHash,
        token: freshFunding.lockTokenAddress,
        claimAddress: freshFunding.claimAddress,
        timelock: freshFunding.timelock,
        depositor: signer.address,
        sourceToken: freshFunding.sourceTokenAddress,
        sourceAmount: freshFunding.sourceAmount,
        nonce: freshFunding.nonce,
        deadline: freshFunding.deadline,
        signature,
        depositorCode,
      },
    );

    // 7. Simulate before sending to catch reverts without burning gas
    await simulateTransaction(signer, encoded, "Funding transaction");

    // 8. Send the funding transaction, then see it through
    const txHash = await signer.sendTransaction({
      to: encoded.to,
      data: encoded.data,
      gas: await gasLimitFor(signer, encoded, PERMIT2_FUND_GAS),
    });
    const mined = await this.#awaitFunding(
      swapId,
      signer,
      txHash,
      encoded,
      {
        htlcAddress: freshFunding.htlcAddress,
        preimageHash: freshFunding.preimageHash,
        claimAddress: freshFunding.claimAddress,
        coordinatorAddress: freshFunding.coordinatorAddress,
        lockSender: freshFunding.lockSender,
        token: freshFunding.lockTokenAddress,
      },
      { forgetFailed: true },
    );
    return { txHash: mined };
  }

  /**
   * Fund a swap created with USDC on Solana as its source: burns the USDC on
   * Solana through CCTP with the user's wallet, waits for Circle's
   * attestation, then settles on Arbitrum with one paymaster-sponsored UserOp
   * (`receiveMessage` + Permit2 approval + HTLC creation).
   *
   * The Arbitrum side is always this client's key, so the swap must have been
   * created `gasless`. The burn is recorded on the stored swap as soon as the
   * wallet sends it; calling this again for a still-pending swap resumes from
   * that burn instead of burning twice, and
   * {@link recoverCctpInboundSwap} uses it if the settlement never lands.
   *
   * @param swapId - The UUID of the swap
   * @param signer - The user's Solana wallet, see {@link SolanaSigner}
   * @param options.rpcUrl - Solana JSON-RPC URL; defaults to the one set with
   *   `withSolanaRpcUrl` on the builder
   * @param options.maxFee - CCTP fast-transfer fee cap in USDC units;
   *   defaults to the IRIS-quoted fee
   * @param options.priorityFeeMicroLamports - Solana priority fee per compute
   *   unit; defaults to recent network fees
   * @returns The Arbitrum settlement tx hash (or UserOp hash) and the burn
   */
  async fundSwapFromSolana(
    swapId: string,
    signer: SolanaSigner,
    options?: {
      rpcUrl?: string;
      maxFee?: bigint;
      priorityFeeMicroLamports?: bigint;
      onProgress?: (step: SolanaCctpProgressStep) => void;
      signal?: AbortSignal;
      /**
       * Pins on top of the swap's recorded funding terms: allowed call
       * targets, a higher input limit, a relay fee cap (default 0).
       */
      funding?: FundingPins;
    },
  ): Promise<{ txHash: string; cctp: CctpFundSwapFromSolanaResult }> {
    const rpcUrl = options?.rpcUrl ?? this.#config.solanaRpcUrl;
    if (!rpcUrl) {
      throw new Error(
        "Funding from Solana needs a Solana RPC URL. Pass `rpcUrl` or call `.withSolanaRpcUrl(url)` on the ClientBuilder.",
      );
    }
    const stored = await this.#swapStorage?.get(swapId);
    const swapResponse =
      stored?.response ?? (await this.getSwap(swapId, { updateStorage: true }));
    // Checked before anything is burned (see fundSwap's CCTP path).
    const expected = {
      ...this.#fundingExpectation(swapId, stored),
      pins: options?.funding,
    };
    await this.#ensureClientHashLock(
      swapId,
      evmHashLockOf(swapResponse),
      "swap",
    );
    const bridge = swapResponse as {
      bridge_source_chain?: string;
      bridge_source_token_address?: string;
      source_amount?: number | string;
    };
    if (bridge.bridge_source_chain !== "Solana") {
      throw new Error(
        `Swap ${swapId} is not funded from Solana (bridge source: ${bridge.bridge_source_chain ?? "none"}).`,
      );
    }
    if (
      bridge.bridge_source_token_address &&
      bridge.bridge_source_token_address !== USDC_ADDRESSES.Solana
    ) {
      throw new Error(
        `fundSwapFromSolana requires native USDC (${USDC_ADDRESSES.Solana}), but the swap's bridge_source_token_address is ${bridge.bridge_source_token_address}.`,
      );
    }
    if (bridge.source_amount === undefined) {
      throw new Error(
        `Swap ${swapId} has no source_amount — cannot route CCTP fund.`,
      );
    }
    const amount = BigInt(bridge.source_amount);

    // A burn recorded by an interrupted attempt: resume from it instead of
    // burning the USDC a second time, if the swap is still unfunded.
    const recordedBurn = stored?.cctpBurnTxid;
    if (recordedBurn) {
      const fresh = await this.getSwap(swapId, { updateStorage: true });
      if (fresh.status !== "pending") {
        throw new Error(
          `Swap ${swapId} is already ${fresh.status}; its CCTP burn ${recordedBurn} was settled.`,
        );
      }
    }

    // Only a new burn uses the fee, so resuming one must not depend on the
    // fee service being reachable.
    const maxFee = recordedBurn
      ? 0n
      : (options?.maxFee ??
        computeCctpFastFee(
          await getCachedCctpFee({
            sourceDomain: CCTP_DOMAINS.Solana,
            destinationDomain: CCTP_DOMAINS.Arbitrum,
          }),
          amount,
        ));

    const { cctpFundSwapFromSolana } = await import(
      "./cctp-inbound/solana/fundSwap.js"
    );
    // Built through the namespace so a missing AA config fails clearly.
    const { aa } = this.cctpInbound;
    const cctp = await cctpFundSwapFromSolana(
      { apiClient: this.#apiClient, aa },
      {
        swapId,
        expected,
        signer,
        ownerSigner: await this.#depositorOwnerSigner(
          swapResponse,
          undefined,
          "A swap funded from Solana must be created with `gasless: true`.",
        ),
        rpcUrl,
        burnSignature: recordedBurn,
        burnLastValidBlockHeight: stored?.cctpBurnLastValidBlockHeight,
        onBurn: (burnSignature, lastValidBlockHeight) =>
          this.#recordCctpBurn(swapId, burnSignature, lastValidBlockHeight),
        amount,
        maxFee,
        priorityFeeMicroLamports: options?.priorityFeeMicroLamports,
        onProgress: options?.onProgress,
        signal: options?.signal,
      },
    );
    if (cctp.transactionHash) {
      await this.#recordEvmFunding(swapId, { txid: cctp.transactionHash });
    }
    return { txHash: cctp.transactionHash ?? cctp.userOpHash, cctp };
  }

  /**
   * The USDC balance (6 decimals) of a Solana wallet: what its USDC
   * associated token account holds, the account {@link fundSwapFromSolana}
   * burns from. `0n` when the wallet has none.
   *
   * @param owner - The wallet's public key (base58)
   * @param options.rpcUrl - Solana JSON-RPC URL; defaults to the one set with
   *   `withSolanaRpcUrl` on the builder
   */
  async getSolanaUsdcBalance(
    owner: string,
    options?: { rpcUrl?: string },
  ): Promise<bigint> {
    const rpcUrl = options?.rpcUrl ?? this.#config.solanaRpcUrl;
    if (!rpcUrl) {
      throw new Error(
        "Reading a Solana balance needs a Solana RPC URL. Pass `rpcUrl` or call `.withSolanaRpcUrl(url)` on the ClientBuilder.",
      );
    }
    const [{ deriveAssociatedTokenAccount }, { getTokenAccountAmount }] =
      await Promise.all([
        import("./cctp-inbound/solana/burn.js"),
        import("./cctp-inbound/solana/rpc.js"),
      ]);
    return getTokenAccountAmount(rpcUrl, deriveAssociatedTokenAccount(owner));
  }

  /**
   * Fund a native lock directly with `HTLCNative.create` and the quoted
   * amount as the transaction value. The amount is
   * pinned on the swap (`evm_expected_sats`, in wei): there is no DEX leg,
   * so nothing is re-quoted at funding time.
   */
  async #fundNativeLock(
    swapId: string,
    swap:
      | EvmToLightningSwapResponse
      | EvmToArkadeSwapResponse
      | EvmToBitcoinSwapResponse,
    signer: EvmSigner,
    onQuote?: (quote: {
      sourceAmount: bigint;
      sourceTokenAddress: string;
    }) => void,
  ): Promise<string> {
    if (signer.chainId !== swap.evm_chain_id) {
      throw new Error(
        `fundSwap signer is on chain ${signer.chainId} but the swap locks on chain ${swap.evm_chain_id}`,
      );
    }
    const amount = BigInt(swap.evm_expected_sats);
    // The Bitcoin direction names the EVM hash lock separately from the
    // Bitcoin HTLC's; the other two carry a single hash_lock.
    const hashLock =
      "evm_hash_lock" in swap ? swap.evm_hash_lock : swap.hash_lock;
    await this.#ensureClientHashLock(swapId, hashLock, "native lock");
    // The coin goes straight to the HTLC named here: it must be the swap's,
    // with the claimer and timelock it was created with.
    const { terms } = this.#fundingExpectation(
      swapId,
      await this.getStoredSwap(swapId),
    );
    if (
      swap.evm_htlc_address.toLowerCase() !== terms.htlcAddress ||
      swap.server_evm_address.toLowerCase() !== terms.claimAddress ||
      swap.evm_refund_locktime !== terms.timelock
    ) {
      throw new Error(
        `The server's swap names HTLC ${swap.evm_htlc_address}, claimer ${swap.server_evm_address} and timelock ${swap.evm_refund_locktime}, not the ${terms.htlcAddress}, ${terms.claimAddress} and ${terms.timelock} it was created with; refusing to fund it`,
      );
    }
    onQuote?.({
      sourceAmount: amount,
      sourceTokenAddress: NATIVE_TOKEN_ADDRESS,
    });

    if (swap.evm_coordinator_address.toLowerCase() !== NATIVE_TOKEN_ADDRESS) {
      throw new Error(
        "This legacy Rootstock swap requires coordinator funding. Create a new swap with the updated backend before funding.",
      );
    }
    if (
      signer.address.toLowerCase() !== swap.client_evm_address?.toLowerCase()
    ) {
      throw new Error(
        "Connect the source wallet recorded on this swap to fund RBTC.",
      );
    }
    const encoded = encodeNativeCreate({
      htlcAddress: swap.evm_htlc_address,
      preimageHash: hashLock,
      amount,
      claimAddress: swap.server_evm_address,
      timelock: swap.evm_refund_locktime,
    });

    // Fail before the wallet prompts when the coin is not there; gas comes
    // out of the same balance, so this is a floor, not the exact need.
    if (signer.getBalance) {
      const balance = await signer.getBalance(signer.address);
      if (balance < encoded.value) {
        throw new Error(
          `Insufficient native balance: have ${balance} wei, need ${encoded.value} wei plus gas`,
        );
      }
    }

    const lock = {
      htlcAddress: swap.evm_htlc_address,
      preimageHash: hashLock,
      claimAddress: swap.server_evm_address,
      lockSender: signer.address,
      token: NATIVE_TOKEN_ADDRESS,
    };
    await this.#ensureNativeFundingFailed(
      swapId,
      signer,
      [
        (await this.getStoredSwap(swapId))?.evmFundTxid,
        (swap as { evm_fund_txid?: string | null }).evm_fund_txid,
      ],
      hashLock,
    );

    await simulateTransaction(signer, encoded, "Funding transaction");

    const txHash = await signer.sendTransaction({
      to: encoded.to,
      data: encoded.data,
      value: encoded.value,
      type: txTypeFor(signer.chainId),
      gas: await gasLimitFor(signer, encoded, NATIVE_LOCK_GAS),
    });
    // The wallet sends the lock itself: there is no coordinator to record.
    return this.#awaitFunding(swapId, signer, txHash, encoded, lock, {
      forgetFailed: true,
    });
  }

  /**
   * Throws unless every funding tx known for this native lock provably did
   * not fund it: it reverted, or the wallet replaced it with a tx whose logs
   * show no lock under the swap's hash. A tx the node does not know, one not
   * mined in time, one that mined, or a replacement without logs may have
   * locked the coin, and funding again could lock it twice.
   */
  async #ensureNativeFundingFailed(
    swapId: string,
    signer: EvmSigner,
    txids: (string | null | undefined)[],
    hashLock: string,
  ): Promise<void> {
    for (const txid of dedupeTxids(txids)) {
      const refuse = (why: string): never => {
        throw new Error(
          `Swap ${swapId} already has funding tx ${txid}, which ${why}; refusing to fund it again. Wait for it, or refund the swap once it lands.`,
        );
      };
      let known: unknown;
      try {
        known = await signer.getTransaction(txid);
      } catch {
        known = null;
      }
      if (!known) refuse("the node does not know and may still land");
      let receipt: TxReceipt;
      try {
        receipt = await withDeadline(
          signer.waitForReceipt(txid),
          FUNDING_RECEIPT_WAIT_MS,
          `not mined within ${FUNDING_RECEIPT_WAIT_MS / 1000}s`,
        );
      } catch {
        return refuse("is not mined yet");
      }
      if (receipt.status !== "success") continue;
      const mined = receipt.transactionHash || txid;
      // The call this client sent mined: the HTLC exists whatever the
      // receipt shows. Only a replacement can have done something else.
      if (mined.toLowerCase() === txid.toLowerCase()) {
        refuse(`mined in ${mined}`);
      }
      if (!provesNoLockUnder(receipt, hashLock)) {
        refuse(`was replaced by ${mined}, which may have locked the coin`);
      }
    }
  }

  /**
   * Record a sent funding tx, wait for it, and settle which tx funded the
   * swap. Returns the mined hash.
   */
  async #awaitFunding(
    swapId: string,
    signer: EvmSigner,
    txHash: string,
    sent: { to: string; data: string },
    expected: {
      htlcAddress: string;
      preimageHash: string;
      claimAddress: string;
      /** The coordinator the lock went through; none for a direct lock. */
      coordinatorAddress?: string;
      /** The lock's sender: the depositor on HTLCErc20 v7 / HTLCNative v2, the coordinator before. */
      lockSender: string;
      token: string;
    },
    options?: {
      /**
       * Drop the funding record again once the tx provably did not fund the
       * swap (it reverted, or a replacement's logs show no lock under the
       * hash), so a retry is not refused over it.
       */
      forgetFailed?: boolean;
    },
  ): Promise<string> {
    // Recorded before the wait, so an RPC failure on a tx that did mine
    // cannot lose it; corrected below if the wallet replaced the tx.
    await this.#recordEvmFunding(swapId, {
      txid: txHash,
      coordinatorAddress: expected.coordinatorAddress,
    });

    const receipt = await signer.waitForReceipt(txHash);
    if (receipt.status !== "success") {
      if (options?.forgetFailed) await this.#forgetEvmFunding(swapId, txHash);
      const reason = await getRevertReason(signer, txHash, receipt.blockNumber);
      throw new Error(`Funding transaction failed: ${reason}`);
    }
    // waitForReceipt follows replacements, and a cancel mines with status
    // success and no logs, so a replacement counts as the funding only when
    // the receipt shows the coordinator created this swap's HTLC or, for a
    // signer without logs, when it is the same call repriced.
    const mined = receipt.transactionHash || txHash;
    const replaced = mined.toLowerCase() !== txHash.toLowerCase();
    let created: boolean;
    if (receipt.logs === undefined) {
      this.#logger.warn({
        event: "client.fundSwap.receiptWithoutLogs",
        message:
          "this signer's waitForReceipt returns no logs, so the swap can only be refunded through the server",
        swapId,
      });
      created = !replaced || (await isSameCall(signer, mined, sent));
    } else {
      created =
        findSwapCreated(receipt.logs, {
          htlcAddress: expected.htlcAddress,
          hashLock: expected.preimageHash,
          claimAddress: expected.claimAddress,
          senders: [expected.lockSender],
          token: expected.token,
        }).length > 0;
    }
    if (!created && replaced) {
      // Only a receipt whose logs show no lock under this hash proves the
      // replacement funded nothing; anything less keeps the record, so a
      // retry is refused over it.
      if (
        options?.forgetFailed &&
        provesNoLockUnder(receipt, expected.preimageHash)
      ) {
        await this.#forgetEvmFunding(swapId, txHash);
      }
      throw new Error(
        `Transaction ${mined} is on-chain but did not create the HTLC; the wallet may have replaced or cancelled the funding`,
      );
    }
    if (!created) {
      // The call this client sent mined with status success, so the HTLC
      // exists whatever this receipt shows; failing here would invite a
      // second funding.
      this.#logger.warn({
        event: "client.fundSwap.htlcLogNotFound",
        message:
          "the funding receipt carries no SwapCreated for this swap, so the swap can only be refunded through the server",
        swapId,
        data: { txHash: mined },
      });
    }
    if (replaced) {
      await this.#recordEvmFunding(swapId, {
        txid: mined,
        coordinatorAddress: expected.coordinatorAddress,
      });
    }

    // Point the server at the funding. It verifies the receipt from its own
    // node, so a lock its monitor missed (a provider answering for an orphan
    // block) is applied now rather than by a later reconciler pass. Best
    // effort — the funding is done whatever the server says.
    await this.#hintEvmFunding(swapId, mined);

    // The server may have re-quoted the source amount for this funding;
    // bring the stored copy up to date. Best effort — the funding is done.
    await this.getSwap(swapId, { updateStorage: true }).catch(() => undefined);

    return mined;
  }

  /**
   * `POST /swap/{id}/evm-funding`: name the transaction that funded the swap.
   * The server believes nothing in the request; it reads the receipt itself
   * and applies the lock exactly as its monitor would. A refusal (an older
   * server without the route, a rate limit) only costs the shortcut.
   *
   * A 404 saying the transaction is not mined means the server's node has
   * no receipt for it yet (it trails the client's node, or sits on a
   * competing block): the hint is sent again a few times before the monitor
   * is left to find the lock. Any other 404 is a server without the route.
   */
  async #hintEvmFunding(swapId: string, txHash: string): Promise<void> {
    const baseUrl = this.#config.baseUrl.replace(/\/$/, "");
    try {
      for (let attempt = 1; ; attempt++) {
        // Bounded: the funding is done, and the server's handler looks the
        // receipt up on its node before answering.
        const resp = await fetchWithTimeout(
          `${baseUrl}/swap/${swapId}/evm-funding`,
          FUNDING_HINT_TIMEOUT_MS,
          {
            method: "POST",
            headers: this.#apiHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({
              tx_hash: txHash,
            } satisfies components["schemas"]["EvmFundingHintRequest"]),
          },
        );
        if (resp.ok) {
          return;
        }
        const body = await readBodyBounded(resp, FUNDING_HINT_TIMEOUT_MS);
        if (
          resp.status === 404 &&
          /not mined/i.test(body) &&
          attempt < FUNDING_HINT_ATTEMPTS
        ) {
          this.#logger.debug({
            event: "client.fundSwap.hintNotMinedYet",
            message:
              "the server's node has not seen the funding yet; retrying the hint",
            swapId,
            data: { txHash, attempt, body },
          });
          await new Promise((resolve) =>
            setTimeout(resolve, FUNDING_HINT_RETRY_DELAY_MS),
          );
          continue;
        }
        this.#logger.warn({
          event: "client.fundSwap.hintRefused",
          message:
            "the server did not apply the funding hint; its monitor will pick the funding up",
          swapId,
          data: { txHash, status: resp.status, body },
        });
        return;
      }
    } catch (error) {
      this.#logger.warn({
        event: "client.fundSwap.hintFailed",
        message:
          "could not reach the server with the funding hint; its monitor will pick the funding up",
        swapId,
        data: {
          txHash,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  /**
   * Refund an EVM-sourced swap using an external wallet.
   *
   * Builds the refund from the funding tx's receipt, asking the server for
   * the funding txid or the calldata only when that fails, then sends it via
   * the provided signer and waits for the receipt.
   *
   * Use this for manual (timelock-based) refunds where the user pays gas.
   * For collaborative (gasless) refunds, use {@link collabRefundEvmWithSigner}.
   *
   * @param swapId - The UUID of the swap
   * @param signer - An {@link EvmSigner} wrapping the user's wallet
   * @returns The refund transaction hash
   */
  async refundEvmWithSigner(
    swapId: string,
    signer: EvmSigner,
  ): Promise<{ txHash: string }> {
    const result = await this.refundSwap(swapId, { signer });

    if (!result.evmRefundData) {
      throw new Error(
        `Unable to get EVM refund data for: ${swapId}. ${result.message}`,
      );
    }

    if (!result.evmRefundData.timelockExpired) {
      const expiryDate = new Date(
        result.evmRefundData.timelockExpiry * 1000,
      ).toISOString();
      throw new Error(
        `Refund timelock has not expired yet (expires ${expiryDate}). Use collabRefundEvmWithSigner for instant refunds.`,
      );
    }

    // Simulate before sending to catch reverts without burning gas
    await simulateTransaction(
      signer,
      result.evmRefundData,
      "Refund transaction",
    );

    const txHash = await signer.sendTransaction({
      to: result.evmRefundData.to,
      data: result.evmRefundData.data,
      type: txTypeFor(signer.chainId),
      gas: await gasLimitFor(signer, result.evmRefundData, REFUND_GAS),
    });

    const receipt = await signer.waitForReceipt(txHash);
    if (receipt.status !== "success") {
      const reason = await getRevertReason(signer, txHash, receipt.blockNumber);
      throw new Error(`Refund transaction reverted: ${reason}`);
    }

    return { txHash };
  }

  /**
   * Collaborative refund of an EVM-sourced swap using an external wallet.
   *
   * Signs the EIP-712 `CollabRefund` digest with the provided signer and
   * submits it to the server, which cosigns and executes the refund on-chain.
   * Gasless for the user — no timelock wait required.
   *
   * For gasless (Permit2) swaps where the SDK's embedded key is the depositor,
   * use {@link collabRefundEvmSwap} instead (no external signer needed).
   *
   * @param swapId - The UUID of the swap
   * @param signer - An {@link EvmSigner} wrapping the user's wallet
   * @returns The refund transaction hash
   */
  async collabRefundEvmWithSigner(
    swapId: string,
    signer: EvmSigner,
  ): Promise<{ txHash: string }> {
    const { typedData, params } =
      await this.buildCollabRefundEvmTypedData(swapId);
    if (params.refundPath === "direct") {
      return this.#collabRefundEvmDirect(swapId, signer);
    }
    if (params.refundPath !== "coordinator") {
      throw new Error(collabRefundUnavailable(swapId, params));
    }

    const signature = await signer.signTypedData(typedData);
    const { v, r, s } = parseSignature(signature);

    const result = await this.submitCollabRefundEvm(swapId, {
      v,
      r,
      s,
      depositor_address: signer.address,
    });

    return { txHash: result.txHash };
  }

  /**
   * Direct collaborative refund from the depositor's wallet: fetch the
   * server's `Refund` signature bound to the signer, then send
   * `refundBySig` from it. The user pays gas; no timelock wait.
   */
  async #collabRefundEvmDirect(
    swapId: string,
    signer: EvmSigner,
  ): Promise<{ txHash: string }> {
    const signature = await this.getCollabRefundEvmSignature(
      swapId,
      signer.address,
    );
    if (signer.chainId !== signature.chainId) {
      throw new Error(
        `Swap ${swapId} locks on chain ${signature.chainId}, but the signer is connected to chain ${signer.chainId}`,
      );
    }
    const txHash = await sendCall(
      signer,
      refundBySigCallData(signature),
      "Collaborative refund transaction",
    );
    return { txHash };
  }

  async #actualRefundTransfer(
    oldSwap: GetSwapResponse,
    smartAccountAddress: string,
  ): Promise<{ tokenAddress: string; amount: string } | null> {
    const txHash = (oldSwap as { evm_claim_txid?: string | null })
      .evm_claim_txid;
    const rpcUrl = this.#config.aa?.rpcUrl ?? this.#config.aa?.bundlerUrl;
    if (!txHash || !rpcUrl) return null;

    const { createPublicClient, http } = await import("viem");
    const { arbitrum } = await import("viem/chains");
    const publicClient = createPublicClient({
      chain: arbitrum,
      transport: http(rpcUrl),
    });
    let receipt: Awaited<ReturnType<typeof publicClient.getTransactionReceipt>>;
    try {
      receipt = await publicClient.getTransactionReceipt({
        hash: txHash as `0x${string}`,
      });
    } catch {
      return null;
    }

    const transferTopic =
      "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
    const paddedRecipient = smartAccountAddress
      .replace(/^0x/i, "")
      .toLowerCase()
      .padStart(64, "0");

    const transfers = receipt.logs
      .filter(
        (log) =>
          log.topics[0]?.toLowerCase() === transferTopic &&
          log.topics[2]?.replace(/^0x/i, "").toLowerCase() === paddedRecipient,
      )
      .map((log) => ({
        tokenAddress: log.address,
        amount: BigInt(log.data).toString(),
      }))
      .filter((t) => BigInt(t.amount) > 0n);

    return transfers.at(-1) ?? null;
  }

  /**
   * Whether a refunded EVM-sourced swap can be swapped again from its refund:
   * the refunded token must sit in the depositor's Kernel account on
   * Arbitrum. Without `signer` the account is this client's key (swaps
   * created gasless, incl. CCTP-inbound) and balances are read through the AA
   * RPC; pass the owner's signer for any other account.
   */
  async getRefundedEvmSwapContinuation(
    oldSwapId: string,
    signer?: EvmSigner,
  ): Promise<ContinueRefundedEvmSwapInfo> {
    const oldSwap = await this.getSwap(oldSwapId, { updateStorage: true });

    if (
      oldSwap.direction !== "evm_to_arkade" &&
      oldSwap.direction !== "evm_to_bitcoin" &&
      oldSwap.direction !== "evm_to_lightning"
    ) {
      return {
        eligible: false,
        reason: `Expected an EVM-sourced swap, got ${oldSwap.direction}.`,
        oldSwap,
      };
    }

    if (oldSwap.status === "clientrefundedserverfunded") {
      return {
        eligible: false,
        reason:
          "Swap is in a critical refund state. Please contact support before continuing.",
        oldSwap,
      };
    }

    if (
      oldSwap.status !== "clientrefunded" &&
      oldSwap.status !== "clientrefundedserverrefunded"
    ) {
      return {
        eligible: false,
        reason: `Swap is ${oldSwap.status}, not refunded.`,
        oldSwap,
      };
    }

    const owner = await this.#depositorOwnerSigner(oldSwap, signer);
    const { accountAddress } = await this.cctpInbound.createSmartAccountClient({
      signer: owner,
    });
    const smartAccountAddress = accountAddress;
    const readCall = signer
      ? (tx: { to: string; data: string }) => signer.call(tx)
      : await this.#aaRpcCall();

    const chainConfig = await this.getChainConfig();
    const refundChain = "42161" as Chain;
    const refundChainConfig = chainConfig.chains.find(
      (c) => c.chain === refundChain,
    );
    if (!refundChainConfig) {
      return {
        eligible: false,
        reason:
          "Arbitrum chain config is missing; cannot identify refund token.",
        smartAccountAddress,
        oldSwap,
      };
    }

    const sourceTokenAddress = String(oldSwap.source_token.token_id);
    const fallbackCandidates = [
      {
        chain: refundChain,
        address: refundChainConfig.btc_pegged_token.address,
        symbol: refundChainConfig.btc_pegged_token.symbol,
        decimals: refundChainConfig.btc_pegged_token.decimals,
        amount: String(
          (oldSwap as { evm_expected_sats?: number | string })
            .evm_expected_sats,
        ),
      },
      {
        chain: oldSwap.source_token.chain as Chain,
        address: sourceTokenAddress,
        symbol: oldSwap.source_token.symbol,
        decimals: oldSwap.source_token.decimals,
        amount: String(oldSwap.source_amount),
      },
    ];

    const actualRefund = await this.#actualRefundTransfer(
      oldSwap,
      smartAccountAddress,
    );
    const actualMeta = actualRefund
      ? fallbackCandidates.find(
          (c) =>
            c.address.toLowerCase() === actualRefund.tokenAddress.toLowerCase(),
        )
      : undefined;
    const candidates = [
      ...(actualRefund
        ? [
            {
              chain: refundChain,
              address: actualRefund.tokenAddress,
              symbol: actualMeta?.symbol ?? "ERC-20",
              decimals: actualMeta?.decimals ?? 18,
              amount: actualRefund.amount,
            },
          ]
        : []),
      ...fallbackCandidates,
    ].filter(
      (c, idx, arr) =>
        c.amount !== "undefined" &&
        c.address.startsWith("0x") &&
        c.chain === refundChain &&
        arr.findIndex(
          (other) =>
            other.chain === c.chain &&
            other.address.toLowerCase() === c.address.toLowerCase(),
        ) === idx,
    );

    for (const candidate of candidates) {
      const balanceCall = encodeBalanceOfCall(
        candidate.address,
        smartAccountAddress,
      );
      const balanceResult = await readCall({
        to: balanceCall.to,
        data: balanceCall.data,
      });
      const balance = decodeUint256(balanceResult || "0x0");
      const amount = BigInt(candidate.amount);
      if (balance >= amount) {
        return {
          eligible: true,
          smartAccountAddress,
          token: {
            chain: candidate.chain,
            address: candidate.address,
            symbol: candidate.symbol,
            decimals: candidate.decimals,
          },
          amount: candidate.amount,
          balance: balance.toString(),
          oldSwap,
        };
      }
    }

    return {
      eligible: false,
      reason: `No expected refunded balance found in Kernel account ${smartAccountAddress}.`,
      smartAccountAddress,
      oldSwap,
    };
  }

  /**
   * Swap the refund of a failed EVM-sourced swap again, instead of leaving it
   * in the depositor's Kernel account: creates a new swap funded from that
   * balance and funds it with a paymaster-sponsored UserOp (no wallet, no
   * gas).
   *
   * @param options.targetAddress - Where the new swap pays out: a Bitcoin
   *   address, an Arkade address, or for Lightning a BOLT11 invoice (its amount
   *   must be covered by the refund), a Lightning address or an LNURL.
   * @param options.target - The payout type; defaults to the old swap's.
   * @param options.signer - A signer for the refunded deposit account. Defaults
   *   to its SDK key. The continuation explicitly reuses that funded account
   *   instead of allocating a new deposit address.
   */
  async continueRefundedEvmSwap(
    oldSwapId: string,
    options: {
      targetAddress: string;
      target?: ContinueTarget;
      signer?: EvmSigner;
      /** Pins on top of the new swap's recorded funding terms. */
      funding?: FundingPins;
    },
  ): Promise<ContinueRefundedEvmSwapResult> {
    const info = await this.getRefundedEvmSwapContinuation(
      oldSwapId,
      options.signer,
    );
    if (!info.eligible || !info.token || !info.amount || !info.oldSwap) {
      throw new Error(info.reason ?? "Refunded swap cannot be continued.");
    }

    if (
      options.signer &&
      options.signer.address.toLowerCase() !==
        info.smartAccountAddress?.toLowerCase()
    ) {
      throw new Error(
        "Continuation must be funded from this client's key or the recorded depositor",
      );
    }
    // External wallets remain signer-dependent; SDK-owned signers retain
    // their derivation index even when explicitly supplied by the caller.
    const original = await this.getSwapDepositorKey(oldSwapId).catch(
      (error) => {
        if (!options.signer) throw error;
        return undefined;
      },
    );
    const target =
      options.target ??
      ({
        evm_to_arkade: "arkade",
        evm_to_bitcoin: "bitcoin",
        evm_to_lightning: "lightning",
      }[info.oldSwap.direction as string] as ContinueTarget | undefined);
    const sourceAmount = BigInt(info.amount);
    const common = {
      tokenAddress: info.token.address,
      evmChainId: 42161,
      userAddress: info.smartAccountAddress ?? "",
      gasless: false,
    };

    let created: CreateSwapResult;
    if (target === "arkade") {
      created = await this.createEvmToArkadeSwapGeneric({
        ...common,
        targetAddress: options.targetAddress,
        sourceAmount,
      });
    } else if (target === "bitcoin") {
      created = await this.createEvmToBitcoinSwap({
        ...common,
        targetAddress: options.targetAddress,
        sourceAmount,
      });
    } else if (target === "lightning") {
      created = await this.createEvmToLightningSwap({
        ...common,
        ...lightningPayoutOf(options.targetAddress, sourceAmount),
      });
    } else {
      throw new Error(
        `Cannot continue refunded swap with direction ${info.oldSwap.direction}.`,
      );
    }

    // `expectedMaxSourceAmount` caps the spend at this refund: a Lightning
    // invoice pins the payout, and one the refund cannot cover must fail
    // rather than draw on unrelated balance in the account.
    const newSwapId = created.response.id;
    if (this.#swapStorage) {
      const next = await this.getStoredSwap(newSwapId);
      // Retain the funded account's key for this one swap. Never copy the
      // wallet-level key into a record: it is always a candidate anyway, and
      // it controls every legacy deposit, so it stays out of swap backups.
      const sharedAddress = deriveEvmAddress(
        this.#getEvmSigningKey(),
      ).toLowerCase();
      if (next && original && original.address.toLowerCase() !== sharedAddress)
        await this.#swapStorage.store({
          ...next,
          evmDepositorKeyIndex: original.keyIndex,
          evmDepositorSecretKey: original.privateKey,
        });
    }
    const submitted = await this.cctpInbound.submitBalanceUserOp({
      swapId: newSwapId,
      // The new swap's own hash and terms, recorded when it was just
      // created here.
      expected: {
        ...this.#fundingExpectation(
          newSwapId,
          await this.getStoredSwap(newSwapId),
        ),
        pins: options.funding,
      },
      signer: await this.#depositorOwnerSigner(info.oldSwap, options.signer),
      expectedMaxSourceAmount: sourceAmount,
    });
    if (submitted.transactionHash) {
      await this.#recordEvmFunding(newSwapId, {
        txid: submitted.transactionHash,
      });
    }

    return {
      oldSwapId,
      newSwapId: created.response.id,
      txHash: submitted.transactionHash ?? submitted.userOpHash,
      userOpHash: submitted.userOpHash,
      smartAccountAddress: submitted.smartAccountAddress,
      amount: info.amount,
      token: info.token,
    };
  }

  /**
   * Refund an EVM-sourced swap whose depositor is this client's key (created
   * gasless, incl. CCTP-inbound) once its timelock has passed, as a
   * paymaster-sponsored UserOp from that key's Kernel account: no wallet, no
   * gas. The refunded token lands in that account, from where
   * {@link continueRefundedEvmSwap} swaps it again. Arbitrum only, where the
   * paymaster runs.
   *
   * Gasless swaps from older SDK versions were funded from the swap's own
   * key instead; those are refunded from that key's account (a continuation
   * cannot pick the refund up from there).
   */
  async refundEvmSponsored(
    swapId: string,
  ): Promise<{ txHash: string; userOpHash: string }> {
    const aa = this.#config.aa;
    if (!aa) {
      throw new Error(
        "A sponsored refund requires AA config. Call `.withAa({ bundlerUrl, paymasterPolicyId })` on the ClientBuilder before `.build()`.",
      );
    }
    const stored = await this.getStoredSwap(swapId);
    if (!stored) {
      throw new Error(`Swap ${swapId} not found in local storage.`);
    }
    const chainId = (stored.response as { evm_chain_id?: number }).evm_chain_id;
    if (chainId !== 42161) {
      throw new Error(
        `Sponsored refunds run on Arbitrum only; swap ${swapId} is on chain ${chainId}. Use refundEvmWithSigner.`,
      );
    }
    // Only the depositor's account is sponsored. A wallet-funded swap's
    // wallet is the depositor and sends the refund itself.
    const owner = await this.#depositorOwnerSigner(stored.response);

    const result = await this.refundSwap(swapId);
    if (!result.evmRefundData) {
      throw new Error(
        `Unable to get EVM refund data for: ${swapId}. ${result.message}`,
      );
    }
    if (!result.evmRefundData.timelockExpired) {
      const expiryDate = new Date(
        result.evmRefundData.timelockExpiry * 1000,
      ).toISOString();
      throw new Error(
        `Refund timelock has not expired yet (expires ${expiryDate}).`,
      );
    }

    // On HTLCErc20 v7 / HTLCNative v2 the server returns the permissionless
    // `refundFor`, which the paymaster does not sponsor; the smart account is
    // the lock's sender, so it refunds with its own `refund` instead.
    // An included UserOp can still revert (e.g. the server's collaborative
    // refund won the race); nothing was refunded then, so it fails.
    const refund = result.evmRefundData;
    return this.#sponsoredUserOp(owner, (account) =>
      refundForAsOwnRefund(refund, account),
    );
  }

  /**
   * An `eth_call` over the AA RPC, for reads on an account this client owns
   * with its key (whose signer does not read the chain).
   */
  async #aaRpcCall(): Promise<
    (tx: { to: string; data: string }) => Promise<string>
  > {
    const rpcUrl = this.#config.aa?.rpcUrl ?? this.#config.aa?.bundlerUrl;
    if (!rpcUrl) {
      throw new Error(
        "Reading a refunded balance without a signer requires AA config (`.withAa(...)`).",
      );
    }
    const { createPublicClient, http } = await import("viem");
    const { arbitrum } = await import("viem/chains");
    const publicClient = createPublicClient({
      chain: arbitrum,
      transport: http(rpcUrl),
    });
    return async ({ to, data }) =>
      (
        await publicClient.call({
          to: to as `0x${string}`,
          data: data as `0x${string}`,
        })
      ).data ?? "0x";
  }

  /**
   * How {@link fundSwapGasless} funds a gasless swap locking on `chainId`,
   * decided before the user is shown a deposit address:
   *
   * - `sponsored` on Arbitrum, where the paymaster runs: this SDK submits
   *   `approve(Permit2)` + `executeAndCreateWithPermit2` itself as one
   *   paymaster-sponsored UserOp from the depositor's Kernel account. No
   *   server relay, no ETH on the deposit account.
   * - `relay` on every other chain, which has no sponsorship policy: the
   *   server's legacy relay submits the funding from the signed permits.
   *
   * Throws when the sponsored path applies but this client was built
   * without AA config and a paymaster policy. Explicit self-paid testing
   * returns `self-paid` and requires native ETH on the account,
   * so callers can refuse to request a deposit that
   * could not be moved afterwards.
   */
  gaslessFundingPlan(chainId: number): {
    mode: "sponsored" | "self-paid" | "relay";
  } {
    if (chainId !== AA_CHAIN_ID) return { mode: "relay" };
    if (!this.#config.aa) {
      throw new Error(
        `Gasless funding on chain ${chainId} is submitted by this SDK as a sponsored UserOp and requires AA config. Call \`.withAa({ bundlerUrl, paymasterPolicyId })\` on the ClientBuilder before \`.build()\`.`,
      );
    }
    if (!this.#config.aa.paymasterPolicyId?.trim()) {
      if (this.#config.aa.allowSelfPaidFunding) return { mode: "self-paid" };
      throw new Error(
        "Sponsored funding requires a paymasterPolicyId. Self-paid local tests must explicitly set allowSelfPaidFunding and prefund the account with ETH.",
      );
    }
    return { mode: "sponsored" };
  }

  /**
   * Fund an EVM-sourced gasless swap. No wallet or ETH is required by
   * default; explicit self-paid testing requires native ETH.
   * {@link gaslessFundingPlan} decides the path from the swap's chain:
   *
   * On Arbitrum the SDK funds the swap itself: it submits
   * `approve(Permit2)` (only when the allowance needs it, with a zero-reset
   * for USDT-style tokens — no EIP-2612 support needed) +
   * `executeAndCreateWithPermit2` as one paymaster-sponsored UserOp from
   * the depositor's own Kernel account (EIP-7702), the same mechanism the
   * CCTP-inbound settlement and refund continuations use. A sponsorship or
   * configuration failure surfaces as an error — there is no fallback to
   * the server relay.
   *
   * On other chains it signs the Permit2 authorization and (optionally) an
   * EIP-2612 permit off-chain, then POSTs them to the server's legacy
   * relay, which submits the on-chain transactions on behalf of the user.
   *
   * @param swapId - The UUID of the swap (must have been created with gasless=true)
   * @returns The funding transaction hash
   *
   * @example
   * ```ts
   * const result = await client.fundSwapGasless(swap.response.id);
   * console.log("Funded:", result.txHash);
   * ```
   */
  async fundSwapGasless(
    swapId: string,
    options?: {
      /**
       * Pins on top of the swap's recorded funding terms. `maxRelayFee`
       * defaults to 0: on a chain whose relay charges a fee (Ethereum) set
       * it, or the funding is refused.
       */
      funding?: FundingPins;
    },
  ): Promise<{ txHash: string }> {
    const lock = `${this.#config.baseUrl}:${swapId.toLowerCase()}`;
    if (gaslessFundingInFlight.has(lock)) {
      throw new Error(`Funding already in progress for swap ${swapId}`);
    }
    gaslessFundingInFlight.add(lock);
    try {
      return await this.#fundSwapGaslessOnce(swapId, options);
    } finally {
      gaslessFundingInFlight.delete(lock);
    }
  }

  async #fundSwapGaslessOnce(
    swapId: string,
    options?: { funding?: FundingPins },
  ): Promise<{ txHash: string }> {
    // 1. Look up stored swap to get the secret key
    const storedSwap = await this.getStoredSwap(swapId);
    if (!storedSwap) {
      throw new Error(
        `Swap ${swapId} not found in local storage. Cannot sign without the secret key.`,
      );
    }

    const swap = await this.getSwap(swapId);

    if (
      swap.direction !== "evm_to_arkade" &&
      swap.direction !== "evm_to_bitcoin" &&
      swap.direction !== "evm_to_lightning"
    ) {
      throw new Error(
        `Expected an EVM-sourced swap, got ${swap.direction}. Gasless fund is for EVM-sourced swaps.`,
      );
    }

    const chainId = (swap as { evm_chain_id: number }).evm_chain_id;

    // Where the paymaster runs the SDK submits the funding itself; the
    // server relay is legacy there and never a fallback — a sponsorship or
    // configuration failure is the caller's to see.
    if (this.gaslessFundingPlan(chainId).mode !== "relay") {
      return this.#fundSwapGaslessSponsored(swapId, storedSwap, swap, options);
    }

    // 2. Fetch Permit2 funding data (includes fee transfer in calls + EIP-2612 data)
    const baseUrl = this.#config.baseUrl.replace(/\/$/, "");
    const url = `${baseUrl}/swap/${swapId}/swap-and-lock-calldata-permit2`;

    const resp = await fetch(url, {
      headers: this.#apiHeaders(),
    });
    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(
        `Failed to get Permit2 funding data: ${resp.status} ${body}`,
      );
    }

    const serverData = (await resp.json()) as {
      coordinator_address: string;
      htlc_kind?: string;
      htlc_version?: number;
      permit2_address: string;
      source_token_address: string;
      source_amount: string;
      lock_token_address: string;
      preimage_hash: string;
      claim_address: string;
      timelock: number;
      calls: Array<{ target: string; value: string; call_data: string }>;
      calls_hash: string;
      eip2612?: {
        supported: boolean;
        already_approved: boolean;
        nonce: number;
        domain_separator: string;
      };
      relay_fee?: string;
      depositor_delegation?: string | null;
    };
    // Spender, lock, tokens, amount, calls and relay fee are bound to the
    // swap's recorded terms before anything is signed, and signed from them.
    const checked = await this.#checkedFunding(
      swapId,
      serverData,
      chainId,
      options?.funding,
    );

    // 3. Generate random Permit2 nonce and deadline
    const nonceBytes = new Uint8Array(32);
    crypto.getRandomValues(nonceBytes);
    const nonce = BigInt(
      `0x${Array.from(nonceBytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")}`,
    );
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60); // 30 minutes

    const sourceAmount = checked.sourceAmount;

    // 4. Build and sign the Permit2 EIP-712 digest. The witness binds the
    // lock's refund address: the depositor from HTLCErc20 v7 / HTLCNative v2,
    // the coordinator before.
    const evmKey = await this.#getFundingEvmSigningKey(
      storedSwap,
      (swap as { gasless?: boolean }).gasless,
    );
    const depositorAddress = deriveEvmAddress(evmKey);
    const digest = buildPermit2FundingDigest({
      chainId,
      coordinatorAddress: checked.coordinator,
      sourceToken: checked.sourceToken,
      sourceAmount,
      preimageHash: checked.preimageHash,
      lockToken: checked.lockToken,
      claimAddress: checked.claimAddress,
      refundAddress: permit2RefundAddress(
        checkedRefundContext(checked),
        depositorAddress,
      ),
      timelock: checked.timelock,
      callsHash: checked.callsHash,
      nonce,
      deadline,
    });
    // 4b. Use the EVM key (deterministic for new swaps, per-swap for legacy).
    // If the depositor has been delegated to Kernel by a sponsored claim,
    // Permit2 verifies via ERC-1271 and needs Kernel's envelope.
    const delegated = await this.#isKernelDelegated(
      depositorAddress,
      chainId,
      this.#delegationHintFor(
        swap as { client_evm_address?: string | null },
        depositorAddress,
        serverData.depositor_delegation,
      ),
    );
    const compactSignature = this.#signDepositorDigest(
      evmKey,
      depositorAddress,
      chainId,
      digest,
      delegated,
    );

    // 6. If EIP-2612 needed (token supports it and not yet approved to Permit2).
    // A Kernel-delegated depositor has code, so the token verifies the permit
    // via ERC-1271: send Kernel's envelope as `signature` instead of v/r/s.
    let eip2612Permit:
      | {
          v?: number;
          r?: string;
          s?: string;
          signature?: string;
          value: string;
          deadline: number;
          nonce: number;
        }
      | undefined;

    if (serverData.eip2612?.supported && !serverData.eip2612.already_approved) {
      const maxUint256 = BigInt(
        "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      );
      const eip2612Digest = buildEip2612PermitDigest({
        domainSeparator: serverData.eip2612.domain_separator,
        owner: depositorAddress,
        spender: PERMIT2_ADDRESS,
        value: maxUint256,
        nonce: serverData.eip2612.nonce,
        deadline,
      });
      if (delegated) {
        eip2612Permit = {
          signature: this.#signDepositorDigest(
            evmKey,
            depositorAddress,
            chainId,
            eip2612Digest,
            delegated,
          ),
          value: maxUint256.toString(),
          deadline: Number(deadline),
          nonce: serverData.eip2612.nonce,
        };
      } else {
        const sig = signEvmDigest(evmKey, eip2612Digest);
        eip2612Permit = {
          v: sig.v,
          r: sig.r.replace(/^0x/, ""),
          s: sig.s.replace(/^0x/, ""),
          value: maxUint256.toString(),
          deadline: Number(deadline),
          nonce: serverData.eip2612.nonce,
        };
      }
    }

    // 7. POST to fund-gasless relay endpoint
    const fundUrl = `${baseUrl}/swap/${swapId}/fund-gasless`;
    const fundResp = await fetch(fundUrl, {
      method: "POST",
      headers: this.#apiHeaders({
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({
        permit2_nonce: nonce.toString(),
        permit2_deadline: Number(deadline),
        permit2_signature: compactSignature,
        // The checked calls, which the signed calls hash covers.
        calls: checked.calls.map((call) => ({
          target: call.target,
          value: call.value.toString(),
          call_data: call.data,
        })),
        eip2612_permit: eip2612Permit,
      }),
    });

    if (!fundResp.ok) {
      const body = await fundResp.text();
      throw new Error(`Gasless fund relay failed: ${fundResp.status} ${body}`);
    }

    const result = (await fundResp.json()) as {
      id: string;
      status: string;
      tx_hash: string;
      message: string;
    };

    // The relay's txid is the server's word: a hint for a later refund or
    // rehash, which trust a receipt only for a lock under this swap's hash.
    await this.#recordEvmFunding(swapId, {
      txid: result.tx_hash,
      coordinatorAddress: checked.coordinator,
    });
    return { txHash: result.tx_hash };
  }

  /**
   * The sponsored arm of {@link fundSwapGasless}: the deposit sits on the
   * depositor's own address, so funding is exactly a refund continuation's
   * balance UserOp — `approve(Permit2)` (as the allowance requires) +
   * `executeAndCreateWithPermit2`, sponsored by the paymaster, from the
   * Kernel account the depositor key owns under EIP-7702. The batch is
   * checked against the swap's recorded terms and hash lock before anything
   * is signed, and capped at the swap's recorded input.
   */
  async #fundSwapGaslessSponsored(
    swapId: string,
    stored: StoredSwap,
    swap: GetSwapResponse,
    options?: { funding?: FundingPins },
  ): Promise<{ txHash: string }> {
    // Do not rebuild an operation whose submission outcome is unknown.
    // Different DEX outputs can create distinct locks for the same hash.
    if (!this.#swapStorage)
      throw new Error("Sponsored funding requires swap storage");
    if (stored.evmFundingUserOpHash) {
      const key = await this.#gaslessDepositorKey(swapId, stored, swap);
      const { client } = await this.cctpInbound.createSmartAccountClient({
        signer: keyToKernelOwnerSigner(
          hexToBytes(key.replace(/^0x/, "")),
          AA_CHAIN_ID,
        ),
      });
      const receipt = await client
        .getUserOperationReceipt({
          hash: stored.evmFundingUserOpHash as `0x${string}`,
        })
        .catch(() => null);
      if (!receipt) {
        throw new Error(
          `Funding outcome unknown for ${stored.evmFundingUserOpHash}; retry later to check it. No new funding was submitted.`,
        );
      }
      if (!receipt.success) {
        await this.#setFundingUserOp(swapId, undefined);
        throw new Error(
          "Previous funding operation reverted; retry funding again.",
        );
      }
      const txHash = receipt.receipt.transactionHash;
      await this.#recordEvmFunding(swapId, { txid: txHash });
      await this.#hintEvmFunding(swapId, txHash);
      return { txHash };
    }
    const expected: ExpectedFunding = {
      ...this.#fundingExpectation(swapId, stored),
      pins: options?.funding,
    };
    // The server said Arbitrum; the terms this client recorded at creation
    // must agree before anything is signed for that chain.
    if (expected.terms.chainId !== AA_CHAIN_ID) {
      throw new Error(
        `Swap ${swapId} locks on chain ${expected.terms.chainId}, not the sponsored chain ${AA_CHAIN_ID}; refusing to fund it there`,
      );
    }
    if (stored.evmFundTxid) {
      const { createPublicClient, http } = await import("viem");
      const { arbitrum } = await import("viem/chains");
      const rpc = createPublicClient({
        chain: arbitrum,
        transport: http(this.#config.aa?.rpcUrl ?? this.#config.aa?.bundlerUrl),
      });
      const receipt = await rpc
        .getTransactionReceipt({
          hash: stored.evmFundTxid as `0x${string}`,
        })
        .catch(() => null);
      if (!receipt) {
        throw new Error(
          `Funding transaction ${stored.evmFundTxid} is pending or its outcome is unknown; no new funding was submitted.`,
        );
      }
      if (receipt.status === "reverted") {
        await this.#forgetEvmFunding(swapId, stored.evmFundTxid);
      } else if (receipt.status === "success" && receipt.logs !== undefined) {
        const sender =
          (expected.terms.htlcVersion ?? 0) >= 7
            ? deriveEvmAddress(
                await this.#gaslessDepositorKey(swapId, stored, swap),
              )
            : expected.terms.coordinator;
        const locks = findSwapCreated(receipt.logs, {
          htlcAddress: expected.terms.htlcAddress,
          hashLock: expected.hashLock,
          claimAddress: expected.terms.claimAddress,
          senders: [sender],
          token: expected.terms.lockToken,
        });
        if (locks.length > 0) {
          await this.#hintEvmFunding(swapId, receipt.transactionHash);
          return { txHash: receipt.transactionHash };
        }
        if (provesNoLockUnder(receipt, expected.hashLock)) {
          await this.#forgetEvmFunding(swapId, stored.evmFundTxid);
        } else {
          throw new Error(
            "Recorded funding has an unexpected lock; refusing to fund again.",
          );
        }
      } else {
        throw new Error(
          "Cannot verify recorded funding; no new funding was submitted.",
        );
      }
    }

    // An expired quote's deposit may now fund its retry; never lock it here.
    if (swap.status === "expired" || stored.supersededBy)
      throw new Error(
        `Swap ${swapId} has expired${stored.supersededBy ? ` and was retried as ${stored.supersededBy}` : ""}; refusing to fund it`,
      );
    const key = await this.#gaslessDepositorKey(swapId, stored, swap);
    const owner = keyToKernelOwnerSigner(
      hexToBytes(key.replace(/^0x/, "")),
      AA_CHAIN_ID,
    );
    const submitted = await this.cctpInbound.submitBalanceUserOp({
      swapId,
      onSigned: (hash) => this.#setFundingUserOp(swapId, hash),
      expected,
      signer: owner,
      // The deposit the user was asked for; calldata demanding more must
      // fail rather than draw on unrelated balance in the account.
      expectedMaxSourceAmount: BigInt(expected.terms.sourceAmount),
    });
    const txHash = submitted.transactionHash;
    if (!txHash) {
      throw new Error(
        `Sponsored funding UserOp ${submitted.userOpHash} for swap ${swapId} returned no transaction hash`,
      );
    }
    await this.#recordEvmFunding(swapId, {
      txid: txHash,
      coordinatorAddress: expected.terms.coordinator,
    });
    await this.#hintEvmFunding(swapId, txHash);
    return { txHash };
  }

  async #setFundingUserOp(
    swapId: string,
    hash: string | undefined,
  ): Promise<void> {
    const current = await this.#swapStorage?.get(swapId);
    if (!current || !this.#swapStorage)
      throw new Error("Cannot persist funding operation");
    await this.#swapStorage.store({
      ...current,
      evmFundingUserOpHash: hash,
      updatedAt: Date.now(),
    });
  }

  /**
   * The SDK-controlled key whose address the swap's deposit was sent to:
   * the wallet-level key for current gasless swaps, the per-swap key for
   * legacy ones. The sponsored funding runs from that address's own Kernel
   * account, so a depositor this SDK does not control cannot be funded
   * here.
   */
  async #gaslessDepositorKey(
    swapId: string,
    stored: StoredSwap,
    swap: GetSwapResponse,
  ): Promise<string> {
    // The pinned depositor wins over the server's answer; with neither, the
    // swap predates per-swap deposits and uses the wallet-level key.
    const depositor = (
      stored.evmFundingTerms?.depositor ??
      (swap as { client_evm_address?: string | null }).client_evm_address
    )?.toLowerCase();
    if (!depositor) return this.#getEvmSigningKey();
    // Same resolver as funding, refunds and continuations, so a retained
    // continuation key is found too; the result must still be this depositor.
    let key: string | undefined;
    try {
      key = (await this.getSwapDepositorKey(swapId)).privateKey.replace(
        /^0x/,
        "",
      );
    } catch {
      key = undefined;
    }
    if (!key || deriveEvmAddress(key).toLowerCase() !== depositor)
      throw new Error(
        `Cannot fund swap ${swapId} sponsored: its depositor ${depositor} is not an SDK-controlled account. Fund it from that wallet with fundSwap.`,
      );
    return key;
  }

  /**
   * Get the SDK-owned deposit key of a swap.
   *
   * New deposits use the swap's derived key. A continuation or a retry keeps
   * the earlier account it reuses, older swaps can use the wallet-level
   * shared key, and swaps created by the Rust SDK use its per-swap key. Seed
   * recovery rediscovers those links; full backups retain them. A deposit
   * from an external wallet needs that wallet's signer instead. Use the
   * result to build a signer for {@link recoverGaslessFunds}.
   *
   * @param swapId - The UUID of the swap
   * @returns The depositor's private key (hex) and EVM address
   *
   * @example
   * ```ts
   * const { privateKey, address } = await client.getSwapDepositorKey(swapId);
   * // Build a viem wallet from the key:
   * const account = privateKeyToAccount(privateKey);
   * ```
   */
  async getSwapDepositorKey(
    swapId: string,
  ): Promise<{ privateKey: string; address: string; keyIndex?: number }> {
    const storedSwap = await this.getStoredSwap(swapId);
    if (!storedSwap) {
      throw new Error(
        `Swap ${swapId} not found in local storage. Cannot recover without the secret key.`,
      );
    }

    const response = storedSwap.response as {
      client_evm_address?: string;
      gasless?: boolean;
    };
    const depositor = (
      storedSwap.evmFundingTerms?.depositor ?? response.client_evm_address
    )?.toLowerCase();
    const sharedKey = this.#getEvmSigningKey();
    const ownKeys = [
      storedSwap.secretKey,
      ...this.#rustSwapEvmKeys(storedSwap.keyIndex),
    ];
    const indexedKeys =
      storedSwap.evmDepositorKeyIndex !== undefined
        ? this.#swapEvmKeysAt(storedSwap.evmDepositorKeyIndex)
        : [];
    // This swap's key, an explicitly retained continuation key, or the shared
    // wallet key. For older non-gasless records the advertised address may be
    // the external wallet while Permit2 funding used the shared SDK key, so
    // those keep falling back to it rather than guessing a new key. The Rust
    // SDK's per-swap keys are matched so its swaps can be recovered here.
    const candidates = [
      ...ownKeys,
      ...(storedSwap.evmDepositorSecretKey
        ? [storedSwap.evmDepositorSecretKey]
        : []),
      ...indexedKeys,
      sharedKey,
    ];
    const matched = depositor
      ? candidates.find(
          (key) => deriveEvmAddress(key).toLowerCase() === depositor,
        )
      : undefined;
    // A pinned or gasless depositor must be one of these keys; only an older
    // non-gasless record's advertised wallet falls back to the shared key.
    if (
      depositor &&
      !matched &&
      (response.gasless || storedSwap.evmFundingTerms?.depositor)
    )
      throw new Error(
        `Cannot export a deposit key for swap ${swapId}: no SDK key for its recorded depositor ${depositor}, which is not an SDK-controlled account. Restore the original deposit account or use its wallet.`,
      );
    const evmKey = matched ?? sharedKey;
    const privateKey = evmKey.startsWith("0x") ? evmKey : `0x${evmKey}`;
    const address = deriveEvmAddress(evmKey);

    return {
      privateKey,
      address,
      keyIndex: ownKeys.some((key) => sameEvmKey(key, evmKey))
        ? storedSwap.keyIndex
        : indexedKeys.some((key) => sameEvmKey(key, evmKey))
          ? storedSwap.evmDepositorKeyIndex
          : undefined,
    };
  }

  /**
   * Wallet-level variant of {@link getSwapDepositorKey} — returns the
   * deterministic EVM signing key for this wallet without requiring a
   * specific swap to be stored locally.
   *
   * Only for legacy wallet-level deposits (`m/44'/60'/0'/0/0`).
   * Use getSwapDepositorKey for per-swap deposits. Intended for recovery tools
   * where the user supplies the burn details manually and a per-swap
   * record may no longer exist (e.g. fresh device, cleared site data).
   */
  getEvmDepositorKey(): { privateKey: string; address: string } {
    const evmKey = this.#getEvmSigningKey();
    const privateKey = evmKey.startsWith("0x") ? evmKey : `0x${evmKey}`;
    const address = deriveEvmAddress(evmKey);
    return { privateKey, address };
  }

  /**
   * Recover the USDC of a CCTP-inbound swap whose Arbitrum settlement never
   * landed: mints it from the recorded burn if that has not happened yet, then
   * sweeps the smart account's USDC to `recipient` on Arbitrum. Both steps are
   * paymaster-sponsored UserOps. Uses the burn {@link fundSwap} recorded and
   * the same owner rule, so a swap created gasless needs no wallet here.
   *
   * @param swapId - The UUID of the CCTP-inbound swap
   * @param recipient - Arbitrum address that receives the recovered USDC
   * @param options.ownerSigner - The owner when the swap's depositor is the
   *   user's wallet rather than this client's key
   * @param options.burnTxHash - The burn, when it was not recorded locally
   *   (e.g. a funding started on another device); for a swap funded from
   *   Solana, the burn's transaction signature
   */
  async recoverCctpInboundSwap(
    swapId: string,
    recipient: string,
    options?: {
      ownerSigner?: EvmSigner;
      burnTxHash?: string;
      onProgress?: (step: RecoveryProgress) => void;
      signal?: AbortSignal;
    },
  ): Promise<RecoverCctpInboundResult> {
    if (!this.#config.aa) {
      throw new Error(
        "Recovering a CCTP-inbound swap requires AA config. Call `.withAa({ bundlerUrl, paymasterPolicyId })` on the ClientBuilder before `.build()`.",
      );
    }
    const stored = await this.getStoredSwap(swapId);
    if (!stored) {
      throw new Error(`Swap ${swapId} not found in local storage.`);
    }
    const sourceChain = (stored.response as { bridge_source_chain?: string })
      .bridge_source_chain;
    if (!sourceChain) {
      throw new Error(`Swap ${swapId} is not a CCTP-inbound swap.`);
    }
    const burnTxHash = options?.burnTxHash ?? stored.cctpBurnTxid;
    if (!burnTxHash) {
      throw new Error(
        `No CCTP burn is recorded for swap ${swapId}; pass it as \`burnTxHash\`.`,
      );
    }
    return recoverCctpInbound(
      { aa: this.#config.aa },
      {
        signer: await this.#depositorOwnerSigner(
          stored.response,
          options?.ownerSigner,
        ),
        burnTxHash,
        sourceChain: sourceChain as CctpChainName,
        recipient: recipient as `0x${string}`,
        onProgress: options?.onProgress,
        signal: options?.signal,
      },
    );
  }

  /**
   * Recover ERC-20 tokens stuck in a gasless swap's ephemeral depositor address.
   *
   * When a gasless swap fails after the user transfers tokens to the
   * SDK-derived depositor address but before the Permit2 tx is published,
   * this method sweeps the tokens back to a destination address.
   *
   * Requires an {@link EvmSigner} backed by the depositor's private key
   * (obtainable via {@link getSwapDepositorKey}). The depositor needs
   * a small amount of ETH/POL for gas — the caller must fund it beforehand.
   *
   * @param swapId - The UUID of the swap whose depositor holds stuck tokens
   * @param depositorSigner - An {@link EvmSigner} backed by the depositor's private key
   * @param destination - EVM address to send recovered tokens to
   * @returns The recovery transaction hash and recovered amount
   *
   * @example
   * ```ts
   * // 1. Get the depositor key
   * const { privateKey } = await client.getSwapDepositorKey(swapId);
   *
   * // 2. Build a signer from the depositor key (e.g. with viem)
   * const depositorAccount = privateKeyToAccount(privateKey);
   * const depositorWallet = createWalletClient({ account: depositorAccount, ... });
   * const depositorSigner = buildEvmSigner(depositorWallet, publicClient);
   *
   * // 3. Fund the depositor with ETH for gas, then recover
   * const result = await client.recoverGaslessFunds(swapId, depositorSigner, myAddress);
   * console.log(`Recovered ${result.amount} tokens, tx: ${result.txHash}`);
   * ```
   */
  async recoverGaslessFunds(
    swapId: string,
    depositorSigner: EvmSigner,
    destination: string,
  ): Promise<{ txHash: string; amount: string }> {
    const storedSwap = await this.getStoredSwap(swapId);
    if (!storedSwap) {
      throw new Error(
        `Swap ${swapId} not found in local storage. Cannot recover without the secret key.`,
      );
    }

    const swap = await this.getSwap(swapId);
    if (
      swap.direction !== "evm_to_arkade" &&
      swap.direction !== "evm_to_bitcoin" &&
      swap.direction !== "evm_to_lightning"
    ) {
      throw new Error(
        `Expected EVM-sourced swap, got ${swap.direction}. Recovery is only for gasless EVM swaps.`,
      );
    }

    const tokenAddress = (swap as { source_token: { token_id: string } })
      .source_token.token_id;

    // Check the depositor's token balance
    const { encodeBalanceOfCall, encodeTransferCall, decodeUint256 } =
      await import("./evm/wallet.js");
    const balanceCall = encodeBalanceOfCall(
      tokenAddress,
      depositorSigner.address,
    );
    const balanceResult = await depositorSigner.call(balanceCall);

    const balance = decodeUint256(balanceResult || "0x0");
    if (balance === 0n) {
      throw new Error(
        `No tokens found at depositor address ${depositorSigner.address}. Nothing to recover.`,
      );
    }

    // Transfer all tokens to destination
    const transferCall = encodeTransferCall(tokenAddress, destination, balance);
    const txHash = await depositorSigner.sendTransaction(transferCall);

    const receipt = await depositorSigner.waitForReceipt(txHash);
    if (receipt.status !== "success") {
      throw new Error(`Recovery transaction reverted: ${txHash}`);
    }

    return { txHash, amount: balance.toString() };
  }

  /**
   * Check if a swap's VTXO has been received on Arkade.
   *
   * For Arkade-destination swaps (EVM/Bitcoin/Lightning → Arkade), queries the
   * Arkade indexer for VTXOs at the `target_arkade_address` and checks if any
   * VTXO's txid matches the Arkade txid that paid the target address.
   *
   * @param swapId - The UUID of the swap
   * @returns `true` if the received Arkade VTXO was found
   */
  async hasReceivedVtxo(swapId: string): Promise<boolean> {
    const swap = await this.getSwap(swapId);

    // Extract target_arkade_address and the Arkade-side txid that pays it.
    let targetArkadeAddress: string | undefined;
    let receiveArkadeTxid: string | null | undefined;
    let network: string | undefined;

    if (swap.direction === "evm_to_arkade") {
      const s = swap as EvmToArkadeSwapResponse & { direction: string };
      targetArkadeAddress = s.target_arkade_address;
      receiveArkadeTxid = s.btc_claim_txid;
      network = s.network;
    } else if (swap.direction === "btc_to_arkade") {
      const s = swap as BtcToArkadeSwapResponse & { direction: string };
      targetArkadeAddress = s.target_arkade_address;
      receiveArkadeTxid = s.arkade_claim_txid;
      network = s.network;
    } else if (swap.direction === "lightning_to_arkade") {
      const s = swap as LightningToArkadeSwapResponse & { direction: string };
      targetArkadeAddress = s.target_arkade_address;
      receiveArkadeTxid = s.arkade_claim_txid;
      network = s.network;
    } else {
      throw new Error(
        `hasReceivedVtxo only works for Arkade-destination swaps, got ${swap.direction}`,
      );
    }

    if (!receiveArkadeTxid) {
      return false;
    }

    const { ArkAddress, RestIndexerProvider } = await import("@arkade-os/sdk");
    const { hex } = await import("@scure/base");

    const serverUrl = this.#config.arkadeServerUrl;
    if (!serverUrl) {
      throw new Error(`No Arkade server URL for network: ${network}`);
    }

    const decoded = ArkAddress.decode(targetArkadeAddress);
    const pkScript = hex.encode(decoded.pkScript);
    const indexer = new RestIndexerProvider(serverUrl);

    const { vtxos } = await indexer.getVtxos({
      scripts: [pkScript],
    });

    return vtxos.some((v) => v.txid === receiveArkadeTxid);
  }
}

/**
 * The Lightning payout fields for a continuation: a BOLT11 invoice pins the
 * payout amount itself; a Lightning address or LNURL is paid the refund,
 * minus fees.
 */
function lightningPayoutOf(
  target: string,
  sourceAmount: bigint,
):
  | { lightningInvoice: string }
  | { lightningAddress: string; sourceAmount: bigint }
  | { lnurl: string; sourceAmount: bigint } {
  const value = target.trim().replace(/^lightning:/i, "");
  if (/^ln(bc|tb|bcrt)[0-9]/i.test(value)) return { lightningInvoice: value };
  if (/^lnurl/i.test(value)) return { lnurl: value, sourceAmount };
  if (value.includes("@")) return { lightningAddress: value, sourceAmount };
  throw new Error(
    `"${target}" is not a Lightning invoice, Lightning address or LNURL.`,
  );
}
