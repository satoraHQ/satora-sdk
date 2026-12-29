import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "../src/client.js";
import { deriveEvmAddress } from "../src/evm/signing.js";
import { bytesToHex, Signer } from "../src/signer/index.js";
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
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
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

  it("lends an expired swap's account to a gasless retry only", async () => {
    for (const gasless of [true, false]) {
      const { client, stored } = await linked(
        new InMemorySwapStorage(),
        (client) => {
          const account = deriveEvmAddress(
            client.deriveSwapParamsAtIndex(0).secretKey,
          );
          return [
            recoveredAt(client, 0, account, "expired"),
            { ...recoveredAt(client, 2, account), gasless },
          ];
        },
      );
      expect(stored.evmDepositorSecretKey).toBe(
        gasless
          ? bytesToHex(client.deriveSwapParamsAtIndex(0).secretKey)
          : undefined,
      );
      expect(stored.evmDepositorKeyIndex).toBe(gasless ? 0 : undefined);
    }
  });

  it.each([
    "clientrefunded",
    "clientrefundedserverrefunded",
  ])("lends a %s swap's account to its continuation", async (status) => {
    const { client, stored } = await linked(
      new InMemorySwapStorage(),
      (client) => {
        const account = deriveEvmAddress(
          client.deriveSwapParamsAtIndex(1).secretKey,
        );
        return [
          recoveredAt(client, 0, account, "pending"),
          recoveredAt(client, 1, account, status),
          { ...recoveredAt(client, 2, account), gasless: false },
        ];
      },
    );
    expect(stored.evmDepositorSecretKey).toBe(
      bytesToHex(client.deriveSwapParamsAtIndex(1).secretKey),
    );
    expect(stored.evmDepositorKeyIndex).toBe(1);
  });

  it("lends each of one swap's accounts to the borrower that names it", async () => {
    const [rust] = vectors.swaps.filter((swap) => swap.keyIndex === 0);
    const { client, storage } = await recovering(() => ({
      next_index: 5,
      scanned_until: 4,
      swaps,
    }));
    const account = deriveEvmAddress(
      client.deriveSwapParamsAtIndex(0).secretKey,
    );
    const swaps = [
      recoveredAt(client, 0, account, "expired"),
      recoveredAt(client, 1, account),
      recoveredAt(client, 2, rust.perSwapEvmAddress),
      recoveredAt(client, 3, account),
      recoveredAt(client, 4, "0x90f79bf6eb2c4f870365e785982e1f101e93b906"),
    ];
    const result = await client.recoverSwaps();
    const lent = result.swaps.map((swap) => [
      swap.evmDepositorKeyIndex,
      swap.evmDepositorSecretKey &&
        deriveEvmAddress(swap.evmDepositorSecretKey).toLowerCase(),
    ]);
    expect(lent).toEqual([
      [undefined, undefined],
      [0, account.toLowerCase()],
      [0, rust.perSwapEvmAddress],
      [0, account.toLowerCase()],
      [undefined, undefined],
    ]);
    expect(await storage.getAll()).toEqual(result.swaps);
  });

  it("derives each index a bounded number of times, however many swaps look for an account", async () => {
    const count = 12;
    const { client } = await recovering(() => ({
      next_index: count,
      scanned_until: count - 1,
      swaps,
    }));
    // The wallet-level account old gasless swaps deposited from: no swap's own
    // key and no lender matches it, so every swap checks every earlier one.
    const swaps = Array.from({ length: count }, (_, index) =>
      recoveredAt(client, index, client.getEvmAddress(), "expired"),
    );
    const swapKeys = vi.spyOn(Signer.prototype, "deriveSwapParams");
    const rustKeys = vi.spyOn(Signer.prototype, "deriveRustSwapEvmKey");
    const { swaps: recovered } = await client.recoverSwaps();
    expect(recovered).toHaveLength(count);
    // Once for the swap itself, once more as a possible lender.
    for (const derive of [swapKeys, rustKeys]) {
      const perIndex = new Map<number, number>();
      for (const [index] of derive.mock.calls)
        perIndex.set(index, (perIndex.get(index) ?? 0) + 1);
      expect(perIndex.size).toBe(count);
      expect(Math.max(...perIndex.values())).toBeLessThanOrEqual(2);
    }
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

  it.each([
    ["nothing", false],
    ["the seed's own record at that index", true],
  ])("never lends through a record this seed does not derive, but lends through %s", async (_name, genuine) => {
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
      // Stored after the foreign record, so recovery meets that one first.
      return [
        ...(genuine ? [recoveredAt(client, 0, account, "expired")] : []),
        recoveredAt(client, 2, account),
      ];
    });
    expect(stored.evmDepositorKeyIndex).toBe(genuine ? 0 : undefined);
    expect(Boolean(stored.evmDepositorSecretKey)).toBe(genuine);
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
