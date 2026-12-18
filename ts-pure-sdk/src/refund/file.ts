/**
 * Portable refund files for on-chain Bitcoin-funded swaps.
 *
 * A refund file carries one swap's own key material (never the wallet
 * mnemonic) plus the swap terms needed to rebuild its HTLC, so the refund
 * can be run later from any SDK instance — for example after the browser
 * that created the swap has been closed and its storage wiped.
 */

import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import type { GetSwapResponse } from "../api/client.js";
import { type StoredSwap, SWAP_STORAGE_VERSION } from "../storage/types.js";
import { type BitcoinNetwork, verifyHtlcAddress } from "./onchain.js";

/** `format` tag of a refund file. */
export const SWAP_REFUND_FILE_FORMAT = "satora-swap-refund";
/** Current refund file version. */
export const SWAP_REFUND_FILE_VERSION = 1;

/** Swap directions whose funds are locked in an on-chain Bitcoin HTLC. */
export const ONCHAIN_REFUNDABLE_DIRECTIONS = [
  "bitcoin_to_evm",
  "btc_to_arkade",
  "bitcoin_to_lightning",
] as const;

export type OnchainRefundableDirection =
  (typeof ONCHAIN_REFUNDABLE_DIRECTIONS)[number];

/**
 * A single swap's refund file.
 *
 * Contains the swap's own refund key: anyone holding it can refund the
 * locked BTC to an address of their choice once the timelock has passed.
 * It never contains the wallet mnemonic, so it exposes no other swap.
 */
export interface SwapRefundFile {
  format: typeof SWAP_REFUND_FILE_FORMAT;
  version: typeof SWAP_REFUND_FILE_VERSION;
  /** ISO-8601 time the file was created. */
  exportedAt: string;
  /** Base URL of the API the swap was created on. */
  apiUrl: string;
  /** Bitcoin network of the HTLC, as the server names it (e.g. `bitcoin`). */
  network: string;
  /** The swap ID. */
  swapId: string;
  /** The swap direction (one of {@link ONCHAIN_REFUNDABLE_DIRECTIONS}). */
  direction: OnchainRefundableDirection;
  /** Bitcoin HTLC address the customer pays. */
  htlcAddress: string;
  /** Unix time (seconds) from which the refund path is spendable. */
  refundLocktime: number;
  /** The swap's own key material and last known server terms. */
  swap: {
    keyIndex: number;
    /** Compressed public key (hex, 33 bytes). */
    publicKey: string;
    /** Refund secret key (hex, 32 bytes). */
    secretKey: string;
    /** Per-swap preimage (hex, 32 bytes). */
    preimage: string;
    /** SHA-256 of {@link preimage} (hex, 32 bytes). */
    preimageHash: string;
    targetAddress?: string;
    response: GetSwapResponse;
  };
}

/** The HTLC terms of an on-chain Bitcoin-funded swap. */
export interface OnchainHtlcTerms {
  htlcAddress: string;
  refundLocktime: number;
  /** HASH160 hash lock (hex, 20 bytes). */
  hashLock: string;
  /** Server key as the server reports it (x-only or compressed). */
  serverPubKey: string;
  /** Network as the server names it. */
  network: string;
  scriptVersion?: number;
}

const NETWORKS: Record<string, BitcoinNetwork> = {
  bitcoin: "mainnet",
  mainnet: "mainnet",
  testnet: "testnet",
  signet: "signet",
  regtest: "regtest",
};

/** Maps a server network name to a {@link BitcoinNetwork}, if known. */
export function toBitcoinNetwork(network: string): BitcoinNetwork | undefined {
  return NETWORKS[network];
}

/** Whether `direction` locks its funds in an on-chain Bitcoin HTLC. */
export function isOnchainRefundableDirection(
  direction: string,
): direction is OnchainRefundableDirection {
  return (ONCHAIN_REFUNDABLE_DIRECTIONS as readonly string[]).includes(
    direction,
  );
}

/**
 * Reads the on-chain HTLC terms of a Bitcoin-funded swap. `btc_to_arkade`
 * names the fields differently from the other directions.
 */
