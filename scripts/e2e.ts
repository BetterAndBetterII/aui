// End-to-end test: real headless-Chrome taps on examples/decisions.tsx, served by the compiled binary.
// Verifies server callbacks ran (page state) and that `aui wait` / `aui actions` see the human's actions.
//   bun scripts/e2e.ts [path/to/aui]
import { mkdtempSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launch } from "../src/shot";

const bin = resolve(process.argv[2] ?? "dist/aui");
const home = mkdtempSync(join(tmpdir(), "aui-e2e-"));
const pages = join(home, "pages");
mkdirSync(pages);
cpSync(join(import.meta.dir, "../examples/decisions.tsx"), join(pages, "decisions.tsx"));
// undo windows: a card decision with onUndo (aui wait hands it out only after the window, never if undone)
await Bun.write(
  join(pages, "undo.tsx"),
  `import { Decision, state } from "aui";
export const lang = "zh";
const picked = state<string | null>("picked", null);
export default () => <Decision layout="card" id="q-u" title="Ship it?" options={[{ value: "yes", label: "Ship", primary: true }, { value: "no", label: "Wait" }]} context={{ project: "e2e" }} onPick={(v) => picked.set(v)} onUndo={() => picked.set(null)} />;
`,
);
// MonthView: fixed dates so the checks don't depend on today; onPick makes each day a logged action
await Bun.write(
  join(pages, "cal.tsx"),
  `import { MonthView, state } from "aui";
export const lang = "zh";
const n = state("n", 0);
const events = () => [
  { id: "a", date: "2026-12-04", title: "WePC", value: "AUD 19.90", tone: "warn" as const, group: "manual" },
  { id: "b", date: "2026-12-18", title: "Notion", value: "$" + (10 + n.value), group: "card" },
  { id: "c", date: "2026-12-18", title: "Figma", value: "$15", group: "card" },
  { id: "d", date: "2027-01-01", title: "OVH", value: "€409.95", group: "card" },
];
export default () => <MonthView name="bill" month="2026-12" today="2026-12-04" events={events()} groups={{ card: { label: "银行卡", color: "s1" }, manual: { label: "手动付", color: "s2" } }} onPick={() => {}} />;
`,
);
const env = { ...process.env, AUI_HOME: home, AUI_CHROME_LIBS: process.env.AUI_CHROME_LIBS ?? join(process.env.HOME!, ".aui/chrome-libs") };
const port = 7899;
const run = async (args: string[]) => {
  const p = Bun.spawn([bin, ...args], { env, stdout: "pipe", stderr: "pipe" });
  const [o, e] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  await p.exited;
  return (o + e).trim();
};
let failures = 0;
const ok = (cond: any, msg: string) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};

console.log(`$ aui serve ${pages} --port ${port} --host 127.0.0.1   (AUI_HOME=${home})`);
const server = Bun.spawn([bin, "serve", pages, "--port", String(port), "--host", "127.0.0.1"], { env, stdout: "inherit", stderr: "inherit" });
for (let i = 0; i < 50; i++) {
  if (await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok).catch(() => false)) break;
  await Bun.sleep(200);
}
await Bun.sleep(1000);

// an "Agent" waiting for the human's pick, started before anything is clicked
const waiter = Bun.spawn([bin, "wait", "--page", "decisions", "--name", "release-window", "--timeout", "60s"], { env, stdout: "pipe", stderr: "pipe" });

