/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Main process: hosts many pages (one worker process each), serves HTML/SSE/API, records the action log.
import { h, Fragment } from "./jsx";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, watch as fsWatch, renameSync, unlinkSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { timingSafeEqual, randomBytes } from "node:crypto";
import { createGzip, constants as zlib, type Gzip } from "node:zlib";
import clientCore from "./client.js" with { type: "text" };
import clientLayout from "./client-layout.js" with { type: "text" };
import clientCharts from "./client-charts.js" with { type: "text" };
import clientMap from "./client-map.js" with { type: "text" };
import clientDeck from "./client-deck.js" with { type: "text" };
import clientCalendar from "./client-calendar.js" with { type: "text" };
import clientFeedback from "./client-feedback.js" with { type: "text" };
import clientInputs from "./client-inputs.js" with { type: "text" };
import clientTable from "./client-table.js" with { type: "text" };
import clientBatch2 from "./batch2-client";
// one <script>: the core first (it defines window.__aui), then the feature modules, then the first render pass
const clientJs = [clientCore, clientLayout, clientCharts, clientMap, clientDeck, clientCalendar, clientFeedback, clientInputs, clientTable, clientBatch2, "window.__auiReady && window.__auiReady();"].join("\n");
/** identifies this build's browser code: a page open in a browser compares it on every full update and reloads itself
 *  (when idle) after the framework was updated — the old page's JS can't apply a new framework's markup */
const CLIENT_BUILD = Bun.hash(clientJs + (process.env.AUI_CLIENT_BUILD_SALT ?? "")).toString(36); // salt: tests simulate a framework update
import { paths, selfCmd, auiHome, VERSION, tailnetAddrs, type ServerInfo } from "./home";
import { esc, normalize, innerHtml, ROOT_CLASS, ROOT_CLASS_WIDE } from "./render";
import { Css } from "./css";
import { Card, Status, Time, Badge, Section, Headline, Timeline, Empty, Icon, Button, PageList, cx, type Tone } from "./components";
import type { ToMain, ToWorker } from "./worker";
import { handleUpload } from "./upload";

void Fragment;

export interface ActionRecord {
  seq: number;
  ts: number;
  page: string;
  kind: string;
  name: string;
  label: string;
  value?: any;
  /** visible label of the chosen option / button */
  valueLabel?: string;
  values?: Record<string, any>;
  ok: boolean;
  error?: string;
  ms: number;
  /** undo window: until this time (ms) the human can still take it back; `aui wait` hands it out only after it */
  settle?: number;
  /** this record is an undo (`onUndo`) of action #undoes */
  undoes?: number;
  /** client idempotency key: a resend with the same cid returns the first result and is not logged again */
  cid?: string;
  /** computed on read, never stored: an undo arrived inside the window, so this action never reached an Agent */
  undone?: boolean;
}

/** Extra time after the visible undo window during which a late undo request (slow network) still counts. */
export const UNDO_GRACE_MS = 1000;

const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|credential/i;

function redact(values: Record<string, any> | undefined, secret: string[] = []) {
  if (!values) return values;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(values)) out[k] = secret.includes(k) || SECRET_KEY.test(k) ? "[redacted]" : v;
  return out;
}

type Client = { ctrl: ReadableStreamDefaultController<Uint8Array>; closed: boolean; z?: Gzip; /** browser tab id (client.js A.tid) */ tid?: string };
const enc = new TextEncoder();

/** Write one SSE chunk to a viewer. Gzip viewers share one deflate stream per connection, flushed after every event,
 *  so a chart patch repeating the last one's markup costs tens of bytes instead of kilobytes. */
function push(c: Client, chunk: Uint8Array) {
  if (c.closed) return;
  if (c.z) {
    c.z.write(chunk);
    c.z.flush(zlib.Z_SYNC_FLUSH);
  } else c.ctrl.enqueue(chunk);
}

const gzipOk = (req: Request) => /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "");

/** Text response, gzipped when the browser accepts it (pages are 100–500 KB of HTML; gzip makes that ~10x smaller). */
function textResponse(req: Request, body: string, headers: Record<string, string>): Response {
  if (body.length < 1024 || !gzipOk(req)) return new Response(body, { headers });
  return new Response(Bun.gzipSync(enc.encode(body), { level: 5 }), { headers: { ...headers, "content-encoding": "gzip", vary: "accept-encoding" } });
}
const jsonResponse = (req: Request, data: any) => textResponse(req, JSON.stringify(data), { "content-type": "application/json" });

export class PageHost {
  proc: ReturnType<typeof Bun.spawn> | null = null;
  status: "starting" | "running" | "crashed" | "stopped" | "backoff" = "starting";
  restarts = 0;
  pid?: number;
  startedAt = 0;
  v = 0;
  html = "";
  css = "";
  title: string;
  icon?: string;
  description?: string;
  wide = false;
  lang = "en";
  assets?: string;
  error: string | null = null;
  tasks: any[] = [];
  updatedAt = 0;
  renderedAt = 0;
  settled = false;
  clients = new Set<Client>();
  pending = new Map<number, (m: any) => void>();
  logTail: string[] = [];
  private nextId = 1;
  private backoff = 1000;
  private wantStop = false;
  private restartTimer: Timer | null = null;
  onSettled: (() => void)[] = [];

  constructor(public name: string, public file: string, private srv: Server) {
    this.title = name;
  }

