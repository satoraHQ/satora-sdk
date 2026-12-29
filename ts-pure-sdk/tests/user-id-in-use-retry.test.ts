import { describe, expect, it, vi } from "vitest";
import { createArkadeToLightningSwap } from "../src/create/arkade-to-lightning.js";
import { createBitcoinToLightningSwap } from "../src/create/bitcoin-to-lightning.js";
import { createEvmToLightningSwap } from "../src/create/evm-to-lightning.js";
import { createLightningToArkadeSwap } from "../src/create/lightning-to-arkade.js";
import type { CreateSwapContext } from "../src/create/types.js";
import { Client } from "../src/index.js";
import type { SwapParams } from "../src/signer/index.js";
import { INVOICE, PAYMENT_HASH } from "./bolt11-fixture.js";
import { SIGNER_ADDRESS, swapResponse, USDC } from "./evm-funding-fixture.js";
import vectors from "./fixtures/lightning-invoices.js";

const { swaps } = vectors;
const A2L = swaps.arkade_to_lightning.response;
const B2L = swaps.bitcoin_to_lightning.response;
const L2A = swaps.lightning_to_arkade.response;

// The server's texts, from swap/src/api/create_conflict.rs.
const PREIMAGE_TAKEN = "a swap with this preimage hash exists already";
const USER_ID_TAKEN = "a swap with this user_id exists already";
const PAYMENT_HASH_TAKEN = "a swap with this payment hash exists already";

async function paramsAt(index: number): Promise<SwapParams> {
  const client = await Client.builder().withMnemonic(vectors.mnemonic).build();
  return client.deriveSwapParamsAtIndex(index);
}

type Answer = { status: number; body: unknown };

const conflict = (body: Record<string, string>): Answer => ({
  status: 409,
  body,
});

/**
 * A create context whose server gives `answers` in turn, deriving the
 * `params` in turn. Each POST's body is recorded.
 */
function contextAnswering(answers: Answer[], params: SwapParams[]) {
  const bodies: Record<string, unknown>[] = [];
  const post = vi.fn(async (_path: string, init: { body: unknown }) => {
    bodies.push(init.body as Record<string, unknown>);
    const answer = answers[Math.min(bodies.length, answers.length) - 1];
    const response = new Response(null, { status: answer.status });
    return answer.status === 200
      ? { data: answer.body, error: undefined, response }
      : { data: undefined, error: answer.body, response };
  });
  let derived = 0;
  const derive = vi.fn(
    async () => params[Math.min(derived++, params.length - 1)],
  );
  const skip = vi.fn(async (_n: number) => {});
  const stored: unknown[] = [];
  const ctx = {
    apiClient: { POST: post } as unknown as CreateSwapContext["apiClient"],
    baseUrl: "http://swap.test",
    deriveSwapParams: derive,
    skipKeyIndices: skip,
    evmAddress: "0x9858EfFD232B4033E47d90003D41EC34EcaEda94",
    storeSwap: async (...args: unknown[]) => {
      stored.push(args);
    },
  } satisfies CreateSwapContext;
  return { ctx, post, bodies, derive, skip, stored };
}

async function failure(promise: Promise<unknown>) {
  return (await promise.then(
    () => {
      throw new Error("the create succeeded");
    },
    (e: unknown) => e,
  )) as Error & { status?: number; code?: string };
}

const invoiceRoutes = [
  {
    name: "Arkade to Lightning",
    index: 1,
    success: A2L as unknown,
    invoice: A2L.client_lightning_invoice,
    create: (ctx: CreateSwapContext) =>
      createArkadeToLightningSwap(
        { lightningInvoice: A2L.client_lightning_invoice },
        ctx,
      ),
  },
  {
    name: "Bitcoin to Lightning",
    index: 2,
    success: B2L as unknown,
    invoice: B2L.client_lightning_invoice,
    create: (ctx: CreateSwapContext) =>
      createBitcoinToLightningSwap(
        { lightningInvoice: B2L.client_lightning_invoice },
        ctx,
      ),
  },
  {
    name: "EVM to Lightning",
    index: 1,
    success: {
      ...swapResponse({ direction: "evm_to_lightning" }),
      client_evm_address: SIGNER_ADDRESS,
      hash_lock: PAYMENT_HASH,
    } as unknown,
    invoice: INVOICE,
    create: (ctx: CreateSwapContext) =>
      createEvmToLightningSwap(
        {
          evmChainId: 137,
          tokenAddress: USDC,
          userAddress: SIGNER_ADDRESS,
          lightningInvoice: INVOICE,
        },
        ctx,
      ),
  },
];

