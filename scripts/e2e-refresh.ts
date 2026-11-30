// End-to-end: what an open browser tab does when the page or the framework changes under it.
//   bun scripts/e2e-refresh.ts [path/to/aui]
// 1. page code edited → the open tab updates by itself (no reload)
// 2. page code edited with a render bug → the tab keeps the last good version + a floating notice; fixing it clears it
// 3. page code edited with a load (syntax) error → same: old version stays, notice shown
// 4. the server restarts with different browser code (framework updated) → the tab reloads itself, keeping its #hash
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launch } from "../src/shot";

const bin = resolve(process.argv[2] ?? "dist/aui");
const home = mkdtempSync(join(tmpdir(), "aui-e2e-refresh-"));
const pages = join(home, "pages");
mkdirSync(pages);
const page = join(pages, "live.tsx");
const write = (body: string) => writeFileSync(page, `import { Card, Lead } from "aui";\nexport const title = "live";\nexport default function Page() {\n${body}\n}\n`);
write(`  return <Card><Lead>version one</Lead></Card>;`);
const env = { ...process.env, AUI_HOME: home, AUI_CHROME_LIBS: process.env.AUI_CHROME_LIBS ?? join(process.env.HOME!, ".aui/chrome-libs") };
const port = 7898;
let failures = 0;
const ok = (c: any, m: string) => (console.log(`${c ? "PASS" : "FAIL"}  ${m}`), c || failures++);
const start = (extra: Record<string, string> = {}) => Bun.spawn([bin, "serve", pages, "--port", String(port), "--host", "127.0.0.1"], { env: { ...env, ...extra }, stdout: "ignore", stderr: "ignore" });
const up = async () => {
  for (let i = 0; i < 60; i++) {
    if (await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok).catch(() => false)) return;
    await Bun.sleep(200);
  }
};
const until = async (b: any, expr: string, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await b.eval(expr).catch(() => false)) return true;
    await Bun.sleep(150);
  }
  return false;
};
const text = `document.querySelector("#aui-root").innerText`;
const notice = `(() => { const e = document.getElementById("aui-error"); return !!e && !e.hidden && e.classList.contains("aui-err-float"); })()`;

let server = start();
await up();
await Bun.sleep(800);
const b = await launch();
try {
  await b.goto(`http://127.0.0.1:${port}/p/live#tab=x`);
  ok(await until(b, `${text}.includes("version one")`), "page shows version one");
  await b.eval(`window.__marker = 1`); // survives patches, gone after a reload

  write(`  return <Card><Lead>version two</Lead></Card>;`);
  ok(await until(b, `${text}.includes("version two")`), "edited page code: the open tab updated by itself");
  ok(await b.eval(`window.__marker === 1`), "… without reloading the tab");

  write(`  const x: any = null;\n  return <Card><Lead>{x.boom}</Lead></Card>;`);
  ok(await until(b, notice), "render bug: a floating notice appears");
  ok(await b.eval(`${text}.includes("version two") && !document.querySelector("[data-aui-render-error]")`), "render bug: the last good version is still shown");

  write(`  return <Card><Lead>version three</Lead></Card>;`);
  ok(await until(b, `${text}.includes("version three")`), "fixed: the tab shows the new version");
  ok(await until(b, `document.getElementById("aui-error").hidden`), "fixed: the notice is gone");

  writeFileSync(page, `export default function Page( {\n`); // syntax error: the module can't load
  ok(await until(b, notice), "load error: a floating notice appears");
  ok(await b.eval(`${text}.includes("version three")`), "load error: the last good version is still shown");
  write(`  return <Card><Lead>version four</Lead></Card>;`);
  ok(await until(b, `${text}.includes("version four") && document.getElementById("aui-error").hidden`), "fixed again: new version, no notice");

  // framework update: same pages, different browser code (simulated with AUI_CLIENT_BUILD_SALT)
  server.kill();
  await server.exited;
  server = start({ AUI_CLIENT_BUILD_SALT: "next" });
  await up();
  ok(await until(b, `window.__marker === undefined && ${text}.includes("version four")`, 15000), "framework updated: the open tab reloaded itself");
  ok(await b.eval(`location.hash === "#tab=x"`), "… and kept its #hash");
} finally {
  await b.close();
  server.kill();
}
console.log(failures ? `${failures} check(s) failed` : "all refresh checks passed");
process.exit(failures ? 1 : 0);