  start() {
    this.wantStop = false;
    if (this.restartTimer) clearTimeout(this.restartTimer), (this.restartTimer = null);
    if (this.proc) return;
    this.status = "starting";
    this.settled = false;
    this.startedAt = Date.now();
    const logFile = paths.log(this.name);
    mkdirSync(dirname(logFile), { recursive: true });
    const env: Record<string, string> = { ...(process.env as any), AUI_PAGE: this.name };
    delete env.BUN_BE_BUN;
    if (this.srv.opts.stateDir) env.AUI_STATE_FILE = join(this.srv.opts.stateDir, `${this.name}.json`);
    const proc = Bun.spawn([...selfCmd(), "__worker", this.file, this.name], {
      cwd: dirname(this.file),
      env,
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore",
      detached: true, // own process group so we can kill commands it started
      ipc: (m: ToMain) => this.onMessage(m),
      serialization: "json",
    });
    this.proc = proc;
    this.pid = proc.pid;
    const pump = async (s: ReadableStream<Uint8Array>) => {
      const dec = new TextDecoder();
      let part = "";
      for await (const c of s) {
        part += dec.decode(c, { stream: true });
        const lines = part.split("\n");
        part = lines.pop()!;
        for (const l of lines) this.log(l);
      }
    };
    void pump(proc.stdout as any);
    void pump(proc.stderr as any);
    proc.exited.then((code) => this.onExit(proc, code));
  }

  log(line: string) {
    const stamped = `${new Date().toISOString()} ${line}`;
    this.logTail.push(stamped);
    if (this.logTail.length > 200) this.logTail.shift();
    if (this.srv.opts.verbose) console.log(`[${this.name}] ${line}`);
    try {
      const f = paths.log(this.name);
      if (existsSync(f) && statSync(f).size > 5_000_000) renameSync(f, f + ".1");
      appendFileSync(f, stamped + "\n");
    } catch {}
  }

  private onExit(proc: any, code: number) {
    if (this.proc !== proc) return;
    this.proc = null;
    this.pid = undefined;
    for (const [, r] of this.pending) r({ t: "actres", ok: false, error: "page process exited" });
    this.pending.clear();
    if (this.wantStop) {
      this.status = "stopped";
      this.log(`[aui] stopped`);
      this.broadcastStatus();
      return;
    }
    this.status = "backoff";
    this.restarts++;
    if (Date.now() - this.startedAt > 60_000) this.backoff = 1000;
    this.log(`[aui] page process exited with code ${code}; restarting in ${this.backoff}ms`);
    this.error = this.error ?? `page process exited (code ${code})`;
    this.broadcastStatus();
    this.restartTimer = setTimeout(() => this.start(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, 30_000);
  }

  stop() {
    this.wantStop = true;
    if (this.restartTimer) clearTimeout(this.restartTimer), (this.restartTimer = null);
    const p = this.proc;
    if (!p) {
      this.status = "stopped";
      return;
    }
    try {
      process.kill(-p.pid, "SIGTERM");
    } catch {
      p.kill("SIGTERM");
    }
    setTimeout(() => {
      try {
        process.kill(-p.pid, "SIGKILL");
      } catch {}
    }, 3000);
  }

  restart() {
    if (!this.proc) return this.start();
    const p = this.proc;
    this.wantStop = true;
    p.exited.then(() => this.start());
    this.stop();
  }

  private onMessage(m: ToMain) {
    switch (m.t) {
      case "render": {
        // a page that fails to render (new code with a bug) keeps showing its last good version: browsers get the
        // error as status (a toast), not an error panel in place of the content
        if (m.error && this.html && !this.html.includes('data-aui-render-error')) {
          this.error = m.error;
          this.tasks = m.tasks;
          this.broadcastStatus();
          break;
        }
        const base = this.v;
        this.v = m.v;
        this.html = m.html;
        if (m.css != null) this.css = m.css;
        this.title = m.title;
        this.icon = (m as any).icon;
        this.description = (m as any).description;
        this.wide = !!(m as any).wide;
        this.lang = (m as any).lang ?? "en";
        this.assets = (m as any).assets;
        this.error = m.error;
        this.tasks = m.tasks;
        this.updatedAt = m.updatedAt;
        this.renderedAt = Date.now();
        if (this.status !== "running") {
          this.status = "running";
          this.backoff = this.backoff; // keep
        }
        // first render of a fresh process: everyone gets a full document
        if (m.ops && base === m.v - 1) this.broadcast("patch", { v: m.v, base, ops: m.ops, css: m.css });
        else this.broadcast("full", { v: m.v, e: this.startedAt, b: CLIENT_BUILD, html: m.html, css: this.css });
        if (m.html.includes("/_tiles/")) this.srv.warmTiles(m.html);
        this.broadcastStatus();
        break;
      }
      case "tasks":
        this.tasks = m.tasks;
        this.updatedAt = m.updatedAt;
        this.broadcastStatus();
        break;
      case "settled":
        this.settled = true;
        for (const f of this.onSettled.splice(0)) f();
        break;
      case "fatal":
        this.error = m.error;
        this.broadcastStatus();
        break;
      case "toast": {
        // toast("…") from the page: one browser tab (the one whose tap ran the callback) or every viewer
        const chunk = enc.encode(`event: toast\ndata: ${JSON.stringify(m.toast)}\n\n`);
        for (const c of this.clients) {
          if (m.tid && c.tid !== m.tid) continue;
          try {
            push(c, chunk);
          } catch {
            this.clients.delete(c);
          }
        }
        break;
      }
      case "actres":
      case "data": {
        const r = this.pending.get(m.id);
        if (r) this.pending.delete(m.id), r(m);
        break;
      }
    }
  }

  request(msg: Omit<ToWorker, "id"> & Record<string, any>, timeout = 130_000): Promise<any> {
    if (!this.proc) return Promise.resolve({ ok: false, error: `page is ${this.status}` });
    const id = this.nextId++;
    return new Promise((res) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        res({ ok: false, error: "timed out waiting for the page process" });
      }, timeout);
      this.pending.set(id, (m) => (clearTimeout(t), res(m)));
      this.proc!.send({ ...msg, id });
    });
  }

  broadcast(event: string, data: any) {
    const chunk = enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    for (const c of this.clients) {
      try {
        push(c, chunk);
      } catch {
        this.clients.delete(c);
      }
    }
  }
  broadcastStatus() {
    this.broadcast("status", { status: this.status, error: this.error, updatedAt: this.updatedAt });
  }

  info() {
    return {
      name: this.name,
      title: this.title,
      icon: this.icon ?? null,
      description: this.description ?? null,
      file: this.file,
      status: this.status,
      pid: this.pid ?? null,
      restarts: this.restarts,
      startedAt: this.startedAt || null,
      updatedAt: this.updatedAt || null,
      renderedAt: this.renderedAt || null,
      version: this.v,
      viewers: this.clients.size,
      error: this.error,
      tasks: this.tasks,
    };
  }
}

