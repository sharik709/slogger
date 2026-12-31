import { toNode, type Node } from "./serialize.js";
import { cleanFile, isLibFrame, parseStack, registerLibFile } from "./stack.js";

registerLibFile(import.meta.url);

export { toNode, type Node } from "./serialize.js";
export { registerLibFile } from "./stack.js";

export const VERSION = "0.1.0";
export const COLORS = ["green", "orange", "red", "purple", "blue", "gray"] as const;
export type Color = (typeof COLORS)[number];

export interface Origin {
  file: string;
  line: number;
  function: string | null;
  hostname: string | null;
}

export interface Payload {
  type: string;
  content: Record<string, unknown>;
  origin?: Origin | null;
}

export interface SloggerConfig {
  host: string;
  port: number;
  enabled: boolean;
  /** Request timeout in ms. */
  timeout: number;
  /** After a failed send, stay quiet for this many ms. */
  retryAfter: number;
  project?: string;
}

const env: Record<string, string | undefined> = (() => {
  try {
    return typeof process !== "undefined" && process?.env ? process.env : {};
  } catch {
    return {};
  }
})();

const TRUTHY = ["1", "true", "yes", "on"];

/** True for true/1/yes/on (case-insensitive). Anything else, including unset, is false. */
export function isTruthy(value: unknown): boolean {
  return TRUTHY.includes(String(value ?? "").trim().toLowerCase());
}

/**
 * Opt-in: slog is a no-op unless ENABLE_SLOG is true.
 * Node reads `process.env.ENABLE_SLOG`; browsers can set `globalThis.ENABLE_SLOG = true`
 * or call `configure({ enabled: ... })` / pass `enabled` to the Vue plugin.
 */
function envEnabled(): boolean {
  return isTruthy(env.ENABLE_SLOG) || isTruthy((globalThis as any).ENABLE_SLOG);
}

const envPort = Number(env.SLOGGER_PORT);

export const config: SloggerConfig = {
  host: env.SLOGGER_HOST || "127.0.0.1",
  port: Number.isInteger(envPort) && envPort > 0 ? envPort : 23600,
  enabled: envEnabled(),
  timeout: 500,
  retryAfter: 5000,
};

let downUntil = 0;
const inflight = new Set<Promise<boolean>>();

export function configure(options: Partial<SloggerConfig>): void {
  Object.assign(config, Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)));
  downUntil = 0;
}

/** POST one envelope. Never throws or rejects. Sends as text/plain so browsers skip the CORS preflight. */
export function send(request: { uuid: string; payloads: Payload[]; meta?: Record<string, unknown> }): Promise<boolean> {
  if (!config.enabled || Date.now() < downUntil || typeof fetch !== "function") return Promise.resolve(false);
  const p = (async () => {
    const ctrl = typeof AbortController === "function" ? new AbortController() : undefined;
    const timer = setTimeout(() => ctrl?.abort(), config.timeout);
    try {
      const body = JSON.stringify(request);
      const res = await fetch(`http://${config.host}:${config.port}/api/payloads`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body,
        signal: ctrl?.signal,
      });
      return res.ok;
    } catch {
      downUntil = Date.now() + config.retryAfter;
      return false;
    } finally {
      clearTimeout(timer);
    }
  })();
  inflight.add(p);
  p.finally(() => inflight.delete(p));
  return p;
}

/** Resolves once every queued / in-flight request has finished (useful before process exit and in tests). */
export async function flush(): Promise<void> {
  await new Promise<void>((r) => queueMicrotask(r));
  while (inflight.size) await Promise.all([...inflight]);
}

const hostname: string | null = (() => {
  if (typeof location !== "undefined" && location.host) return location.host;
  return env.HOSTNAME ?? null;
})();

function captureOrigin(): Origin | null {
  try {
    const frames = parseStack(new Error().stack);
    const caller = frames.find((f) => !isLibFrame(f));
    if (!caller) return null;
    return { file: cleanFile(caller.file), line: caller.line, function: caller.function, hostname };
  } catch {
    return null;
  }
}

