import { secp256k1 } from "@noble/curves/secp256k1.js";
import { Transaction } from "@scure/btc-signer";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Client,
  InMemorySwapStorage,
  InMemoryWalletStorage,
  parseSwapRefundFile,
  type StoredSwap,
  SWAP_REFUND_FILE_FORMAT,
  type SwapRefundFile,
} from "../src/index.js";
import { bytesToHex } from "../src/signer/index.js";
import vectors from "./fixtures/lightning-invoices.js";

// A real Bitcoin to Lightning swap from the regtest daemon, whose HTLC
// refunds to the key at index 2 of the fixture mnemonic.
const B2L = vectors.swaps.bitcoin_to_lightning.response;
const BASE_URL = "http://swap.test";
const ESPLORA_URL = "http://esplora.test";
const FUND_TXID = "ab".repeat(32);
const OTHER_MNEMONIC =
  "legal winner thank year wave sausage worth useful legal winner thank yellow";

afterEach(() => vi.unstubAllGlobals());

/** Answers `/mtp` with `mtp` and the funding tx from Esplora. */
function stubNetwork(mtp: number) {
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(`${url.origin}${url.pathname}`);
      if (url.origin === BASE_URL && url.pathname === "/mtp")
        return Response.json({ mtp, tip_height: 500 });
      if (url.origin === ESPLORA_URL && url.pathname === `/tx/${FUND_TXID}`)
        return Response.json({ vout: [{ value: 20214 }] });
      throw new Error(`unexpected request ${request.method} ${url}`);
    }),
  );
  return requests;
}

async function clientOf(mnemonic: string) {
  const storage = new InMemorySwapStorage();
  const client = await Client.builder()
    .withBaseUrl(BASE_URL)
    .withEsploraUrl(ESPLORA_URL)
    .withMnemonic(mnemonic)
    .withSignerStorage(new InMemoryWalletStorage())
    .withSwapStorage(storage)
    .build();
  return { client, storage };
}

/** The original browser: the fixture wallet with the swap stored at index 2. */
async function creator() {
  const { client, storage } = await clientOf(vectors.mnemonic);
  const params = client.deriveSwapParamsAtIndex(2);
  const stored: StoredSwap = {
    version: 2,
    swapId: B2L.id,
    keyIndex: 2,
    response: {
      ...B2L,
      btc_fund_txid: FUND_TXID,
      btc_fund_vout: 0,
      direction: "bitcoin_to_lightning",
    } as unknown as StoredSwap["response"],
    publicKey: bytesToHex(params.publicKey),
    secretKey: bytesToHex(params.secretKey),
    preimage: bytesToHex(params.preimage),
    preimageHash: bytesToHex(params.preimageHash),
    storedAt: 1,
    updatedAt: 1,
  };
  await storage.store(stored);
  return { client, storage, stored };
}

