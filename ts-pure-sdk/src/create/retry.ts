/**
 * Retry helper for swap creation when the server rejects a taken key index or
 * a duplicate hash lock, and error types for non-retryable duplicate conditions.
 */

import { createSdkLogger } from "../logging.js";
import type { CreateSwapContext } from "./types.js";

const MAX_RETRIES = 10;
const SKIP_COUNT = 10;

/**
 * Thrown when the server rejects a submarine swap because the Lightning
 * invoice has already been used in another swap. This cannot be retried
 * automatically — the caller must provide a different invoice.
 */
export class DuplicateInvoiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DuplicateInvoiceError";
  }
}

/**
 * Returns true if the error indicates a hash lock collision (409 Conflict
 * from the server, or a rejection for a reused preimage hash).
 */
function isHashCollisionError(message: string): boolean {
  return message.includes("a swap with this preimage hash exists already");
}

/** A failed create, with the server's `code` when it sent one. */
type CreateError = Error & { status: number; code?: string };

/**
 * The error a create throws when the server refuses it. The message is the
 * same as before codes existed, for callers that match on its text.
 */
export function createFailed(error: unknown, status: number): CreateError {
  const failure: CreateError = Object.assign(
    new Error(`Failed to create swap: ${JSON.stringify(error)}`),
    { status },
  );
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string") {
    failure.code = code;
  }
  return failure;
}

/**
 * True if the server refused the create because the key index is taken: the
 * swap's `user_id`, derived from that index, already has a swap. Any route
 * can move on to the next index. A hash collision moves on only where the
 * hash comes from the key; on a Lightning payout it is the invoice's.
 */
function shouldSkipIndex(e: unknown, invoiceOwned: boolean): boolean {
  if (!(e instanceof Error)) {
    return false;
  }
  if ((e as CreateError).code === "user_id_in_use") {
    return true;
  }
  return !invoiceOwned && isHashCollisionError(e.message);
}

/**
 * Returns true if the error indicates a duplicate Lightning invoice.
 */
export function isDuplicateInvoiceError(message: string): boolean {
  return message.includes("a swap with this invoice exists already");
}

/**
 * Wraps a swap creation attempt with automatic retry on a taken key index.
 *
 * When the server reports the index's `user_id` in use, or (unless
 * `invoiceOwned`) a duplicate preimage hash, this skips the key index forward
 * and retries with fresh params.
 *
 * @param ctx - The swap creation context (must include skipKeyIndices).
 * @param attempt - A function that derives params and creates the swap.
 *                  Called once per attempt; must call ctx.deriveSwapParams() internally.
 * @param options.invoiceOwned - The hash lock is the payment hash of the
 *                  caller's invoice, so a hash collision is not retried.
 */
export async function retryOnHashCollision<T>(
  ctx: CreateSwapContext,
  attempt: () => Promise<T>,
  { invoiceOwned = false }: { invoiceOwned?: boolean } = {},
): Promise<T> {
  let lastError: Error | undefined;
  const logger = createSdkLogger(ctx).child({
    module: "create/retry",
    operation: "create.retry_on_hash_collision",
  });

  for (let i = 0; i < MAX_RETRIES; i++) {
    try {
      return await attempt();
    } catch (e) {
      logger.debug({
        event: "create.retry.attempt_failed",
        message: "Swap creation attempt failed",
        data: { attempt: i + 1 },
        error: e,
      });

      if (shouldSkipIndex(e, invoiceOwned)) {
        lastError = e as Error;
        if (ctx.skipKeyIndices) {
          await ctx.skipKeyIndices(SKIP_COUNT);
        }
        continue;
      }
      throw e;
    }
  }

  throw lastError;
}
