import {
  decodeEventLog,
  encodeFunctionData,
  parseAbi,
  parseAbiItem,
} from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encodeDepositsCallData,
  encodeRefundTo,
} from "../src/evm/coordinator.js";
import {
  decodeSwapCreatedLog,
  encodeHtlcErc20IsActiveCallData,
  findSwapCreated,
} from "../src/evm/htlc.js";
import { deriveEvmAddress } from "../src/evm/signing.js";
import type { GetSwapResponse } from "../src/index.js";
import { Client, InMemorySwapStorage } from "../src/index.js";
import type { StoredSwap } from "../src/storage/types.js";
import {
  COORDINATOR,
  FUND_TXID,
  fundingTerms,
  HASH_LOCK,
  HTLC,
  HTLC_REFUND_SELECTOR,
  logFrom,
  REAL_LOG,
  REFUND_TO_SELECTOR,
  SERVER,
  SIGNER_ADDRESS,
  SWAP_ID,
  serverAnswering,
  serverGone,
  signerWith,
  storedSwap,
  swapResponse,
  TIMELOCK,
  USDC,
  WBTC,
} from "./evm-funding-fixture.js";
import vectors from "./fixtures/evm-deposit-keys.js";

const swapCreatedAbi = parseAbiItem(
  "event SwapCreated(bytes32 indexed preimageHash, address indexed refundAddress, address indexed claimAddress, address token, uint256 amount, uint256 timelock, bytes32 key)",
);
const refundToAbi = parseAbiItem(
  "function refundTo(bytes32 preimageHash, uint256 amount, address token, address claimAddress, uint256 timelock)",
);
const isActiveAbi = parseAbiItem(
  "function isActive(bytes32 preimageHash, uint256 amount, address token, address sender, address claimAddress, uint256 timelock) view returns (bool)",
);
const depositsAbi = parseAbiItem(
  "function deposits(bytes32 key) view returns (address)",
);

function decodedFixture() {
  const created = decodeSwapCreatedLog(REAL_LOG);
  if (!created) throw new Error("fixture did not decode");
  return created;
}

describe("decodeSwapCreatedLog", () => {
  it("matches viem's decoder on a real log", () => {
    const ours = decodeSwapCreatedLog(REAL_LOG);
    const ref = decodeEventLog({
      abi: [swapCreatedAbi],
      data: REAL_LOG.data as `0x${string}`,
      topics: REAL_LOG.topics as [`0x${string}`, ...`0x${string}`[]],
    }).args;

    expect(ours).toBeDefined();
    expect(ours?.preimageHash).toBe(ref.preimageHash);
    expect(ours?.refundAddress).toBe(ref.refundAddress.toLowerCase());
    expect(ours?.claimAddress).toBe(ref.claimAddress.toLowerCase());
    expect(ours?.token).toBe(ref.token.toLowerCase());
    expect(ours?.amount).toBe(ref.amount);
    expect(ours?.timelock).toBe(Number(ref.timelock));
    expect(ours?.key).toBe(ref.key);
    expect(ours?.amount).toBe(20305n);
  });

  it("ignores logs of other events", () => {
    const transfer = {
      topics: [
        "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        REAL_LOG.topics[2],
        REAL_LOG.topics[3],
      ],
      data: `0x${"0".repeat(64)}`,
    };
    expect(decodeSwapCreatedLog(transfer)).toBeUndefined();
  });
});

describe("findSwapCreated", () => {
  const filter = {
    htlcAddress: HTLC,
    hashLock: HASH_LOCK,
    claimAddress: SERVER,
    senders: [COORDINATOR],
    token: WBTC,
  };

  it("keeps the log that matches the swap on every field", () => {
    expect(findSwapCreated([REAL_LOG], filter)).toHaveLength(1);
    expect(findSwapCreated([REAL_LOG], filter)[0].amount).toBe(20305n);
  });

  it("drops a log from another contract, sender, claimer or token", () => {
    expect(findSwapCreated([{ ...REAL_LOG, address: USDC }], filter)).toEqual(
      [],
    );
    expect(findSwapCreated([logFrom(SIGNER_ADDRESS)], filter)).toEqual([]);
    expect(
      findSwapCreated([logFrom(COORDINATOR, SIGNER_ADDRESS)], filter),
    ).toEqual([]);
    expect(findSwapCreated([REAL_LOG], { ...filter, token: USDC })).toEqual([]);
  });

  it("accepts any sender when none is given", () => {
    const anySender = { ...filter, senders: undefined };
    expect(findSwapCreated([logFrom(SIGNER_ADDRESS)], anySender)).toHaveLength(
      1,
    );
  });
});

