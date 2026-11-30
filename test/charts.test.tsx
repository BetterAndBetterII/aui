import { test, expect, afterEach } from "bun:test";
import { normalize, innerHtml } from "../src/render";
import { setLang } from "../src/i18n";
import { LineChart, Sparkline, BarChart, seriesColor } from "../src/components";
import { Heatmap, SegmentBar, WeekView } from "../src/viz";
import { Gauge, GaugeRow, gaugeZone, gaugeText, Donut, foldParts, HBars, VBars, Funnel, Treemap, squarify, Sankey, sankeyLayout, Legend } from "../src/charts";

const html = (x: any) => innerHtml(normalize(x).root);
const count = (s: string, needle: string | RegExp) => (typeof needle === "string" ? s.split(needle).length - 1 : (s.match(needle) ?? []).length);
afterEach(() => setLang(undefined));

test("gauge zones: warn / bad thresholds, invert, null and no thresholds", () => {
  expect(gaugeZone(19, { warn: 70, bad: 90 })).toBe("good");
  expect(gaugeZone(70, { warn: 70, bad: 90 })).toBe("warn");
  expect(gaugeZone(84, { warn: 62, bad: 81 })).toBe("bad");
  expect(gaugeZone(5, { bad: 8 })).toBe("good");
  expect(gaugeZone(9, { bad: 8 })).toBe("bad");
  expect(gaugeZone(5, { warn: 20, bad: 10, invert: true })).toBe("bad");
  expect(gaugeZone(15, { warn: 20, bad: 10, invert: true })).toBe("warn");
  expect(gaugeZone(50, { warn: 20, bad: 10, invert: true })).toBe("good");
  expect(gaugeZone(null, { warn: 1, bad: 2 })).toBe("neutral");
  expect(gaugeZone(50)).toBe("neutral");
  expect(gaugeText(9.94)).toBe("9.9");
  expect(gaugeText(0.09)).toBe("0.1");
  expect(gaugeText(98.6)).toBe("99");
  expect(gaugeText(4)).toBe("4");
});

test("gauge colours the arc and the number by zone; null shows — and no arc; mute is grey", () => {
  const bad = html(<Gauge label="内存" value={84} warn={62} bad={81} unit="%" />);
  expect(bad).toContain('data-zone="bad"');
  expect(bad).toContain("stroke:var(--aui-bad)");
  expect(bad).toContain("text-bad-ink");
  expect(bad).toContain("stroke-dasharray:84 100");
  const warn = html(<Gauge label="CPU" value={75} warn={70} bad={90} unit="%" />);
  expect(warn).toContain("text-warn-ink");
  const good = html(<Gauge label="CPU" value={19} warn={70} bad={90} unit="%" />);
  expect(good).toContain('data-zone="good"');
  expect(good).not.toContain("text-good-ink"); // green arc, plain number
  const none = html(<Gauge label="Swap" value={null} warn={4} bad={8} />);
  expect(none).toContain("—");
  expect(none).not.toContain('class="arc"');
  expect(none).not.toContain('class="dot"');
  const mute = html(<Gauge label="磁盘" value={99} warn={90} bad={97} mute />);
  expect(mute).toContain('data-zone="muted"');
  expect(mute).toContain("stroke:var(--aui-fg3)");
  expect(mute).not.toContain("text-bad-ink");
  // value over max is clamped, show overrides the text, thresholds go into the tip
  const over = html(<Gauge label="Swap" value={26} max={20} warn={4} bad={8} show="26" unit="G" />);
  expect(over).toContain("stroke-dasharray:100 100");
  expect(over).toContain(">26<");
  expect(over).toMatch(/data-tip="Swap 26G\nwarn 4G · limit 8G"/);
  const mini = html(<Gauge size="mini" label="CPU" value={12} warn={70} bad={90} />);
  expect(mini).not.toContain("<span");
  expect(html(<GaugeRow><Gauge label="a" value={1} /></GaugeRow>)).toContain("grid-cols-4 @[26rem]:grid-cols-5");
});

test("donut folds more than 5 parts into a grey 「其他」 and keeps the total", () => {
  setLang("zh");
  const parts = [7, 6, 5, 4, 3, 2, 1].map((v, i) => ({ label: `p${i}`, value: v }));
  const f = foldParts(parts, 5);
  expect(f).toHaveLength(5);
  expect(f[4]!.label).toBe("其他（3 项）");
  expect(f[4]!.value).toBe(6);
  expect(f.reduce((a, p) => a + p.value, 0)).toBe(28);
  expect(foldParts(parts.slice(0, 5), 5)).toHaveLength(5);
  const out = html(<Donut parts={parts} center="28" />);
  expect(count(out, /<circle class="aui-mark"/g)).toBe(5);
  expect(out).toContain("其他（3 项）");
  expect(out).toContain("var(--aui-fg3)");
  expect(out).toContain(">28<");
});

