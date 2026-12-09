import { type Hex, hashTypedData, recoverAddress } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GetSwapResponse } from "../src/api/client.js";
import { computeCoordinatorCallsHash } from "../src/evm/coordinator.js";
import { deriveEvmAddress } from "../src/evm/signing.js";
import type { EvmSigner } from "../src/evm/wallet.js";
import {
  ClaimAddressNotControlledError,
  Client,
  InMemorySwapStorage,
} from "../src/index.js";
import { claimViaUserOp } from "../src/redeem/userop-claim.js";
import {
  HTLC,
  SERVER,
  SIGNER_ADDRESS,
  SWAP_ID,
  storedSwap,
  TIMELOCK,
} from "./evm-funding-fixture.js";
import vectors from "./fixtures/evm-deposit-keys.js";

vi.mock("../src/redeem/userop-claim.js", async (original) => ({
  ...(await original<typeof import("../src/redeem/userop-claim.js")>()),
  claimViaUserOp: vi.fn(),
}));

const WBTC = "0x1111111111111111111111111111111111111111";
const COORDINATOR = "0x2222222222222222222222222222222222222222";
const PREIMAGE = `0x${"00".repeat(32)}` as const;
const FOREIGN = "0x00000000000000000000000000000000000000ee";
const [rust] = vectors.swaps.filter((swap) => swap.keyIndex === 7);

/**
 * A recovered Bitcoin to Arbitrum swap at the shared vector's index 7, whose
 * recorded claim address is `claimAddress`, held by a client restored from
 * the vector seed.
 */
async function fixture(claimAddress: string, withAa = false) {
  const swap = {
    id: SWAP_ID,
    direction: "bitcoin_to_evm",
    status: "serverfunded",
    evm_chain_id: 42161,
    evm_htlc_kind: "erc20",
    evm_htlc_address: HTLC,
    evm_htlc_version: 4,
    evm_coordinator_address: COORDINATOR,
    evm_expected_sats: "10000",
    evm_refund_locktime: TIMELOCK,
    server_evm_address: SERVER,
    client_evm_address: claimAddress,
    target_evm_address: SIGNER_ADDRESS,
    wbtc_address: WBTC,
    target_token: { token_id: WBTC, chain: "42161" },
  } as unknown as Extract<GetSwapResponse, { direction: "bitcoin_to_evm" }>;
  const storage = new InMemorySwapStorage();
  await storage.store(
    storedSwap({
      response: swap,
      keyIndex: rust.keyIndex,
      secretKey: rust.swapSecretKey,
    }),
  );
  const posts: Record<string, Record<string, unknown>> = {};
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (init?.method === "POST" && typeof init.body === "string")
        posts[new URL(url).pathname] = JSON.parse(init.body);
      if (url.includes("chain-config")) return Response.json({ chains: [] });
      if (url.includes("claim-gasless"))
        return Response.json({
          id: SWAP_ID,
          status: "clientredeemed",
          tx_hash: "0xrelay",
          message: "relayed",
        });
      if (url.includes("redeem-and-swap-calldata"))
        return Response.json({
          min_amount_out: "10000",
          calls_hash: computeCoordinatorCallsHash([]),
        });
      return Response.json(swap);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  const builder = Client.builder()
    .withBaseUrl("https://example.test")
    .withSwapStorage(storage)
    .withMnemonic(vectors.mnemonic);
  if (withAa)
    builder.withAa({
      bundlerUrl: "https://bundler.test",
      paymasterPolicyId: "policy",
    });
  const requested = (fragment: string) =>
    fetchMock.mock.calls.some(([input]) =>
      String(input instanceof Request ? input.url : input).includes(fragment),
    );
  return { client: await builder.build(), posts, requested };
}

/**
 * Who signed a Redeem, with the digest rebuilt the way the server's
 * claim-gasless check rebuilds it, not with the SDK's own helper.
 */
async function redeemSigner(sig: { v: number; r: string; s: string }) {
  const digest = hashTypedData({
    domain: {
      name: "HTLCErc20",
      version: "4",
      chainId: 42161,
      verifyingContract: HTLC as Hex,
    },
    types: {
      Redeem: [
        { name: "preimage", type: "bytes32" },
        { name: "amount", type: "uint256" },
        { name: "token", type: "address" },
        { name: "sender", type: "address" },
        { name: "timelock", type: "uint256" },
        { name: "caller", type: "address" },
        { name: "destination", type: "address" },
        { name: "sweepToken", type: "address" },
        { name: "minAmountOut", type: "uint256" },
        { name: "callsHash", type: "bytes32" },
      ],
    },
    primaryType: "Redeem",
    message: {
      preimage: PREIMAGE,
      amount: 10000n,
      token: WBTC,
      sender: SERVER as Hex,
      timelock: BigInt(TIMELOCK),
      caller: COORDINATOR,
      destination: SIGNER_ADDRESS as Hex,
      sweepToken: WBTC,
      minAmountOut: 10000n,
      callsHash: computeCoordinatorCallsHash([]) as Hex,
    },
  });
  const r = sig.r.replace(/^0x/, "").padStart(64, "0");
  const s = sig.s.replace(/^0x/, "").padStart(64, "0");
  return (
    await recoverAddress({
      hash: digest,
      signature: `0x${r}${s}${sig.v.toString(16)}`,
    })
  ).toLowerCase();
}