describe.each(invoiceRoutes)("$name", ({ index, success, invoice, create }) => {
  it("moves to the next key index with the same invoice when the index is taken", async () => {
    const taken = await paramsAt(0);
    const free = await paramsAt(index);
    const { ctx, post, bodies, skip, stored } = contextAnswering(
      [
        conflict({ error: USER_ID_TAKEN, code: "user_id_in_use" }),
        { status: 200, body: success },
      ],
      [taken, free],
    );

    const result = await create(ctx);

    expect(post).toHaveBeenCalledTimes(2);
    expect(bodies[1].lightning_invoice).toBe(invoice);
    expect(bodies[0].lightning_invoice).toBe(invoice);
    expect(bodies[0].user_id).not.toBe(bodies[1].user_id);
    expect(skip).toHaveBeenCalledTimes(1);
    expect(skip).toHaveBeenCalledWith(10);
    expect(result.swapParams).toBe(free);
    expect(stored).toHaveLength(1);
  });

  it("does not retry an invoice another swap already locks to", async () => {
    const { ctx, post, skip, stored } = contextAnswering(
      [conflict({ error: PAYMENT_HASH_TAKEN, code: "invoice_in_use" })],
      [await paramsAt(index)],
    );

    const error = await failure(create(ctx));

    expect(post).toHaveBeenCalledTimes(1);
    expect(skip).not.toHaveBeenCalled();
    expect(stored).toHaveLength(0);
    expect(error.code).toBe("invoice_in_use");
    expect(error.status).toBe(409);
    // The text callers matched on before codes existed.
    expect(error.message).toBe(
      `Failed to create swap: ${JSON.stringify({ error: PAYMENT_HASH_TAKEN, code: "invoice_in_use" })}`,
    );
  });

  it("does not retry a preimage-hash 409 from a server without codes", async () => {
    const { ctx, post, skip } = contextAnswering(
      [conflict({ error: PREIMAGE_TAKEN })],
      [await paramsAt(index)],
    );

    const error = await failure(create(ctx));

    expect(post).toHaveBeenCalledTimes(1);
    expect(skip).not.toHaveBeenCalled();
    expect(error.code).toBeUndefined();
  });

  it("gives up after ten taken indices, 110 indices on", async () => {
    const { ctx, post, derive, skip } = contextAnswering(
      [conflict({ error: USER_ID_TAKEN, code: "user_id_in_use" })],
      [await paramsAt(index)],
    );

    const error = await failure(create(ctx));

    expect(post).toHaveBeenCalledTimes(10);
    // Each attempt takes one index and skips ten.
    expect(derive).toHaveBeenCalledTimes(10);
    expect(skip.mock.calls).toEqual(Array(10).fill([10]));
    expect(error.code).toBe("user_id_in_use");
  });
});

describe("a route whose hash lock comes from the swap key", () => {
  const create = (ctx: CreateSwapContext) =>
    createLightningToArkadeSwap(
      { targetAddress: L2A.target_arkade_address, sourceAmountSats: 20000 },
      ctx,
    );

  it("retries a taken index once, though both the code and the text say so", async () => {
    const free = await paramsAt(1);
    const { ctx, post, skip, stored } = contextAnswering(
      [
        conflict({ error: PREIMAGE_TAKEN, code: "user_id_in_use" }),
        { status: 200, body: L2A },
      ],
      [await paramsAt(0), free],
    );

    const result = await create(ctx);

    expect(post).toHaveBeenCalledTimes(2);
    expect(skip).toHaveBeenCalledTimes(1);
    expect(result.swapParams).toBe(free);
    expect(stored).toHaveLength(1);
  });

  it("retries on the code alone, whatever the text", async () => {
    const { ctx, post } = contextAnswering(
      [
        conflict({ error: USER_ID_TAKEN, code: "user_id_in_use" }),
        { status: 200, body: L2A },
      ],
      [await paramsAt(0), await paramsAt(1)],
    );

    await create(ctx);

    expect(post).toHaveBeenCalledTimes(2);
  });

  // The server checks the hash before the user_id, so a taken index whose
  // swap has the same kind of hash lock answers with this code instead.
  it("retries a hash-lock 409 that carries the preimage text", async () => {
    const { ctx, post, skip } = contextAnswering(
      [
        conflict({ error: PREIMAGE_TAKEN, code: "hash_lock_in_use" }),
        { status: 200, body: L2A },
      ],
      [await paramsAt(0), await paramsAt(1)],
    );

    await create(ctx);

    expect(post).toHaveBeenCalledTimes(2);
    expect(skip).toHaveBeenCalledTimes(1);
  });

  it("still retries a preimage-hash 409 from a server without codes", async () => {
    const { ctx, post, skip } = contextAnswering(
      [conflict({ error: PREIMAGE_TAKEN }), { status: 200, body: L2A }],
      [await paramsAt(0), await paramsAt(1)],
    );

    await create(ctx);

    expect(post).toHaveBeenCalledTimes(2);
    expect(skip).toHaveBeenCalledTimes(1);
  });
});