test("hbars: threshold marks colour the bars past them; null shows — with no bar; top 5", () => {
  const rows = [{ label: "a", value: 85 }, { label: "b", value: 95 }, { label: "c", value: 40 }, { label: "d", value: null }, { label: "e", value: 1 }, { label: "f", value: 2 }];
  const out = html(<HBars rows={rows} max={100} format={(n) => `${n}%`} marks={[{ at: 80, tone: "warn", label: "黄线 80%" }, { at: 90, tone: "bad", label: "红线 90%" }]} />);
  expect(out).toContain("background:var(--aui-warn)");
  expect(out).toContain("background:var(--aui-bad)");
  expect(out).toContain("text-warn-ink");
  expect(out).toContain("text-bad-ink");
  expect(out).toContain("width:0%");
  expect(out).toContain("—");
  expect(out).not.toContain(">f<");
  expect(out).toContain("黄线 80%");
});

test("vbars: stacked totals in tips, only marked bars carry a value, baseline line and label", () => {
  const out = html(
    <VBars labels={["一", "二", "三"]} series={[{ name: "x", data: [1, 2, null] }, { name: "y", data: [3, 4, null] }]} mark={[1]} baseline={{ value: 5, label: "平均" }} />,
  );
  expect(out).toContain('data-tip="一 · 4\nx 1 · y 3\n平均 5"');
  expect(out).toContain('data-tip="三 · —');
  expect(count(out, "font-strong whitespace-nowrap tabular-nums text-fg")).toBe(1);
  expect(out).toContain("stroke-dasharray=\"4 4\"");
  expect(out).toMatch(/平均<span class="font-med text-fg tabular-nums">5</); // named in the legend …
  expect(html(<VBars labels={["a"]} series={{ name: "x", data: [1] }} baseline={{ value: 5, label: "平均" }} legend={false} />)).toContain("平均 5"); // … or at its end
  const grouped = html(<VBars labels={["a"]} series={[{ name: "x", data: [1] }, { name: "y", data: [2] }]} grouped />);
  expect(grouped).toContain("height:50%");
  expect(grouped).toContain("height:100%");
});

test("treemap layout fills the box exactly, without overlaps", () => {
  const vals = [4158, 975, 1087, 505, 469, 453, 1254, 30, 12];
  const W = 358, H = 200;
  const rs = squarify(vals, W, H);
  expect(rs).toHaveLength(vals.length);
  const area = rs.reduce((a, r) => a + r.w * r.h, 0);
  expect(Math.abs(area - W * H)).toBeLessThan(1e-6 * W * H);
  const total = vals.reduce((a, v) => a + v, 0);
  for (const r of rs) {
    expect(r.x).toBeGreaterThanOrEqual(-1e-9);
    expect(r.y).toBeGreaterThanOrEqual(-1e-9);
    expect(r.x + r.w).toBeLessThanOrEqual(W + 1e-6);
    expect(r.y + r.h).toBeLessThanOrEqual(H + 1e-6);
    expect(Math.abs(r.w * r.h - (vals[r.i]! / total) * W * H)).toBeLessThan(1e-6 * W * H);
  }
  for (let i = 0; i < rs.length; i++)
    for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i]!, b = rs[j]!;
      const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      expect(ix > 1e-6 && iy > 1e-6).toBe(false);
    }
  expect(squarify([0, -1], 10, 10)).toEqual([]);
  const out = html(<Treemap parts={vals.map((v, i) => ({ label: `t${i}`, value: v }))} />);
  expect(count(out, "aui-tm-tile")).toBe(8); // 7 biggest + 「Other (2)」
  expect(out).toContain("Other (2)");
  expect(count(html(<Treemap max={12} parts={vals.map((v, i) => ({ label: `t${i}`, value: v }))} />), "aui-tm-tile")).toBe(9);
});

test("sankey: node value = max(in, out); bands fill their nodes exactly (value conserved)", () => {
  const columns = [["devbox", "iq", "mac"], ["Atlas", "评测", "其他"], ["opus", "sonnet"]];
  const flows: [string, string, number][] = [
    ["devbox", "Atlas", 4158], ["devbox", "其他", 625], ["iq", "评测", 1352], ["iq", "其他", 271], ["mac", "其他", 419],
    ["Atlas", "opus", 4000], ["Atlas", "sonnet", 158], ["评测", "opus", 1352], ["其他", "sonnet", 1315],
    ["devbox", "opus", 99], // skips a column: ignored
  ];
  const H = 220;
  const { nodes, links } = sankeyLayout(columns, flows, H);
  expect(links).toHaveLength(9);
  for (const n of Object.values(nodes)) {
    expect(n.value).toBe(Math.max(n.in, n.out));
    expect(n.y).toBeGreaterThanOrEqual(-1e-9);
    expect(n.y + n.h).toBeLessThanOrEqual(H + 1e-6);
    const out = links.filter((l) => l.from === n.id), inn = links.filter((l) => l.to === n.id);
    if (n.col > 0 && n.col < 2) expect(n.in).toBe(n.out); // middle column: what comes in goes out
    if (out.length) {
      expect(out.reduce((a, l) => a + l.th, 0)).toBeCloseTo(n.h * (n.out / n.value), 6);
      for (const l of out) expect(l.y0 >= n.y - 1e-9 && l.y0 + l.th <= n.y + n.h + 1e-6).toBe(true);
    }
    if (inn.length) for (const l of inn) expect(l.y1 >= n.y - 1e-9 && l.y1 + l.th <= n.y + n.h + 1e-6).toBe(true);
  }
  const out = html(<Sankey columns={columns} flows={flows} />);
  expect(count(out, /class="aui-mark aui-band"/g)).toBe(9);
  expect(out).toContain('data-tip="devbox → Atlas · 4,158"');
});

