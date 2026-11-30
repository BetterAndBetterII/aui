// Data sources that live in the page process: every / watch / tail / exec / state / sh.
import { existsSync, readFileSync, statSync, watch as fsWatch, openSync, readSync, closeSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface TaskInfo {
  name: string;
  kind: "every" | "watch" | "tail" | "exec" | "state";
  detail: string;
  status: "idle" | "running" | "ok" | "error" | "restarting" | "stopped";
  runs: number;
  restarts: number;
  lastRun?: number;
  lastOk?: number;
  lastError?: string;
  lastErrorAt?: number;
}

type Listener = () => void;

class Hub {
  tasks: TaskInfo[] = [];
  stoppers: (() => void)[] = [];
  listeners = new Set<Listener>();
  stateFile: string | null = null;
  stateData: Record<string, any> = {};
  states = new Map<string, State<any>>();
  updatedAt = Date.now();
  baseDir = process.cwd();
  /** set by `check`: resolves when all sources ran once */
  pending = new Set<Promise<unknown>>();
  refreshers: (() => Promise<void>)[] = [];

  changed() {
    this.updatedAt = Date.now();
    for (const l of this.listeners) l();
  }
  task(t: Omit<TaskInfo, "runs" | "restarts" | "status">): TaskInfo {
    const info: TaskInfo = { ...t, status: "idle", runs: 0, restarts: 0 };
    let n = info.name, i = 2;
    while (this.tasks.some((x) => x.name === n)) n = `${info.name}#${i++}`;
    info.name = n;
    this.tasks.push(info);
    return info;
  }
  fail(t: TaskInfo, e: unknown) {
    t.status = "error";
    t.lastError = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    t.lastErrorAt = Date.now();
    console.error(`[task ${t.name}] ${t.lastError}`);
  }
  loadState(file: string) {
    this.stateFile = file;
    try {
      this.stateData = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      this.stateData = {};
    }
  }
  saveState() {
    if (!this.stateFile) return;
    mkdirSync(dirname(this.stateFile), { recursive: true });
    const tmp = this.stateFile + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.stateData, null, 2));
    renameSync(tmp, this.stateFile);
  }
  stopAll() {
    for (const s of this.stoppers.splice(0)) {
      try {
        s();
      } catch {}
    }
  }
}

export const hub = new Hub();

export function parseInterval(s: string | number): number {
  if (typeof s === "number") return s;
  const m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/.exec(s.trim());
  if (!m) throw new Error(`bad interval "${s}" (use e.g. 500ms, 10s, 5m, 1h)`);
  const n = parseFloat(m[1]!);
  const mult = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] ?? "ms"]!;
  return n * mult;
}

function fnName(fn: Function, fallback: string) {
  return fn.name && fn.name !== "anonymous" ? fn.name : fallback;
}

export interface Source<T> {
  /** Latest value (initial value until the first run succeeds). */
  readonly value: T;
  readonly error?: string;
  /** ms timestamp of the last successful update */
  readonly updatedAt?: number;
  readonly loading: boolean;
  /** Run now (e.g. from a button). */
  refresh(): Promise<void>;
}

export interface EveryOptions<T> {
  initial?: T;
  /** keep the last value on disk and reuse it after a restart/hot reload if younger than the interval (saves API quota) */
  persist?: boolean;
  name?: string;
  /** Abort a run that takes longer than this (default 60s). */
  timeout?: string | number;
}

