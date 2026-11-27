import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMinimumRelayFeeRate } from "../src/esplora.js";

afterEach(() => vi.unstubAllGlobals());
describe("payment relay policy", () => {
  it("accepts fractional policy and does not substitute a confirmation estimate", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ minimumFee: 0.1, fastestFee: 100 })),
      );
    vi.stubGlobal("fetch", fetch);
    expect(await fetchMinimumRelayFeeRate("https://explorer.test/api")).toBe(
      0.1,
    );
    // `/recommended` rounds to whole sat/vB; only `/precise` reports 0.1.
    expect(String(fetch.mock.calls[0][0])).toBe(
      "https://explorer.test/api/v1/fees/precise",
    );
  });
  it("treats a zero minimum as unknown rather than switching the check off", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ minimumFee: 0 }))),
    );
    expect(
      await fetchMinimumRelayFeeRate("https://explorer.test/api"),
    ).toBeUndefined();
  });
  it("returns unknown for an explorer without policy support", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 404 })),
    );
    expect(
      await fetchMinimumRelayFeeRate("https://explorer.test/api"),
    ).toBeUndefined();
  });
});