test("funnel: conversion from the previous step; pending steps are dashed with no number", () => {
  setLang("zh");
  const out = html(<Funnel steps={[{ label: "会话", value: 30 }, { label: "有提交", pending: "要新数据" }, { label: "开 PR", value: 17 }, { label: "合入", value: 16 }]} />);
  expect(out).toContain(">57%<");
  expect(out).toContain(">94%<");
  expect(out).toContain("border-dashed");
  expect(out).toContain("要新数据");
  expect(out).toContain('data-tip="合入 · 16 · 上一步的 94%"');
});

test("line chart: baseline is dashed, end labels, stacked areas sum up, tips per point", () => {
  const out = html(
    <LineChart labels={["a", "b", "c"]} series={[{ name: "x", data: [1, 2, 3] }, { name: "y", data: [4, 5, 6] }]} stacked baseline={{ name: "平均", data: 4 }} endLabel />,
  );
  expect(out).toContain('stroke-dasharray="5 4"');
  expect(out).toContain('fill-opacity="0.8"');
  expect(out).toContain(">10<"); // stacked total (9) sets the axis, not the biggest single series (6)
  expect(out).toContain('data-tip="c\nx 3\ny 6\n平均 4"');
  expect(out).toMatch(/font-strong text-fg" style="top:[\d.]+px">9</); // stacked: one label, the total
  expect(out).not.toMatch(/font-strong text-fg" style="top:[\d.]+px">3</);
  // old usage still works
  const old = html(<LineChart series={{ name: "load", data: [0.2, 0.5, null, 0.4] }} area marks={[{ value: 1, label: "limit" }]} />);
  expect(old).toContain("limit");
  expect(old).toContain('fill-opacity="0.12"');
});

test("sparkline: fixed width with an end dot; bar chart keeps — for null", () => {
  const s = html(<Sparkline data={[1, 3, 2]} width={56} height={20} tone="warn" />);
  expect(s).toContain('width="56"');
  expect(s).toContain("<circle");
  expect(html(<Sparkline data={[1]} />)).toBe("");
  const b = html(<BarChart data={[{ label: "a", value: null }, { label: "b", value: 2 }]} />);
  expect(b).toContain("—");
  expect(b).toContain('data-tip="a · —"');
  expect(seriesColor(4)).toBe("var(--aui-s7)");
});

test("no chart text under 12 px", () => {
  const out = html(
    <div>
      <LineChart labels={["a", "b"]} series={{ name: "x", data: [1, 2] }} marks={[{ value: 1, label: "m" }]} endLabel />
      <BarChart data={[{ label: "a", value: 1 }]} vertical />
      <Gauge label="g" value={1} />
      <Gauge label="g" value={1} size="lg" />
      <Donut parts={[{ label: "a", value: 1 }]} center="1" sub="x" size={90} />
      <HBars rows={[{ label: "a", value: 1, spark: [1, 2] }]} avg={{ value: 1 }} />
      <VBars labels={["a"]} series={{ name: "x", data: [1] }} mark={[0]} baseline={{ data: [1], label: "b" }} />
      <Funnel steps={[{ label: "a", value: 1 }]} />
      <Treemap parts={[{ label: "a", value: 1 }]} />
      <Sankey columns={[["a"], ["b"]]} flows={[["a", "b", 1]]} />
      <Legend items={[{ name: "a" }, { name: "b", dashed: true }]} />
      <Heatmap rows={["r"]} cols={["c"]} cells={[[1]]} legend={["lo", "hi"]} />
      <SegmentBar parts={[{ label: "a", value: 1 }]} />
      <WeekView days={[Date.UTC(2026, 0, 5)]} events={[{ start: Date.UTC(2026, 0, 5, 9), end: Date.UTC(2026, 0, 5, 10), title: "e" }, { start: Date.UTC(2026, 0, 5), end: Date.UTC(2026, 0, 6), title: "all" }]} slots={[{ start: Date.UTC(2026, 0, 5, 12), end: Date.UTC(2026, 0, 5, 13), label: "s" }]} now={0} />
    </div>,
  );
  const small = [...out.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g), ...out.matchAll(/font-size[:=]"?(\d+(?:\.\d+)?)px/g)].map((m) => +m[1]!).filter((n) => n < 12);
  expect(small).toEqual([]);
  expect(out).not.toContain("<text");
});
