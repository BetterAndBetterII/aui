#!/usr/bin/env bun
// aui — pages written by Agents, for humans. CLI entry point.
import { existsSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync, mkdtempSync, chmodSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { DEFAULT_PORT, VERSION, paths, readServerInfo, readToken, tailnetAddrs, auiHome } from "./home";
import tplBlank from "../templates/blank.tsx" with { type: "text" };
import tplDashboard from "../templates/dashboard.tsx" with { type: "text" };
import tplDecisions from "../templates/decisions.tsx" with { type: "text" };
import tplMonitor from "../templates/monitor.tsx" with { type: "text" };
import tplBrief from "../templates/brief.tsx" with { type: "text" };

const TEMPLATES = { blank: tplBlank, dashboard: tplDashboard, decisions: tplDecisions, monitor: tplMonitor, brief: tplBrief } as unknown as Record<string, string>;

const HELP = `aui ${VERSION} — pages written by Agents in TSX, run on the server, used by humans.

Usage: aui <command> [args]

Pages
  new <name> [--template blank|dashboard|decisions|monitor|brief] [--dir DIR] [--force]
                         create DIR/<name>.tsx (+ tsconfig.json for editor types);
                         brief = architecture boards with drill-down (BoardDeck)
  dev <file|dir> [--port N] [--host H]
                         serve with hot reload and logs in the terminal
  serve <dir|file...> [--port ${DEFAULT_PORT}] [--host H,...] [--token | --token-file F] [--no-watch]
                         host every *.tsx page; listens on 127.0.0.1 + tailnet by default
  check <file...> [--no-types] [--no-shot] [--out DIR] [--width 390,1440] [--settle MS] [--strict]
                         type-check, render once, lint boards, headless-screenshot (light + dark);
                         --strict also fails on board warnings
  screenshot <page|url|file.tsx> [-o out.png] [--width 390] [--height 844] [--dark] [--no-full]
  types [--dir DIR]      write tsconfig.json + type definitions for editors

Running server
  list [--json]          pages, status, background tasks, last update
  stop [page...] | --server
  start <page> | restart <page> | refresh <page>
  logs <page> [-n 50]

Human → Agent
  actions [--page P] [--name N|prefix*] [--kind click|change|submit|drop] [--where key=value]... [--since SEQ] [--limit N] [--json]
  wait [--page P] [--name N|prefix*] [--kind K] [--where key=value]... [--since SEQ] [--timeout 15m] [--now]
                         block until the next matching action; prints it as JSON
                         (exit 0 = got one, 2 = timeout). Actions with an undo window
                         (onUndo, e.g. Decision cards) come out after the window (~6 s)
                         and never if undone; --now returns them at once (debugging)
  data set <page> <key> <json|-> [--string] [--merge]
  data get <page> [key]
  data del <page> <key>  (state() then falls back to its initial value)

Env: AUI_HOME (default ~/.aui), AUI_URL (server URL), AUI_TOKEN, AUI_CHROME (browser for screenshots)
`;

type Flags = Record<string, string | boolean>;
function whereOf(argv: string[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < argv.length; i++) if (argv[i] === "--where" && argv[i + 1]) out.push(argv[++i]!.split(/=(.*)/s).slice(0, 2) as [string, string]);
    else if (argv[i]!.startsWith("--where=")) out.push(argv[i]!.slice(8).split(/=(.*)/s).slice(0, 2) as [string, string]);
  return out;
}

function parseArgs(argv: string[], bools: string[] = []): { pos: string[]; flags: Flags } {
  const pos: string[] = [];
  const flags: Flags = {};
  const BOOL = new Set(["json", "force", "no-watch", "no-types", "no-shot", "dark", "no-full", "server", "string", "merge", "quiet", "verbose", "token", "help", "all", "light", "now", "strict", ...bools]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--") {
      pos.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) flags[k!] = v;
      else if (BOOL.has(k!)) flags[k!] = true;
      else flags[k!] = argv[++i] ?? "";
    } else if (a.startsWith("-") && a.length === 2 && a !== "-") {
      const k = { o: "out", n: "limit", p: "port", h: "help", t: "template" }[a[1]!] ?? a[1]!;
      if (k === "help") flags.help = true;
      else flags[k] = argv[++i] ?? "";
    } else pos.push(a);
  }
  return { pos, flags };
}

