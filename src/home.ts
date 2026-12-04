import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { existsSync, readFileSync, mkdirSync } from "node:fs";

export const VERSION = "0.2.0";
export const DEFAULT_PORT = 7790;

export function auiHome(): string {
  const h = process.env.AUI_HOME || join(homedir(), ".aui");
  mkdirSync(h, { recursive: true });
  return h;
}
export const paths = {
  get server() {
    return join(auiHome(), "server.json");
  },
  get actions() {
    return join(auiHome(), "actions.jsonl");
  },
  get token() {
    return join(auiHome(), "token");
  },
  state(page: string) {
    return join(auiHome(), "state", `${page}.json`);
  },
  log(page: string) {
    return join(auiHome(), "logs", `${page}.log`);
  },
  ingest(kind: string) {
    return join(auiHome(), "ingest", kind);
  },
  tile(z: number, x: number, y: number) {
    return join(auiHome(), "tiles", String(z), String(x), `${y}.png`);
  },
  get userTheme() {
    return join(auiHome(), "theme.css");
  },
  get types() {
    return join(auiHome(), "types", VERSION);
  },
};

export interface ServerInfo {
  pid: number;
  port: number;
  hosts: string[];
  urls: string[];
  startedAt: number;
  pages: string[];
  dirs: string[];
  token: boolean;
}

export function readServerInfo(): ServerInfo | null {
  try {
    return JSON.parse(readFileSync(paths.server, "utf8"));
  } catch {
    return null;
  }
}

/** Token for API calls: AUI_TOKEN env, else $AUI_HOME/token. Never printed. */
export function readToken(): string | undefined {
  if (process.env.AUI_TOKEN) return process.env.AUI_TOKEN;
  if (existsSync(paths.token)) return readFileSync(paths.token, "utf8").trim() || undefined;
  return undefined;
}

/** Tailscale addresses on this machine (100.64.0.0/10 and fd7a:115c:a1e0::/48). */
export function tailnetAddrs(): string[] {
  const out: string[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4") {
        const [p, q] = a.address.split(".").map(Number);
        if (p === 100 && q! >= 64 && q! < 128) out.push(a.address);
      } else if (a.address.toLowerCase().startsWith("fd7a:115c:a1e0:") || name.startsWith("tailscale")) {
        if (!a.address.startsWith("fe80")) out.push(a.address);
      }
    }
  }
  return [...new Set(out)];
}

/** argv prefix to re-run this program (compiled binary or `bun src/cli.ts`). */
export function selfCmd(): string[] {
  const main = Bun.main;
  if (main.startsWith("/$bunfs/") || main.includes("~BUN") || !/\.(ts|tsx|js)$/.test(main)) return [process.execPath];
  return [process.execPath, main];
}