function payoutWallet() {
  const sendTransaction = vi.fn(async () => `0x${"ab".repeat(32)}`);
  const signer = {
    address: SIGNER_ADDRESS,
    chainId: 42161,
    call: async () => "0x",
    sendTransaction,
    waitForReceipt: async () => ({
      status: "success",
      transactionHash: `0x${"ab".repeat(32)}`,
      blockNumber: 1n,
    }),
  } as unknown as EvmSigner;
  return { signer, sendTransaction };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("claiming a swap whose claim address is a Rust SDK per-swap account", () => {
  it("runs the sponsored claim from the Rust account", async () => {
    const { client, requested } = await fixture(rust.perSwapEvmAddress, true);
    vi.mocked(claimViaUserOp).mockResolvedValue({
      id: SWAP_ID,
      status: "clientredeemed",
      txHash: "0xuserop",
      message: "sponsored",
    });
    await client.claim(SWAP_ID);
    const { secretKey } = vi.mocked(claimViaUserOp).mock.calls[0][0];
    expect(deriveEvmAddress(secretKey).toLowerCase()).toBe(
      rust.perSwapEvmAddress,
    );
    expect(requested("claim-gasless")).toBe(false);
  });

  it("signs the relayed claim with the Rust account", async () => {
    const { client, posts } = await fixture(rust.perSwapEvmAddress);
    await client.claim(SWAP_ID);
    const body = posts[`/swap/${SWAP_ID}/claim-gasless`] as {
      v: number;
      r: string;
      s: string;
    };
    expect(await redeemSigner(body)).toBe(rust.perSwapEvmAddress);
  });

  it("signs the wallet-paid claim with the Rust account", async () => {
    const { client } = await fixture(rust.perSwapEvmAddress);
    const { signer, sendTransaction } = payoutWallet();
    await client.claimEvmWithSigner(SWAP_ID, signer);
    const { data } = (
      sendTransaction.mock.calls[0] as unknown as [{ data: string }]
    )[0];
    // redeemAndExecute's head: selector, then 32-byte slots with v, r, s at 9-11.
    const slot = (i: number) => data.slice(10 + 64 * i, 10 + 64 * (i + 1));
    const signature = {
      v: Number.parseInt(slot(9), 16),
      r: slot(10),
      s: slot(11),
    };
    expect(await redeemSigner(signature)).toBe(rust.perSwapEvmAddress);
  });

  it.each([
    ["the swap key", rust.swapKeyEvmAddress],
    ["the wallet-level key", vectors.walletEvmAddress.toLowerCase()],
  ])("still signs a claim addressed to %s with that key", async (_, address) => {
    const { client, posts } = await fixture(address);
    await client.claim(SWAP_ID);
    const body = posts[`/swap/${SWAP_ID}/claim-gasless`] as {
      v: number;
      r: string;
      s: string;
    };
    expect(await redeemSigner(body)).toBe(address);
  });
});

describe("a claim address no key of this wallet controls", () => {
  it.each([
    false,
    true,
  ])("is refused before the preimage leaves the client (AA=%s)", async (withAa) => {
    const { client, requested } = await fixture(FOREIGN, withAa);
    const refusal = client.claim(SWAP_ID);
    await expect(refusal).rejects.toBeInstanceOf(
      ClaimAddressNotControlledError,
    );
    await expect(refusal).rejects.toThrow(FOREIGN);
    // The auto-claim worker matches this name to hand the swap to the user
    // once instead of retrying.
    await expect(refusal).rejects.toMatchObject({
      name: "ClaimAddressNotControlledError",
      claimAddress: FOREIGN.toLowerCase(),
    });
    expect(claimViaUserOp).not.toHaveBeenCalled();
    expect(requested("redeem-and-swap-calldata")).toBe(false);
    expect(requested("claim-gasless")).toBe(false);
  });

  it("is refused before the wallet given to claim sends anything", async () => {
    const { client } = await fixture(FOREIGN);
    const { signer, sendTransaction } = payoutWallet();
    await expect(
      client.claimEvmWithSigner(SWAP_ID, signer),
    ).rejects.toBeInstanceOf(ClaimAddressNotControlledError);
    expect(sendTransaction).not.toHaveBeenCalled();
  });
});