function die(msg: string, code = 1): never {
  console.error(`aui: ${msg}`);
  process.exit(code);
}

function serverUrl(flags: Flags): string {
  if (typeof flags.url === "string") return flags.url.replace(/\/$/, "");
  if (process.env.AUI_URL) return process.env.AUI_URL.replace(/\/$/, "");
  const info = readServerInfo();
  if (!info) die("no running server found (start one with `aui serve <dir>`, or pass --url)");
  return `http://127.0.0.1:${info.port}`;
}

async function api(flags: Flags, path: string, init: RequestInit = {}): Promise<any> {
  const url = serverUrl(flags) + path;
  const tok = readToken();
  const headers: Record<string, string> = { "content-type": "application/json", ...(init.headers as any) };
  if (tok) headers.authorization = `Bearer ${tok}`;
  let r: Response;
  try {
    r = await fetch(url, { ...init, headers });
  } catch (e) {
    die(`cannot reach server at ${serverUrl(flags)}: ${(e as Error).message}`);
  }
  const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (r.status === 401) die("unauthorized: set AUI_TOKEN or put the token in ~/.aui/token");
  return j;
}

function parseDuration(s: string | boolean | undefined, dflt: number): number {
  if (s === undefined || s === true) return dflt;
  const m = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/.exec(String(s));
  if (!m) die(`bad duration: ${s}`);
  return parseFloat(m[1]!) * { ms: 1, s: 1000, m: 60000, h: 3600000 }[m[2] ?? "s"]!;
}

function ago(t?: number | null) {
  if (!t) return "never";
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}

function listenHosts(flags: Flags, dflt: "local+tailnet" | "local"): string[] {
  if (typeof flags.host === "string" && flags.host) {
    const hs = flags.host.split(",").map((s) => s.trim()).filter(Boolean);
    if (hs.some((h) => h === "0.0.0.0" || h === "::")) console.error("aui: warning: listening on all interfaces; consider --token");
    return hs;
  }
  const hs = ["127.0.0.1"];
  if (dflt === "local+tailnet") hs.push(...tailnetAddrs().filter((a) => !a.includes(":")));
  return hs;
}

function publicUrls(port: number, hosts: string[]): string[] {
  const out: string[] = [];
  for (const h of hosts) out.push(`http://${h.includes(":") ? `[${h}]` : h}:${port}`);
  return out;
}

async function tailnetName(): Promise<string | null> {
  try {
    const p = Bun.spawn(["tailscale", "status", "--self", "--peers=false", "--json"], { stdout: "pipe", stderr: "ignore" });
    const j = JSON.parse(await new Response(p.stdout).text());
    return (j.Self?.DNSName as string | undefined)?.replace(/\.$/, "") ?? null;
  } catch {
    return null;
  }
}

// ---------------- commands ----------------

async function cmdNew(pos: string[], flags: Flags) {
  const name = pos[0];
  if (!name || !/^[\w.-]+$/.test(name)) die("usage: aui new <name> [--template blank|dashboard|decisions|monitor|brief] [--dir DIR]");
  const tpl = String(flags.template ?? "dashboard");
  const src = TEMPLATES[tpl];
  if (!src) die(`unknown template ${tpl}; choose ${Object.keys(TEMPLATES).join(", ")}`);
  const dir = resolve(String(flags.dir ?? "."));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name.endsWith(".tsx") ? name : `${name}.tsx`);
  if (existsSync(file) && !flags.force) die(`${file} exists (use --force)`);
  writeFileSync(file, src.replace(/__TITLE__/g, name.replace(/[-_]/g, " ").replace(/\.tsx$/, "")));
  const { writeProjectTsconfig } = await import("./check");
  const ts = await writeProjectTsconfig(dir);
  console.log(`created ${file}${ts ? `\nwrote   ${ts} (editor types)` : ""}`);
  console.log(`next:   aui dev ${file}    # or: aui check ${file}`);
}

