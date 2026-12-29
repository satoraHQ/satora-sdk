/**
 * Lightning to EVM swap creation via the generic endpoint.
 *
 * The user pays a hold invoice locked to the SDK-derived preimage hash;
 * the server funds an HTLCErc20 with the same lock, and the user's claim
 * (gasless via the coordinator) reveals the preimage that settles the
 * held payment. If anything fails before the claim, the held payment is
 * automatically returned to the payer when the hold expires — there is
 * no client-side refund action on this route.
 */

import { deriveEvmAddress } from "../evm/signing.js";
import { bytesToHex } from "../signer/index.js";
import {
  assertAddressEchoed,
  assertInvoicePays,
} from "../swap-verification.js";
import { createFailed, retryOnHashCollision } from "./retry.js";
import type {
  CreateSwapContext,
  LightningToEvmSwapOptions,
  LightningToEvmSwapResult,
} from "./types.js";

/**
 * Creates a new Lightning to EVM swap.
 *
 * Uses the chain-agnostic `/swap/lightning/evm` endpoint which supports
 * any ERC-20 token reachable through 1inch aggregation, plus CCTP/USDT0
 * bridge destinations.
 *
 * If the server rejects the hash lock (duplicate or collision), the
 * function automatically retries with a new key index.
 *
 * The returned invoice is decoded and its payment hash checked against the
 * hash of this swap's own secret before the swap is stored or returned. An
 * invoice on any other hash would let the server settle the payment without
 * ever funding the HTLC.
 *
 * @param options - The swap options.
 * @param ctx - The context containing API client and helper functions.
 * @returns The swap response and parameters for storage.
 * @throws {SwapVerificationError} if the server's invoice does not pay this
 *   swap's hash lock. Nothing is stored; do not pay that invoice.
 * @throws Error if the swap creation fails after all retries.
 *
 * @example
 * ```ts
 * const result = await createLightningToEvmSwap(
 *   {
 *     targetAddress: "0x1234...",
 *     tokenAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC on Polygon
 *     evmChainId: 137,
 *     sourceAmount: 100000, // 100k sats over Lightning
 *   },
 *   { apiClient, deriveSwapParams, storeSwap }
 * );
 * console.log("Pay this invoice:", result.response.bolt11_invoice);
 * ```
 */
export async function createLightningToEvmSwap(
  options: LightningToEvmSwapOptions,
  ctx: CreateSwapContext,
  /**
   * The lock's claim address when it is not this swap's own key: the
   * recipient's RIF Relay smart wallet on a chain that claims through RIF.
   */
  claimingAddressOverride?: string,
): Promise<LightningToEvmSwapResult> {
  if ((options.sourceAmount == null) === (options.targetAmount == null)) {
    throw new Error("Provide exactly one of sourceAmount or targetAmount");
  }

  return retryOnHashCollision(ctx, async () => {
    const swapParams = await ctx.deriveSwapParams();
    const hashLock = `0x${bytesToHex(swapParams.preimageHash)}`;
    const userId = bytesToHex(swapParams.userId);

    // The claiming address is this swap's own key, not the wallet-level
    // EVM address used for gasless deposits. A sponsored claim installs an
    // EIP-7702 delegation (Kernel) on the claiming address; keeping that
    // off the deposit address means Permit2 / EIP-2612 keep seeing a plain
    // EOA there. Recovery re-derives this key from the swap's index.
    const claimingAddress =
      claimingAddressOverride ?? deriveEvmAddress(swapParams.secretKey);

    const body = {
      hash_lock: hashLock,
      user_id: userId,
      claiming_address: claimingAddress,
      target_address: options.targetAddress,
      token_address: options.tokenAddress,
      evm_chain_id: options.evmChainId,
      amount_in: options.sourceAmount,
      amount_out: options.targetAmount?.toString(),
      invoice_description: options.invoiceDescription,
      referral_code: options.referralCode ?? ctx.referralCode,
      extra_fees: options.extraFees,
      promo_code: options.promoCode,
      gasless: options.gasless ?? true,
      bridge_target_chain: options.bridgeParams?.targetChain,
      bridge_target_token_address: options.bridgeParams?.targetTokenAddress,
      bridge_recipient_setup: options.bridgeParams?.recipientSetup,
    };
    const {
      data,
      error,
      response: http,
    } = await ctx.apiClient.POST("/swap/lightning/evm", {
      body,
    });

    if (error) {
      throw createFailed(error, http.status);
    }
    if (!data) {
      throw new Error("No swap data returned");
    }

    assertInvoicePays(data.bolt11_invoice, hashLock);
    // The claim pays the target and signs with the claiming key: both must
    // be the ones this client sent.
    assertAddressEchoed(data, "target_evm_address", options.targetAddress);
    assertAddressEchoed(data, "client_evm_address", claimingAddress);

    // Store the swap if storage is configured
    await ctx.storeSwap(
      data.id,
      swapParams,
      {
        ...data,
        direction: "lightning_to_evm",
      },
      options.targetAddress,
      {
        recipient: options.bridgeParams?.recipient,
        recipientWallet: options.bridgeParams?.recipientWallet,
      },
    );

    return { response: data, swapParams };
  });
}
