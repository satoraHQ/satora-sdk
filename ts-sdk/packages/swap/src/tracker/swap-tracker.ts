/**
 * The reactive orchestration.
 *
 * A {@link SwapTracker} watches each tracked swap's on-chain HTLC leg(s) via
 * per-ledger {@link ContractManager}s (two legs for chain↔chain swaps, one for
 * Lightning). On any change it recomputes the next action
 * (`deriveSwapStatus` → `deriveSwapActions`), and — deduped — notifies
 * subscribers, dropping a swap once it reaches a terminal state.
 *
 * This is the observe-mode layer: it *notifies*. Auto-execution (recover/auto
 * mode running the action) is a policy layer built on top of these same
 * notifications, gated by each action's `automation`.
 */
import type { SwapStatus } from "@lendasat/lendaswap-sdk-pure";
import { deriveSwapActions } from "../actions/derive.js";
import { deriveSwapStatus } from "../actions/status.js";
import type { HtlcObservation, SwapActions } from "../actions/types.js";
import {
  type ContractManager,
  type HtlcRef,
  htlcKey,
  type Ledger,
} from "../contracts/types.js";

/**
 * A swap the tracker watches: its HTLC legs + refund locktimes (from the recovery
 * bundle). Chain↔chain swaps have both legs; Lightning swaps have exactly one
 * on-chain leg (the other side is an off-chain Lightning payment) — see
 * {@link SwapObservations}.
 */
export type TrackedSwap = {
  swapId: string;
  clientHtlc?: HtlcRef;
  serverHtlc?: HtlcRef;
  clientRefundLocktime: number;
  serverRefundLocktime: number;
  /**
   * The swap's last STORED server status, seeding hints-only tracking
   * (`HintTracker`) with a first derivation before any hint arrives. Ignored by
   * {@link SwapTracker}, which derives from chain observations only.
   */
  storedStatus?: SwapStatus;
};

export type ActionSubscriber = (swapId: string, actions: SwapActions) => void;

/** Server statuses that mean the client's claim was submitted or landed. */
const CLAIM_SUBMITTED: ReadonlySet<SwapStatus> = new Set<SwapStatus>([
  "clientredeeming",
  "clientredeemed",
  "serverredeemed",
]);

export type SwapTrackerOptions = {
  /**
   * The local tick interval (ms). Each tick recomputes every tracked swap from
   * extrapolated chain clocks — pure local work, NO chain reads — so timelock
   * flips (a refund unlocking, a stale pending swap turning reapable) surface
   * between hints. `0` disables the timer (tests drive `refresh` manually).
   */
  refreshIntervalMs?: number;
  /**
   * Minimum ms between chain reconciles of AT-RISK swaps — those whose client
   * leg holds funds on-chain (≥ clientfunded, unresolved), where refund safety
   * must not depend on the server. Everything else advances on server hints
   * only ({@link applyHint}); a swap with nothing at stake costs zero chain
   * reads. A getter is read on every tick, so the cadence can follow a
   * setting that changes on a live client. Default 60s.
   */
  atRiskReconcileIntervalMs?: number | (() => number);
};

/** Server statuses that mean the server's HTLC is funded on chain. */
const SERVER_LEG_FUNDED: ReadonlySet<SwapStatus> = new Set<SwapStatus>([
  "serverfunded",
  "clientredeeming",
  "clientredeemed",
  "serverredeemed",
]);

/**
 * Follow-up reads after a hint the chain does not show yet. The server pushes
 * as soon as its own node has the block, and the public RPCs we read through
 * trail it by a few blocks, so the first read often misses; without these the
 * claim waits for the at-risk cadence.
 */
const HINT_REREAD_DELAYS_MS = [1_000, 2_000, 4_000, 8_000];

export const DEFAULT_AT_RISK_RECONCILE_INTERVAL_MS = 60_000;
const RETRY_UNREGISTERED_INTERVAL_MS = 60_000;
/**
 * Swaps registered at once by `startTracking`. Registering a Bitcoin leg reads
 * the chain, so one at a time costs a round trip per swap; the cap keeps a long
 * swap list from piling onto the public Esplora fallback.
 */
const REGISTER_CONCURRENCY = 8;