describe("calldata encoders", () => {
  it("refundTo matches viem's ABI encoding for the decoded log", () => {
    const created = decodedFixture();
    const ours = encodeRefundTo(created.refundAddress, created);
    const ref = encodeFunctionData({
      abi: [refundToAbi],
      functionName: "refundTo",
      args: [
        created.preimageHash as `0x${string}`,
        created.amount,
        created.token as `0x${string}`,
        created.claimAddress as `0x${string}`,
        BigInt(created.timelock),
      ],
    });
    expect(ours.data).toBe(ref);
    expect(ours.to).toBe(COORDINATOR);
  });

  it("isActive matches viem's ABI encoding for the decoded log", () => {
    const created = decodedFixture();
    const ours = encodeHtlcErc20IsActiveCallData(HTLC, created);
    const ref = encodeFunctionData({
      abi: [isActiveAbi],
      functionName: "isActive",
      args: [
        created.preimageHash as `0x${string}`,
        created.amount,
        created.token as `0x${string}`,
        created.refundAddress as `0x${string}`,
        created.claimAddress as `0x${string}`,
        BigInt(created.timelock),
      ],
    });
    expect(ours.data).toBe(ref);
    expect(ours.to).toBe(HTLC);
  });

  it("deposits matches viem's ABI encoding for the decoded log's key", () => {
    const created = decodedFixture();
    const ours = encodeDepositsCallData(COORDINATOR, created.key);
    const ref = encodeFunctionData({
      abi: [depositsAbi],
      functionName: "deposits",
      args: [created.key as `0x${string}`],
    });
    expect(ours.data).toBe(ref);
    expect(ours.to).toBe(COORDINATOR);
  });
});

