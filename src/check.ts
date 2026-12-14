// Type definitions for pages (embedded) and the type-check step of `aui check`.
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import typesGz from "../build/types.json.gz" with { type: "file" };
import { paths, VERSION } from "./home";

/** Extract the embedded .d.ts tree to $AUI_HOME/types/<version> (once). Returns that dir. */
export async function ensureTypes(): Promise<string> {
  const dir = paths.types;
  const stamp = join(dir, ".complete");
  const buf = Buffer.from(await Bun.file(typesGz).arrayBuffer());
  const hash = String(Bun.hash(buf));
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === hash) return dir;
  const files: Record<string, string> = JSON.parse(gunzipSync(buf).toString("utf8"));
  for (const [rel, content] of Object.entries(files)) {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }
  writeFileSync(stamp, hash);
  return dir;
}

export function compilerOptions(typesDir: string) {
  const nm = join(typesDir, "node_modules");
  return {
    target: "ESNext",
    module: "Preserve",
    moduleResolution: "bundler",
    jsx: "react-jsx",
    jsxImportSource: "aui",
    strict: false,
    noEmit: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    resolveJsonModule: true,
    lib: ["ESNext"],
    types: ["node", "bun"],
    typeRoots: [join(nm, "@types")],
    paths: {
      aui: [join(nm, "aui/index.d.ts")],
      "aui/jsx-runtime": [join(nm, "aui/jsx-runtime.d.ts")],
      "aui/jsx-dev-runtime": [join(nm, "aui/jsx-dev-runtime.d.ts")],
      "react/jsx-runtime": [join(nm, "aui/jsx-runtime.d.ts")],
      "react/jsx-dev-runtime": [join(nm, "aui/jsx-dev-runtime.d.ts")],
    },
  };
}

/** tsconfig.json for a pages directory, so editors and `bun check` understand `import ... from "aui"`. */
export async function writeProjectTsconfig(dir: string, force = false): Promise<string | null> {
  const p = join(dir, "tsconfig.json");
  if (existsSync(p) && !force) {
    const cur = readFileSync(p, "utf8");
    if (!cur.includes('"aui"')) return null;
  }
  const typesDir = await ensureTypes();
  writeFileSync(p, JSON.stringify({ compilerOptions: compilerOptions(typesDir), include: ["*.tsx", "*.ts"] }, null, 2) + "\n");
  return p;
}

export interface TypeResult {
  ok: boolean;
  output: string;
  errors: number;
}

/** Type-check page files with Bun's built-in checker (the compiled binary contains it). */
export async function typecheck(files: string[]): Promise<TypeResult> {
  const typesDir = await ensureTypes();
  const work = join(dirname(typesDir), "..", "check");
  mkdirSync(work, { recursive: true });
  const cfg = join(work, `tsconfig-${process.pid}.json`);
  writeFileSync(cfg, JSON.stringify({ compilerOptions: compilerOptions(typesDir), files: files.map((f) => resolve(f)) }, null, 2));
  // Run from our own work dir with its own package.json: `bun check` started inside a project whose package.json has a
  // "check" script would run that script instead of the built-in checker.
  const pkg = join(work, "package.json");
  if (!existsSync(pkg)) writeFileSync(pkg, '{ "private": true }\n');
  const proc = Bun.spawn([process.execPath, "check", "-p", cfg, "--no-pretty"], { env: { ...process.env, BUN_BE_BUN: "1" }, stdout: "pipe", stderr: "pipe", cwd: work });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  try {
    (await import("node:fs")).unlinkSync(cfg);
  } catch {}
  // paths in the checker's messages are relative to `work`: show them as absolute paths
  const output = (out + err).trim().replace(/^(\s*)([^\s(]+\.[cm]?tsx?)(?=\(\d+,\d+\))/gm, (_, sp, p) => sp + resolve(work, p));
  const errors = (output.match(/error TS\d+|code="TS\d+"/g) ?? []).length;
  return { ok: code === 0, output, errors };
}

export interface BoardReport {
  /** boards found (a BoardDeck counts each of its boards) */
  boards: number;
  /** boxes on them */
  nodes: number;
  issues: { level: "error" | "warn" | "info"; code: string; msg: string }[];
}
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** lintBoard() results of every <Board> / <BoardDeck> in a rendered page (they carry them as data-bd-* attributes). */
export function boardReport(html: string): BoardReport {
  const out: BoardReport = { boards: 0, nodes: 0, issues: [] };
  for (const m of html.matchAll(/<div\b[^>]*\bdata-aui="(board|boarddeck)"[^>]*>/g)) {
    const tag = m[0];
    const attr = (n: string) => new RegExp(`\\b${n}="([^"]*)"`).exec(tag)?.[1];
    out.boards += m[1] === "boarddeck" ? Number(attr("data-bd-boards") ?? 0) : 1;
    out.nodes += Number(attr("data-bd-n") ?? 0);
    const lint = attr("data-bd-lint");
    if (lint)
      try {
        for (const i of JSON.parse(unesc(lint)) as { l: "error" | "warn" | "info"; c: string; m: string }[]) out.issues.push({ level: i.l, code: i.c, msg: i.m });
      } catch {}
  }
  return out;
}