export interface ServeOptions {
  targets: string[]; // files or directories
  port: number;
  hosts: string[];
  token?: string;
  watch: boolean;
  verbose: boolean;
  stateDir?: string; // override page state location (used by `check`)
  writeInfo: boolean;
  dev?: boolean;
}

export function discoverPages(targets: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of targets) {
    const abs = resolve(t);
    if (!existsSync(abs)) throw new Error(`not found: ${t}`);
    if (statSync(abs).isDirectory()) {
      for (const f of readdirSync(abs).sort()) {
        if (!/\.(tsx|jsx)$/.test(f) || f.startsWith("_") || f.startsWith(".")) continue;
        out.set(f.replace(/\.[tj]sx$/, ""), join(abs, f));
      }
    } else out.set(basename(abs).replace(/\.[tj]sx?$/, ""), abs);
  }
  return out;
}

export class Server {
  pages = new Map<string, PageHost>();
  servers: ReturnType<typeof Bun.serve>[] = [];
  urls: string[] = [];
  seq = 0;
  waiters = new Set<{ match: (r: ActionRecord) => boolean; res: (r: ActionRecord) => void }>();
  /** cid → result of the first request with that key (replays return it; see act()) */
  cids = new Map<string, Promise<{ ok: boolean; error?: string; seq?: number; late?: boolean }>>();
  indexCss = new Css();
  recent: ActionRecord[] = [];
  startedAt = Date.now();

  constructor(public opts: ServeOptions) {}

  async start() {
    await this.indexCss.init();
    this.indexCss.update(ROOT_CLASS.split(" "));
    // load action seq
    if (existsSync(paths.actions)) {
      const lines = readFileSync(paths.actions, "utf8").trim().split("\n").filter(Boolean);
      for (const l of lines.slice(-50)) {
        try {
          this.recent.push(JSON.parse(l));
        } catch {}
      }
      const last = this.recent[this.recent.length - 1];
      this.seq = last ? last.seq : 0;
    }
    this.sync();
    if (this.opts.watch) this.watchTargets();

    const fetch = (req: Request, server: any) => this.handle(req, server);
    for (const host of this.opts.hosts) {
      try {
        const s = Bun.serve({ hostname: host, port: this.opts.port, fetch, idleTimeout: 0 });
        this.servers.push(s);
        const hn = host.includes(":") ? `[${host}]` : host;
        this.urls.push(`http://${hn}:${s.port}`);
        if (this.opts.port === 0) this.opts.port = s.port!;
      } catch (e) {
        console.error(`[aui] could not listen on ${host}:${this.opts.port}: ${(e as Error).message}`);
      }
    }
    if (!this.servers.length) throw new Error("could not listen on any address");
    if (this.opts.writeInfo) this.writeInfo();
    const ping = enc.encode(`: ping\n\n`);
    setInterval(() => {
      for (const p of this.pages.values())
        for (const c of p.clients) {
          try {
            push(c, ping);
          } catch {
            p.clients.delete(c);
          }
        }
    }, 20_000);
  }

  writeInfo() {
    const info: ServerInfo = { pid: process.pid, port: this.opts.port, hosts: this.opts.hosts, urls: this.urls, startedAt: this.startedAt, pages: [...this.pages.keys()], dirs: this.opts.targets.map((t) => resolve(t)), token: !!this.opts.token };
    writeFileSync(paths.server, JSON.stringify(info, null, 2));
  }

  /** (Re)discover pages from targets; start new ones, drop removed ones. */
  sync() {
    let found: Map<string, string>;
    try {
      found = discoverPages(this.opts.targets);
    } catch (e) {
      console.error(`[aui] ${(e as Error).message}`);
      return;
    }
    for (const [name, file] of found) {
      if (!this.pages.has(name)) {
        const p = new PageHost(name, file, this);
        this.pages.set(name, p);
        p.start();
        if (this.opts.verbose) console.log(`[aui] page ${name} ← ${file}`);
      }
    }
    for (const [name, p] of this.pages) {
      if (!found.has(name)) {
        p.stop();
        this.pages.delete(name);
      }
    }
    if (this.opts.writeInfo && this.servers.length) this.writeInfo();
  }

  watchTargets() {
    const timers = new Map<string, Timer>();
    const debounce = (key: string, fn: () => void) => {
      clearTimeout(timers.get(key));
      timers.set(key, setTimeout(fn, 250));
    };
    const dirs = new Set<string>();
    for (const t of this.opts.targets) {
      const abs = resolve(t);
      dirs.add(statSync(abs).isDirectory() ? abs : dirname(abs));
    }
    for (const dir of dirs) {
      try {
        fsWatch(dir, { recursive: false }, (_ev, f) => {
          if (!f || !/\.(tsx?|jsx?|json|css|md)$/.test(f) || f.endsWith(".tmp")) return;
          const name = f.replace(/\.[tj]sx?$/, "");
          const page = this.pages.get(name);
          debounce(f, () => {
            this.sync();
            if (page && page.file === join(dir, f)) {
              if (existsSync(page.file) && page.status !== "stopped") {
                console.log(`[aui] ${f} changed → reloading ${name}`);
                page.restart();
              }
            } else if (/\.(ts|tsx|js|jsx)$/.test(f) && !this.pages.has(name)) {
              // shared helper changed: reload every page in that dir
              for (const p of this.pages.values()) if (dirname(p.file) === dir && p.status !== "stopped") p.restart();
            }
          });
        });
      } catch (e) {
        console.error(`[aui] cannot watch ${dir}: ${(e as Error).message}`);
      }
    }
  }

