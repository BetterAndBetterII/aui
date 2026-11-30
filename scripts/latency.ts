// Tap-to-update latency, measured in a real headless Chrome.
//
//   bun scripts/latency.ts [path/to/aui] [--n 30] [--rtt MS]
//       Synthetic: starts its own `aui serve` (temp AUI_HOME, port 7897) with a page that has a toggle button, a
//       ~250 KB table and a 2-second background tick, then taps the button N times.
//   bun scripts/latency.ts --url http://127.0.0.1:7790/p/s6-travel --radio trip-first=walk,taxi [--n 10] [--rtt MS]
//       A page on a running server: taps the labels of a radio group (Choice), alternating the two values.
//       Each tap is a real action (it goes into the action log); the script puts the first value back at the end.
//
// Per tap it reports: tap → /act response, and tap → the server's patch applied in the DOM (what the person sees).
// First load: document bytes on the wire, time until the live connection is up, bytes received in the first 3 s.
// --rtt adds that much round-trip latency with Chrome's network emulation (rough phone-over-tailnet estimate).
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launch } from "../src/shot";

const args = process.argv.slice(2);
const flag = (k: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const n = Number(flag("--n") ?? 30);
const rtt = Number(flag("--rtt") ?? 0);
let url = flag("--url");
const radio = flag("--radio");
let server: ReturnType<typeof Bun.spawn> | undefined;

if (!url) {
  const bin = resolve(args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1]!.startsWith("--"))) ?? "dist/aui");
  const home = mkdtempSync(join(tmpdir(), "aui-lat-"));
  const pages = join(home, "pages");
  mkdirSync(pages);
  writeFileSync(
    join(pages, "bench.tsx"),
    `import { Card, Button, Table, state, every } from "aui";
const pick = state("pick", "A");
const tick = every("2s", () => new Date().toISOString(), { name: "tick", initial: "" });
const rows = Array.from({ length: 1200 }, (_, i) => ({ id: i, name: "row " + i + " " + "lorem ipsum ".repeat(i % 6), v: (i * 7919) % 1000 }));
export const title = "latency bench";
export default function Page() {
  return (
    <>
      <Card title="bench">
        <div id="which">{pick.value}</div>
        <Button name="toggle" onPress={() => pick.set(pick.value === "A" ? "B" : "A")}>Toggle</Button>
        <div class="text-meta">{tick.value}</div>
      </Card>
      <Card><Table columns={[{ key: "id", label: "#" }, { key: "name", label: "Name" }, { key: "v", label: "V" }]} rows={rows} /></Card>
    </>
  );
}
`,
  );
  const port = 7897;
  server = Bun.spawn([bin, "serve", pages, "--port", String(port), "--host", "127.0.0.1"], { env: { ...process.env, AUI_HOME: home }, stdout: "ignore", stderr: "ignore" });
  // wait until the page process has rendered once (the person would see "Starting…" before that)
  for (let i = 0; i < 100; i++) {
    const v = await fetch(`http://127.0.0.1:${port}/api/pages/bench`).then((r) => r.json()).then((j: any) => j.page?.version ?? 0).catch(() => 0);
    if (v > 0) break;
    await Bun.sleep(200);
  }
  url = `http://127.0.0.1:${port}/p/bench`;
  console.log(`synthetic page on ${bin} (AUI_HOME=${home})`);
}

const b = await launch();
const bytes = new Map<string, { url: string; n: number }>();
let liveAt = 0;
b.on((m) => {
  if (m.method === "Network.responseReceived" && m.params.response.url.includes("/events") && !liveAt) liveAt = Date.now();
  if (m.method === "Network.requestWillBeSent") bytes.set(m.params.requestId, { url: m.params.request.url, n: 0 });
  if (m.method === "Network.dataReceived") {
    const r = bytes.get(m.params.requestId);
    if (r) r.n += m.params.encodedDataLength || 0;
  }
  if (m.method === "Network.loadingFinished") {
    const r = bytes.get(m.params.requestId);
    if (r) r.n = Math.max(r.n, m.params.encodedDataLength || 0);
  }
});
await b.cmd("Network.enable");
await b.cmd("Network.setCacheDisabled", { cacheDisabled: true });
if (rtt) await b.cmd("Network.emulateNetworkConditions", { offline: false, latency: rtt, downloadThroughput: -1, uploadThroughput: -1 });