export class SwapTracker {
  readonly #managers: Map<Ledger, ContractManager>;
  readonly #swaps = new Map<string, TrackedSwap>();
  /**
   * Swaps whose startup registration failed (a chain read that errored).
   * Retried every minute; dropping them would leave an active swap
   * unwatched for the whole session with no claim or refund surfaced.
   */
  readonly #unregistered = new Map<string, TrackedSwap>();
  /** Last actions emitted per swap — for dedupe and the subscribe-time snapshot. */
  readonly #lastActions = new Map<string, SwapActions>();
  /** The latest server status hint per swap, for {@link #withClaimHint}. */
  readonly #hintStatuses = new Map<string, SwapStatus>();
  readonly #subscribers = new Set<ActionSubscriber>();
  readonly #refreshIntervalMs: number;
  readonly #atRiskReconcileIntervalMs: () => number;
  #lastAtRiskReconcileAt = 0;
  #lastRetryAt = 0;
  /** Bumped by {@link stop}, so a start still in flight knows to give up. */
  #run = 0;
  #eventUnsubs: Array<() => void> = [];
  #timer: ReturnType<typeof setInterval> | undefined;
  /** Pending follow-up read per swap, see {@link HINT_REREAD_DELAYS_MS}. */
  readonly #hintRereads = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    managers: Map<Ledger, ContractManager>,
    options?: SwapTrackerOptions,
  ) {
    this.#managers = managers;
    this.#refreshIntervalMs = options?.refreshIntervalMs ?? 0;
    const atRisk =
      options?.atRiskReconcileIntervalMs ??
      DEFAULT_AT_RISK_RECONCILE_INTERVAL_MS;
    this.#atRiskReconcileIntervalMs =
      typeof atRisk === "function" ? atRisk : () => atRisk;
  }

  /**
   * Whether every on-chain leg of `swap` is observable — i.e. the tracker can
   * derive its status from chain. `false` means a leg is on a ledger/chain this
   * client can't reach (no manager, or an EVM chain with no RPC), so the swap
   * can't be tracked. Pure predicate — callers decide the policy (skip vs reject).
   */
  canObserve(swap: TrackedSwap): boolean {
    return legsOf(swap).every(
      (leg) => this.#managers.get(leg.ledger)?.canObserve(leg) ?? false,
    );
  }

  /** Register each swap's on-chain leg(s), subscribe to manager events, and seed state. */
  async startTracking(swaps: TrackedSwap[]): Promise<void> {
    const run = this.#run;
    await this.#registerAll(swaps, run);
    if (run !== this.#run) return;
    for (const manager of new Set(this.#managers.values())) {
      this.#eventUnsubs.push(manager.onEvent(() => this.#recomputeAll()));
    }
    // Prime each manager: seeds its clock and does a full reconcile, so the first
    // recompute has both observations AND clocks. Without this a ledger whose
    // clock is only populated on refresh (Arkade's MTP) stays `undefined` and the
    // recompute bails forever — nothing is ever emitted.
    await this.#refreshManagers();
    if (run !== this.#run) return;
    this.#recomputeAll();
    // Tick onward: local recomputes off extrapolated clocks, plus the gated
    // at-risk chain reconcile. The prime above counts as the first reconcile.
    this.#lastAtRiskReconcileAt = Date.now();
    this.#lastRetryAt = this.#lastAtRiskReconcileAt;
    if (this.#refreshIntervalMs > 0)
      this.#timer = setInterval(
        () => void this.#tick(),
        this.#refreshIntervalMs,
      );
  }

  /**
   * Register `swaps` in list order, {@link REGISTER_CONCURRENCY} at a time.
   * Entries sharing a swap id or an HTLC still go one after another: they share
   * manager state, so one's rollback must not undo the other's registration.
   */
  async #registerAll(swaps: TrackedSwap[], run: number): Promise<void> {
    /** Swap id / HTLC key → the last registration started on it. */
    const latest = new Map<string, Promise<void>>();
    let next = 0;
    const worker = async () => {
      while (next < swaps.length && run === this.#run) {
        const swap = swaps[next++];
        const keys = [`swap:${swap.swapId}`, ...legsOf(swap).map(htlcKey)];
        // Only ever waits on earlier entries, so workers cannot deadlock.
        const registration = Promise.all(
          keys.map((key) => latest.get(key)),
        ).then(() => this.#registerSwap(swap, run));
        for (const key of keys) latest.set(key, registration);
        await registration;
      }
    };
    await Promise.all(Array.from({ length: REGISTER_CONCURRENCY }, worker));
  }

  /** Register one swap's legs in order; on failure, roll back and park it for retry. */
  async #registerSwap(swap: TrackedSwap, run: number): Promise<void> {
    if (run !== this.#run) return;
    // Skip a swap with an unreachable leg rather than letting register() throw
    // and abort tracking for every other swap too. It simply goes untracked.
    if (!this.canObserve(swap)) {
      console.warn(
        `SwapTracker: skipping swap ${swap.swapId} — a leg is on a chain this client can't reach (configure it to track this swap)`,
      );
      return;
    }
    // Isolate per swap: register() reads the chain, so one indexer hiccup
    // must not abort tracking for every other swap (and with it the
    // auto-claim worker). Roll the failed swap back and carry on; the tick
    // retries it on the at-risk cadence.
    this.#swaps.set(swap.swapId, swap);
    const registered: HtlcRef[] = [];
    try {
      for (const leg of legsOf(swap)) {
        await this.#managerFor(leg).register(leg);
        // stop() already released the legs registered so far. Releasing them
        // again could undo a newer tracker's registration on a shared manager.
        if (run !== this.#run) return;
        registered.push(leg);
      }
    } catch (error) {
      if (run !== this.#run) return;
      this.#swaps.delete(swap.swapId);
      for (const leg of registered) void this.#managerFor(leg).unregister(leg);
      this.#unregistered.set(swap.swapId, swap);
      console.warn(
        `SwapTracker: swap ${swap.swapId} not tracked yet, registering its legs failed (will retry):`,
        error,
      );
    }
  }

  /**
   * Track one more swap after {@link startTracking} — register its on-chain
   * leg(s), seed the managers they touch, and derive its first action. Idempotent:
   * a swap already tracked, or one already seen through to a terminal action, is
   * ignored. New swaps are picked up by the existing per-manager event listeners
   * and poll timer, so nothing else needs re-wiring. Lets a swap created after
   * start (e.g. via `createSwap`) be tracked without a restart.
   */
  async track(swap: TrackedSwap): Promise<void> {
    // Already active, or already completed (lastActions is retained past
    // terminal) — either way, don't re-register.
    if (this.#swaps.has(swap.swapId) || this.#lastActions.has(swap.swapId))
      return;
    // Unreachable leg: skip rather than throw. (The create path rejects such a
    // swap up front; a pre-existing one reaching here just goes untracked.)
    if (!this.canObserve(swap)) {
      console.warn(
        `SwapTracker: skipping swap ${swap.swapId} — a leg is on a chain this client can't reach (configure it to track this swap)`,
      );
      return;
    }
    this.#swaps.set(swap.swapId, swap);

    const registered: HtlcRef[] = [];
    try {
      for (const leg of legsOf(swap)) {
        await this.#managerFor(leg).register(leg);
        registered.push(leg);
      }
    } catch (error) {
      // Roll back a partial registration. Without this the swap stays latched in
      // `#swaps` — so the guard above rejects every later retry — with one leg
      // watched and the other not, deriving nothing until a full stop/start.
      // A register failure is not self-healing (the poll can't set up a watch it
      // never made), so undo it and let a later sync try again cleanly.
      this.#swaps.delete(swap.swapId);
      for (const leg of registered) void this.#managerFor(leg).unregister(leg);
      throw error;
    }

    // Seed/advance just the managers this swap touches (clock + observations),
    // then derive its first action — mirrors startTracking's prime step. Unlike
    // registration, a failure here IS self-healing: the swap is fully registered
    // and unseeded legs count as at-risk, so the tick reconciles them. Leave it
    // tracked.
    const managers = new Set(legsOf(swap).map((leg) => this.#managerFor(leg)));
    await Promise.all([...managers].map((manager) => manager.refresh()));
    this.#recompute(swap);
  }

  /**
   * The periodic tick: recompute every swap from extrapolated clocks (pure
   * local work), and — at most every `atRiskReconcileIntervalMs` — re-read the
   * chain for at-risk swaps. This is the trust boundary: the happy path rides
   * server hints, but once the client's funds sit in an HTLC, refund
   * availability (and the counterparty leg's state) is verified against the
   * chain on a cadence the server can't influence.
   */
  async #tick(): Promise<void> {
    const now = Date.now();
    if (now - this.#lastRetryAt >= RETRY_UNREGISTERED_INTERVAL_MS) {
      this.#lastRetryAt = now;
      await this.#retryUnregistered();
    }
    if (
      now - this.#lastAtRiskReconcileAt >=
      this.#atRiskReconcileIntervalMs()
    ) {
      this.#lastAtRiskReconcileAt = now;
      const legs = [...this.#swaps.values()]
        .filter((swap) => this.#isAtRisk(swap))
        .flatMap((swap) => legsOf(swap));
      await Promise.all(
        legs.map((leg) =>
          this.#managerFor(leg)
            .reconcile(leg)
            .catch((error) => {
              console.warn("SwapTracker: at-risk reconcile failed:", error);
            }),
        ),
      );
    }
    this.#recomputeAll();
  }

  /**
   * Second attempt at swaps whose startup registration failed, on its own
   * cadence so a slow at-risk interval can't delay it. `track` is idempotent
   * and rolls back on failure, so a chain that is still down just leaves the
   * swap here for the next round.
   */
  async #retryUnregistered(): Promise<void> {
    for (const [swapId, swap] of this.#unregistered) {
      try {
        await this.track(swap);
        this.#unregistered.delete(swapId);
      } catch (error) {
        console.warn(
          `SwapTracker: retrying registration of ${swapId} failed:`,
          error,
        );
      }
    }
  }

  /**
   * Whether a swap needs chain-verified monitoring independent of the server:
   * its client leg holds (or held) funds on-chain, so knowing when a refund
   * unlocks — or that the counterparty resolved a leg — must not depend on a
   * hint arriving. An unfunded client leg (`absent`) is server-hint territory;
   * an unseeded one (`undefined`, e.g. the prime failed on a flaky RPC) counts
   * as at-risk so the tick heals it. A swap with no on-chain client leg
   * (paying via Lightning) is at-risk while tracked: once the invoice is paid
   * there is no on-chain trace of the client's exposure, and the server leg is
   * the only thing left to watch.
   */
  #isAtRisk(swap: TrackedSwap): boolean {
    if (!swap.clientHtlc) return true;
    const obs = this.#managerFor(swap.clientHtlc).getState(swap.clientHtlc);
    return obs !== "absent";
  }

  /**
   * Refresh the managers that have a registered leg — seeding their clocks and
   * reconciling observations (the on-demand full read backing startTracking's
   * prime and track()'s seed). Managers with nothing tracked are skipped:
   * refreshing them still hits their clock source (e.g. Arkade/Bitcoin MTP via
   * the API), so a swap that doesn't touch a ledger can't fail on that
   * ledger's endpoint being down (the default client builds every manager).
   */
  async #refreshManagers(): Promise<void> {
    const active = new Set<Ledger>();
    for (const swap of this.#swaps.values())
      for (const leg of legsOf(swap)) active.add(leg.ledger);
    // Several ledgers can share a manager, so dedupe on the manager while
    // keeping a ledger name to report a failure against.
    const byManager = new Map<ContractManager, Ledger>();
    for (const ledger of active) {
      const manager = this.#managers.get(ledger);
      if (manager && !byManager.has(manager)) byManager.set(manager, ledger);
    }

    // Settled, not all: one ledger's endpoint failing must not deny every other
    // swap its observations. A manager that throws simply contributes none this
    // round — a missing observation already reads as "not seen yet" — and the
    // next refresh retries it. Rejecting instead would propagate out of
    // `startTracking`, whose prime awaits this, leaving every tracked swap on
    // every ledger with no derived actions at all.
    const ledgers = [...byManager.values()];
    const results = await Promise.allSettled(
      [...byManager.keys()].map((manager) => manager.refresh()),
    );
    results.forEach((result, index) => {
      if (result.status === "rejected")
        console.warn(
          `SwapTracker: refreshing ${ledgers[index]} failed:`,
          result.reason,
        );
    });
  }

  /** The swap ids currently tracked — e.g. to subscribe them to a hint feed. */
  trackedSwapIds(): string[] {
    return [...this.#swaps.keys()];
  }

  /**
   * Re-verify one swap against the chain right now — the hook a faster server
   * status hint drives. Reconciles just that swap's legs (targeted, on the
   * managers), then recomputes its action. The hint is only a *trigger*: the
   * chain stays the source of truth, so a premature hint that the chain doesn't
   * yet reflect changes nothing, except that a hint saying the server's HTLC is
   * funded is followed by a few more reads of that leg until the chain shows it.
   * A no-op for an untracked swap.
   */
  async applyHint(
    swapId: string,
    opts?: { force?: boolean; status?: SwapStatus },
  ): Promise<void> {
    const swap = this.#swaps.get(swapId);
    if (!swap) return;
    if (opts?.status !== undefined) this.#hintStatuses.set(swapId, opts.status);
    // Settled, not all: a hint is the fast path, and rejecting here would throw
    // it away for BOTH legs because one was unreadable — dropping the swap onto
    // the at-risk poller, which re-reads on a cadence measured in minutes. A leg
    // that fails keeps its previous observation and is recomputed from whatever
    // did land; the poller remains the backstop that heals it.
    const legs = legsOf(swap);
    const results = await Promise.allSettled(
      legs.map((leg) => this.#managerFor(leg).reconcile(leg)),
    );
    results.forEach((result, index) => {
      if (result.status === "rejected")
        console.warn(
          `SwapTracker: hint reconcile failed for ${legs[index].ledger}:`,
          result.reason,
        );
    });
    // `force` re-notifies even when the derived action is unchanged — the hook a
    // failed auto-execution uses to re-verify against chain and get retried, since
    // an unchanged action would otherwise be deduped and never re-trigger.
    this.#recompute(swap, opts?.force ?? false);
    this.#cancelHintReread(swapId);
    this.#rereadUntilServerLegSeen(swap, 0);
  }

  #rereadUntilServerLegSeen(swap: TrackedSwap, attempt: number): void {
    const leg = swap.serverHtlc;
    const hint = this.#hintStatuses.get(swap.swapId);
    if (!leg || hint === undefined || !SERVER_LEG_FUNDED.has(hint)) return;
    if (this.#swaps.get(swap.swapId) !== swap) return;
    const seen = this.#managerFor(leg).getState(leg);
    if (seen !== undefined && seen !== "absent") return;
    const delay = HINT_REREAD_DELAYS_MS[attempt];
    if (delay === undefined) return;

    const timer = setTimeout(() => {
      this.#hintRereads.delete(swap.swapId);
      if (this.#swaps.get(swap.swapId) !== swap) return;
      void this.#managerFor(leg)
        .reconcile(leg)
        .catch((error) => {
          console.warn(
            `SwapTracker: re-read after hint failed for ${swap.swapId}:`,
            error,
          );
        })
        .then(() => {
          this.#recompute(swap);
          // A hint that arrived during the read started its own schedule.
          if (!this.#hintRereads.has(swap.swapId))
            this.#rereadUntilServerLegSeen(swap, attempt + 1);
        });
    }, delay);
    this.#hintRereads.set(swap.swapId, timer);
  }

  #cancelHintReread(swapId: string): void {
    const timer = this.#hintRereads.get(swapId);
    if (timer !== undefined) clearTimeout(timer);
    this.#hintRereads.delete(swapId);
  }

  /** Notify `cb` of the current action for each tracked swap, then on every change. */
  subscribeToActions(cb: ActionSubscriber): () => void {
    this.#subscribers.add(cb);
    for (const [swapId, actions] of this.#lastActions) cb(swapId, actions);
    return () => this.#subscribers.delete(cb);
  }

  /**
   * Stop tracking: unregister every still-tracked leg (releasing its manager's
   * watch — e.g. the EVM per-chain block watch that only `unregister` tears down),
   * drop the poll timer, and detach event listeners + subscribers. Mirrors
   * `startTracking`'s `register`, so no manager keeps watching a stopped tracker's
   * swaps. The managers themselves are not owned here, so they are unregistered but
   * never disposed.
   */
  stop(): void {
    this.#run++;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    for (const swapId of [...this.#hintRereads.keys()])
      this.#cancelHintReread(swapId);
    for (const unsub of this.#eventUnsubs) unsub();
    this.#eventUnsubs = [];
    for (const swap of this.#swaps.values())
      for (const leg of legsOf(swap))
        void this.#managerFor(leg).unregister(leg);
    this.#swaps.clear();
    this.#unregistered.clear();
    this.#subscribers.clear();
  }

  #managerFor(ref: HtlcRef): ContractManager {
    const manager = this.#managers.get(ref.ledger);
    if (!manager)
      throw new Error(`no ContractManager for ledger '${ref.ledger}'`);
    return manager;
  }

  #recomputeAll(): void {
    for (const swap of this.#swaps.values()) this.#recompute(swap);
  }

  /**
   * A server hint that the claim was submitted overrides a chain view that
   * still says "claim now". The claim is relayed by the server, so once it
   * reports the redeem in flight, another claim can only be refused; and a
   * chain that cannot be read (no `eth_getLogs` on the public Rootstock RPCs)
   * keeps its stale pre-claim observation for good. The chain still wins once
   * it moves: a fresh `spent_claim` derives past the hint on its own, and a
   * refund observed on chain is not overridden.
   *
   * The override lasts only while the server's claim window is open. Once the
   * server can refund its leg, the chain view is what protects the client: the
   * `serverfunded` rules never claim then and lead to the client's own refund
   * at its timelock. A claim that really landed shows up on chain long before
   * that; a hint that never did must not hide the refund.
   */
  #withClaimHint(
    swap: TrackedSwap,
    derived: SwapStatus,
    serverChainNow: number,
  ): SwapStatus {
    const hint = this.#hintStatuses.get(swap.swapId);
    if (hint === undefined || !CLAIM_SUBMITTED.has(hint)) return derived;
    if (derived !== "serverfunded") return derived;
    const claimWindowOpen = serverChainNow < swap.serverRefundLocktime;
    return claimWindowOpen ? hint : derived;
  }

  #recompute(swap: TrackedSwap, force = false): void {
    // A Lightning swap has one on-chain leg; the absent leg stays `undefined` (its
    // status is derived from the leg that exists). Gate only on present legs — a
    // leg with no observation or clock yet means "not enough known", so bail.
    let clientHtlc: HtlcObservation | undefined;
    let serverHtlc: HtlcObservation | undefined;
    let clientChainNow = 0;
    let serverChainNow = 0;

    if (swap.clientHtlc) {
      const m = this.#managerFor(swap.clientHtlc);
      clientHtlc = m.getState(swap.clientHtlc);
      const now = m.chainNow(swap.clientHtlc);
      if (clientHtlc === undefined || now === undefined) return;
      clientChainNow = now;
    }
    if (swap.serverHtlc) {
      const m = this.#managerFor(swap.serverHtlc);
      serverHtlc = m.getState(swap.serverHtlc);
      const now = m.chainNow(swap.serverHtlc);
      if (serverHtlc === undefined || now === undefined) return;
      serverChainNow = now;
    }

    const derived = deriveSwapStatus({ clientHtlc, serverHtlc });
    if (derived === undefined) return; // contradictory observations
    const status = this.#withClaimHint(swap, derived, serverChainNow);

    const actions = {
      ...deriveSwapActions({
        status,
        clientChainNow,
        serverChainNow,
        clientRefundLocktime: swap.clientRefundLocktime,
        serverRefundLocktime: swap.serverRefundLocktime,
        // Pay-on-Lightning swaps have no client-funded on-chain leg;
        // receive-on-Lightning swaps have no server-funded one.
        clientFunds: swap.clientHtlc !== undefined,
        serverFunds: swap.serverHtlc !== undefined,
      }),
      // Expose the raw observations so consumers can render progress from
      // chain facts (which leg is funded/spent) even when the server is
      // stale/unreachable — without interpreting the SwapStatus enum.
      observations: { clientHtlc, serverHtlc },
    };

    const previous = this.#lastActions.get(swap.swapId);
    if (
      !force &&
      previous &&
      JSON.stringify(previous) === JSON.stringify(actions)
    )
      return;

    this.#lastActions.set(swap.swapId, actions);
    for (const cb of this.#subscribers) cb(swap.swapId, actions);

    // Terminal: stop watching (retain lastActions so late subscribers still see it).
    if (actions.recommended === "none") this.#untrack(swap);
  }

  #untrack(swap: TrackedSwap): void {
    this.#cancelHintReread(swap.swapId);
    this.#swaps.delete(swap.swapId);
    for (const leg of legsOf(swap)) void this.#managerFor(leg).unregister(leg);
  }
}

/** The on-chain legs actually present on a swap (one for Lightning, two otherwise). */
function legsOf(swap: TrackedSwap): HtlcRef[] {
  const legs: HtlcRef[] = [];
  if (swap.clientHtlc) legs.push(swap.clientHtlc);
  if (swap.serverHtlc) legs.push(swap.serverHtlc);
  return legs;
}
