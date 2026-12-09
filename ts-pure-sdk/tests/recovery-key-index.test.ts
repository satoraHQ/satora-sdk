import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "../src/client.js";
import { deriveEvmAddress } from "../src/evm/signing.js";
import { bytesToHex } from "../src/signer/index.js";
import {
  InMemorySwapStorage,
  InMemoryWalletStorage,
} from "../src/storage/index.js";
import type { StoredSwap } from "../src/storage/types.js";
import { swapResponse } from "./evm-funding-fixture.js";
import vectors from "./fixtures/evm-deposit-keys.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Cursor {
  next_index: number;
  scanned_until: number;
  swaps?: Record<string, unknown>[];
}

async function recovering(
  cursor: () => Cursor,
  {
    signerStorage = true,
    storage = new InMemorySwapStorage(),
  }: { signerStorage?: boolean; storage?: InMemorySwapStorage } = {},
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const { swaps = [], ...rest } = cursor();
      return Response.json({
        swaps,
        highest_index: Math.max(0, rest.next_index - 1),
        complete: true,
        ...rest,
      });
    }),
  );
  let builder = Client.builder()
    .withBaseUrl("https://api.test")
    .withMnemonic(vectors.mnemonic)
    .withSwapStorage(storage);
  if (signerStorage)
    builder = builder.withSignerStorage(new InMemoryWalletStorage());
  return { client: await builder.build(), storage };
}

/** A recovered EVM-sourced swap at `index`, depositing from `depositor`. */
function recoveredAt(
  client: Client,
  index: number,
  depositor: string,
  status = "pending",
) {
  return {
    ...swapResponse({ clientEvmAddress: depositor, gasless: true }),
    id: `00000000-0000-4000-8000-00000000000${index}`,
    status,
    index,
    evm_hash_lock: bytesToHex(
      client.deriveSwapParamsAtIndex(index).preimageHash,
    ),
  };
}

describe("recovery cursor", () => {
  it.each([
    ["scanned below the start", 5, { next_index: 5, scanned_until: 4 }],
    [
      "scanned past the hardened range",
      0,
      { next_index: 1, scanned_until: 2 ** 31 },
    ],
    ["a next index below the start", 5, { next_index: 4, scanned_until: 9 }],
    ["a next index past the scan", 0, { next_index: 12, scanned_until: 10 }],
    [
      "a next index past the Rust SDK's ceiling",
      0,
      { next_index: 10_001_002, scanned_until: 10_001_001 },
    ],
    ["a fractional next index", 0, { next_index: 1.5, scanned_until: 3 }],
  ])("refuses %s before moving the key index", async (_, startIndex, cursor) => {
    const { client, storage } = await recovering(() => cursor);
    await client.setKeyIndex(3);
    await expect(client.recoverSwaps({ startIndex })).rejects.toThrow(
      "Invalid recovery cursor",
    );
    expect(await client.getKeyIndex()).toBe(3);
    expect(await storage.getAll()).toEqual([]);
  });

  it.each([
    ["at the next index", 2],
    ["below the start", 0],
    ["past the scan", 5],
  ])("refuses a swap %s before storing anything", async (_, index) => {
    let swaps: Record<string, unknown>[] = [];
    const { client, storage } = await recovering(() => ({
      next_index: 2,
      scanned_until: 3,
      swaps,
    }));
    swaps = [recoveredAt(client, index, vectors.walletEvmAddress)];
    await expect(client.recoverSwaps({ startIndex: 1 })).rejects.toThrow(
      "Invalid recovery cursor",
    );
    expect(await client.getKeyIndex()).toBe(0);
    expect(await storage.getAll()).toEqual([]);
  });

  it.each([
    true,
    false,
  ])("never lowers the key index (signer storage=%s)", async (signerStorage) => {
    const { client } = await recovering(
      () => ({ next_index: 2, scanned_until: 1 }),
      { signerStorage },
    );
    for (let i = 0; i < 5; i++) await client.deriveSwapParams();
    await client.recoverSwaps();
    expect(await client.getKeyIndex()).toBe(5);
    expect((await client.deriveSwapParams()).keyIndex).toBe(5);
  });

  it.each([
    true,
    false,
  ])("raises the key index to the next index (signer storage=%s)", async (signerStorage) => {
    const { client } = await recovering(
      () => ({ next_index: 4, scanned_until: 3 }),
      { signerStorage },
    );
    await client.recoverSwaps();
    expect(await client.getKeyIndex()).toBe(4);
  });
});

