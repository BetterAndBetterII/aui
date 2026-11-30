// Headless Chrome screenshots over the DevTools protocol (no npm deps; uses a locally installed Chrome/Chromium).
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, dirname } from "node:path";

export function findChrome(): string | null {
  const env = process.env.AUI_CHROME || process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  for (const n of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "chrome", "headless_shell"]) {
    const p = Bun.which(n);
    if (p) return p;
  }
  const mac = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"];
  for (const p of mac) if (existsSync(p)) return p;
  for (const base of [join(homedir(), ".cache/ms-playwright"), join(homedir(), "Library/Caches/ms-playwright"), process.env.PLAYWRIGHT_BROWSERS_PATH ?? ""]) {
    if (!base || !existsSync(base)) continue;
    const dirs = readdirSync(base).filter((d) => d.startsWith("chromium")).sort().reverse();
    for (const d of dirs) {
      for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome", "chrome-headless-shell-linux64/chrome-headless-shell", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium"]) {
        const p = join(base, d, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  return null;
}

export interface ShotOptions {
  width?: number;
  height?: number;
  dark?: boolean;
  full?: boolean;
  scale?: number;
  waitMs?: number;
}

export interface Browser {
  cmd(method: string, params?: any): Promise<any>;
  on(fn: (m: any) => void): void;
  /** Evaluate JS in the page and return its (JSON) value. */
  eval<T = any>(expr: string): Promise<T>;
  goto(url: string, o?: ShotOptions): Promise<void>;
  shot(out: string, o?: ShotOptions): Promise<{ width: number; height: number }>;
  close(): Promise<void>;
}

/** Launch headless Chrome and attach to its first tab over the DevTools protocol. */
export async function launch(): Promise<Browser> {
  const chrome = findChrome();
  if (!chrome) throw new Error("no Chrome/Chromium found. Install one or set AUI_CHROME=/path/to/chrome");
  const profile = mkdtempSync(join(tmpdir(), "aui-chrome-"));
  const args = [chrome, "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "--mute-audio", "--disable-extensions", "--disable-background-networking"];
  if (process.getuid?.() === 0) args.push("--no-sandbox");
  args.push("about:blank");
  // Extra shared-library dir for machines without Chrome's system deps (AUI_CHROME_LIBS or ~/.aui/chrome-libs)
  const env: Record<string, string> = { ...(process.env as any) };
  const libs = [process.env.AUI_CHROME_LIBS, process.env.AUI_HOME && join(process.env.AUI_HOME, "chrome-libs"), join(homedir(), ".aui", "chrome-libs")].find((d) => d && existsSync(d));
  if (libs) env.LD_LIBRARY_PATH = [libs, env.LD_LIBRARY_PATH].filter(Boolean).join(":");
  const proc = Bun.spawn(args, { stdout: "ignore", stderr: "pipe", stdin: "ignore", env });
  const cleanup = async () => {
    proc.kill();
    await Promise.race([proc.exited, Bun.sleep(2000)]);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  };
  try {
    const wsUrl = await new Promise<string>(async (res, rej) => {
      const t = setTimeout(() => rej(new Error("Chrome did not start (no DevTools URL within 15s)")), 15000);
      const dec = new TextDecoder();
      let buf = "";
      for await (const c of proc.stderr as ReadableStream<Uint8Array>) {
        buf += dec.decode(c);
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
        if (m) {
          clearTimeout(t);
          return res(m[1]!);
        }
      }
      const hint = /shared libraries/.test(buf) ? " — install Chrome's system libraries (e.g. `apt install chromium`) or point AUI_CHROME_LIBS at a dir containing them" : "";
      rej(new Error("Chrome exited: " + buf.trim().slice(-300) + hint));
    });
    const port = new URL(wsUrl).port;
    let target: any;
    for (let i = 0; i < 20 && !target; i++) {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as any[];
      target = list.find((x) => x.type === "page");
      if (!target) await Bun.sleep(100);
    }
    if (!target) throw new Error("no page target in Chrome");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
    let id = 0;
    const waiting = new Map<number, (m: any) => void>();
    const events: ((m: any) => void)[] = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && waiting.has(m.id)) waiting.get(m.id)!(m), waiting.delete(m.id);
      else for (const f of events) f(m);
    };
    const cmd = (method: string, params: any = {}): Promise<any> =>
      new Promise((res, rej) => {
        const i = ++id;
        waiting.set(i, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    const evalJs = async (expression: string) => {
      const r = await cmd("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result?.value;
    };
    await cmd("Page.enable");
    let metrics = { width: 390, height: 844, scale: 2 };
    const b: Browser = {
      cmd,
      on: (f) => events.push(f),
      eval: evalJs,
      async goto(url, o = {}) {
        metrics = { width: o.width ?? 390, height: o.height ?? 844, scale: o.scale ?? 2 };
        await cmd("Emulation.setDeviceMetricsOverride", { width: metrics.width, height: metrics.height, deviceScaleFactor: metrics.scale, mobile: metrics.width < 700 });
        await cmd("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: o.dark ? "dark" : "light" }] });
        const loaded = new Promise<void>((r) => events.push((m) => m.method === "Page.loadEventFired" && r()));
        await cmd("Page.navigate", { url });
        await Promise.race([loaded, Bun.sleep(15000)]);
        // wait for the live connection (first SSE "full" event) or a fixed delay
        const until = Date.now() + (o.waitMs ?? 4000);
        while (Date.now() < until) {
          if (await evalJs("!!document.querySelector('.aui-bar.aui-live')")) break;
          await Bun.sleep(150);
        }
        await Bun.sleep(400);
      },
      async shot(out, o = {}) {
        let h = metrics.height;
        // an open Sheet is fixed to the viewport: keep the viewport so it stays visible in the shot
        const sheetOpen = await evalJs("!!document.querySelector('[data-aui=sheet]')");
        if (o.full !== false && !sheetOpen) {
          const sh = Number(await evalJs("Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))"));
          h = Math.min(Math.max(metrics.height, sh || metrics.height), 8000);
          await cmd("Emulation.setDeviceMetricsOverride", { width: metrics.width, height: h, deviceScaleFactor: metrics.scale, mobile: metrics.width < 700 });
          await Bun.sleep(250);
        }
        const shot = await cmd("Page.captureScreenshot", { format: "png" });
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, Buffer.from(shot.data, "base64"));
        if (h !== metrics.height) await cmd("Emulation.setDeviceMetricsOverride", { width: metrics.width, height: metrics.height, deviceScaleFactor: metrics.scale, mobile: metrics.width < 700 });
        return { width: metrics.width, height: h };
      },
      async close() {
        try {
          ws.close();
        } catch {}
        await cleanup();
      },
    };
    return b;
  } catch (e) {
    await cleanup();
    throw e;
  }
}

export async function screenshot(url: string, out: string, o: ShotOptions = {}): Promise<{ width: number; height: number }> {
  const b = await launch();
  try {
    await b.goto(url, o);
    return await b.shot(out, o);
  } finally {
    await b.close();
  }
}