describe("refundSwap for an EVM-sourced swap", () => {
  // The coordinator's refundTo of the fixture lock, as the server builds it.
  const calldataFromServer = {
    coordinator_address: COORDINATOR,
    calldata: encodeFunctionData({
      abi: parseAbi([
        "function refundTo(bytes32,uint256,address,address,uint256)",
      ]),
      args: [
        HASH_LOCK as `0x${string}`,
        20305n,
        WBTC as `0x${string}`,
        SERVER as `0x${string}`,
        BigInt(TIMELOCK),
      ],
    }),
  };

  async function clientWith(
    stored: StoredSwap,
    storage = new InMemorySwapStorage(),
  ) {
    await storage.store(stored);
    const client = await Client.builder().withSwapStorage(storage).build();
    return { client, storage };
  }

  afterEach(() => vi.unstubAllGlobals());

  it("builds refundTo from the funding receipt and never asks the server", async () => {
    const fetchMock = serverGone();
    const { client } = await clientWith(storedSwap());

    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(COORDINATOR);
    expect(result.evmRefundData?.data.startsWith(REFUND_TO_SELECTOR)).toBe(
      true,
    );
    // the on-chain amount, not source_amount or target_amount
    expect(result.evmRefundData?.data).toContain(`${"0".repeat(60)}4f51`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the evm_to_arkade record's hash lock field", async () => {
    serverGone();
    const { client } = await clientWith(
      storedSwap({ direction: "evm_to_arkade" }),
    );

    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(COORDINATOR);
  });

  it("takes the expiry from the log the calldata commits to", async () => {
    // A directly created HTLC can carry another timelock than the record;
    // the refund reports the one it encodes.
    serverGone();
    const { client } = await clientWith(
      storedSwap({ refundLocktime: 4102444800 }),
    );

    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.timelockExpiry).toBe(TIMELOCK);
    expect(result.evmRefundData?.timelockExpired).toBe(true);
  });

  it("refunds an HTLC the signer created itself straight from the HTLC contract", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());
    const signer = signerWith({ logs: [logFrom(SIGNER_ADDRESS)] });

    const result = await client.refundSwap(SWAP_ID, { signer });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(HTLC);
    expect(result.evmRefundData?.data.startsWith(HTLC_REFUND_SELECTOR)).toBe(
      true,
    );
    expect(result.evmRefundData?.data).toContain(`${"0".repeat(60)}4f51`);
  });

  it("reports an HTLC that is no longer active instead of encoding a refund", async () => {
    const fetchMock = serverGone();
    const { client } = await clientWith(storedSwap());

    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ active: false }),
    });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/no longer active/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to the server when the active check answers no data", async () => {
    // A node without the contract's code answers an empty call; that is not
    // a verdict on the HTLC.
    const fetchMock = serverAnswering({ calldata: calldataFromServer });
    const { client } = await clientWith(storedSwap());

    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ call: async () => "0x" }),
    });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.data).toBe(calldataFromServer.calldata);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses a signer on another chain before touching it", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());
    const signer = signerWith({
      chainId: 1,
      getTransaction: () => Promise.reject(new Error("must not be called")),
    });

    await expect(client.refundSwap(SWAP_ID, { signer })).rejects.toThrow(
      /on chain 1 but swap .* on chain 137/,
    );
  });

  it("fails clearly when the receipt has no matching SwapCreated log", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());

    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [] }),
    });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/no SwapCreated log/);
  });

  it("names the signer contract when the receipt carries no logs", async () => {
    // An EvmSigner written before this path existed returns a bare receipt.
    // That must read as a contract gap, not as an iteration error.
    serverGone();
    const { client } = await clientWith(storedSwap());
    const legacy = signerWith({
      waitForReceipt: async (hash) => ({
        status: "success",
        blockNumber: 1n,
        transactionHash: hash,
      }),
    });

    const result = await client.refundSwap(SWAP_ID, { signer: legacy });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/waitForReceipt/);
  });

  it("does not ask the server for another tx when the receipt was readable", async () => {
    // A receipt without logs is a signer property; another txid cannot
    // change it, so the only request is the calldata fallback.
    const fetchMock = serverAnswering({ calldata: calldataFromServer });
    const { client } = await clientWith(storedSwap());
    const legacy = signerWith({
      waitForReceipt: async (hash) => ({
        status: "success",
        blockNumber: 1n,
        transactionHash: hash,
      }),
    });

    const result = await client.refundSwap(SWAP_ID, { signer: legacy });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.data).toBe(calldataFromServer.calldata);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("names a reverted funding tx as such", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());
    const signer = signerWith({
      waitForReceipt: async (hash) => ({
        status: "reverted",
        blockNumber: 1n,
        transactionHash: hash,
        logs: [],
      }),
    });

    const result = await client.refundSwap(SWAP_ID, { signer });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/reverted/);
  });

  it("asks the server for the funding tx when it has no record of it", async () => {
    // The stored copy dates from creation, so it names no funding tx. One
    // refresh recovers it; the calldata endpoint is still never hit.
    const fetchMock = serverAnswering({
      swap: swapResponse({ fundTxid: FUND_TXID }),
    });
    const { client, storage } = await clientWith(
      storedSwap({ evmFundTxid: undefined }),
    );

    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(COORDINATOR);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await storage.get(SWAP_ID)).toMatchObject({
      evmFundTxid: FUND_TXID,
      response: { evm_fund_txid: FUND_TXID },
    });
  });

  it("uses the stored copy's funding tx before asking the server", async () => {
    // A wizard poll stored the server's copy after the monitor indexed the
    // funding; that is enough to refund with the server gone.
    const fetchMock = serverGone();
    const { client, storage } = await clientWith(
      storedSwap({ evmFundTxid: undefined, responseFundTxid: FUND_TXID }),
    );

    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });

    expect(result.success).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await storage.get(SWAP_ID))?.evmFundTxid).toBe(FUND_TXID);
  });

  it("names the gap when no funding tx is known and the server is gone", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap({ evmFundTxid: undefined }));

    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/no funding tx is known/);
  });

  it("keeps the server's funding tx even when storing the refreshed copy fails", async () => {
    serverAnswering({ swap: swapResponse({ fundTxid: FUND_TXID }) });
    class ReadOnlyStorage extends InMemorySwapStorage {
      override async update(): Promise<void> {
        throw new Error("quota exceeded");
      }
    }
    const { client } = await clientWith(
      storedSwap({ evmFundTxid: undefined }),
      new ReadOnlyStorage(),
    );

    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(COORDINATOR);
  });

  it("skips a recorded tx the node does not know and keeps the one that worked", async () => {
    // The wallet repriced the funding after this client recorded it. The
    // node no longer knows that hash; the server's monitor saw the mined one.
    const stale = `0x${"ab".repeat(32)}`;
    const fetchMock = serverAnswering({
      swap: swapResponse({ fundTxid: FUND_TXID }),
    });
    const { client, storage } = await clientWith(
      storedSwap({ evmFundTxid: stale }),
    );

    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ unknownHashes: [stale] }),
    });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(COORDINATOR);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await storage.get(SWAP_ID))?.evmFundTxid).toBe(FUND_TXID);
  });

  it("falls back to the server's calldata when the chain read fails", async () => {
    // A transient RPC failure must not fail a refund the server can still
    // build; the chain path is preferred, not mandatory.
    const fetchMock = serverAnswering({
      swap: swapResponse({ fundTxid: FUND_TXID }),
      calldata: calldataFromServer,
    });
    const { client } = await clientWith(storedSwap());
    const flaky = signerWith({
      waitForReceipt: () => Promise.reject(new Error("rpc down")),
    });

    const result = await client.refundSwap(SWAP_ID, { signer: flaky });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.data).toBe(calldataFromServer.calldata);
    // one refresh for the server's txid, then the calldata
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns both reasons when the chain read and the server both fail", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());
    const flaky = signerWith({
      waitForReceipt: () => Promise.reject(new Error("rpc down")),
    });

    const result = await client.refundSwap(SWAP_ID, { signer: flaky });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/rpc down.*server is gone/s);
  });

  it("ignores a decoy SwapCreated from another sender or for another claimer", async () => {
    // A DEX call inside the funding tx could create HTLCs with our hash lock
    // before the coordinator creates the real one, so they land first in
    // the receipt. Neither the signer nor the coordinator created them.
    serverGone();
    const attacker = "0x1111111111111111111111111111111111111111";
    const { client } = await clientWith(storedSwap());
    const signer = signerWith({
      logs: [logFrom(attacker, attacker), logFrom(attacker), REAL_LOG],
    });

    const result = await client.refundSwap(SWAP_ID, { signer });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(COORDINATOR);
  });

  it("refuses to guess between the signer's own HTLC and the coordinator's", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());
    const signer = signerWith({ logs: [logFrom(SIGNER_ADDRESS), REAL_LOG] });

    const result = await client.refundSwap(SWAP_ID, { signer });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/refusing to guess.*server is gone/s);
  });

  it("asks the sender for its deposit when the coordinator is not on record", async () => {
    // A swap not funded through this SDK carries no coordinator address, so
    // the log's sender is trusted only if it holds the deposit for the HTLC.
    serverGone();
    const { client } = await clientWith(
      storedSwap({ evmCoordinatorAddress: undefined }),
    );

    const trusted = await client.refundSwap(SWAP_ID, { signer: signerWith() });
    expect(trusted.success).toBe(true);
    expect(trusted.evmRefundData?.to).toBe(COORDINATOR);

    // A fresh record, since the call above has just put the coordinator on
    // this one; an EOA answers deposits() with no data.
    const { client: another } = await clientWith(
      storedSwap({ evmCoordinatorAddress: undefined }),
    );
    const untrusted = await another.refundSwap(SWAP_ID, {
      signer: signerWith({ deposit: false }),
    });
    expect(untrusted.success).toBe(false);
    expect(untrusted.message).toMatch(/deposits returned no data/);
  });

  it("remembers the coordinator the deposits probe proved", async () => {
    serverGone();
    const { client, storage } = await clientWith(
      storedSwap({ evmCoordinatorAddress: undefined }),
    );
    const first = await client.refundSwap(SWAP_ID, { signer: signerWith() });
    expect(first.success).toBe(true);
    expect(await storage.get(SWAP_ID)).toMatchObject({
      evmCoordinatorAddress: COORDINATOR,
    });
    // From now on only that coordinator's log counts, even when another
    // sender holds a deposit for the same hash lock.
    const stranger = `0x${"5".repeat(40)}`;
    const second = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [logFrom(stranger)] }),
    });
    expect(second.success).toBe(false);
    expect(second.message).toMatch(new RegExp(`created by .*${COORDINATOR}`));
  });

  it("trusts the coordinator the server names on the Lightning direction", async () => {
    // EVM -> Lightning responses carry evm_coordinator_address, so a swap this
    // SDK did not fund still only accepts that coordinator's log.
    serverGone();
    const { client } = await clientWith(
      storedSwap({
        direction: "evm_to_lightning",
        evmCoordinatorAddress: undefined,
      }),
    );
    const stranger = `0x${"5".repeat(40)}`;
    const rejected = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [logFrom(stranger)] }),
    });
    expect(rejected.success).toBe(false);
    expect(rejected.message).toMatch(new RegExp(`created by .*${COORDINATOR}`));
    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(COORDINATOR);
  });

  it("gives up on a funding still in the mempool and falls back", async () => {
    // getTransaction answers for a pending tx, so only a bound on the receipt
    // wait keeps the refund from hanging on a signer without a timeout.
    vi.useFakeTimers();
    try {
      serverGone();
      const { client } = await clientWith(storedSwap());
      const pending = client.refundSwap(SWAP_ID, {
        signer: signerWith({ waitForReceipt: () => new Promise(() => {}) }),
      });
      await vi.advanceTimersByTimeAsync(30_000);
      const result = await pending;
      expect(result.success).toBe(false);
      expect(result.message).toMatch(/not mined within 30s.*server is gone/s);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pays the wallet itself when it is the depositor", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());
    const result = await client.refundSwap(SWAP_ID, { signer: signerWith() });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.recipient).toBe(SIGNER_ADDRESS);
    expect(result.message).not.toMatch(/pays the refund/);
  });

  it("names the SDK's gasless key as recipient and the way out of it", async () => {
    // A gasless funding deposits from the SDK's deterministic key, so
    // refundTo pays that key, not the wallet submitting the refund.
    serverGone();
    const storage = new InMemorySwapStorage();
    const client = await Client.builder().withSwapStorage(storage).build();
    const gaslessKey = client.getEvmAddress().toLowerCase();
    await storage.store(storedSwap());
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ deposit: gaslessKey }),
    });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.recipient).toBe(gaslessKey);
    expect(result.message).toMatch(
      /pays the refund to .*gasless key.*recoverGaslessFunds/,
    );
  });

  it.each([
    "a continuation's retained key",
    "the Rust SDK's per-swap key",
  ])("names %s as an SDK recipient", async (owner) => {
    serverGone();
    const storage = new InMemorySwapStorage();
    const client = await Client.builder()
      .withMnemonic(vectors.mnemonic)
      .withSwapStorage(storage)
      .build();
    const [rust] = vectors.swaps.filter((swap) => swap.keyIndex === 7);
    const retained = "07".repeat(32);
    const recipient =
      owner === "the Rust SDK's per-swap key"
        ? rust.perSwapEvmAddress
        : deriveEvmAddress(retained).toLowerCase();
    await storage.store(
      storedSwap({ keyIndex: 7, evmDepositorSecretKey: retained }),
    );
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ deposit: recipient }),
    });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.recipient).toBe(recipient);
    expect(result.message).toMatch(/gasless key.*recoverGaslessFunds/);
  });

  it("accepts the legacy per-swap key and the server's recorded depositor", async () => {
    serverGone();
    const legacyKey = deriveEvmAddress("01".repeat(32)).toLowerCase();
    const { client } = await clientWith(storedSwap());
    const legacy = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ deposit: legacyKey }),
    });
    expect(legacy.success).toBe(true);
    expect(legacy.evmRefundData?.recipient).toBe(legacyKey);
    expect(legacy.message).toMatch(/recoverGaslessFunds/);
    // A device without the funding mnemonic only has the server's record.
    const other = `0x${"7".repeat(40)}`;
    const { client: elsewhere } = await clientWith(
      storedSwap({ response: swapResponse({ clientEvmAddress: other }) }),
    );
    const recorded = await elsewhere.refundSwap(SWAP_ID, {
      signer: signerWith({ deposit: other }),
    });
    expect(recorded.success).toBe(true);
    expect(recorded.evmRefundData?.recipient).toBe(other);
    expect(recorded.message).toMatch(
      /pays the refund to the depositor 0x7+, not to the submitting wallet/,
    );
  });

  it("refuses an HTLC whose depositor is none of this client's addresses", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());
    const stranger = `0x${"9".repeat(40)}`;
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ deposit: stranger }),
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/none of this client's addresses/);
  });

  it("still asks the server when no signer is given", async () => {
    const fetchMock = serverAnswering({ calldata: calldataFromServer });
    const { client } = await clientWith(storedSwap());

    const result = await client.refundSwap(SWAP_ID);

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.data).toBe(calldataFromServer.calldata);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a server failure as a result when no signer is given", async () => {
    serverGone();
    const { client } = await clientWith(storedSwap());

    const result = await client.refundSwap(SWAP_ID);

    expect(result.success).toBe(false);
    expect(result.message).toMatch(
      /Failed to fetch refund calldata: .*server is gone/,
    );
  });

  it("does not let a server refresh forget the funding it recorded", async () => {
    // The server's copy names no funding tx until its monitor has indexed
    // it; a refresh in that window must not wipe what fundSwap recorded.
    serverAnswering({ swap: swapResponse({ fundTxid: null }) });
    const { client, storage } = await clientWith(storedSwap());

    const fresh: GetSwapResponse = await client.getSwap(SWAP_ID, {
      updateStorage: true,
    });

    expect(fresh).toMatchObject({ evm_fund_txid: null });
    expect(await storage.get(SWAP_ID)).toMatchObject({
      evmFundTxid: FUND_TXID,
      evmCoordinatorAddress: COORDINATOR,
      response: { evm_fund_txid: null },
    });
  });
});