describe("which recovered swap lends its account", () => {
  const LATER = "00000000-0000-4000-8000-000000000002";

  async function linked(
    storage: InMemorySwapStorage,
    build: (
      client: Client,
    ) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>,
  ) {
    let swaps: Record<string, unknown>[] = [];
    const { client } = await recovering(
      () => ({ next_index: 3, scanned_until: 2, swaps }),
      { storage },
    );
    swaps = await build(client);
    await client.recoverSwaps();
    return { client, stored: (await storage.get(LATER)) as StoredSwap };
  }

  it("lends the Rust SDK's per-swap account of an earlier refunded swap", async () => {
    const [rust] = vectors.swaps.filter((swap) => swap.keyIndex === 0);
    const { stored } = await linked(new InMemorySwapStorage(), (client) => [
      recoveredAt(client, 0, rust.perSwapEvmAddress, "clientrefunded"),
      recoveredAt(client, 2, rust.perSwapEvmAddress),
    ]);
    expect(stored.evmDepositorKeyIndex).toBe(0);
    expect(deriveEvmAddress(stored.evmDepositorSecretKey!).toLowerCase()).toBe(
      rust.perSwapEvmAddress,
    );
  });

  it("never lends a later swap's account", async () => {
    const storage = new InMemorySwapStorage();
    const { stored } = await linked(storage, (client) => {
      const laterAccount = deriveEvmAddress(
        client.deriveSwapParamsAtIndex(2).secretKey,
      );
      return [
        { ...recoveredAt(client, 1, laterAccount), id: LATER },
        {
          ...recoveredAt(client, 2, laterAccount, "expired"),
          id: "00000000-0000-4000-8000-00000000000a",
        },
      ];
    });
    expect(stored.keyIndex).toBe(1);
    expect(stored.evmDepositorSecretKey).toBeUndefined();
  });

  it("never lends through a record this seed does not derive", async () => {
    // A record left by another wallet at index 0, naming this seed's account.
    const storage = new InMemorySwapStorage();
    const other = await Client.builder()
      .withBaseUrl("https://api.test")
      .withMnemonic(
        "legal winner thank year wave sausage worth useful legal winner thank yellow",
      )
      .build();
    const foreign = other.deriveSwapParamsAtIndex(0);
    const { stored } = await linked(storage, async (client) => {
      const account = deriveEvmAddress(
        client.deriveSwapParamsAtIndex(0).secretKey,
      );
      const { index: _, ...response } = recoveredAt(
        client,
        0,
        account,
        "expired",
      );
      await storage.store({
        version: 1,
        swapId: "foreign",
        keyIndex: 0,
        response,
        publicKey: bytesToHex(foreign.publicKey),
        preimage: bytesToHex(foreign.preimage),
        preimageHash: bytesToHex(foreign.preimageHash),
        secretKey: bytesToHex(foreign.secretKey),
        storedAt: 0,
        updatedAt: 0,
      } as unknown as StoredSwap);
      return [recoveredAt(client, 2, account)];
    });
    expect(stored.evmDepositorSecretKey).toBeUndefined();
  });

  it("keeps a depositor pinned while recovery scanned", async () => {
    const pinned = bytesToHex(new Uint8Array(32).fill(7));
    class RacingStorage extends InMemorySwapStorage {
      override async getAll(): Promise<StoredSwap[]> {
        const snapshot = await super.getAll();
        const current = await this.get(LATER);
        if (current)
          await this.store({
            ...current,
            evmDepositorSecretKey: pinned,
            evmDepositorKeyIndex: 1,
          });
        return snapshot;
      }
    }
    const { stored } = await linked(new RacingStorage(), (client) => {
      const account = deriveEvmAddress(
        client.deriveSwapParamsAtIndex(0).secretKey,
      );
      return [
        recoveredAt(client, 0, account, "clientrefunded"),
        recoveredAt(client, 2, account),
      ];
    });
    expect(stored.evmDepositorSecretKey).toBe(pinned);
    expect(stored.evmDepositorKeyIndex).toBe(1);
  });
});