  async stopAll() {
    const ps = [...this.pages.values()];
    for (const p of ps) p.stop();
    await Promise.race([Promise.all(ps.map((p) => p.proc?.exited)), Bun.sleep(3500)]);
    for (const s of this.servers) s.stop(true);
    if (this.opts.writeInfo) {
      try {
        const cur = JSON.parse(readFileSync(paths.server, "utf8"));
        if (cur.pid === process.pid) unlinkSync(paths.server);
      } catch {}
    }
  }

  // ---------- actions ----------
  record(r: Omit<ActionRecord, "seq"> & { seq: number }) {
    appendFileSync(paths.actions, JSON.stringify(r) + "\n");
    this.recent.push(r);
    if (this.recent.length > 50) this.recent.shift();
    for (const w of this.waiters) if (w.match(r)) this.waiters.delete(w), w.res(r);
  }

  // ---------- http ----------
  authorized(req: Request, url: URL): "ok" | "deny" | Response {
    const tok = this.opts.token;
    if (!tok) return "ok";
    const eq = (a?: string | null) => {
      if (!a) return false;
      const x = Buffer.from(a), y = Buffer.from(tok);
      return x.length === y.length && timingSafeEqual(x, y);
    };
    const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    const cookie = /(?:^|;\s*)aui_token=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
    if (eq(bearer) || eq(cookie ? decodeURIComponent(cookie) : null)) return "ok";
    const q = url.searchParams.get("token");
    if (eq(q)) {
      url.searchParams.delete("token");
      return new Response(null, { status: 302, headers: { location: url.pathname + url.search, "set-cookie": `aui_token=${encodeURIComponent(tok)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` } });
    }
    return "deny";
  }

  async handle(req: Request, _server: any): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    if (p === "/healthz") return new Response("ok");
    const auth = this.authorized(req, url);
    if (auth instanceof Response) return auth;
    if (auth === "deny") {
      if (req.method === "GET" && !p.startsWith("/api/") && !p.endsWith("/events")) return this.loginPage(url);
      return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
    try {
      if (p === "/" || p === "/index.html") return this.indexPage(req);
      if (p === "/_index/html") return jsonResponse(req, this.indexHtml());
      const am = /^\/p\/([\w.-]+)\/assets\/(.+)$/.exec(p);
      if (am) {
        const page = this.pages.get(am[1]!);
        if (!page?.assets) return new Response("no assets", { status: 404 });
        const f = resolve(page.assets, decodeURIComponent(am[2]!));
        if (!f.startsWith(page.assets + "/") || !existsSync(f) || !statSync(f).isFile()) return new Response("not found", { status: 404 });
        return new Response(Bun.file(f), { headers: { "cache-control": "no-cache" } });
      }
      const um = /^\/p\/([\w.-]+)\/upload$/.exec(p);
      if (um && req.method === "POST") {
        const page = this.pages.get(um[1]!);
        if (!page) return new Response("no such page", { status: 404 });
        return handleUpload(page, req, (body) => this.act(page, body));
      }
      let m = /^\/p\/([\w.-]+)(\/(events|html|act))?\/?$/.exec(p);
      if (m) {
        const page = this.pages.get(m[1]!);
        if (!page) return new Response("no such page", { status: 404 });
        if (!m[3]) return this.shell(page, req);
        if (m[3] === "events") return this.sse(page, req);
        if (m[3] === "html") return jsonResponse(req, { v: page.v, e: page.startedAt, html: page.html, css: page.css });
        if (m[3] === "act" && req.method === "POST") return this.act(page, await req.json());
      }
      if (p === "/api/pages") return Response.json({ ok: true, version: VERSION, urls: this.urls, pages: [...this.pages.values()].map((x) => x.info()) });
      m = /^\/api\/pages\/([\w.-]+)(?:\/(\w+))?$/.exec(p);
      if (m) {
        const page = this.pages.get(m[1]!);
        if (!page) return Response.json({ ok: false, error: `no such page: ${m[1]}` }, { status: 404 });
        const op = m[2];
        if (!op && req.method === "GET") return Response.json({ ok: true, page: page.info(), log: page.logTail.slice(-50) });
        if (req.method === "POST" && op === "stop") return page.stop(), Response.json({ ok: true });
        if (req.method === "POST" && op === "start") return page.start(), Response.json({ ok: true });
        if (req.method === "POST" && op === "restart") return page.restart(), Response.json({ ok: true });
        if (req.method === "POST" && op === "refresh") return Response.json(await page.request({ t: "refresh" }));
        if (op === "log") return Response.json({ ok: true, log: page.logTail });
        if (op === "data" && req.method === "GET") {
          const r = await page.request({ t: "get" }, 10_000);
          return Response.json({ ok: !!r.data, ...(r.data ?? { error: r.error }) });
        }
        if (op === "data" && req.method === "DELETE") {
          const key = url.searchParams.get("key");
          if (!key) return Response.json({ ok: false, error: "missing ?key=" }, { status: 400 });
          const r = await page.request({ t: "del", key }, 10_000);
          return Response.json(r.data ?? { ok: false, error: r.error });
        }
        if (op === "data" && req.method === "POST") {
          const body = await req.json();
          if (typeof body.key !== "string") return Response.json({ ok: false, error: "body must be {key, value}" }, { status: 400 });
          const r = await page.request({ t: "set", key: body.key, value: body.value, merge: !!body.merge }, 10_000);
          return Response.json(r.data ?? { ok: false, error: r.error });
        }
        if (op === "html") return Response.json({ ok: true, v: page.v, html: page.html });
      }
      const tm = /^\/_tiles\/(\d{1,2})\/(\d+)\/(\d+)\.png$/.exec(p);
      if (tm) return this.tile(+tm[1]!, +tm[2]!, +tm[3]!);
      const im = /^\/api\/ingest\/([\w.-]+)$/.exec(p);
      if (im && req.method === "POST") return this.ingest(im[1]!, await req.json());
      if (im && req.method === "GET") return Response.json({ ok: true, items: readIngest(im[1]!) });
      if (p === "/api/actions") return Response.json({ ok: true, actions: readActions(filterFromQuery(url)) });
      if (p === "/api/actions/wait") return this.waitApi(url);
      if (p === "/api/shutdown" && req.method === "POST") {
        setTimeout(async () => {
          await this.stopAll();
          process.exit(0);
        }, 50);
        return Response.json({ ok: true });
      }
      return new Response("not found", { status: 404 });
    } catch (e) {
      return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
    }
  }