const t0 = Date.now();
await b.goto(url!, { width: 390, waitMs: 8000 });
const liveMs = liveAt ? liveAt - t0 : NaN;
const nav = await b.eval<any>(`(() => { const e = performance.getEntriesByType("navigation")[0]; return { transfer: e.transferSize, body: e.encodedBodySize, decoded: e.decodedBodySize, ttfb: Math.round(e.responseStart), done: Math.round(e.responseEnd), dcl: Math.round(e.domContentLoadedEventEnd) }; })()`);
await Bun.sleep(3000);
const sse = [...bytes.values()].filter((r) => r.url.includes("/events")).reduce((a, r) => a + r.n, 0);
const kb = (x: number) => `${(x / 1024).toFixed(1)} KB`;
console.log(`url      ${url}${rtt ? `   (emulated RTT ${rtt} ms)` : ""}`);
console.log(`load     document ${kb(nav.transfer)} on the wire (${kb(nav.decoded)} html) · TTFB ${nav.ttfb} ms · html done ${nav.done} ms · DOMContentLoaded ${nav.dcl} ms · live after ${liveMs} ms`);
console.log(`stream   first ~3 s of /events: ${kb(sse)}`);

await b.eval(`(() => {
  const L = (window.__lat = { t0: 0, act: 0, done: [], want: null, v0: null });
  const root = document.getElementById("aui-root");
  const f = window.fetch;
  window.fetch = function (u) {
    const p = f.apply(this, arguments);
    if (String(u).endsWith("/act")) { const s = L.t0; p.then(() => { if (L.t0 === s) L.act = performance.now() - s; }); }
    return p;
  };
  document.addEventListener("pointerdown", () => { L.t0 = performance.now(); L.act = 0; L.v0 = root.getAttribute("data-v"); }, true);
  new MutationObserver(() => {
    if (L.t0 && L.want && L.want()) { L.done.push({ total: performance.now() - L.t0, act: L.act }); L.t0 = 0; L.want = null; }
  }).observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
})()`);

const [rname, rvals] = radio ? radio.split("=") : [];
let values = rvals ? rvals.split(",") : ["B", "A"];
let taps = n;
if (radio) {
  // start with the value that is not selected and tap an even number of times, so the page ends where it started
  const cur = await b.eval<string | null>(`(document.querySelector(${JSON.stringify(`input[name=${JSON.stringify(rname)}][checked]`)}) || {}).value || null`);
  if (cur === values[0]) values = [values[1]!, values[0]!];
  taps = n + (n % 2);
}
for (let i = 0; i < taps; i++) {
  const want = values[i % 2]!;
  const sel = radio ? `input[name=${JSON.stringify(rname)}][value=${JSON.stringify(want)}]` : "button[name=toggle]";
  const pred = radio
    ? `() => document.getElementById("aui-root").getAttribute("data-v") !== window.__lat.v0 && document.querySelector(${JSON.stringify(sel)}).hasAttribute("checked")`
    : `() => document.getElementById("which").textContent === ${JSON.stringify(want)}`;
  const pos = await b.eval<{ x: number; y: number } | null>(`(() => {
    let el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el = el.closest("label") || el.parentElement;
    el.scrollIntoView({ block: "center" });
    window.__lat.want = ${pred};
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!pos) throw new Error(`no element ${sel}`);
  for (const type of ["mousePressed", "mouseReleased"]) await b.cmd("Input.dispatchMouseEvent", { type, x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  const until = Date.now() + 5000;
  while (Date.now() < until && (await b.eval<number>("window.__lat.t0"))) await Bun.sleep(20);
  await Bun.sleep(250 + Math.random() * 250);
}
const res = await b.eval<{ total: number; act: number }[]>("window.__lat.done");
const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]!) : NaN;
};
const tot = res.map((r) => r.total);
const act = res.map((r) => r.act).filter((x) => x > 0);
console.log(`taps     ${res.length}/${taps} measured`);
console.log(`         tap → /act answered   median ${q(act, 0.5)} ms · p90 ${q(act, 0.9)} ms`);
console.log(`         tap → screen updated  median ${q(tot, 0.5)} ms · p90 ${q(tot, 0.9)} ms · max ${Math.round(Math.max(...tot))} ms`);
await b.close();
server?.kill();
process.exit(res.length === taps ? 0 : 1);
