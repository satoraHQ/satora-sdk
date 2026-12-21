import { type RelativeTimelock, timelockToSequence } from "@arkade-os/sdk";
import { hex } from "@scure/base";
import { describe, expect, it } from "vitest";
import {
  relativeTimelockToSequence,
  StrictVhtlcScript,
  serializeStrictVhtlcParams,
} from "../src/strict-vhtlc.js";
import vectors from "./fixtures/strict-vhtlc-vectors.js";

const vector = vectors.strictArkadeVhtlcV1;

function bytes(value: string): Uint8Array {
  return hex.decode(value);
}

describe("StrictVhtlcScript", () => {
  it("matches the strict Arkade VHTLC cross-language vector", () => {
    const script = new StrictVhtlcScript({
      sender: bytes(vector.sender),
      receiver: bytes(vector.receiver),
      server: bytes(vector.server),
      preimageHash: bytes(vector.preimageHash),
      refundLocktime: BigInt(vector.refundLocktime),
      unilateralClaimDelay: {
        type: "blocks",
        value: BigInt(vector.unilateralClaimDelay),
      },
      unilateralRefundDelay: {
        type: "blocks",
        value: BigInt(vector.unilateralRefundDelay),
      },
      unilateralRefundWithoutReceiverDelay: {
        type: "blocks",
        value: BigInt(vector.unilateralRefundWithoutReceiverDelay),
      },
    });

    expect(script.claimScript).toBe(vector.scripts.claim);
    expect(script.refundScript).toBe(vector.scripts.refund);
    expect(script.refundWithoutReceiverScript).toBe(
      vector.scripts.refundWithoutReceiver,
    );
    expect(script.unilateralClaimScript).toBe(vector.scripts.unilateralClaim);
    expect(script.unilateralRefundScript).toBe(vector.scripts.unilateralRefund);
    expect(script.unilateralRefundWithoutReceiverScript).toBe(
      vector.scripts.unilateralRefundWithoutReceiver,
    );
    expect(hex.encode(script.pkScript)).toBe(vector.scriptPubKey);
    expect(
      script.address(vector.arkadeHrp, bytes(vector.server)).encode(),
    ).toBe(vector.address);
  });
});

describe("serializeStrictVhtlcParams", () => {
  // Same keys and encoding as the `vhtlc` handler @arkade-os/sdk shipped
  // until 0.5.21, so params stored before the upgrade read the same.
  it("serializes in the legacy vhtlc handler format", () => {
    const params = serializeStrictVhtlcParams({
      sender: bytes(vector.sender),
      receiver: bytes(vector.receiver),
      server: bytes(vector.server),
      preimageHash: bytes(vector.preimageHash),
      refundLocktime: 1_700_000_000n,
      unilateralClaimDelay: { type: "blocks", value: 144n },
      unilateralRefundDelay: { type: "seconds", value: 1024n },
      unilateralRefundWithoutReceiverDelay: { type: "seconds", value: 5120n },
    });

    expect(params).toEqual({
      sender: vector.sender,
      receiver: vector.receiver,
      server: vector.server,
      hash: vector.preimageHash,
      refundLocktime: "1700000000",
      claimDelay: "144",
      // BIP-68: type flag (1 << 22) | seconds / 512.
      refundDelay: String((1 << 22) | 2),
      refundNoReceiverDelay: String((1 << 22) | 10),
    });
  });
});

describe("relativeTimelockToSequence", () => {
  it("matches @arkade-os/sdk timelockToSequence", () => {
    const cases: RelativeTimelock[] = [
      { type: "blocks", value: 0n },
      { type: "blocks", value: 144n },
      { type: "blocks", value: 0xffffn },
      { type: "seconds", value: 512n },
      { type: "seconds", value: 86_016n },
      { type: "seconds", value: 0xffffn * 512n },
    ];
    for (const timelock of cases) {
      expect(relativeTimelockToSequence(timelock)).toBe(
        timelockToSequence(timelock),
      );
    }
  });

  it("rejects values BIP-68 cannot encode", () => {
    expect(() =>
      relativeTimelockToSequence({ type: "blocks", value: 0x10000n }),
    ).toThrow();
    expect(() =>
      relativeTimelockToSequence({ type: "seconds", value: 1000n }),
    ).toThrow();
    expect(() =>
      relativeTimelockToSequence({ type: "blocks", value: -1n }),
    ).toThrow();
  });
});
