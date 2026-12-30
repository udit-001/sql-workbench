/**
 * Minimal request/reply layer over a Worker: correlates replies to callers
 * by id so concurrent queries can't cross wires, turns worker-side
 * failures (init crashes, internal errors) into promise rejections, and —
 * because the worker is single-threaded — treats ANY missed reply as the
 * whole engine being stuck: a deadline, a worker error event, or a
 * dispose marks the RPC dead, fails every pending caller, and fails
 * future calls fast instead of leaving them hanging.
 *
 * Calls are chained one at a time on the main thread, so a deadline
 * measures only its own execution, not time spent queued behind another call.
 *
 * The worker protocol is:
 *   main   → { id, ...request }
 *   worker → { id, ok: true, result } | { id, ok: false, error }
 */

/** Structural subset of Worker the RPC needs; tests substitute a mock. */
export interface WorkerEndpoint {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent) => void) | null;
  /** Fires when the worker crashes or fails to load. */
  onerror?: ((event: ErrorEvent) => void) | null;
}

export interface RpcReply {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

/**
 * Why the RPC went dead. Discriminated by `instanceof` so a caller can
 * tell an infrastructure death apart from anything else that might reject
 * through the same promise — including after another caller already
 * recovered the engine (the current dead-flag alone can't say that).
 * The message carries the specific flavor: crash, stuck deadline, or
 * dispose.
 */
export class WorkerRpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkerRpcError";
  }
}

interface PendingCall {
  resolve(value: unknown): void;
  reject(reason: Error): void;
  timer?: ReturnType<typeof setTimeout>;
}

interface QueuedCall extends PendingCall {
  id: number;
  timeoutMs?: number | undefined;
  message: Record<string, unknown>;
}

export class WorkerRpc {
  private nextId = 1;
  private readonly queue: QueuedCall[] = [];
  private inFlight: QueuedCall | null = null;
  private dead: WorkerRpcError | null = null;

  /** True once the worker errored, a deadline blew, or dispose ran.
      Callers use it to decide between reporting and recovering. */
  get isDead(): boolean {
    return this.dead !== null;
  }

  constructor(
    private readonly endpoint: WorkerEndpoint,
    private readonly opts: { onDead?: (err: WorkerRpcError) => void } = {},
  ) {
    endpoint.onmessage = (event: MessageEvent) => this.receive(event.data as RpcReply);
    endpoint.onerror = () =>
      this.markDead(new WorkerRpcError("worker crashed or failed to load"));
  }

  call<T>(request: Record<string, unknown>, opts: { timeoutMs?: number } = {}): Promise<T> {
    // Fail fast after death — no point queueing behind a stuck worker.
    if (this.dead) return Promise.reject(this.dead);
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        id,
        message: { id, ...request },
        timeoutMs: opts.timeoutMs,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.pump();
    });
  }

  /** Fail every pending and future caller with a caller-supplied reason —
      for cancelling a running query before respawning the worker. */
  abort(reason: string): void {
    this.markDead(new WorkerRpcError(reason));
  }

  /** Fail every pending and future caller — for engine teardown. */
  dispose(): void {
    this.abort("the engine was disposed");
  }

  /** The deadline starts at dispatch, not enqueue: queue time never
      counts as execution. */
  private pump(): void {
    if (this.inFlight || this.dead) return;
    const next = this.queue.shift();
    if (!next) return;
    this.inFlight = next;
    if (next.timeoutMs && next.timeoutMs > 0) {
      next.timer = setTimeout(() => {
        this.markDead(
          new WorkerRpcError(`no reply from the worker within ${next.timeoutMs}ms — the worker is stuck`),
        );
      }, next.timeoutMs);
    }
    this.endpoint.postMessage(next.message);
  }

  private receive(reply: RpcReply): void {
    if (typeof reply?.id !== "number") return; // stale/foreign message
    const waiter = this.inFlight;
    if (!waiter || waiter.id !== reply.id) return; // late reply — nothing left to wake
    this.inFlight = null;
    if (waiter.timer) clearTimeout(waiter.timer);
    if (reply.ok) waiter.resolve(reply.result);
    else waiter.reject(new Error(reply.error ?? "worker failure"));
    this.pump();
  }

  /**
   * A dead RPC is a one-way door: every pending caller is rejected and
   * every future call fails fast. onDead lets the owner take the worker
   * down (terminate) instead of leaving it spinning.
   */
  private markDead(err: WorkerRpcError): void {
    if (this.dead) return;
    this.dead = err;
    const failed: QueuedCall[] = this.queue.splice(0);
    if (this.inFlight) failed.unshift(this.inFlight);
    this.inFlight = null;
    for (const waiter of failed) {
      if (waiter.timer) clearTimeout(waiter.timer);
      waiter.reject(err);
    }
    this.opts.onDead?.(err);
  }
}
