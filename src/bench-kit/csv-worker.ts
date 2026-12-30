import type { CsvAnalysis, CsvParseOptions } from "./csv";
import type { WorkerEndpoint } from "./wasm/worker-rpc";
import InlineWorker from "./csv.worker.ts?worker&inline";

export class CsvCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvCancelledError";
  }
}

export interface CsvAnalyzer {
  analyze(
    text: string,
    options: CsvParseOptions,
    onProgress?: (percent: number) => void,
  ): Promise<CsvAnalysis>;
  cancel(): void;
}

export interface CsvWorkerPort extends CsvAnalyzer {
  buildScript(
    tableName: string,
    text: string,
    options: CsvParseOptions,
    replace: boolean,
    onProgress?: (percent: number) => void,
  ): Promise<string>;
  dispose(): void;
}

type Reply =
  | { id: number; kind: "progress"; percent: number }
  | { id: number; kind: "result"; result: unknown }
  | { id: number; kind: "error"; message: string };

interface CsvEndpoint extends WorkerEndpoint {
  terminate(): void;
}

type EndpointFactory = () => CsvEndpoint;

interface Pending {
  kind: "analyze" | "build";
  resolve(value: unknown): void;
  reject(reason: Error): void;
  onProgress?: ((percent: number) => void) | undefined;
}

export class CsvWorker implements CsvWorkerPort {
  static spawn(): CsvWorker {
    return new CsvWorker(() => new InlineWorker());
  }

  private nextId = 1;
  private endpoint: CsvEndpoint | null = null;
  private readonly pending = new Map<number, Pending>();
  private disposed = false;

  constructor(private readonly createEndpoint: EndpointFactory) {}

  analyze(
    text: string,
    options: CsvParseOptions,
    onProgress?: (percent: number) => void,
  ): Promise<CsvAnalysis> {
    return this.call<CsvAnalysis>("analyze", { op: "analyze", text, options }, onProgress);
  }

  buildScript(
    tableName: string,
    text: string,
    options: CsvParseOptions,
    replace: boolean,
    onProgress?: (percent: number) => void,
  ): Promise<string> {
    return this.call<string>(
      "build",
      { op: "build", tableName, text, options, replace },
      onProgress,
    );
  }

  /**
   * Abandon pending analyze reads without disturbing an in-flight buildScript.
   * When no build is pending, drop the worker so a synchronous parse stops
   * immediately and the next call spawns a fresh one.
   */
  cancel(): void {
    const error = new CsvCancelledError("the CSV read was cancelled");
    const hasBuild = [...this.pending.values()].some((pending) => pending.kind === "build");
    if (!hasBuild) {
      this.reset(error);
      return;
    }
    for (const [id, pending] of [...this.pending]) {
      if (pending.kind !== "analyze") continue;
      this.pending.delete(id);
      pending.reject(error);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.reset(new CsvCancelledError("the CSV worker was disposed"));
  }

  private reset(err: Error): void {
    this.endpoint?.terminate();
    this.endpoint = null;
    const failed = [...this.pending.values()];
    this.pending.clear();
    for (const waiter of failed) waiter.reject(err);
  }

  private ensureEndpoint(): CsvEndpoint {
    if (this.endpoint) return this.endpoint;
    const endpoint = this.createEndpoint();
    endpoint.onmessage = (event: MessageEvent) => this.receive(event.data as Reply);
    endpoint.onerror = () => this.reset(new Error("csv worker crashed or failed to load"));
    this.endpoint = endpoint;
    return endpoint;
  }

  private call<T>(
    kind: Pending["kind"],
    request: Record<string, unknown>,
    onProgress?: (percent: number) => void,
  ): Promise<T> {
    if (this.disposed) {
      return Promise.reject(new CsvCancelledError("the CSV worker was disposed"));
    }
    const id = this.nextId++;
    const endpoint = this.ensureEndpoint();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        kind,
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
      });
      endpoint.postMessage({ id, ...request });
    });
  }

  private receive(reply: Reply): void {
    const waiter = this.pending.get(reply.id);
    if (!waiter) return;
    if (reply.kind === "progress") {
      waiter.onProgress?.(reply.percent);
      return;
    }
    this.pending.delete(reply.id);
    if (reply.kind === "result") waiter.resolve(reply.result);
    else waiter.reject(new Error(reply.message));
  }
}