function uuid(): string {
  const c = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export interface ExceptionContent {
  class: string;
  message: string;
  frames: { file: string; line: number; function: string | null; code?: string | null }[];
  [key: string]: unknown;
}

export function exceptionContent(err: unknown): ExceptionContent {
  if (err instanceof Error || (err && typeof err === "object" && "stack" in (err as any))) {
    const e = err as Error;
    const frames = parseStack(e.stack)
      .reverse() // protocol: innermost frame last
      .map((f) => ({ file: cleanFile(f.file), line: f.line, function: f.function }));
    return { class: e.name || e.constructor?.name || "Error", message: String(e.message ?? ""), frames };
  }
  return { class: typeof err, message: String(err), frames: [] };
}

/** One entry in the viewer. Chained calls in the same tick are batched into a single request. */
export class Slog {
  readonly uuid = uuid();
  private origin: Origin | null;
  private queue: Payload[] = [];

  constructor(origin?: Origin | null) {
    this.origin = origin !== undefined ? origin : config.enabled ? captureOrigin() : null;
  }

  /** Builds the payload lazily so nothing is serialized when disabled; never throws. */
  private push(type: string, build: () => Record<string, unknown>): this {
    if (!config.enabled) return this;
    try {
      const content = build();
      if (this.queue.length === 0) queueMicrotask(() => this.flushQueue());
      this.queue.push({ type, content, origin: this.origin });
    } catch {
      /* never break the host app */
    }
    return this;
  }

  private flushQueue(): void {
    try {
      const payloads = this.queue;
      this.queue = [];
      if (!payloads.length) return;
      const meta: Record<string, unknown> = { client: "js", version: VERSION };
      if (config.project) meta.project = config.project;
      void send({ uuid: this.uuid, payloads, meta });
    } catch {
      /* never break the host app */
    }
  }

  log(...values: unknown[]): this {
    return this.push("log", () => ({ values: values.map((v) => toNode(v)) }));
  }
  text(text: string): this {
    return this.push("text", () => ({ text: String(text) }));
  }
  table(value: unknown): this {
    return this.push("table", () => ({ value: toNode(value) }));
  }
  exception(err: unknown): this {
    return this.push("exception", () => exceptionContent(err) as Record<string, unknown>);
  }

  color(color: Color): this {
    return this.push("color", () => ({ color: COLORS.includes(color) ? color : "gray" }));
  }
  label(label: string): this {
    return this.push("label", () => ({ label: String(label) }));
  }
  green() { return this.color("green"); }
  orange() { return this.color("orange"); }
  red() { return this.color("red"); }
  purple() { return this.color("purple"); }
  blue() { return this.color("blue"); }
  gray() { return this.color("gray"); }

  newScreen(name = ""): this {
    return this.push("new_screen", () => ({ name: String(name) }));
  }
  clearAll(): this {
    return this.push("clear_all", () => ({}));
  }
}

/** `slog(a, b)` logs immediately; `slog()` returns an entry for `.table()`, `.text()`, … */
export function slog(...values: unknown[]): Slog {
  const s = new Slog();
  if (values.length) s.log(...values);
  return s;
}

let caughtInstalled = false;

/**
 * Report uncaught errors.
 * Browser: window `error` + `unhandledrejection` (default browser behaviour is kept).
 * Node: `uncaughtException` — reports, prints the error and exits with code 1 like Node's default.
 * No-op while slog is disabled (see ENABLE_SLOG).
 */
export function catchExceptions(): void {
  if (caughtInstalled || !config.enabled) return; // disabled: leave the host's error handling untouched
  caughtInstalled = true;
  const report = (err: unknown) => new Slog(null).exception(err).red();
  const w = globalThis as any;
  if (typeof w.addEventListener === "function" && typeof w.document !== "undefined") {
    w.addEventListener("error", (ev: any) => report(ev.error ?? ev.message));
    w.addEventListener("unhandledrejection", (ev: any) => report(ev.reason));
  } else if (typeof process !== "undefined" && typeof process.on === "function") {
    process.on("uncaughtException", (err) => {
      report(err);
      console.error(err);
      void flush().finally(() => process.exit(1));
    });
  }
}