/** Run `fn` now and then on an interval; the page re-renders whenever the value changes. */
export function every<T>(interval: string | number, fn: () => T | Promise<T>, opts: EveryOptions<T> = {}): Source<T> {
  const ms = parseInterval(interval);
  const timeout = parseInterval(opts.timeout ?? "60s");
  const info = hub.task({ name: opts.name ?? fnName(fn, `every ${interval}`), kind: "every", detail: `every ${interval}` });
  let value = opts.initial as T;
  let last = "";
  let running: Promise<void> | null = null;
  let timer: Timer | null = null;
  let stopped = false;
  const src = {
    get value() {
      return value;
    },
    get error() {
      return info.status === "error" ? info.lastError : undefined;
    },
    get updatedAt() {
      return info.lastOk;
    },
    get loading() {
      return !!running;
    },
    refresh,
  };
  function refresh(): Promise<void> {
    if (running) return running;
    info.status = "running";
    info.lastRun = Date.now();
    info.runs++;
    running = (async () => {
      try {
        const v = await Promise.race([
          Promise.resolve().then(fn),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`timed out after ${timeout}ms`)), timeout)),
        ]);
        value = v;
        info.status = "ok";
        info.lastOk = Date.now();
        let s: string;
        try {
          s = JSON.stringify(v) ?? "";
        } catch {
          s = String(Math.random());
        }
        if (s !== last) {
          last = s;
          hub.changed();
        }
      } catch (e) {
        hub.fail(info, e);
        hub.changed();
      } finally {
        running = null;
        if (!stopped) {
          if (timer) clearTimeout(timer);
          timer = setTimeout(refresh, ms);
        }
      }
    })();
    return running;
  }
  // persisted value: reuse after restarts when still fresh
  const cacheFile = opts.persist && hub.stateFile ? hub.stateFile.replace(/\.json$/, "") + `.cache.${info.name.replace(/[^\w.-]/g, "_")}.json` : null;
  const origRefresh = refresh;
  let first: Promise<void>;
  if (cacheFile && existsSync(cacheFile)) {
    try {
      const c = JSON.parse(readFileSync(cacheFile, "utf8"));
      if (Date.now() - c.at < ms) {
        value = c.value;
        last = JSON.stringify(c.value) ?? "";
        info.status = "ok";
        info.lastOk = c.at;
        timer = setTimeout(refresh, ms - (Date.now() - c.at));
        first = Promise.resolve();
      } else first = refresh();
    } catch {
      first = refresh();
    }
  } else first = refresh();
  if (cacheFile)
    hub.listeners.add(() => {
      if (info.lastOk && info.lastOk > (hub as any)[`__saved_${info.name}`] || !(hub as any)[`__saved_${info.name}`]) {
        if (!info.lastOk) return;
        (hub as any)[`__saved_${info.name}`] = info.lastOk;
        try {
          writeFileSync(cacheFile, JSON.stringify({ at: info.lastOk, value }));
        } catch {}
      }
    });
  void origRefresh;
  hub.pending.add(first);
  hub.refreshers.push(refresh);
  hub.stoppers.push(() => {
    stopped = true;
    info.status = "stopped";
    if (timer) clearTimeout(timer);
  });
  return src;
}

/** Re-read a file whenever it changes. `parse` receives the file text (undefined if missing). */
export function watch<T = string | undefined>(path: string, parse?: (text: string | undefined, path: string) => T, opts: { name?: string; initial?: T } = {}): Source<T> {
  const abs = resolve(hub.baseDir, path);
  const info = hub.task({ name: opts.name ?? `watch ${path}`, kind: "watch", detail: abs });
  let value = opts.initial as T;
  let lastSig = "";
  const read = async () => {
    info.runs++;
    info.lastRun = Date.now();
    try {
      const text = existsSync(abs) ? readFileSync(abs, "utf8") : undefined;
      if (text === lastSig && info.runs > 1) return;
      lastSig = text ?? "\u0000missing";
      value = parse ? await parse(text, abs) : (text as T);
      info.status = "ok";
      info.lastOk = Date.now();
    } catch (e) {
      hub.fail(info, e);
    }
    hub.changed();
  };
  hub.pending.add(read());
  hub.refreshers.push(read);
  let w: ReturnType<typeof fsWatch> | null = null;
  const arm = () => {
    try {
      w = fsWatch(existsSync(abs) ? abs : dirname(abs), { persistent: true }, () => void read());
    } catch {}
  };
  arm();
  // fs.watch misses atomic renames on some filesystems; poll as a fallback
  const poll = setInterval(() => {
    try {
      const sig = existsSync(abs) ? String(statSync(abs).mtimeMs) : "-";
      if (sig !== (poll as any).sig) {
        (poll as any).sig = sig;
        w?.close();
        arm();
        void read();
      }
    } catch {}
  }, 2000);
  hub.stoppers.push(() => {
    clearInterval(poll);
    w?.close();
    info.status = "stopped";
  });
  return {
    get value() {
      return value;
    },
    get error() {
      return info.status === "error" ? info.lastError : undefined;
    },
    get updatedAt() {
      return info.lastOk;
    },
    loading: false,
    refresh: read,
  };
}

export interface Lines<R = string> {
  /** Parsed items (output of `map`), newest last, at most `keep`. */
  readonly items: R[];
  /** Raw lines, newest last, at most `keep`. */
  readonly lines: string[];
  readonly last: R | undefined;
  readonly error?: string;
  readonly updatedAt?: number;
  readonly running: boolean;
  readonly restarts: number;
}

export interface LineOptions<R> {
  /** How many lines/items to keep (default 200). */
  keep?: number;
  /** Turn a line into an item; return undefined/null to skip it. */
  map?: (line: string) => R | undefined | null;
  name?: string;
}

