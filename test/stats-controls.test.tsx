import { test, expect, afterEach } from "bun:test";
import { normalize, innerHtml } from "../src/render";
import { setLang } from "../src/i18n";
import { Tracker, BarList, CategoryBar } from "../src/stats";
import { NumberInput, Stepper, PullRefresh, InfiniteList, snapNumber } from "../src/controls";
import clientControls from "../src/client-controls.js" with { type: "text" };

const win: any = {};
new Function("window", clientControls)(win);
const M = win.__auiControlsMath;
const html = (t: any) => innerHtml(normalize(t).root);
afterEach(() => setLang("en"));

test("Tracker: one block per period with its tip, tone colours, grey = no data, summary for screen readers", () => {
  const data = [{ tone: "good" as const, tip: "d1 ok" }, { tone: "bad" as const, tip: "d2 down" }, {}, { color: "#123456" }];
  const h = html(<Tracker data={data} title="API" value="99.9%" start="4 days ago" end="today" />);
  expect((h.match(/class="aui-mark /g) ?? []).length).toBe(4);
  expect(h).toContain('class="aui-mark min-w-0 flex-1 rounded-[2px] transition-opacity bg-good rounded-l-[4px]" data-tip="d1 ok"');
  expect(h).toContain('bg-bad" data-tip="d2 down"');
  expect(h).toContain("bg-fill-strong");
  expect(h).toContain('style="background:#123456"');
  expect(h).toContain('aria-label="1 ok, 1 down, 2 no data"');
  expect(h).toContain(">99.9%</span>");
  expect(h).toContain("<span>today</span>");
  // many blocks: thinner gaps on phones
  expect(html(<Tracker data={Array.from({ length: 90 }, () => ({ tone: "good" as const }))} />)).toContain("gap-px sm:gap-[2px]");
});

test("BarList: sorted, bar width relative to the largest, links / server picks", async () => {
  let picked = "";
  const t = <BarList data={[{ name: "b", value: 50 }, { name: "a", value: 200, icon: "globe" }, { name: "c", value: 0, key: "k-c" }]} onPick={(k) => (picked = k)} format={(n) => `${n} v`} />;
  const out = normalize(t);
  const h = innerHtml(out.root);
  expect(h.indexOf(">a<")).toBeLessThan(h.indexOf(">b<"));
  expect(h).toContain("width:100.0%");
  expect(h).toContain("width:25.0%");
  expect(h).toContain("width:1.0%");
  expect(h).toContain(">200 v");
  expect(h).toContain('value="k-c"');
  await [...out.handlers.values()][0]!.fn({ value: "a", seq: 1 });
  expect(picked).toBe("a");
  const links = html(<BarList sort={false} max={1} data={[{ name: "x", value: 1, href: "/x" }, { name: "y", value: 9 }]} />);
  expect(links).toContain('<a class="flex w-full min-w-0 items-center gap-3 rounded-[8px] text-left min-h-11 transition hover:bg-fill" href="/x">');
  expect(links).not.toContain(">y<");
});

test("CategoryBar: ranges by flex-grow, colours by tone / series, boundary ticks without collisions, marker", () => {
  const h = html(<CategoryBar values={[40, 30, 20, 10]} colors={["bad", "warn", "s1", "good"]} labels={["poor", "ok", "good", "great"]} marker={{ value: 74, label: "74", tip: "now 74" }} />);
  expect(h).toContain("flex-grow:40;flex-basis:0;background:var(--aui-bad)");
  expect(h).toContain("background:var(--aui-s1)");
  expect(h).toContain('data-tip="poor\n0 – 40"');
  expect(h).toContain('data-tip="now 74"');
  expect(h).toContain("left:74.0%");
  // 90 and 100 are 10 % apart: 90 is dropped so the end label stays readable
  const ticks = [...h.matchAll(/whitespace-nowrap[^"]*" style="left:([\d.]+)%">([\d,]+)</g)].map((m) => m[2]);
  expect(ticks).toEqual(["0", "40", "70", "100"]);
  expect(h).toContain(">great</span>");
  const d = html(<CategoryBar values={[1, 1, 1]} ticks={false} />);
  expect(d).toContain("var(--aui-good)");
  expect(d).toContain("var(--aui-warn)");
  expect(d).not.toContain("tabular-nums");
});

test("snapNumber and the browser's copy: clamp, step grid, decimals", () => {
  expect(snapNumber(7, 5, 0, 100)).toBe(5);
  expect(snapNumber(8, 5, 0, 100)).toBe(10);
  expect(snapNumber(0.30000000000000004, 0.1)).toBe(0.3);
  expect(snapNumber(-3, 1, 0)).toBe(0);
  expect(snapNumber(999, 1, 0, 10)).toBe(10);
  expect(snapNumber(NaN, 1, 2)).toBe(2);
  expect(snapNumber(4, 2, 1)).toBe(5); // grid counted from min: 1, 3, 5
  expect(M.snap(0.30000000000000004, 0.1)).toBe(0.3);
  expect(M.snap(8, 5, 0, 100)).toBe(10);
  expect(M.damp(0)).toBe(0);
  expect(M.damp(100)).toBe(50);
  expect(M.damp(1000)).toBe(140);
});

test("NumberInput / Stepper: − / + disabled at the bounds, unit, numeric keypad, onChange gets a snapped number", async () => {
  let got: number | null = null;
  const t = <NumberInput name="qty" label="Qty" value={0} min={0} max={10} step={2} unit="kg" onChange={(v) => (got = v)} hint="0–10" />;
  const out = normalize(t);
  const h = innerHtml(out.root);
  expect(h).toMatch(/data-aui="numberinput" class="aui-num" data-min="0" data-max="10" data-step="2" data-aui-change="[\d.]+c" data-aui-name="qty"/);
  expect(h).toContain('data-aui-num="-1" aria-label="Decrease" disabled=""');
  expect(h).not.toContain('data-aui-num="1" aria-label="Increase" disabled');
  expect(h).toContain('<input class="aui-num-in" type="text" inputmode="numeric" name="qty" value="0" aria-label="Qty" role="spinbutton" aria-valuenow="0" aria-valuemin="0" aria-valuemax="10"');
  expect(h).toContain('<span class="aui-num-unit">kg</span>');
  expect(h).toContain('<span class="text-tiny text-fg3">0–10</span>');
  await [...out.handlers.values()][0]!.fn({ value: "7", seq: 1 });
  expect(got).toBe(8);
  setLang("zh");
  const s = html(<Stepper name="n" value={9} max={9} step={0.5} />);
  expect(s).toContain('data-aui="stepper" class="aui-num aui-num-c"');
  expect(s).toContain('inputmode="decimal"');
  expect(s).toContain('aria-label="增加" disabled=""');
  expect(s).not.toContain("data-aui-change"); // a plain form field
});

test("PullRefresh: page refresh by default, a logged callback with onRefresh; desktop button; zh strings", async () => {
  setLang("zh");
  const p = html(<PullRefresh updated={Date.now() - 60_000}><div>c</div></PullRefresh>);
  expect(p).toContain('data-aui="pullrefresh" class="aui-ptr" data-mode="page"');
  expect(p).toContain('data-pull="下拉刷新" data-release="松开刷新" data-busy="正在刷新…"');
  expect(p).toContain('data-aui-ptr-btn=""');
  expect(p).toContain("更新于 ");
  expect(p).not.toContain("data-aui-ptr-go");
  let n = 0;
  const t = <PullRefresh onRefresh={() => n++} name="reload">x</PullRefresh>;
  const out = normalize(t);
  expect(innerHtml(out.root)).toContain('data-mode="action"');
  const hd = [...out.handlers.values()].find((x) => x.name === "reload")!;
  await hd.fn({ seq: 1 });
  expect(n).toBe(1);
});

test("InfiniteList: load-more action while there is more, end text after, own scroll box", async () => {
  let n = 0;
  const t = <InfiniteList hasMore count={20} height={300} onLoadMore={() => n++}><div>row</div></InfiniteList>;
  const out = normalize(t);
  const h = innerHtml(out.root);
  expect(h).toContain('class="aui-inf aui-inf-box" style="max-height:300px"');
  expect(h).toMatch(/<button type="button" class="aui-inf-more" data-aui-inf="" data-count="20" data-aui-click="[\d.]+c" data-aui-name="load-more">/);
  await [...out.handlers.values()][0]!.fn({ seq: 1 });
  expect(n).toBe(1);
  setLang("zh");
  const end = html(<InfiniteList hasMore={false} onLoadMore={() => {}}>x</InfiniteList>);
  expect(end).toContain('<div class="aui-inf-end">没有更多了</div>');
  expect(end).not.toContain("aui-inf-more");
});