describe("swap refund files", () => {
  it("exports one swap's key material, never the wallet mnemonic", async () => {
    const { client, stored } = await creator();
    const json = await client.exportSwapRefundFile(B2L.id);
    const file = JSON.parse(json) as SwapRefundFile;

    expect(file).toMatchObject({
      format: SWAP_REFUND_FILE_FORMAT,
      version: 1,
      apiUrl: BASE_URL,
      network: "regtest",
      swapId: B2L.id,
      direction: "bitcoin_to_lightning",
      htlcAddress: B2L.btc_htlc_address,
      refundLocktime: B2L.btc_refund_locktime,
      swap: { keyIndex: 2, secretKey: stored.secretKey },
    });
    expect(json).not.toContain("mnemonic");
    expect(json).not.toContain(client.getMnemonic());
    expect(json).not.toContain("abandon");
  });

  it("restores the swap into another wallet, which can then refund it", async () => {
    const { client: original } = await creator();
    const json = await original.exportSwapRefundFile(B2L.id);

    // The API client binds fetch when it is built.
    const requests = stubNetwork(B2L.btc_refund_locktime + 60);
    const { client, storage } = await clientOf(OTHER_MNEMONIC);
    const restored = await client.importSwapRefundFile(json);
    expect(restored.swapId).toBe(B2L.id);
    expect(await storage.get(B2L.id)).toEqual(restored);

    const destination = "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080";
    const result = await client.refundSwap(B2L.id, {
      destinationAddress: destination,
      dryRun: true,
    });
    expect(result.message).toContain("dry run");
    expect(result.success).toBe(true);
    expect(result.htlcAddress).toBe(B2L.btc_htlc_address);
    expect(requests).toEqual([
      `${BASE_URL}/mtp`,
      `${ESPLORA_URL}/tx/${FUND_TXID}`,
    ]);

    const tx = Transaction.fromRaw(Buffer.from(result.txHex ?? "", "hex"), {
      allowUnknownOutputs: true,
    });
    expect(tx.lockTime).toBe(B2L.btc_refund_locktime);
    const input = tx.getInput(0).txid;
    expect(input && bytesToHex(input)).toBe(FUND_TXID);
    expect(tx.outputsLength).toBe(1);
  });

  it("restores from the parsed object as well as from the JSON string", async () => {
    const { client: original } = await creator();
    const file = JSON.parse(await original.exportSwapRefundFile(B2L.id));
    const { client } = await clientOf(OTHER_MNEMONIC);
    expect((await client.importSwapRefundFile(file)).swapId).toBe(B2L.id);
  });

  it("keeps a swap already stored under the same key", async () => {
    const { client, storage, stored } = await creator();
    const json = await client.exportSwapRefundFile(B2L.id);
    await storage.store({ ...stored, targetAddress: "kept" });

    const result = await client.importSwapRefundFile(json);
    expect(result.targetAddress).toBe("kept");
  });

  it("never overwrites a swap stored under another key", async () => {
    const { client: original } = await creator();
    const json = await original.exportSwapRefundFile(B2L.id);
    const { client, storage } = await clientOf(OTHER_MNEMONIC);
    const other = client.deriveSwapParamsAtIndex(0);
    const { stored } = await creator();
    const mine = {
      ...stored,
      secretKey: bytesToHex(other.secretKey),
    };
    await storage.store(mine);

    await expect(client.importSwapRefundFile(json)).rejects.toThrow(
      /different refund key/,
    );
    expect(await storage.get(B2L.id)).toEqual(mine);
  });

  it("refuses to export a swap that is not funded on-chain", async () => {
    const { client, storage, stored } = await creator();
    await storage.store({
      ...stored,
      swapId: "other",
      response: {
        ...stored.response,
        id: "other",
        direction: "arkade_to_lightning",
      } as StoredSwap["response"],
    });
    await expect(client.exportSwapRefundFile("other")).rejects.toThrow(
      /on-chain Bitcoin-funded swaps only/,
    );
    await expect(client.exportSwapRefundFile("missing")).rejects.toThrow(
      /not found/,
    );
  });

  describe("parseSwapRefundFile refuses", () => {
    async function exported(): Promise<SwapRefundFile> {
      const { client } = await creator();
      return JSON.parse(await client.exportSwapRefundFile(B2L.id));
    }

    it("non-JSON and foreign formats", async () => {
      expect(() => parseSwapRefundFile("{")).toThrow(/not valid JSON/);
      expect(() =>
        parseSwapRefundFile({ format: "satora-pay-recovery" }),
      ).toThrow(/format/);
      const file = await exported();
      expect(() => parseSwapRefundFile({ ...file, version: 2 })).toThrow(
        /unsupported version/,
      );
    });

    it.each<[string, (file: SwapRefundFile) => void, RegExp]>([
      [
        "a refund key that does not lock the HTLC",
        (f) => {
          f.swap.secretKey = "11".repeat(32);
          f.swap.publicKey = bytesToHex(
            secp256k1.getPublicKey(new Uint8Array(32).fill(0x11), true),
          );
        },
        /HTLC rebuilt/,
      ],
      [
        "a public key of another secret key",
        (f) => {
          f.swap.secretKey = "11".repeat(32);
        },
        /does not belong/,
      ],
      [
        "a changed locktime",
        (f) => {
          f.refundLocktime += 1;
          (
            f.swap.response as { btc_refund_locktime: number }
          ).btc_refund_locktime += 1;
        },
        /HTLC rebuilt/,
      ],
      [
        "an HTLC address other than the swap's",
        (f) => {
          f.htlcAddress = "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080";
        },
        /HTLC address or locktime/,
      ],
      [
        "another network",
        (f) => {
          f.network = "bitcoin";
        },
        /network/,
      ],
      [
        "a swap ID other than the terms'",
        (f) => {
          f.swapId = "00000000-0000-0000-0000-000000000000";
        },
        /swap ID/,
      ],
      [
        "a preimage that does not match its hash",
        (f) => {
          f.swap.preimage = "00".repeat(32);
        },
        /preimage/,
      ],
    ])("%s", async (_, tamper, error) => {
      const file = await exported();
      tamper(file);
      expect(() => parseSwapRefundFile(JSON.stringify(file))).toThrow(error);
      const { client, storage } = await clientOf(OTHER_MNEMONIC);
      await expect(client.importSwapRefundFile(file)).rejects.toThrow(error);
      expect(await storage.get(B2L.id)).toBeNull();
    });
  });
});