function lineBuffer<R>(opts: LineOptions<R>, info: TaskInfo) {
  const keep = opts.keep ?? 200;
  const lines: string[] = [];
  const items: R[] = [];
  let partial = "";
  let flush: Timer | null = null;
  function push(chunk: string) {
    partial += chunk;
    const parts = partial.split(/\r?\n/);
    partial = parts.pop() ?? "";
    for (const line of parts) {
      lines.push(line);
      if (lines.length > keep) lines.shift();
      try {
        const it = opts.map ? opts.map(line) : (line as any as R);
        if (it !== undefined && it !== null) {
          items.push(it);
          if (items.length > keep) items.shift();
        }
      } catch (e) {
        hub.fail(info, e);
      }
    }
    if (parts.length) {
      info.lastOk = Date.now();
      if (!flush)
        flush = setTimeout(() => {
          flush = null;
          hub.changed();
        }, 50);
    }
  }
  return { lines, items, push };
}

/** Start a long-running command and collect its stdout lines. Restarts with backoff if it exits. */
export function exec<R = string>(cmd: string | string[], opts: LineOptions<R> & { cwd?: string; env?: Record<string, string>; restart?: boolean } = {}): Lines<R> {
  // simple commands replace the shell (`exec`), so killing/stopping hits the real process
  const argv = Array.isArray(cmd) ? cmd : ["sh", "-c", /[;&|<>`$()\n]/.test(cmd) ? cmd : `exec ${cmd}`];
  const detail = Array.isArray(cmd) ? cmd.join(" ") : cmd;
  const info = hub.task({ name: opts.name ?? detail.split(" ")[0]!, kind: "exec", detail });
  const buf = lineBuffer(opts, info);
  let proc: ReturnType<typeof Bun.spawn> | null = null;
  let stopped = false;
  let backoff = 1000;
  async function start() {
    if (stopped) return;
    info.runs++;
    info.lastRun = Date.now();
    info.status = "running";
    const startedAt = Date.now();
    try {
      proc = Bun.spawn(argv, { cwd: opts.cwd ?? hub.baseDir, env: { ...process.env, ...opts.env }, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
      const dec = new TextDecoder();
      const errChunks: string[] = [];
      const errReader = (async () => {
        for await (const c of proc!.stderr as ReadableStream<Uint8Array>) {
          errChunks.push(dec.decode(c));
          if (errChunks.length > 20) errChunks.shift();
        }
      })();
      for await (const c of proc.stdout as ReadableStream<Uint8Array>) buf.push(dec.decode(c, { stream: true }));
      const code = await proc.exited;
      await errReader.catch(() => {});
      if (stopped) return;
      const err = errChunks.join("").trim().split("\n").slice(-3).join(" | ");
      hub.fail(info, `exited with code ${code}${err ? ": " + err : ""}`);
    } catch (e) {
      hub.fail(info, e);
    }
    proc = null;
    if (stopped || opts.restart === false) {
      hub.changed();
      return;
    }
    if (Date.now() - startedAt > 60_000) backoff = 1000;
    info.status = "restarting";
    info.restarts++;
    hub.changed();
    setTimeout(start, backoff);
    backoff = Math.min(backoff * 2, 60_000);
  }
  void start();
  hub.stoppers.push(() => {
    stopped = true;
    info.status = "stopped";
    try {
      proc?.kill();
    } catch {}
  });
  return {
    get items() {
      return buf.items;
    },
    get lines() {
      return buf.lines;
    },
    get last() {
      return buf.items[buf.items.length - 1];
    },
    get error() {
      return info.lastError;
    },
    get updatedAt() {
      return info.lastOk;
    },
    get running() {
      return info.status === "running";
    },
    get restarts() {
      return info.restarts;
    },
  };
}

/** Follow a file like `tail -F`: starts with the last `keep` lines, then streams appended lines. */
export function tail<R = string>(path: string, opts: LineOptions<R> = {}): Lines<R> {
  const abs = resolve(hub.baseDir, path);
  const info = hub.task({ name: opts.name ?? `tail ${path}`, kind: "tail", detail: abs });
  const buf = lineBuffer(opts, info);
  const keep = opts.keep ?? 200;
  let pos = -1;
  let ino = -1;
  const tick = () => {
    try {
      if (!existsSync(abs)) {
        if (info.status !== "error") hub.fail(info, `no such file: ${abs}`), hub.changed();
        return;
      }
      const st = statSync(abs);
      if (st.ino !== ino || st.size < pos) {
        // new or truncated/rotated file: load the tail
        ino = st.ino;
        const start = Math.max(0, st.size - keep * 400);
        pos = start;
        if (start > 0) {
          const fd = openSync(abs, "r");
          const b = Buffer.alloc(st.size - start);
          readSync(fd, b, 0, b.length, start);
          closeSync(fd);
          const text = b.toString("utf8");
          buf.push(text.slice(text.indexOf("\n") + 1));
          pos = st.size;
          info.status = "ok";
          info.runs++;
          hub.changed();
          return;
        }
      }
      if (st.size > pos) {
        const fd = openSync(abs, "r");
        const b = Buffer.alloc(st.size - pos);
        readSync(fd, b, 0, b.length, pos);
        closeSync(fd);
        pos = st.size;
        buf.push(b.toString("utf8"));
        info.status = "ok";
        info.runs++;
        info.lastRun = Date.now();
      }
    } catch (e) {
      hub.fail(info, e);
    }
  };
  tick();
  const t = setInterval(tick, 500);
  hub.stoppers.push(() => {
    clearInterval(t);
    info.status = "stopped";
  });
  return {
    get items() {
      return buf.items;
    },
    get lines() {
      return buf.lines;
    },
    get last() {
      return buf.items[buf.items.length - 1];
    },
    get error() {
      return info.status === "error" ? info.lastError : undefined;
    },
    get updatedAt() {
      return info.lastOk;
    },
    running: true,
    get restarts() {
      return 0;
    },
  };
}

export interface State<T> {
  value: T;
  set(v: T): void;
  update(fn: (v: T) => T): void;
}

/**
 * Persistent page state. Survives restarts (stored in $AUI_HOME/state/<page>.json),
 * and can be set from outside with `aui data set <page> <key> <json>` or POST /api/pages/<page>/data.
 */
export function state<T>(key: string, initial: T): State<T> {
  const existing = hub.states.get(key);
  if (existing) return existing;
  const s: State<T> = {
    get value() {
      return key in hub.stateData ? hub.stateData[key] : initial;
    },
    set value(v: T) {
      s.set(v);
    },
    set(v: T) {
      hub.stateData[key] = v;
      hub.saveState();
      hub.changed();
    },
    update(fn) {
      s.set(fn(s.value));
    },
  };
  hub.states.set(key, s);
  return s;
}

/** Run a shell command and return stdout (trimmed). Throws on non-zero exit. */
export async function sh(cmd: string, opts: { cwd?: string; timeout?: string | number; env?: Record<string, string> } = {}): Promise<string> {
  const p = Bun.spawn(["sh", "-c", cmd], { cwd: opts.cwd ?? hub.baseDir, env: { ...process.env, ...opts.env }, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const timer = setTimeout(() => p.kill(), parseInterval(opts.timeout ?? "30s"));
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  clearTimeout(timer);
  if (code !== 0) throw new Error(`\`${cmd}\` exited ${code}: ${err.trim().split("\n").slice(-2).join(" | ")}`);
  return out.trim();
}

/** Read a JSON file (undefined if missing). */
export function readJSON<T = any>(path: string): T | undefined {
  const abs = resolve(hub.baseDir, path);
  if (!existsSync(abs)) return undefined;
  return JSON.parse(readFileSync(abs, "utf8"));
}

/**
 * Data pushed by another machine (e.g. a hub) to POST /api/ingest/<kind>.
 * value: { [id]: item } where each item has received_at (ISO). Re-reads when files change.
 */
export function ingest<T = any>(kind: string, opts: { name?: string } = {}): Source<Record<string, T & { received_at: string }>> {
  const dir = resolve(process.env.AUI_HOME || resolve(require("node:os").homedir(), ".aui"), "ingest", kind);
  const info = hub.task({ name: opts.name ?? `ingest ${kind}`, kind: "watch", detail: dir });
  let value: Record<string, any> = {};
  let sig = "";
  const read = async () => {
    info.lastRun = Date.now();
    try {
      const fs = require("node:fs");
      if (!fs.existsSync(dir)) {
        info.status = "idle"; // nothing pushed yet
        return;
      }
      const files = fs.readdirSync(dir).filter((f: string) => f.endsWith(".json"));
      const s2 = files.map((f: string) => f + fs.statSync(resolve(dir, f)).mtimeMs).join("|");
      if (s2 === sig) return;
      sig = s2;
      info.runs++;
      const next: Record<string, any> = {};
      for (const f of files) {
        try {
          next[f.slice(0, -5)] = JSON.parse(fs.readFileSync(resolve(dir, f), "utf8"));
        } catch {}
      }
      value = next;
      info.status = "ok";
      info.lastOk = Date.now();
      hub.changed();
    } catch (e) {
      hub.fail(info, e);
    }
  };
  hub.pending.add(read());
  hub.refreshers.push(read);
  const t = setInterval(read, 2000);
  hub.stoppers.push(() => clearInterval(t));
  return {
    get value() {
      return value as any;
    },
    get error() {
      return info.status === "error" ? info.lastError : undefined;
    },
    get updatedAt() {
      return info.lastOk;
    },
    loading: false,
    refresh: read,
  };
}