async function cmdTypes(_pos: string[], flags: Flags) {
  const { writeProjectTsconfig, ensureTypes } = await import("./check");
  const dir = resolve(String(flags.dir ?? "."));
  const p = await writeProjectTsconfig(dir, !!flags.force);
  console.log(p ? `wrote ${p}` : `kept existing ${join(dir, "tsconfig.json")} (use --force to overwrite)`);
  console.log(`types in ${await ensureTypes()}`);
}

async function startServer(targets: string[], flags: Flags, dev: boolean) {
  const { Server, generateToken } = await import("./server");
  if (!targets.length) die(`usage: aui ${dev ? "dev" : "serve"} <dir|file...>`);
  for (const t of targets) if (!existsSync(t)) die(`not found: ${t}`);
  let token: string | undefined;
  if (typeof flags["token-file"] === "string") token = readFileSync(flags["token-file"], "utf8").trim();
  else if (flags.token === true) {
    token = readToken();
    if (!token) {
      token = generateToken();
      writeFileSync(paths.token, token + "\n");
      chmodSync(paths.token, 0o600);
      console.log(`generated an access token in ${paths.token} (not shown; open a page with ?token=<contents>)`);
    }
  } else if (process.env.AUI_TOKEN) token = process.env.AUI_TOKEN;
  const port = flags.port !== undefined ? Number(flags.port) : dev ? DEFAULT_PORT + 1 : DEFAULT_PORT;
  const hosts = listenHosts(flags, "local+tailnet");
  const srv = new Server({ targets, port, hosts, token, watch: dev || !flags["no-watch"], verbose: dev || !!flags.verbose, writeInfo: !dev, dev });
  await srv.start();
  const name = await tailnetName();
  console.log(`aui ${VERSION} ${dev ? "dev" : "serve"} · ${srv.pages.size} page(s)${token ? " · token required" : ""}`);
  for (const u of srv.urls) console.log(`  ${u}/`);
  if (name && hosts.some((h) => h.startsWith("100."))) console.log(`  http://${name}:${srv.opts.port}/`);
  for (const p of srv.pages.keys()) console.log(`    /p/${p}`);
  const bye = async () => {
    await srv.stopAll();
    process.exit(0);
  };
  process.on("SIGINT", bye);
  process.on("SIGTERM", bye);
  process.on("SIGHUP", bye);
}

async function cmdList(_pos: string[], flags: Flags) {
  const j = await api(flags, "/api/pages");
  if (flags.json) return console.log(JSON.stringify(j, null, 2));
  const info = readServerInfo();
  console.log(`server ${serverUrl(flags)}${info ? ` pid ${info.pid}, up ${ago(info.startedAt).replace(" ago", "")}` : ""}`);
  for (const p of j.pages) {
    console.log(`\n${p.name}  [${p.status}]  "${p.title}"  pid=${p.pid ?? "-"} restarts=${p.restarts} viewers=${p.viewers} updated ${ago(p.updatedAt)}`);
    console.log(`  file ${p.file}`);
    if (p.error) console.log(`  error: ${String(p.error).split("\n")[0]}`);
    for (const t of p.tasks) {
      const err = t.status === "error" ? `  ERROR: ${t.lastError}` : "";
      console.log(`  - ${t.kind.padEnd(5)} ${t.name.padEnd(22)} ${t.status.padEnd(10)} runs=${t.runs}${t.restarts ? ` restarts=${t.restarts}` : ""} last ok ${ago(t.lastOk)}  (${t.detail})${err}`);
    }
  }
}

async function cmdStop(pos: string[], flags: Flags) {
  if (flags.server || (!pos.length && flags.all)) {
    const j = await api(flags, "/api/shutdown", { method: "POST" });
    return console.log(j.ok ? "server stopping" : `failed: ${j.error}`);
  }
  if (!pos.length) die("usage: aui stop <page...> | aui stop --server");
  for (const p of pos) {
    const j = await api(flags, `/api/pages/${p}/stop`, { method: "POST" });
    console.log(j.ok ? `stopped ${p}` : `${p}: ${j.error}`);
  }
}

async function cmdPageOp(op: string, pos: string[], flags: Flags) {
  if (!pos.length) die(`usage: aui ${op} <page...>`);
  for (const p of pos) {
    const j = await api(flags, `/api/pages/${p}/${op}`, { method: "POST" });
    console.log(j.ok ? `${op}: ${p}` : `${p}: ${j.error}`);
  }
}

