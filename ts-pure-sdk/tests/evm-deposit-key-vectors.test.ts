import { bytesToHex } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { deriveEvmAddress } from "../src/evm/signing.js";
import { Client, InMemorySwapStorage, type StoredSwap } from "../src/index.js";
import vectors from "./fixtures/evm-deposit-keys.js";

// Shared with the Rust SDK's signer tests. A swap created by either SDK must
// resolve to the same deposit account when the other SDK recovers it.
async function recordAt(keyIndex: number, depositor: string) {
  const storage = new InMemorySwapStorage();
  const client = await Client.builder()
    .withBaseUrl("https://swap.test")
    .withMnemonic(vectors.mnemonic)
    .withSwapStorage(storage)
    .build();
  const params = client.deriveSwapParamsAtIndex(keyIndex);
  const record = {
    version: 2,
    swapId: `swap-${keyIndex}`,
    keyIndex,
    secretKey: bytesToHex(params.secretKey),
    publicKey: bytesToHex(params.publicKey),
    preimage: bytesToHex(params.preimage),
    preimageHash: bytesToHex(params.preimageHash),
    storedAt: 0,
    updatedAt: 0,
    response: {
      id: `swap-${keyIndex}`,
      direction: "evm_to_bitcoin",
      gasless: true,
      client_evm_address: depositor,
    },
  } as StoredSwap;
  await storage.store(record);
  return { client, record, params };
}

describe("EVM deposit keys shared with the Rust SDK", () => {
  it("derives the wallet account", async () => {
    const { client } = await recordAt(0, vectors.walletEvmAddress);
    expect(client.getEvmAddress().toLowerCase()).toBe(vectors.walletEvmAddress);
  });

  it.each(vectors.swaps)("derives swap key $keyIndex", async (swap) => {
    const { params } = await recordAt(swap.keyIndex, swap.swapKeyEvmAddress);
    expect(bytesToHex(params.secretKey)).toBe(swap.swapSecretKey);
    expect(deriveEvmAddress(params.secretKey).toLowerCase()).toBe(
      swap.swapKeyEvmAddress,
    );
  });

  it.each(
    vectors.swaps,
  )("recovers the Rust per-swap account $keyIndex", async (swap) => {
    const { client, record } = await recordAt(
      swap.keyIndex,
      swap.perSwapEvmAddress,
    );
    const key = await client.getSwapDepositorKey(record.swapId);
    expect(key.address.toLowerCase()).toBe(swap.perSwapEvmAddress);
  });
});