export function onchainHtlcTerms(swap: GetSwapResponse): OnchainHtlcTerms {
  const s = swap as unknown as Record<string, unknown>;
  const scriptVersion = s.btc_htlc_script_version as number | undefined;
  if (swap.direction === "btc_to_arkade") {
    return {
      htlcAddress: s.btc_htlc_address as string,
      refundLocktime: s.btc_refund_locktime as number,
      hashLock: s.hash_lock as string,
      serverPubKey: s.server_vhtlc_pk as string,
      network: s.network as string,
      scriptVersion,
    };
  }
  return {
    htlcAddress: s.btc_htlc_address as string,
    refundLocktime: s.btc_refund_locktime as number,
    hashLock: s.btc_hash_lock as string,
    serverPubKey: s.btc_server_pk as string,
    network: s.network as string,
    scriptVersion,
  };
}

/** Drops the parity byte of a compressed key; x-only keys pass unchanged. */
export function xOnly(pubKey: string): string {
  return pubKey.length === 66 ? pubKey.slice(2) : pubKey;
}

/**
 * Builds the refund file for a stored on-chain Bitcoin-funded swap.
 *
 * @throws Error if the swap is not funded through an on-chain Bitcoin HTLC.
 */
export function buildSwapRefundFile(
  stored: StoredSwap,
  apiUrl: string,
  now: Date = new Date(),
): SwapRefundFile {
  const response = stored.response;
  if (!isOnchainRefundableDirection(response.direction)) {
    throw new Error(
      `Swap ${stored.swapId} is a ${response.direction} swap; refund files cover on-chain Bitcoin-funded swaps only (${ONCHAIN_REFUNDABLE_DIRECTIONS.join(", ")}).`,
    );
  }
  const terms = onchainHtlcTerms(response);
  return {
    format: SWAP_REFUND_FILE_FORMAT,
    version: SWAP_REFUND_FILE_VERSION,
    exportedAt: now.toISOString(),
    apiUrl,
    network: terms.network,
    swapId: stored.swapId,
    direction: response.direction,
    htlcAddress: terms.htlcAddress,
    refundLocktime: terms.refundLocktime,
    swap: {
      keyIndex: stored.keyIndex,
      publicKey: stored.publicKey,
      secretKey: stored.secretKey,
      preimage: stored.preimage,
      preimageHash: stored.preimageHash,
      ...(stored.targetAddress ? { targetAddress: stored.targetAddress } : {}),
      response,
    },
  };
}

function invalid(reason: string): never {
  throw new Error(`Invalid refund file: ${reason}.`);
}

const isHex = (value: unknown, bytes: number): value is string =>
  typeof value === "string" &&
  value.length === bytes * 2 &&
  /^[0-9a-f]+$/i.test(value);

/**
 * Parses and checks a refund file without storing anything.
 *
 * Checks the format and version, that the public key belongs to the secret
 * key, that the preimage hashes to its hash, and that the HTLC rebuilt from
 * the file's terms and refund key is the address the file names — so a
 * file that passes can actually sign a refund of that address.
 *
 * @param data - The file content (JSON string) or the already parsed object.
 * @throws Error if the file is malformed or inconsistent.
 */
export function parseSwapRefundFile(data: string | unknown): SwapRefundFile {
  let file: SwapRefundFile;
  try {
    file = (typeof data === "string" ? JSON.parse(data) : data) as never;
  } catch {
    invalid("not valid JSON");
  }
  if (!file || typeof file !== "object") invalid("not an object");
  if (file.format !== SWAP_REFUND_FILE_FORMAT)
    invalid(`format is not "${SWAP_REFUND_FILE_FORMAT}"`);
  if (file.version !== SWAP_REFUND_FILE_VERSION)
    invalid(
      `unsupported version ${String(file.version)} (this SDK reads version ${SWAP_REFUND_FILE_VERSION})`,
    );
  const swap = file.swap;
  const response = swap?.response;
  if (!swap || !response || typeof response !== "object")
    invalid("missing swap data");
  if (typeof file.swapId !== "string" || file.swapId !== response.id)
    invalid("swap ID does not match the swap terms");
  if (
    !isOnchainRefundableDirection(response.direction) ||
    file.direction !== response.direction
  )
    invalid(`unsupported direction ${String(response.direction)}`);
  if (
    !Number.isInteger(swap.keyIndex) ||
    swap.keyIndex < 0 ||
    swap.keyIndex >= 0x80000000
  )
    invalid("bad key index");
  if (!isHex(swap.secretKey, 32)) invalid("bad secret key");
  if (!isHex(swap.publicKey, 33)) invalid("bad public key");
  if (!isHex(swap.preimage, 32) || !isHex(swap.preimageHash, 32))
    invalid("bad preimage");
  let derived: string;
  try {
    derived = hex.encode(
      secp256k1.getPublicKey(hex.decode(swap.secretKey.toLowerCase()), true),
    );
  } catch {
    invalid("bad secret key");
  }
  if (derived !== swap.publicKey.toLowerCase())
    invalid("public key does not belong to the secret key");
  if (
    hex.encode(sha256(hex.decode(swap.preimage.toLowerCase()))) !==
    swap.preimageHash.toLowerCase()
  )
    invalid("preimage does not match its hash");

  const terms = onchainHtlcTerms(response);
  const network = toBitcoinNetwork(terms.network);
  if (!network || file.network !== terms.network)
    invalid(`unknown or inconsistent network ${String(file.network)}`);
  if (
    file.htlcAddress !== terms.htlcAddress ||
    file.refundLocktime !== terms.refundLocktime ||
    !Number.isInteger(terms.refundLocktime)
  )
    invalid("HTLC address or locktime does not match the swap terms");
  if (
    typeof terms.hashLock !== "string" ||
    typeof terms.serverPubKey !== "string"
  )
    invalid("missing HTLC terms");
  let matches: boolean;
  try {
    matches = verifyHtlcAddress(
      terms.htlcAddress,
      terms.hashLock,
      xOnly(terms.serverPubKey),
      xOnly(swap.publicKey.toLowerCase()),
      terms.refundLocktime,
      network,
      terms.scriptVersion,
    );
  } catch {
    matches = false;
  }
  if (!matches)
    invalid(
      "the HTLC rebuilt from the swap terms and refund key is not the file's HTLC address",
    );
  if (typeof file.apiUrl !== "string") invalid("missing API URL");
  return file;
}