  /** POST /p/<page>/act. With `cid` (client idempotency key) a resend of the same tap returns the first result and
   *  is not run or logged again (offline queue, flaky networks). With `undoes: <seq>` it is the undo of that action. */
  async act(page: PageHost, body: any): Promise<Response> {
    const cid = typeof body?.cid === "string" && body.cid ? body.cid.slice(0, 80) : undefined;
    if (!cid) return Response.json(await this.actOnce(page, body));
    const k = `${page.name}\u0000${cid}`;
    const prev = this.cids.get(k) ?? cidFromLog(page.name, cid, this.recent);
    if (prev) return Response.json({ ...(await prev), replay: true });
    const p = this.actOnce(page, body, cid);
    this.cids.set(k, p);
    if (this.cids.size > 2000) this.cids.delete(this.cids.keys().next().value!);
    return Response.json(await p);
  }

  private async actOnce(page: PageHost, body: any, cid?: string): Promise<{ ok: boolean; error?: string; seq?: number; late?: boolean; toasts?: any[] }> {
    const seq = ++this.seq;
    const t0 = Date.now();
    const undoes = body.undoes != null && Number.isFinite(Number(body.undoes)) ? Number(body.undoes) : undefined;
    const r = await page.request({ t: "act", seq, v: Number(body.v), h: String(body.h), value: body.value, values: body.values, undoes, expect: typeof body.expect === "string" ? body.expect : undefined, tid: typeof body.tid === "string" ? body.tid.slice(0, 40) : undefined });
    const secret: string[] = Array.isArray(body.secret) ? body.secret : [];
    const rec: ActionRecord = {
      seq,
      ts: t0,
      page: page.name,
      kind: r.meta?.kind ?? "unknown",
      name: r.meta?.name ?? String(body.h),
      label: r.meta?.label ?? "",
      ...(body.value !== undefined ? { value: body.value } : {}),
      ...(typeof body.valueLabel === "string" && body.valueLabel ? { valueLabel: body.valueLabel.slice(0, 200) } : {}),
      ...(body.values ? { values: redact(body.values, secret) } : {}),
      ok: !!r.ok,
      ...(r.error ? { error: r.error } : {}),
      ms: Date.now() - t0,
      ...(r.ok && r.meta?.undoMs ? { settle: t0 + r.meta.undoMs + UNDO_GRACE_MS } : {}),
      ...(undoes != null ? { undoes } : {}),
      ...(cid ? { cid } : {}),
    };
    if (rec.values && rec.value !== undefined && typeof rec.value === "string" && secret.includes(rec.name)) rec.value = "[redacted]";
    // an undo that arrives after the window closed is still logged (and run), but the Agent may already have the action
    let late: boolean | undefined;
    if (undoes != null) {
      const target = this.recent.find((x) => x.seq === undoes) ?? readActions({ since: undoes - 1, limit: 1, oldestFirst: true })[0];
      late = !target || target.seq !== undoes || !target.settle || t0 > target.settle;
    }
    if (r.meta) this.record(rec); // stale controls ran nothing: not logged
    return { ok: !!r.ok, error: r.error, seq: r.meta ? seq : undefined, ...(late != null ? { late } : {}), ...(Array.isArray(r.toasts) && r.toasts.length ? { toasts: r.toasts } : {}) };
  }

  /** OpenStreetMap tiles, cached on disk (tile usage policy: identify the client, cache, keep volume low). */
  async tile(z: number, x: number, y: number): Promise<Response> {
    if (z > 19 || x >= 2 ** z || y >= 2 ** z) return new Response("bad tile", { status: 400 });
    const f = paths.tile(z, x, y);
    const headers = { "content-type": "image/png", "cache-control": "public, max-age=604800" };
    if (existsSync(f)) return new Response(Bun.file(f), { headers });
    const r = await this.fetchTile(z, x, y);
    return r instanceof Uint8Array ? new Response(r, { headers }) : new Response(r, { status: 502 });
  }

