import { recoverAddress } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeCoordinatorCallsHash } from "../src/evm/coordinator.js";
import {
  Client,
  InMemorySwapStorage,
  InMemoryWalletStorage,
} from "../src/index.js";
import { PAYMENT_HASH } from "./bolt11-fixture.js";
import {
  COORDINATOR,
  SERVER,
  TIMELOCK,
  USDC,
  WBTC,
} from "./evm-funding-fixture.js";
import vectors from "./fixtures/evm-deposit-keys.js";

const mnemonic =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const target = "tb1qtest";
const options = {
  gasless: true,
  userAddress: "",
  tokenAddress: USDC,
  evmChainId: 137,
  sourceAmount: 1000000n,
  targetAddress: target,
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function setup() {
  const responses = new Map<string, Record<string, unknown>>();
  let nextId = 0;
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      const path = new URL(request.url).pathname;
      if (
        request.method === "POST" &&
        /^\/swap\/evm\/(bitcoin|arkade|lightning)$/.test(path)
      ) {
        const body = await request.json();
        const response = {
          id: `swap-${nextId++}`,
          direction: `evm_to_${path.split("/").at(-1)}`,
          hash_lock: body.hash_lock ?? PAYMENT_HASH,
          target_arkade_address: body.target_address,
          status: "pending",
          client_evm_address: body.user_address,
          gasless: body.gasless,
          evm_hash_lock: body.hash_lock,
          btc_hash_lock: body.hash_lock,
          target_btc_address: body.target_address,
          source_amount: body.amount_in,
          source_token: { token_id: USDC, chain: "137" },
          evm_chain_id: body.evm_chain_id,
          evm_coordinator_address: COORDINATOR,
          evm_htlc_address: "0x1111111111111111111111111111111111111111",
          evm_htlc_kind: "erc20",
          evm_htlc_version: 7,
          server_evm_address: SERVER,
          evm_refund_locktime: TIMELOCK,
          evm_htlc_token: WBTC,
        };
        responses.set(response.id, response);
        return Response.json(response);
      }
      if (request.method === "POST" && path === "/swap/recover") {
        return Response.json({
          swaps: [...responses.values()].map((response, index) => ({
            ...response,
            index,
          })),
          next_index: responses.size,
          highest_index: responses.size - 1,
          scanned_until: responses.size,
          complete: true,
        });
      }
      const response = responses.get(path.split("/")[2]);
      if (response && path.endsWith("/fund-gasless")) {
        return Response.json({ tx_hash: `0x${"ab".repeat(32)}` });
      }
      if (response && path.endsWith("/swap-and-lock-calldata-permit2")) {
        return Response.json({
          coordinator_address: COORDINATOR,
          permit2_address: "0x000000000022d473030f116ddee9f6b43ac78ba3",
          source_token_address: USDC,
          source_amount: response.source_amount,
          lock_token_address: WBTC,
          preimage_hash: response.evm_hash_lock,
          claim_address: SERVER,
          timelock: TIMELOCK,
          calls: [],
          calls_hash: computeCoordinatorCallsHash([]),
          depositor_delegation: null,
        });
      }
      if (response && path.endsWith(`/${response.id}`))
        return Response.json(response);
      throw new Error(`Unexpected test request ${request.method} ${path}`);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  const storage = new InMemorySwapStorage();
  const client = await Client.builder()
    .withBaseUrl("https://swap.test")
    .withMnemonic(mnemonic)
    .withSignerStorage(new InMemoryWalletStorage())
    .withSwapStorage(storage)
    .withAa({ bundlerUrl: "https://bundler.test" })
    .build();
  return { client, storage, responses, fetchMock };
}

describe("Rust SDK per-swap deposit key", () => {
  it("recovers a Rust-made swap and signs its refund with the Rust deposit key", async () => {
    const { client, storage, responses, fetchMock } = await setup();
    const { response } = await client.createEvmToBitcoinSwap(options);
    const keyIndex = (await storage.get(response.id))!.keyIndex;
    const rust = vectors.swaps.find((swap) => swap.keyIndex === keyIndex)!;
    expect(rust).toBeDefined();
    // The Rust SDK registers its own per-swap account as the depositor.
    responses.get(response.id)!.client_evm_address = rust.perSwapEvmAddress;
    await storage.clear();
    await client.recoverSwaps();
    const recovered = (await storage.get(response.id))!;
    expect(recovered.evmFundingTerms?.depositor).toBeUndefined();
    const key = await client.getSwapDepositorKey(response.id);
    expect(key.address.toLowerCase()).toBe(rust.perSwapEvmAddress);
    expect(key.keyIndex).toBe(keyIndex);
    const digest = `0x${"5a".repeat(32)}` as const;
    vi.spyOn(client, "buildCollabRefundEvmTypedData").mockResolvedValue({
      digest,
      params: { refundPath: "coordinator" },
    } as never);
    let body: { v: number; r: string; s: string; depositor_address: string };
    const serve = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname.endsWith("/collab-refund-evm")) {
        body = await request.json();
        return Response.json({ id: response.id, tx_hash: "0x01", message: "" });
      }
      return serve(input, init);
    });
    await client.collabRefundEvmSwap(response.id);
    expect(body!.depositor_address.toLowerCase()).toBe(rust.perSwapEvmAddress);
    const signer = await recoverAddress({
      hash: digest,
      signature: `0x${body!.r.replace(/^0x/, "")}${body!.s.replace(/^0x/, "")}${body!.v.toString(16)}`,
    });
    expect(signer.toLowerCase()).toBe(rust.perSwapEvmAddress);
  });

  it.each([
    -1,
    2 ** 31,
  ])("derives no per-swap deposit key outside the hardened range (index %i)", async (keyIndex) => {
    const { client, storage } = await setup();
    const { response } = await client.createEvmToBitcoinSwap(options);
    const stored = (await storage.get(response.id))!;
    await storage.store({
      ...stored,
      keyIndex,
      evmFundingTerms: undefined,
      response: {
        ...stored.response,
        gasless: false,
        client_evm_address: vectors.walletEvmAddress,
      } as never,
    });
    const key = await client.getSwapDepositorKey(response.id);
    expect(key.address.toLowerCase()).toBe(vectors.walletEvmAddress);
  });
});