describe("refundSwap for a swap on HTLCErc20 v7 / HTLCNative v2", () => {
  // From v7 the coordinator locks with the depositor as sender: here the
  // swap's per-swap key, while a different wallet submits the refund.
  const depositor = deriveEvmAddress("01".repeat(32)).toLowerCase();
  const refundForAbi = parseAbiItem(
    "function refundFor(bytes32 preimageHash, uint256 amount, address token, address sender, address claimAddress, uint256 timelock)",
  );
  const nativeRefundForAbi = parseAbiItem(
    "function refundFor(bytes32 preimageHash, uint256 amount, address sender, address claimAddress, uint256 timelock)",
  );
  const v7 = (overrides: Partial<StoredSwap> = {}) =>
    storedSwap({
      evmFundingTerms: fundingTerms({ htlcKind: "erc20", htlcVersion: 7 }),
      ...overrides,
    });

  async function clientWith(
    stored: StoredSwap,
    storage = new InMemorySwapStorage(),
  ) {
    await storage.store(stored);
    const client = await Client.builder().withSwapStorage(storage).build();
    return { client, storage };
  }

  afterEach(() => vi.unstubAllGlobals());

  it("accepts the depositor's lock and refunds it with refundFor on the HTLC", async () => {
    const fetchMock = serverGone();
    const { client, storage } = await clientWith(v7());
    const signer = signerWith({ logs: [logFrom(depositor)] });

    const result = await client.refundSwap(SWAP_ID, { signer });

    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(HTLC);
    expect(result.evmRefundData?.recipient).toBe(depositor);
    expect(result.evmRefundData?.data).toBe(
      encodeFunctionData({
        abi: [refundForAbi],
        args: [
          HASH_LOCK as `0x${string}`,
          20305n,
          WBTC as `0x${string}`,
          depositor as `0x${string}`,
          SERVER as `0x${string}`,
          BigInt(TIMELOCK),
        ],
      }),
    );
    expect(result.message).toMatch(/The HTLC pays the refund to/);
    expect(fetchMock).not.toHaveBeenCalled();
    // The depositor is no coordinator; recording it as one would narrow
    // the next chain read to the wrong sender on an older deployment.
    expect((await storage.get(SWAP_ID))?.evmCoordinatorAddress).toBe(
      COORDINATOR,
    );
  });

  it("does not record the depositor as the coordinator", async () => {
    serverGone();
    const { client, storage } = await clientWith(
      v7({ evmCoordinatorAddress: undefined }),
    );
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [logFrom(depositor)] }),
    });
    expect(result.success).toBe(true);
    expect((await storage.get(SWAP_ID))?.evmCoordinatorAddress).toBeUndefined();
  });

  it("builds refundFor for the signer's own lock too, as the server does", async () => {
    serverGone();
    const { client } = await clientWith(v7());
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [logFrom(SIGNER_ADDRESS)] }),
    });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(HTLC);
    expect(result.evmRefundData?.recipient).toBe(SIGNER_ADDRESS);
    expect(result.evmRefundData?.data.slice(0, 10)).toBe(
      encodeFunctionData({
        abi: [refundForAbi],
        args: [
          HASH_LOCK as `0x${string}`,
          0n,
          WBTC as `0x${string}`,
          SIGNER_ADDRESS as `0x${string}`,
          SERVER as `0x${string}`,
          0n,
        ],
      }).slice(0, 10),
    );
  });

  it("rejects a lock from an unrelated sender or from the coordinator", async () => {
    serverGone();
    const stranger = `0x${"5".repeat(40)}`;
    for (const sender of [stranger, COORDINATOR]) {
      const { client } = await clientWith(v7());
      const result = await client.refundSwap(SWAP_ID, {
        signer: signerWith({ logs: [logFrom(sender)] }),
      });
      expect(result.success).toBe(false);
      expect(result.message).toMatch(/carries no SwapCreated log/);
      expect(result.message).toContain(depositor);
      expect(result.message).not.toContain(COORDINATOR);
    }
  });

  it("ignores a decoy from another sender next to the depositor's lock", async () => {
    serverGone();
    const attacker = "0x1111111111111111111111111111111111111111";
    const { client } = await clientWith(v7());
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [logFrom(attacker), logFrom(depositor)] }),
    });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.recipient).toBe(depositor);
  });

  it("reads the generation from the server's copy when the terms lack it", async () => {
    serverGone();
    const { client } = await clientWith(
      storedSwap({
        response: {
          ...swapResponse(),
          evm_htlc_kind: "erc20",
          evm_htlc_version: 7,
        } as unknown as StoredSwap["response"],
      }),
    );
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [logFrom(depositor)] }),
    });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(HTLC);
    expect(result.evmRefundData?.recipient).toBe(depositor);
  });

  it("refunds a native v2 lock with the native refundFor", async () => {
    serverGone();
    const { client } = await clientWith(
      storedSwap({
        evmFundingTerms: fundingTerms({ htlcKind: "native", htlcVersion: 2 }),
      }),
    );
    const nativeLog = {
      ...logFrom(depositor),
      data: `0x${"0".repeat(64)}${REAL_LOG.data.slice(66)}`,
    };
    const result = await client.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [nativeLog] }),
    });
    expect(result.success).toBe(true);
    expect(result.evmRefundData?.to).toBe(HTLC);
    expect(result.evmRefundData?.data).toBe(
      encodeFunctionData({
        abi: [nativeRefundForAbi],
        args: [
          HASH_LOCK as `0x${string}`,
          20305n,
          depositor as `0x${string}`,
          SERVER as `0x${string}`,
          BigInt(TIMELOCK),
        ],
      }),
    );
  });

  it("keeps v6 on the coordinator: its refundTo, and no depositor lock", async () => {
    serverGone();
    const v6 = () =>
      storedSwap({
        evmFundingTerms: fundingTerms({ htlcKind: "erc20", htlcVersion: 6 }),
      });
    const { client } = await clientWith(v6());
    const ok = await client.refundSwap(SWAP_ID, { signer: signerWith() });
    expect(ok.success).toBe(true);
    expect(ok.evmRefundData?.to).toBe(COORDINATOR);
    expect(ok.evmRefundData?.data.startsWith(REFUND_TO_SELECTOR)).toBe(true);
    expect(ok.message).not.toMatch(/The HTLC pays/);

    const { client: other } = await clientWith(v6());
    const rejected = await other.refundSwap(SWAP_ID, {
      signer: signerWith({ logs: [logFrom(depositor)] }),
    });
    expect(rejected.success).toBe(false);
    expect(rejected.message).toMatch(
      new RegExp(`created by ${SIGNER_ADDRESS} or ${COORDINATOR}`),
    );
  });
});