async function cmdLogs(pos: string[], flags: Flags) {
  if (!pos[0]) die("usage: aui logs <page>");
  const n = Number(flags.limit ?? 50);
  const f = paths.log(pos[0]);
  if (existsSync(f)) {
    const lines = readFileSync(f, "utf8").trimEnd().split("\n");
    return console.log(lines.slice(-n).join("\n"));
  }
  const j = await api(flags, `/api/pages/${pos[0]}/log`);
  console.log((j.log ?? []).slice(-n).join("\n"));
}

function fmtAction(r: any): string {
  const v = r.value !== undefined ? ` value=${JSON.stringify(r.value)}` : "";
  const vs = r.values ? ` values=${JSON.stringify(r.values)}` : "";
  const undo = r.undone ? " UNDONE (taken back inside the undo window; aui wait never returns it)" : r.undoes != null ? ` (undo of #${r.undoes})` : r.settle && r.settle > Date.now() ? ` (undo window: settles in ${Math.ceil((r.settle - Date.now()) / 1000)}s)` : "";
  return `#${r.seq} ${new Date(r.ts).toISOString()} ${r.page} ${r.kind} ${r.name}${r.label && r.label !== r.name ? ` "${r.label}"` : ""}${v}${vs}${r.ok ? "" : ` FAILED: ${r.error}`}${undo}`;
}

async function cmdActions(_pos: string[], flags: Flags) {
  const { readActions } = await import("./server");
  const rows = readActions({ page: str(flags.page), name: str(flags.name), kind: str(flags.kind), since: flags.since !== undefined ? Number(flags.since) : undefined, limit: Number(flags.limit ?? 20), where: whereOf(process.argv) });
  if (flags.json) for (const r of rows) console.log(JSON.stringify(r));
  else if (!rows.length) console.log("no actions");
  else for (const r of rows) console.log(fmtAction(r));
}

const str = (x: any) => (typeof x === "string" ? x : undefined);

async function cmdWait(_pos: string[], flags: Flags) {
  const { nextAction, lastSeq } = await import("./server");
  const since = flags.since !== undefined ? Number(flags.since) : lastSeq();
  const timeout = parseDuration(flags.timeout, 15 * 60_000);
  const f = { page: str(flags.page), name: str(flags.name), kind: str(flags.kind), since, where: whereOf(process.argv) };
  const until = Date.now() + timeout;
  if (!flags.quiet) console.error(`aui: waiting for an action${f.page ? ` on ${f.page}` : ""}${f.name ? ` named ${f.name}` : ""} after #${since} (timeout ${Math.round(timeout / 1000)}s)…`);
  let told = 0;
  while (Date.now() < until) {
    // actions with an undo window come out once the window has passed and nobody took them back (--now: at once)
    const r = nextAction(f, { now: !!flags.now });
    if (r.action) {
      console.log(JSON.stringify(r.action));
      return;
    }
    if (r.pendingUntil && r.pendingUntil !== told && !flags.quiet) {
      told = r.pendingUntil;
      console.error(`aui: got one inside its undo window; returning it in ${Math.ceil((r.pendingUntil - Date.now()) / 1000)}s unless it is undone (--now skips the wait)`);
    }
    await Bun.sleep(r.pendingUntil ? Math.max(20, Math.min(300, r.pendingUntil - Date.now() + 5)) : 300);
  }
  console.error("aui: timed out");
  process.exit(2);
}

