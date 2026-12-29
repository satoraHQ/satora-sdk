import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type SwapStatusUpdate,
  type WebSocketLike,
  WsStatusSource,
} from "./ws-status-source.js";

/** A controllable WebSocket: capture sent frames, drive open/message/close from tests. */
class MockSocket implements WebSocketLike {
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
    this.onclose?.();
  }

  // Test drivers:
  open(): void {
    this.onopen?.();
  }
  push(obj: unknown): void {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
  frames(): Array<Record<string, unknown>> {
    return this.sent.map((s) => JSON.parse(s));
  }
}

function build(serverUrl = "http://localhost:3333") {
  const sockets: MockSocket[] = [];
  let lastUrl = "";
  const src = new WsStatusSource({
    serverUrl,
    reconnectMinMs: 10,
    reconnectMaxMs: 100,
    webSocketFactory: (url) => {
      lastUrl = url;
      const s = new MockSocket();
      sockets.push(s);
      return s;
    },
  });
  return {
    src,
    sockets,
    last: () => sockets[sockets.length - 1],
    url: () => lastUrl,
  };
}

/** Stand in for a page: global events with a count of live listeners. */
function stubPage() {
  const listeners = new Map<string, Set<(event: Event) => void>>();
  const page = { visibilityState: "visible" };
  vi.stubGlobal("document", page);
  vi.stubGlobal(
    "addEventListener",
    (type: string, cb: (event: Event) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(cb);
    },
  );
  vi.stubGlobal(
    "removeEventListener",
    (type: string, cb: (event: Event) => void) =>
      listeners.get(type)?.delete(cb),
  );
  return {
    page,
    fire(type: string) {
      for (const cb of listeners.get(type) ?? []) cb(new Event(type));
      vi.advanceTimersByTime(0);
    },
    count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
  };
}

/** Start, drop, and fail retries until 65ms of the 80ms backoff are left. */
function intoLongBackoff() {
  vi.useFakeTimers();
  const built = build();
  built.src.subscribe(["a"]);
  built.src.start();
  built.last().open();
  built.last().onclose?.();
  for (const delay of [10, 20, 40]) {
    vi.advanceTimersByTime(delay);
    built.last().onclose?.();
  }
  vi.advanceTimersByTime(15);
  expect(built.sockets).toHaveLength(4);
  return built;
}

