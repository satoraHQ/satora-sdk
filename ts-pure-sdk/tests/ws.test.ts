import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSwapStatusWatcher } from "../src/ws.js";

/** A WebSocket the tests open, feed and drop by hand. */
class MockSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: MockSocket[] = [];
  static last(): MockSocket {
    return MockSocket.all[MockSocket.all.length - 1];
  }

  readyState = MockSocket.CONNECTING;
  sent: Array<{ op: string; args: string[] }> = [];

  constructor(readonly url: string) {
    super();
    MockSocket.all.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    this.drop();
  }
  open(): void {
    this.readyState = MockSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }
  drop(): void {
    this.readyState = MockSocket.CLOSED;
    this.dispatchEvent(new Event("close"));
  }
  push(data: Record<string, string>): void {
    this.dispatchEvent(
      new MessageEvent("message", {
        data: JSON.stringify({ channel: "swap_status", data }),
      }),
    );
  }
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

/** Open a watcher, drop it, and fail retries until the backoff is long. */
function intoLongBackoff(onUpdate = vi.fn()) {
  const watcher = createSwapStatusWatcher("https://api.example");
  watcher.subscribe(["a"], onUpdate);
  MockSocket.last().open();
  MockSocket.last().drop();
  for (const delay of [1_000, 2_000, 4_000]) {
    vi.advanceTimersByTime(delay);
    MockSocket.last().drop();
  }
  vi.advanceTimersByTime(1_500); // 6.5s of the 8s backoff left
  expect(MockSocket.all).toHaveLength(4);
  return { watcher, onUpdate };
}

describe("createSwapStatusWatcher reconnect", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockSocket.all = [];
    vi.stubGlobal("WebSocket", MockSocket);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reconnects at once on online and delivers the missed status", () => {
    const { fire } = stubPage();
    const { onUpdate } = intoLongBackoff();

    fire("online");
    expect(MockSocket.all).toHaveLength(5);
    MockSocket.last().open();
    expect(MockSocket.last().sent).toEqual([
      { op: "subscribe", channel: "swap_status", args: ["a"] },
    ]);
    MockSocket.last().push({ a: "serverfunded" });
    expect(onUpdate).toHaveBeenCalledWith("a", "serverfunded");
  });

  it("reconnects when a hidden page becomes visible, not when it hides", () => {
    const { fire, page } = stubPage();
    intoLongBackoff();

    page.visibilityState = "hidden";
    fire("visibilitychange");
    expect(MockSocket.all).toHaveLength(4);
    page.visibilityState = "visible";
    fire("visibilitychange");
    expect(MockSocket.all).toHaveLength(5);
  });

  it("opens one socket however often online flaps", () => {
    const { fire } = stubPage();
    intoLongBackoff();

    for (let i = 0; i < 20; i++) fire("online");
    expect(MockSocket.all).toHaveLength(5);
    vi.advanceTimersByTime(60_000); // the cancelled backoff must not fire either
    expect(MockSocket.all).toHaveLength(5);
  });

  it("spaces attempts by at least 1s when each one fails", () => {
    const { fire } = stubPage();
    intoLongBackoff();

    // An event every 100ms for 5s, against a server that refuses every attempt.
    for (let i = 0; i < 50; i++) {
      const before = MockSocket.all.length;
      fire("online");
      if (MockSocket.all.length > before) MockSocket.last().drop();
      vi.advanceTimersByTime(100);
      if (MockSocket.last().readyState !== MockSocket.CLOSED)
        MockSocket.last().drop();
    }
    expect(MockSocket.all.length - 4).toBeGreaterThanOrEqual(4);
    expect(MockSocket.all.length - 4).toBeLessThanOrEqual(6);
  });

  it("restarts the backoff when the attempt in flight at online fails", () => {
    const { fire } = stubPage();
    intoLongBackoff();
    vi.advanceTimersByTime(6_500);
    expect(MockSocket.all).toHaveLength(5); // connecting

    fire("online");
    expect(MockSocket.all).toHaveLength(5);
    MockSocket.last().drop();
    vi.advanceTimersByTime(1_000); // not the 16s that were next
    expect(MockSocket.all).toHaveLength(6);
  });

  it("listens only while disconnected", () => {
    const { count } = stubPage();
    const watcher = createSwapStatusWatcher("https://api.example");
    const unsubscribe = watcher.subscribe(["a"], vi.fn());
    MockSocket.last().open();
    expect(count()).toBe(0);

    MockSocket.last().drop();
    expect(count()).toBe(2);
    vi.advanceTimersByTime(1_000);
    MockSocket.last().open();
    expect(count()).toBe(0);

    MockSocket.last().drop();
    expect(count()).toBe(2);
    unsubscribe(); // idle
    expect(count()).toBe(0);

    watcher.subscribe(["a"], vi.fn());
    MockSocket.last().drop();
    expect(count()).toBe(2);
    watcher.close();
    expect(count()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(MockSocket.last().readyState).toBe(MockSocket.CLOSED);
  });

  it("keeps the exponential backoff without global events", () => {
    vi.stubGlobal("addEventListener", undefined);
    vi.stubGlobal("removeEventListener", undefined);
    vi.stubGlobal("document", undefined);
    intoLongBackoff();

    vi.advanceTimersByTime(6_499);
    expect(MockSocket.all).toHaveLength(4);
    vi.advanceTimersByTime(1);
    expect(MockSocket.all).toHaveLength(5);
  });

  it("resubscribes in frames of at most 64 ids", () => {
    const watcher = createSwapStatusWatcher("https://api.example");
    const ids = Array.from({ length: 130 }, (_, i) => `id${i}`);
    watcher.subscribe(ids, vi.fn());
    MockSocket.last().open();
    MockSocket.last().drop();
    vi.advanceTimersByTime(1_000);
    MockSocket.last().open();

    const frames = MockSocket.last().sent.map((frame) => frame.args);
    expect(frames.map((args) => args.length)).toEqual([64, 64, 2]);
    expect(frames.flat()).toEqual(ids);
  });

  it("unsubscribes in frames of at most 64 ids", () => {
    const watcher = createSwapStatusWatcher("https://api.example");
    const onUpdate = vi.fn();
    const ids = Array.from({ length: 130 }, (_, i) => `id${i}`);
    watcher.subscribe(["kept", ...ids], onUpdate);
    MockSocket.last().open();
    watcher.unsubscribe(ids, onUpdate);

    const frames = MockSocket.last()
      .sent.filter((frame) => frame.op === "unsubscribe")
      .map((frame) => frame.args);
    expect(frames.map((args) => args.length)).toEqual([64, 64, 2]);
    expect(frames.flat()).toEqual(ids);
    expect(MockSocket.last().readyState).toBe(MockSocket.OPEN);
  });
});