/** Everything needed to build the refund transaction of a refund file. */
export interface SwapRefundTerms {
  network: BitcoinNetwork;
  htlcAddress: string;
  /** Unix time (seconds); the refund is valid once the chain's MTP reaches it. */
  refundLocktime: number;
  /** HASH160 hash lock (hex, 20 bytes). */
  hashLock: string;
  /** Server key (x-only hex). */
  serverPubKey: string;
  /** Refund key (x-only hex). */
  userPubKey: string;
  /** Refund secret key (hex, 32 bytes). */
  userSecretKey: string;
  btcHtlcScriptVersion?: number;
  /** Funding outpoint, when the server had seen it at export time. */
  fundTxid?: string;
  fundVout?: number;
}

/**
 * The refund terms of a refund file, for building the refund with
 * `buildOnchainRefundTransaction` without a {@link Client} or the swap API
 * (e.g. a standalone refund page that only talks to Esplora).
 *
 * @throws Error if the file does not pass {@link parseSwapRefundFile}.
 */
export function swapRefundTerms(data: string | unknown): SwapRefundTerms {
  const file = parseSwapRefundFile(data);
  const terms = onchainHtlcTerms(file.swap.response);
  const response = file.swap.response as unknown as {
    btc_fund_txid?: string | null;
    btc_fund_vout?: number | null;
  };
  return {
    network: toBitcoinNetwork(terms.network) as BitcoinNetwork,
    htlcAddress: terms.htlcAddress,
    refundLocktime: terms.refundLocktime,
    hashLock: terms.hashLock,
    serverPubKey: xOnly(terms.serverPubKey),
    userPubKey: xOnly(file.swap.publicKey.toLowerCase()),
    userSecretKey: file.swap.secretKey.toLowerCase(),
    ...(terms.scriptVersion !== undefined
      ? { btcHtlcScriptVersion: terms.scriptVersion }
      : {}),
    ...(response.btc_fund_txid ? { fundTxid: response.btc_fund_txid } : {}),
    ...(typeof response.btc_fund_vout === "number"
      ? { fundVout: response.btc_fund_vout }
      : {}),
  };
}

/** The {@link StoredSwap} a checked refund file restores. */
export function storedSwapFromRefundFile(
  file: SwapRefundFile,
  now: number = Date.now(),
): StoredSwap {
  return {
    version: SWAP_STORAGE_VERSION,
    swapId: file.swapId,
    keyIndex: file.swap.keyIndex,
    response: file.swap.response,
    publicKey: file.swap.publicKey.toLowerCase(),
    secretKey: file.swap.secretKey.toLowerCase(),
    preimage: file.swap.preimage.toLowerCase(),
    preimageHash: file.swap.preimageHash.toLowerCase(),
    storedAt: now,
    updatedAt: now,
    ...(file.swap.targetAddress
      ? { targetAddress: file.swap.targetAddress }
      : {}),
  };
}