async function cmdData(pos: string[], flags: Flags) {
  const [sub, page, key, ...rest] = pos;
  if (sub === "set") {
    if (!page || !key) die("usage: aui data set <page> <key> <json|-> [--string] [--merge]");
    let raw = rest.join(" ");
    if (raw === "-" || (!raw && !process.stdin.isTTY)) raw = await Bun.stdin.text();
    let value: any = raw;
    if (!flags.string) {
      try {
        value = JSON.parse(raw);
      } catch {
        value = raw.replace(/\n$/, "");
      }
    }
    const j = await api(flags, `/api/pages/${page}/data`, { method: "POST", body: JSON.stringify({ key, value, merge: !!flags.merge }) });
    console.log(j.ok ? `set ${page}.${key}` : `failed: ${j.error}`);
    if (!j.ok) process.exit(1);
  } else if (sub === "get") {
    if (!page) die("usage: aui data get <page> [key]");
    const j = await api(flags, `/api/pages/${page}/data`);
    if (!j.ok) die(j.error ?? "failed");
    if (key && !(key in (j.state ?? {}))) die(`no state key "${key}" on ${page} (keys: ${Object.keys(j.state ?? {}).join(", ") || "none"})`);
    console.log(JSON.stringify(key ? j.state[key] : j.state, null, 2));
  } else if (sub === "del" || sub === "delete") {
    if (!page || !key) die("usage: aui data del <page> <key>   (state() falls back to its initial value)");
    const j = await api(flags, `/api/pages/${page}/data?key=${encodeURIComponent(key)}`, { method: "DELETE" });
    console.log(j.ok ? (j.deleted ? `deleted ${page}.${key}` : `${page}.${key} was not set`) : `failed: ${j.error}`);
    if (!j.ok) process.exit(1);
  } else die("usage: aui data set|get|del ...");
}

async function withTempServer<T>(file: string, flags: Flags, fn: (url: string, srv: any) => Promise<T>): Promise<T> {
  const { Server } = await import("./server");
  const stateDir = mkdtempSync(join(tmpdir(), "aui-check-state-"));
  const name = basename(file).replace(/\.[tj]sx?$/, "");
  if (existsSync(paths.state(name))) copyFileSync(paths.state(name), join(stateDir, `${name}.json`));
  const srv = new Server({ targets: [file], port: 0, hosts: ["127.0.0.1"], watch: false, verbose: !!flags.verbose, writeInfo: false, stateDir });
  const settleMs = Number(flags.settle ?? 15000);
  process.env.AUI_SETTLE_MS = String(settleMs);
  await srv.start();
  const page = srv.pages.get(name)!;
  await new Promise<void>((res) => {
    if (page.settled) return res();
    page.onSettled.push(res);
    setTimeout(res, settleMs + 5000);
  });
  // give a final render a moment
  await Bun.sleep(300);
  try {
    return await fn(`${srv.urls[0]}/p/${name}`, srv);
  } finally {
    await srv.stopAll();
    rmSync(stateDir, { recursive: true, force: true });
  }
}

async function cmdCheck(pos: string[], flags: Flags) {
  if (!pos.length) die("usage: aui check <file.tsx...>");
  const { typecheck } = await import("./check");
  const { boardReport } = await import("./board-layout");
  const { screenshot } = await import("./shot");
  let failed = false;
  const outDir = resolve(String(flags.out ?? join(auiHome(), "shots")));
  for (const file of pos) {
    const abs = resolve(file);
    if (!existsSync(abs)) die(`not found: ${file}`);
    const name = basename(abs).replace(/\.[tj]sx?$/, "");
    console.log(`── ${name} (${abs})`);
    if (!flags["no-types"]) {
      const t = await typecheck([abs]);
      if (t.ok) console.log("types   ok");
      else {
        failed = true;
        console.log(`types   ${t.errors || "some"} error(s)\n${t.output.replace(/^/gm, "        ")}`);
      }
    }
    await withTempServer(abs, flags, async (url, srv) => {
      const page = srv.pages.get(name);
      const taskErrors = page.tasks.filter((t: any) => t.status === "error");
      if (page.status !== "running" || page.error) {
        failed = true;
        console.log(`render  FAILED: ${page.error ?? page.status}`);
        const tail = page.logTail.slice(-8).join("\n");
        if (tail) console.log(tail.replace(/^/gm, "        "));
      } else console.log(`render  ok (v${page.v}, ${page.html.length} bytes html, ${page.tasks.length} task(s))`);
      if (page.status === "running") {
        const br = boardReport(page.html);
        if (br.boards) {
          const errs = br.issues.filter((i) => i.level === "error").length, warns = br.issues.filter((i) => i.level === "warn").length;
          console.log(`boards  ${br.boards} board(s), ${br.nodes} box(es): ${errs} error(s), ${warns} warning(s)${br.issues.length - errs - warns ? `, ${br.issues.length - errs - warns} note(s)` : ""}`);
          for (const i of br.issues) console.log(`        ${i.level.padEnd(5)} ${i.code}: ${i.msg}`);
          if (errs || (warns && flags.strict)) failed = true;
        }
      }
      for (const t of page.tasks) console.log(`task    ${t.kind} ${t.name}: ${t.status}${t.status === "error" ? ` — ${t.lastError}` : ""} (runs=${t.runs})`);
      if (taskErrors.length) failed = true;
      if (!flags["no-shot"] && page.status === "running") {
        const widths = String(flags.width ?? "390").split(",").map(Number).filter(Boolean);
        for (const width of widths)
          for (const dark of flags.light ? [false] : [false, true]) {
            const out = join(outDir, `${name}-${width}${dark ? "-dark" : ""}.png`);
            try {
              const r = await screenshot(url, out, { width, height: width >= 1000 ? 900 : 844, dark, scale: width >= 1000 ? 1 : 2 });
              console.log(`shot    ${out} (${r.width}x${r.height} css px)`);
            } catch (e) {
              console.log(`shot    skipped: ${(e as Error).message}`);
            }
          }
      }
    });
  }
  console.log(failed ? "\ncheck FAILED" : "\ncheck passed");
  process.exit(failed ? 1 : 0);
}