  private tileJobs = new Map<string, Promise<Uint8Array<ArrayBuffer> | string>>();
  private upstream = 0;
  private upstreamWait: (() => void)[] = [];
  /** Fetch one tile from upstream into the disk cache (deduplicated; 15 s timeout). Returns the bytes or an error text. */
  fetchTile(z: number, x: number, y: number): Promise<Uint8Array<ArrayBuffer> | string> {
    const k = `${z}/${x}/${y}`;
    let job = this.tileJobs.get(k);
    if (job) return job;
    const tmpl = process.env.AUI_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    job = (async () => {
      // at most 6 upstream fetches at a time (a pinch over a new area asks for dozens at once)
      while (this.upstream >= 6) await new Promise<void>((r) => this.upstreamWait.push(r));
      this.upstream++;
      try {
        const r = await fetch(tmpl.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), { headers: { "user-agent": `aui/${VERSION} (self-hosted dashboard; tile cache)` }, signal: AbortSignal.timeout(15_000) });
        if (!r.ok) return `tile upstream ${r.status}`;
        const buf = new Uint8Array(await r.arrayBuffer());
        const f = paths.tile(z, x, y);
        mkdirSync(dirname(f), { recursive: true });
        writeFileSync(f + ".tmp", buf);
        renameSync(f + ".tmp", f);
        return buf;
      } catch (e) {
        return `tile fetch failed: ${(e as Error).message}`;
      } finally {
        this.tileJobs.delete(k);
        this.upstream--;
        this.upstreamWait.shift()?.();
      }
    })();
    this.tileJobs.set(k, job);
    return job;
  }

  private tileQueue: [number, number, number][] = [];
  private tileWorkers = 0;
  /** Tiles a page just rendered are fetched into the cache in the background (4 at a time), so a person opening
   *  the page reads them from local disk instead of waiting on the tile server (slow or blocked from some networks). */
  warmTiles(html: string) {
    const want = (z: number, x: number, y: number) => {
      if (z > 19 || x >= 2 ** z || y >= 2 ** z || existsSync(paths.tile(z, x, y))) return;
      if (this.tileQueue.length < 2000 && !this.tileQueue.some((t) => t[0] === z && t[1] === x && t[2] === y)) this.tileQueue.push([z, x, y]);
    };
    for (const m of html.matchAll(/\/_tiles\/(\d{1,2})\/(\d+)\/(\d+)\.png/g)) want(+m[1]!, +m[2]!, +m[3]!);
    // MapView's first-view hint (data-warm): "/_tiles/z/x0-x1/y0-y1", at most 160 tiles per range
    for (const m of html.matchAll(/\/_tiles\/(\d{1,2})\/(\d+)-(\d+)\/(\d+)-(\d+)/g)) {
      const [z, x0, x1, y0, y1] = [+m[1]!, +m[2]!, +m[3]!, +m[4]!, +m[5]!];
      if (x1 < x0 || y1 < y0 || (x1 - x0 + 1) * (y1 - y0 + 1) > 160) continue;
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) want(z, x, y);
    }
    while (this.tileWorkers < 4 && this.tileQueue.length) {
      this.tileWorkers++;
      (async () => {
        for (let t = this.tileQueue.shift(); t; t = this.tileQueue.shift()) if (!existsSync(paths.tile(t[0], t[1], t[2]))) await this.fetchTile(t[0], t[1], t[2]);
        this.tileWorkers--;
      })();
    }
  }

  /**
   * Hub push: POST /api/ingest/<kind>  body = { source?, items: [{ id, ... }] } or a single { id, ... }.
   * Each item is stored as $AUI_HOME/ingest/<kind>/<id>.json with received_at; pages read them with ingest("<kind>").
   */
  ingest(kind: string, body: any): Response {
    const items: any[] = Array.isArray(body?.items) ? body.items : body && typeof body === "object" ? [body] : [];
    if (!items.length) return Response.json({ ok: false, error: "expected { items: [{ id, ... }] }" }, { status: 400 });
    const dir = paths.ingest(kind);
    mkdirSync(dir, { recursive: true });
    let n = 0;
    for (const it of items) {
      const id = String(it?.id ?? "");
      if (!/^[\w.-]{1,80}$/.test(id)) return Response.json({ ok: false, error: `item without a valid id (letters, digits, . _ -): ${JSON.stringify(it?.id)}` }, { status: 400 });
      const rec = { ...it, source: it.source ?? body.source ?? null, received_at: new Date().toISOString() };
      writeFileSync(join(dir, `${id}.json.tmp`), JSON.stringify(rec));
      renameSync(join(dir, `${id}.json.tmp`), join(dir, `${id}.json`));
      n++;
    }
    return Response.json({ ok: true, kind, stored: n });
  }

  /** GET /api/actions/wait: like `aui wait`. Actions with an undo window are handed out once the window has passed
   *  and nobody undid them (`now=1` returns at once, for debugging). */
  waitApi(url: URL): Promise<Response> {
    const f = filterFromQuery(url);
    const after = f.since ?? this.seq;
    const now = /^(1|true|yes)$/.test(url.searchParams.get("now") ?? "");
    const timeout = Math.min(Number(url.searchParams.get("timeout") ?? 300), 3600) * 1000;
    return new Promise((res) => {
      let done = false;
      let settleTimer: Timer | undefined;
      const finish = (body: any) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        clearTimeout(settleTimer);
        this.waiters.delete(w);
        res(Response.json(body));
      };
      const check = () => {
        if (done) return;
        const n = nextAction({ ...f, since: after }, { now });
        if (n.action) return finish({ ok: true, action: n.action });
        clearTimeout(settleTimer);
        if (n.pendingUntil) settleTimer = setTimeout(check, Math.max(10, n.pendingUntil - Date.now() + 5));
      };
      // every new record re-checks (it may be the match, or the undo that cancels a pending one)
      const w = { match: () => (check(), false), res: () => {} };
      const t = setTimeout(() => finish({ ok: false, timeout: true }), timeout);
      this.waiters.add(w);
      check();
    });
  }

  sse(page: PageHost, req: Request): Response {
    let client: Client;
    const q = new URL(req.url).searchParams;
    // The page HTML the browser just loaded (or last patched to) is still current: don't send the whole page again.
    const current = page.html && Number(q.get("v")) === page.v && Number(q.get("e")) === page.startedAt;
    const gz = gzipOk(req);
    const close = () => {
      if (!client || client.closed) return;
      client.closed = true;
      page.clients.delete(client);
      client.z?.destroy();
    };
    const stream = new ReadableStream<Uint8Array>({
      start: (ctrl) => {
        client = { ctrl, closed: false, tid: q.get("tid")?.slice(0, 40) || undefined };
        if (gz) {
          client.z = createGzip({ level: 6 });
          client.z.on("data", (b: Buffer) => {
            try {
              ctrl.enqueue(new Uint8Array(b));
            } catch {
              close();
            }
          });
          client.z.on("error", close);
        }
        page.clients.add(client);
        push(client, enc.encode(current ? `retry: 2000\n\n` : `retry: 2000\nevent: full\ndata: ${JSON.stringify({ v: page.v, e: page.startedAt, b: CLIENT_BUILD, html: page.html, css: page.css })}\n\n`));
        push(client, enc.encode(`event: status\ndata: ${JSON.stringify({ status: page.status, error: page.error, updatedAt: page.updatedAt })}\n\n`));
      },
      cancel: close,
    });
    req.signal.addEventListener("abort", close);
    const headers: Record<string, string> = { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" };
    if (gz) Object.assign(headers, { "content-encoding": "gzip", vary: "accept-encoding" });
    return new Response(stream, { headers });
  }

  doc(opts: { title: string; css: string; body: string; base: string; name: string; error?: string | null; updatedAt?: number; back?: boolean; lang?: string }) {
    const frag = (t: any) => innerHtml(normalize(t).root);
    const zh = opts.lang === "zh";
    const L = (en: string, z: string) => (zh ? z : en);
    const back = opts.back ? `<a class="back" href="/" aria-label="All pages">${frag(<Icon name="chevron-left" size={20} />)}${L("Pages", "页面")}</a>` : `<span class="back" style="color:var(--aui-fg2)">${frag(<Icon name="layout-dashboard" size={18} />)}</span>`;
    const live = `<span class="live" title="Live updates"><i></i><span id="aui-updated" class="on-only" ${opts.updatedAt ? `data-aui-ago="${opts.updatedAt}"` : ""}></span><span class="off-only" style="gap:4px;align-items:center">${frag(<Icon name="loader-circle" size={13} class="spin" />)}${L("Reconnecting", "重连中")}</span></span>`;
    const msg = (opts.error ?? "").split("\n");
    const err = `<div id="aui-error" class="aui-err" ${opts.error ? "" : "hidden"}><div class="flex items-start gap-2.5 rounded-ctl bg-bad-soft px-3.5 py-3 text-bad-ink">${frag(<Icon name="circle-x" size={18} class="mt-px" />)}<div class="min-w-0 flex-1"><div class="text-body font-strong">${L("Page failed", "页面出错")}</div><div class="mt-0.5 text-meta" data-err-msg="">${esc(msg[0] ?? "")}</div><details class="mt-2"><summary class="text-meta font-med">${L("Details", "详情")}</summary><pre class="mt-2 overflow-x-auto rounded-lg bg-card/60 p-2.5 font-mono text-[11.5px] leading-5 text-fg2" data-err-detail="">${esc(msg.slice(1).join("\n") || opts.error || "")}</pre></details></div><button type="button" data-err-retry="" class="inline-flex h-8 items-center gap-1.5 rounded-ctl bg-card/70 px-3 text-meta font-med">${frag(<Icon name="refresh-cw" size={14} />)}${L("Retry", "重试")}</button></div></div>`;
    return `<!doctype html><html lang="${zh ? "zh-CN" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta name="theme-color" content="#f2f2f0" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0e0e0f" media="(prefers-color-scheme: dark)"><title>${esc(opts.title)}</title><style id="aui-css">${opts.css}</style></head><body data-aui-base="${esc(opts.base)}" data-aui-build="${CLIENT_BUILD}"><div class="aui-bar">${back}<span class="title">${esc(opts.title)}</span>${live}</div>${err}${opts.body}<script>${clientJs}</script></body></html>`;
  }

  shell(page: PageHost, req: Request): Response {
    const body = `<main id="aui-root" data-v="${page.v}" data-e="${page.startedAt}" class="${page.wide ? ROOT_CLASS_WIDE : ROOT_CLASS}">${page.html || '<div class="p-8 text-center text-meta text-fg3">Starting…</div>'}</main>`;
    const css = page.css || this.indexCss.css;
    return textResponse(req, this.doc({ title: page.title, css, body, base: `/p/${page.name}`, name: page.name, error: page.error, updatedAt: page.updatedAt, back: true, lang: page.lang }), { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  }

  indexHtml() {
    const pages = [...this.pages.values()];
    const bad = pages.filter((p) => p.status !== "running" && p.status !== "stopped").length;
    const taskErr = pages.reduce((n, p) => n + p.tasks.filter((t: any) => t.status === "error").length, 0);
    const tree = (
      <>
        <Headline title={bad ? `${bad} page${bad > 1 ? "s" : ""} not running` : taskErr ? `${taskErr} background task${taskErr > 1 ? "s" : ""} failing` : `All ${pages.length} pages live`} tone={bad ? "bad" : taskErr ? "warn" : "good"}>
          Pages refresh themselves on this server.
        </Headline>
        <Section title="Pages">
          {pages.length === 0 ? (
            <Card>
              <Empty title="No pages yet" icon="file-plus">
                Create one with aui new my-page
              </Empty>
            </Card>
          ) : (
            <PageList pages={pages.map((p) => ({ title: p.title, name: p.name, status: p.status, updated: p.updatedAt || null, errors: p.tasks.filter((t: any) => t.status === "error").length, icon: p.icon, description: p.description }))} />
          )}
        </Section>
        <Section title="Recent actions">
          <Card>
            <Timeline
              empty="No actions yet"
              items={this.recent
                .slice(-8)
                .reverse()
                .map((r) => ({ time: r.ts, title: `${r.page} · ${r.name}`, body: r.value !== undefined ? `→ ${typeof r.value === "string" ? r.value : JSON.stringify(r.value)}` : r.values ? JSON.stringify(r.values).slice(0, 120) : r.label, tone: r.ok ? ("good" as Tone) : ("bad" as Tone) }))}
            />
          </Card>
        </Section>
      </>
    );
    const out = normalize(tree);
    this.indexCss.update(out.classes);
    return { v: 0, html: innerHtml(out.root), css: this.indexCss.css };
  }

  indexPage(req: Request): Response {
    const { html, css } = this.indexHtml();
    const body = `<main id="aui-root" data-v="0" data-aui-poll="5" class="${ROOT_CLASS}">${html}</main>`;
    return textResponse(req, this.doc({ title: "aui", css, body, base: "/_index", name: "_index" }), { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  }

  loginPage(url: URL): Response {
    const body = `<main id="aui-root" data-aui-poll="" style="max-width:22rem;margin:3rem auto;padding:0 1rem;font-family:system-ui"><h1 style="font-size:1.25rem;font-weight:600;margin-bottom:.75rem">Access token</h1><form method="get" action="${esc(url.pathname)}"><input name="token" type="password" autocomplete="current-password" style="width:100%;padding:.6rem;border:1px solid #ccc;border-radius:.5rem;font-size:16px" placeholder="paste token"><button style="margin-top:.75rem;padding:.6rem 1rem;border-radius:.5rem;border:0;background:#2370cd;color:#fff;font-weight:600">Open</button></form></main>`;
    return new Response(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>aui · login</title></head><body>${body}</body></html>`, { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
  }
}

// ---------- action log reading (shared with CLI) ----------

export interface ActionFilter {
  page?: string;
  /** key=value pairs matched against the record or its form values (e.g. project=billing) */
  where?: [string, string][];
  name?: string;
  kind?: string;
  since?: number;
  limit?: number;
  oldestFirst?: boolean;
}

export function filterFromQuery(url: URL): ActionFilter {
  const q = url.searchParams;
  return {
    page: q.get("page") ?? undefined,
    name: q.get("name") ?? undefined,
    kind: q.get("kind") ?? undefined,
    since: q.has("since") ? Number(q.get("since")) : undefined,
    limit: q.has("limit") ? Number(q.get("limit")) : undefined,
    where: q.getAll("where").map((w) => w.split(/=(.*)/s).slice(0, 2) as [string, string]),
  };
}

export function matches(r: ActionRecord, f: ActionFilter) {
  const whereOk = (f.where ?? []).every(([k, v]) => String((r as any)[k] ?? r.values?.[k] ?? "") === v);
  const nameOk = !f.name || r.name === f.name || (f.name.endsWith("*") && r.name.startsWith(f.name.slice(0, -1)));
  return (!f.page || r.page === f.page) && nameOk && (!f.kind || r.kind === f.kind) && (f.since == null || r.seq > f.since) && whereOk;
}

function readAll(): ActionRecord[] {
  if (!existsSync(paths.actions)) return [];
  const all: ActionRecord[] = [];
  for (const l of readFileSync(paths.actions, "utf8").split("\n")) {
    if (!l) continue;
    try {
      all.push(JSON.parse(l));
    } catch {}
  }
  return annotate(all);
}

/** Undo windows: an undo record that arrived before its target's `settle` marks the target `undone` (it never reaches
 *  an Agent) and is itself an in-window undo (hidden from waits that don't ask for it by name or kind). */
const inWindowUndo = new WeakSet<ActionRecord>();
export function annotate(all: ActionRecord[]): ActionRecord[] {
  let bySeq: Map<number, ActionRecord> | null = null;
  for (const r of all) {
    if (r.undoes == null) continue;
    bySeq ??= new Map(all.map((x) => [x.seq, x]));
    const t = bySeq.get(r.undoes);
    if (t && t.settle && r.ts <= t.settle && r.ok) {
      t.undone = true;
      inWindowUndo.add(r);
    }
  }
  return all;
}

export function readActions(f: ActionFilter): ActionRecord[] {
  const all = readAll().filter((r) => matches(r, f));
  const lim = f.limit ?? 50;
  return f.oldestFirst ? all.slice(0, lim) : all.slice(-lim);
}

/**
 * The next action an Agent waiting with filter `f` should get, in log order:
 * undone actions and in-window undos are skipped; an action still inside its undo window blocks (`pendingUntil`)
 * so later ones are not handed out ahead of it. `now: true` (aui wait --now) ignores windows.
 */
export function nextAction(f: ActionFilter, o: { now?: boolean; at?: number } = {}): { action?: ActionRecord; pendingUntil?: number } {
  const at = o.at ?? Date.now();
  const explicit = !!(f.name || f.kind);
  for (const r of readAll()) {
    if (!matches(r, f)) continue;
    if (r.undone) continue;
    // a rejected action (the page's callback threw, e.g. "write a note first") changed nothing: don't wake the Agent,
    // unless it asks for failures explicitly (--where ok=false)
    if (r.ok === false && !f.where?.some(([k]) => k === "ok")) continue;
    if (inWindowUndo.has(r) && !explicit) continue;
    if (!o.now && r.settle && r.settle > at) return { pendingUntil: r.settle };
    return { action: r };
  }
  return {};
}

/** A logged action with this client key (resend after the first answer was lost), as an act() result. */
function cidFromLog(page: string, cid: string, recent: ActionRecord[]): Promise<{ ok: boolean; error?: string; seq?: number }> | undefined {
  let r = [...recent].reverse().find((x) => x.cid === cid && x.page === page);
  if (!r && existsSync(paths.actions)) {
    const lines = readFileSync(paths.actions, "utf8").trimEnd().split("\n").slice(-1000);
    for (let i = lines.length - 1; i >= 0 && !r; i--) {
      if (!lines[i]!.includes(cid)) continue;
      try {
        const x = JSON.parse(lines[i]!);
        if (x.cid === cid && x.page === page) r = x;
      } catch {}
    }
  }
  return r ? Promise.resolve({ ok: r.ok, ...(r.error ? { error: r.error } : {}), seq: r.seq }) : undefined;
}

export function lastSeq(): number {
  if (!existsSync(paths.actions)) return 0;
  const lines = readFileSync(paths.actions, "utf8").trimEnd().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(lines[i]!).seq;
    } catch {}
  }
  return 0;
}

export function readIngest(kind: string): Record<string, any> {
  const dir = paths.ingest(kind);
  const out: Record<string, any> = {};
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    try {
      out[f.slice(0, -5)] = JSON.parse(readFileSync(join(dir, f), "utf8"));
    } catch {}
  }
  return out;
}

export function generateToken() {
  return randomBytes(24).toString("base64url");
}

void auiHome;
void cx;