describe("WsStatusSource", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("derives the ws endpoint from the server url", () => {
    expect(build("http://localhost:3333").url).toBeDefined();
    const http = build("http://localhost:3333");
    http.src.start();
    expect(http.url()).toBe("ws://localhost:3333/ws");

    const https = build("https://api.satora.io");
    https.src.start();
    expect(https.url()).toBe("wss://api.satora.io/ws");
  });

  it("subscribes tracked ids once the socket opens", () => {
    const { src, last } = build();
    src.subscribe(["a", "b"]);
    src.start();
    last().open();
    expect(last().frames()).toEqual([
      { op: "subscribe", channel: "swap_status", args: ["a", "b"] },
    ]);
  });

  it("subscribes new ids immediately when already open", () => {
    const { src, last } = build();
    src.start();
    last().open();
    src.subscribe(["x"]);
    expect(last().frames()).toContainEqual({
      op: "subscribe",
      channel: "swap_status",
      args: ["x"],
    });
  });

  it("emits (swapId, status) for each entry of a data frame", () => {
    const { src, last } = build();
    const seen: SwapStatusUpdate[] = [];
    src.onStatus((u) => seen.push(u));
    src.start();
    last().open();
    last().push({
      channel: "swap_status",
      data: { a: "serverfunded", b: "pending" },
    });
    expect(seen).toEqual([
      { swapId: "a", status: "serverfunded" },
      { swapId: "b", status: "pending" },
    ]);
  });

  it("batches subscribes into frames of at most 64 ids", () => {
    const { src, last } = build();
    const ids = Array.from({ length: 70 }, (_, i) => `id${i}`);
    src.subscribe(ids);
    src.start();
    last().open();
    const subs = last()
      .frames()
      .filter((f) => f.op === "subscribe");
    expect(subs.map((f) => (f.args as string[]).length)).toEqual([64, 6]);
  });

  it("never subscribes more than the server's per-connection cap", () => {
    const { src, last } = build();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // 300 > the 256 cap: the server would silently drop the overflow.
    src.subscribe(Array.from({ length: 300 }, (_, i) => `id${i}`));
    src.start();
    last().open();

    const sent = last()
      .frames()
      .filter((f) => f.op === "subscribe")
      .flatMap((f) => f.args as string[]);
    expect(sent).toHaveLength(256);
    expect(new Set(sent).size).toBe(256); // no duplicates
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("queued"));
    warn.mockRestore();
  });

  it("promotes a queued id into the slot freed by an unsubscribe", () => {
    const { src, last } = build();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    src.subscribe(Array.from({ length: 256 }, (_, i) => `id${i}`));
    src.start();
    last().open();
    src.subscribe(["overflow"]); // no slot — queued, not sent
    expect(
      last()
        .frames()
        .flatMap((f) => f.args as string[]),
    ).not.toContain("overflow");

    src.unsubscribe(["id0"]); // frees exactly one slot
    expect(last().frames()).toContainEqual({
      op: "subscribe",
      channel: "swap_status",
      args: ["overflow"],
    });
    vi.restoreAllMocks();
  });

  it("drains the whole queue as finalized swaps free their slots", () => {
    const { src, last } = build();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ids = Array.from({ length: 300 }, (_, i) => `id${i}`);
    src.subscribe(ids); // 256 admitted, 44 queued
    src.start();
    last().open();

    // Finalize the swaps holding the first 44 slots, one at a time — exactly what
    // the worker does when each reaches a terminal action.
    for (let i = 0; i < 44; i++) src.unsubscribe([`id${i}`]);

    const subscribed = new Set(
      last()
        .frames()
        .filter((f) => f.op === "subscribe")
        .flatMap((f) => f.args as string[]),
    );
    // Every one of the 300 eventually made it onto the wire — nothing stranded.
    for (const id of ids) expect(subscribed.has(id)).toBe(true);
    vi.restoreAllMocks();
  });

  it("unsubscribes and stops tracking an id", () => {
    const { src, last } = build();
    src.subscribe(["a", "b"]);
    src.start();
    last().open();
    src.unsubscribe(["a"]);
    expect(last().frames()).toContainEqual({
      op: "unsubscribe",
      channel: "swap_status",
      args: ["a"],
    });
  });

  it("ignores ack frames and logs error frames", () => {
    const { src, last } = build();
    const seen: SwapStatusUpdate[] = [];
    src.onStatus((u) => seen.push(u));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    src.start();
    last().open();
    last().push({ op: "subscribed", channel: "swap_status", args: ["a"] });
    last().push({ op: "subscribe", message: "subscription limit reached" });
    expect(seen).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("limit reached"));
    warn.mockRestore();
  });

  it("reconnects after a drop and re-subscribes the wanted ids", () => {
    vi.useFakeTimers();
    const { src, sockets, last } = build();
    src.subscribe(["a"]);
    src.start();
    last().open();

    last().onclose?.(); // socket drops
    vi.advanceTimersByTime(10); // backoff elapses → reconnect
    expect(sockets.length).toBe(2);

    last().open();
    expect(last().frames()).toContainEqual({
      op: "subscribe",
      channel: "swap_status",
      args: ["a"],
    });
  });

  it("does not emit onReconnect for the pristine first open", () => {
    const { src, last } = build();
    const reconnects = vi.fn();
    src.onReconnect(reconnects);
    src.start();
    last().open();
    expect(reconnects).not.toHaveBeenCalled();
  });

  it("emits onReconnect when the socket comes back after a drop", () => {
    vi.useFakeTimers();
    const { src, last } = build();
    const reconnects = vi.fn();
    src.onReconnect(reconnects);
    src.start();
    last().open();

    last().onclose?.(); // socket drops — hints lost until it's back
    vi.advanceTimersByTime(10);
    last().open();
    expect(reconnects).toHaveBeenCalledTimes(1);
  });

  it("a retried first connect counts as a reconnect (hints were dead since start)", () => {
    vi.useFakeTimers();
    const { src, sockets, last } = build();
    const reconnects = vi.fn();
    src.onReconnect(reconnects);
    src.start();

    last().onclose?.(); // first connect fails before ever opening
    vi.advanceTimersByTime(10);
    expect(sockets.length).toBe(2);
    last().open();
    expect(reconnects).toHaveBeenCalledTimes(1);
  });

  it("stop() closes the socket and does not reconnect", () => {
    vi.useFakeTimers();
    const { src, sockets, last } = build();
    src.start();
    last().open();
    src.stop();
    expect(last().closed).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(sockets.length).toBe(1);
  });

  it("reconnects at once on online, re-subscribes and signals the gap", () => {
    const { fire } = stubPage();
    const { src, sockets, last } = intoLongBackoff();
    const reconnects = vi.fn();
    src.onReconnect(reconnects);

    fire("online");
    expect(sockets).toHaveLength(5);
    last().open();
    expect(last().frames()).toEqual([
      { op: "subscribe", channel: "swap_status", args: ["a"] },
    ]);
    expect(reconnects).toHaveBeenCalledTimes(1);
  });

  it("reconnects when a hidden page becomes visible, not when it hides", () => {
    const { fire, page } = stubPage();
    const { sockets } = intoLongBackoff();

    page.visibilityState = "hidden";
    fire("visibilitychange");
    expect(sockets).toHaveLength(4);
    page.visibilityState = "visible";
    fire("visibilitychange");
    expect(sockets).toHaveLength(5);
  });

  it("opens one socket however often online flaps", () => {
    const { fire } = stubPage();
    const { sockets } = intoLongBackoff();

    for (let i = 0; i < 20; i++) fire("online");
    expect(sockets).toHaveLength(5);
    vi.advanceTimersByTime(1_000); // the cancelled backoff must not fire either
    expect(sockets).toHaveLength(5);
  });

  it("spaces attempts by the backoff floor when each one fails", () => {
    const { fire } = stubPage();
    const { sockets, last } = intoLongBackoff();

    // An event every 1ms for 50ms, against a server that refuses every attempt.
    let seen = sockets.length;
    const failNew = () => {
      if (sockets.length === seen) return;
      seen = sockets.length;
      last().onclose?.();
    };
    for (let i = 0; i < 50; i++) {
      fire("online");
      failNew();
      vi.advanceTimersByTime(1);
      failNew();
    }
    expect(sockets.length - 4).toBeGreaterThanOrEqual(4);
    expect(sockets.length - 4).toBeLessThanOrEqual(6);
  });

  it("restarts the backoff when the attempt in flight at online fails", () => {
    const { fire } = stubPage();
    const { sockets, last } = intoLongBackoff();
    vi.advanceTimersByTime(65);
    expect(sockets).toHaveLength(5); // connecting

    fire("online");
    expect(sockets).toHaveLength(5);
    last().onclose?.();
    vi.advanceTimersByTime(10); // not the 100ms that were next
    expect(sockets).toHaveLength(6);
  });

  it("listens only while disconnected", () => {
    vi.useFakeTimers();
    const { count } = stubPage();
    const { src, last } = build();
    src.start();
    last().open();
    expect(count()).toBe(0);

    last().onclose?.();
    expect(count()).toBe(2);
    vi.advanceTimersByTime(10);
    last().open();
    expect(count()).toBe(0);

    last().onclose?.();
    expect(count()).toBe(2);
    src.stop();
    expect(count()).toBe(0);
  });

  it("keeps the exponential backoff without global events", () => {
    vi.stubGlobal("addEventListener", undefined);
    vi.stubGlobal("removeEventListener", undefined);
    vi.stubGlobal("document", undefined);
    const { sockets } = intoLongBackoff();

    vi.advanceTimersByTime(64);
    expect(sockets).toHaveLength(4);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(5);
  });
});