const b = await launch();
const tap = async (selector: string) => {
  const r = await b.eval<{ x: number; y: number } | null>(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({block: "center"}); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!r) throw new Error(`no element ${selector}`);
  for (const type of ["mousePressed", "mouseReleased"]) await b.cmd("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
  await Bun.sleep(600);
};
const type = async (selector: string, text: string) => {
  await tap(selector);
  await b.cmd("Input.insertText", { text });
};
const state = async () => JSON.parse(await run(["data", "get", "decisions"]));

try {
  await b.goto(`http://127.0.0.1:${port}/p/decisions`);
  ok(await b.eval("document.querySelectorAll('form[data-aui-submit]').length >= 3"), "page rendered with decision forms");

  // 1) decision with a note
  await tap(`form[data-aui-submit] details summary`); // "+ add a note" toggle
  await type(`form[data-aui-submit] textarea[name=note]`, "ship it, I'll watch the dashboards");
  await tap(`button[name=choice][value=tuesday]`);
  const waited = (await new Response(waiter.stdout).text()).trim();
  await waiter.exited;
  console.log(`\n$ aui wait --page decisions --name release-window\n${waited}\n`);
  const w = JSON.parse(waited || "{}");
  ok(w.value === "tuesday" && w.values?.note?.includes("ship it"), "aui wait returned the pick and the note");
  let s = await state();
  ok(s.chosen?.["release-window"]?.value === "tuesday", "server callback stored the decision (page state)");
  ok(await b.eval(`!!document.querySelector("[aria-label=Decided]") && document.body.innerText.includes("Tuesday 10:00")`), "browser shows the decided card (patched by SSE)");

  // 2) multi-select chips fire immediately
  await tap(`input[name="nightly-checks"][value="e2e"] + span`);
  s = await state();
  ok(JSON.stringify(s["nightly-checks"]) === JSON.stringify(["tests", "lint", "e2e"]), `multi-select saved: ${JSON.stringify(s["nightly-checks"])}`);

  // 3) form with textarea + radio
  await type(`form[data-aui-submit=""] textarea[name=text], textarea[name=text]`, "skip e2e on Sunday");
  await tap(`input[name=priority][value=urgent] + span`);
  await tap(`form textarea[name=text]`);
  await b.eval(`document.querySelector('textarea[name=text]').closest('form').querySelector('button[type=submit]').scrollIntoView({block:"center"})`);
  await tap(`textarea[name=text] ~ div button[type=submit], form:has(textarea[name=text]) button[type=submit]`);
  s = await state();
  ok(s.notes?.[0]?.text === "skip e2e on Sunday" && s.notes?.[0]?.priority === "urgent", `form submitted: ${JSON.stringify(s.notes?.[0])}`);

  // 4) confirm dialog: cancel first (nothing must run), then confirm
  const before = (await run(["actions", "--page", "decisions", "--json", "--limit", "100"])).split("\n").length;
  await tap(`button[data-aui-confirm^="Post the release notes"]`);
  ok(await b.eval(`!!document.querySelector('.aui-sheet')`), "confirm dialog shown before an outbound action");
  await tap(`.aui-sheet .x`);
  const afterCancel = (await run(["actions", "--page", "decisions", "--json", "--limit", "100"])).split("\n").length;
  ok(before === afterCancel && !(await state()).announced, "cancel: callback did not run, nothing logged");
  await tap(`button[data-aui-confirm^="Post the release notes"]`);
  await tap(`.aui-sheet .ok`);
  ok(typeof (await state()).announced === "number", "confirm: callback ran");

  // 5) second decision via plain button
  await tap(`button[name=choice][value=quarantine]`);
  await b.shot(join(home, "decisions-after.png"));
  console.log(`\nscreenshot after interactions: ${join(home, "decisions-after.png")}`);

  const actions = await run(["actions", "--page", "decisions"]);
  console.log(`\n$ aui actions --page decisions\n${actions}\n`);
  ok(actions.includes("release-window") && actions.includes("nightly-checks") && actions.includes("agent-note") && actions.includes("flaky-test"), "aui actions lists every interaction");

  // 6) transfer size: gzip for the page, no second copy of the page on the live stream
  const base = `http://127.0.0.1:${port}/p/decisions`;
  const raw = await fetch(base, { headers: { "accept-encoding": "gzip" }, decompress: false } as any);
  const zipped = (await raw.arrayBuffer()).byteLength;
  const plain = (await (await fetch(base, { headers: { "accept-encoding": "identity" } })).text()).length;
  ok(raw.headers.get("content-encoding") === "gzip" && zipped < plain / 3, `page is gzipped: ${zipped} B on the wire for ${plain} B of HTML`);
  const firstEvents = async (q: string) => {
    const r = await fetch(`${base}/events${q}`, { headers: { "accept-encoding": "identity" } });
    const rd = r.body!.getReader();
    let txt = "";
    const until = Date.now() + 1500;
    while (Date.now() < until && !txt.includes("event: status")) {
      const c = await Promise.race([rd.read(), Bun.sleep(300).then(() => null)]);
      if (c && !c.done) txt += new TextDecoder().decode(c.value);
    }
    rd.cancel();
    return txt;
  };
  const doc = await (await fetch(base)).text();
  const v = /data-v="(\d+)"/.exec(doc)![1], e = /data-e="(\d+)"/.exec(doc)![1];
  ok(!(await firstEvents(`?v=${v}&e=${e}`)).includes("event: full"), "live stream skips the full page when the browser already shows this version");
  ok((await firstEvents(`?v=${v}&e=1`)).includes("event: full"), "live stream sends the full page after a page restart (other epoch)");
  const gzStream = await fetch(`${base}/events`, { headers: { "accept-encoding": "gzip" }, decompress: false } as any);
  ok(gzStream.headers.get("content-encoding") === "gzip", "live stream is gzipped (flushed per event)");
  gzStream.body?.cancel();

  // 7) undo windows: `aui wait` returns a pick only after its window; an undone pick never; cid resends are logged once
  const lastSeqNow = async () => Math.max(0, ...(await run(["actions", "--json", "--limit", "1000"])).split("\n").filter(Boolean).map((l) => JSON.parse(l).seq));
  const waitFor = (args: string[]) => {
    const p = Bun.spawn([bin, "wait", "--page", "undo", "--name", "q-u", ...args], { env, stdout: "pipe", stderr: "pipe" });
    let exited: number | null = null;
    p.exited.then((c) => (exited = c));
    return { p, code: () => exited, out: async () => (await new Response(p.stdout).text()).trim() };
  };
  await b.goto(`http://127.0.0.1:${port}/p/undo`);
  let since = await lastSeqNow();
  const w1 = waitFor(["--since", String(since), "--timeout", "30s"]);
  const t1 = Date.now();
  await tap(`button.aui-qopt[value=yes]`);
  ok(await b.eval(`!!document.querySelector(".aui-utoast:not([hidden]) .undo:not([hidden])")`), "undo toast with 撤销 shown after the pick");
  await Bun.sleep(2000);
  ok(w1.code() === null, "aui wait has not returned inside the undo window");
  const nowOut = await run(["wait", "--page", "undo", "--name", "q-u", "--since", String(since), "--now", "--timeout", "3s", "--quiet"]);
  ok(JSON.parse(nowOut || "{}").value === "yes", "aui wait --now returns the pick at once");
  await w1.p.exited;
  const got1 = JSON.parse((await w1.out()) || "{}");
  ok(got1.value === "yes" && got1.values?.project === "e2e" && Date.now() - t1 >= 5000, `aui wait returned the pick after the window (${Math.round((Date.now() - t1) / 100) / 10}s)`);

  await b.goto(`http://127.0.0.1:${port}/p/undo`);
  await run(["data", "set", "undo", "picked", "null"]);
  await Bun.sleep(600);
  since = await lastSeqNow();
  const w2 = waitFor(["--since", String(since), "--timeout", "10s"]);
  await tap(`button.aui-qopt[value=no]`);
  await tap(`.aui-utoast .undo`);
  await w2.p.exited;
  ok(w2.code() === 2, "an undone pick is never returned by aui wait (timed out)");
  const listed = await run(["actions", "--page", "undo", "--since", String(since)]);
  console.log(`\n$ aui actions --page undo --since ${since}\n${listed}\n`);
  ok(/q-u .*value="no".*UNDONE/.test(listed) && /undo:q-u/.test(listed), "aui actions lists the undone pick (UNDONE) and the undo:<id> action");

  const html = await (await fetch(`http://127.0.0.1:${port}/p/undo/html`)).json();
  const h = /data-aui-submit="([^"]+)"/.exec(html.html)![1];
  const body = JSON.stringify({ h, v: html.v, value: "yes", values: { choice: "yes", project: "e2e" }, cid: "e2e-replay-1" });
  const before2 = (await run(["actions", "--page", "undo", "--json", "--limit", "1000"])).split("\n").filter(Boolean).length;
  const r1 = await (await fetch(`http://127.0.0.1:${port}/p/undo/act`, { method: "POST", headers: { "content-type": "application/json" }, body })).json();
  const r2 = await (await fetch(`http://127.0.0.1:${port}/p/undo/act`, { method: "POST", headers: { "content-type": "application/json" }, body })).json();
  const after2 = (await run(["actions", "--page", "undo", "--json", "--limit", "1000"])).split("\n").filter(Boolean).length;
  ok(r1.ok && r2.replay && r1.seq === r2.seq && after2 === before2 + 1, "same cid sent twice: one log record, the resend gets the first result");

  // MonthView: tap a day → its rows (browser state, hash) + an onPick action; › and a swipe change the month
  await b.goto(`http://127.0.0.1:${port}/p/cal`);
  const calDay = () => b.eval<string>(`document.querySelector('.aui-mv-day[data-on]')?.getAttribute('data-mv-day') ?? ""`);
  ok((await calDay()) === "2026-12-04" && (await b.eval(`document.querySelectorAll('.aui-mv-month[data-on] .aui-mv-c').length`)) === 42, "calendar: 6 × 7 days, today's rows shown first");
  since = await lastSeqNow();
  const calWait = Bun.spawn([bin, "wait", "--page", "cal", "--name", "bill", "--since", String(since), "--timeout", "20s"], { env, stdout: "pipe", stderr: "pipe" });
  await tap(`.aui-mv-month[data-on] .aui-mv-c[data-mv-date="2026-12-18"]:not([data-out])`);
  ok((await calDay()) === "2026-12-18" && (await b.eval(`document.querySelectorAll('.aui-mv-day[data-on] [data-aui=item]').length`)) === 2 && (await b.eval("location.hash")) === "#bill=2026-12-18", "calendar: tapping 18 shows its 2 rows, #bill=2026-12-18");
  await calWait.exited;
  ok(JSON.parse((await new Response(calWait.stdout).text()).trim() || "{}").value === "2026-12-18", "calendar: onPick reached aui wait (name bill, value 2026-12-18)");
  await tap(`[data-mv-step="1"]`);
  ok((await b.eval(`document.querySelector('.aui-mv-month[data-on]').getAttribute('data-mv-month')`)) === "2027-01" && (await calDay()) === "2027-01-01", "calendar: › opens January with its first bill picked");
  const gr = await b.eval<{ x: number; y: number; w: number }>(`(() => { const r = document.querySelector('.aui-mv-months').getBoundingClientRect(); return { x: r.x + r.width * 0.2, y: r.y + r.height / 2, w: r.width }; })()`);
  await b.cmd("Input.dispatchMouseEvent", { type: "mousePressed", x: gr.x, y: gr.y, button: "left", clickCount: 1 });
  await b.cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x: gr.x + gr.w * 0.3, y: gr.y, button: "left", buttons: 1 });
  await b.cmd("Input.dispatchMouseEvent", { type: "mouseReleased", x: gr.x + gr.w * 0.6, y: gr.y, button: "left", clickCount: 1 });
  await Bun.sleep(500);
  ok((await b.eval(`document.querySelector('.aui-mv-month[data-on]').getAttribute('data-mv-month')`)) === "2026-12", "calendar: swiping right goes back to December");
  await tap(`.aui-mv-month[data-on] .aui-mv-c[data-mv-date="2026-12-18"]:not([data-out])`);
  await run(["data", "set", "cal", "n", "7"]); // the server re-renders that day's rows
  await Bun.sleep(800);
  ok((await calDay()) === "2026-12-18" && (await b.eval(`document.querySelector('.aui-mv-day[data-on]').innerText.includes("$17")`)), "calendar: a server re-render patches the rows and keeps the browser's day");
} finally {
  await b.close();
  server.kill("SIGTERM");
  await server.exited;
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nall e2e checks passed");
process.exit(failures ? 1 : 0);