async function cmdScreenshot(pos: string[], flags: Flags) {
  const target = pos[0];
  if (!target) die("usage: aui screenshot <page|url|file.tsx> [-o out.png]");
  const { screenshot } = await import("./shot");
  const w = Number(flags.width ?? 390);
  const opts = { width: w, height: Number(flags.height ?? (w >= 1000 ? 900 : 844)), dark: !!flags.dark, full: !flags["no-full"], scale: w >= 1000 ? 1 : 2 };
  const out = resolve(String(flags.out ?? `${basename(target).replace(/\.[tj]sx?$/, "").replace(/[^\w.-]/g, "_")}-${w}${opts.dark ? "-dark" : ""}.png`));
  let r;
  if (/^https?:\/\//.test(target)) r = await screenshot(target, out, opts);
  else if (/\.[tj]sx$/.test(target) && existsSync(target)) r = await withTempServer(resolve(target), flags, (url) => screenshot(url, out, opts));
  else {
    let url = `${serverUrl(flags)}/p/${target}`;
    const tok = readToken();
    if (tok) url += `?token=${encodeURIComponent(tok)}`;
    r = await screenshot(url, out, opts);
  }
  console.log(`${out} (${r.width}x${r.height})`);
}

// ---------------- main ----------------

const [cmd, ...rest] = process.argv.slice(2);
const { pos, flags } = parseArgs(rest);

if (cmd === "__worker") {
  const { runWorker } = await import("./worker");
  await runWorker(rest[0]!, rest[1]!);
} else if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h" || flags.help) {
  console.log(HELP);
} else {
  switch (cmd) {
    case "version":
    case "--version":
    case "-v":
      console.log(VERSION);
      break;
    case "new":
      await cmdNew(pos, flags);
      break;
    case "types":
      await cmdTypes(pos, flags);
      break;
    case "dev":
      await startServer(pos, flags, true);
      break;
    case "serve":
      await startServer(pos, flags, false);
      break;
    case "check":
      await cmdCheck(pos, flags);
      break;
    case "screenshot":
    case "shot":
      await cmdScreenshot(pos, flags);
      break;
    case "list":
    case "ls":
      await cmdList(pos, flags);
      break;
    case "stop":
      await cmdStop(pos, flags);
      break;
    case "start":
    case "restart":
    case "refresh":
      await cmdPageOp(cmd, pos, flags);
      break;
    case "logs":
      await cmdLogs(pos, flags);
      break;
    case "actions":
      await cmdActions(pos, flags);
      break;
    case "wait":
      await cmdWait(pos, flags);
      break;
    case "data":
      await cmdData(pos, flags);
      break;
    default:
      die(`unknown command "${cmd}". Run \`aui help\`.`);
  }
}

void publicUrls;
void dirname;
