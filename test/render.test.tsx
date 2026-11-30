import { test, expect } from "bun:test";
import { normalize, diff, html, innerHtml } from "../src/render";
import { parseInterval } from "../src/runtime";
import { Card, Metric, Table, LineChart } from "../src/components";

test("renders escaped html and collects classes", () => {
  const out = normalize(<div class="p-2 text-fg">{"<b>&"}</div>);
  expect(innerHtml(out.root)).toBe('<div class="p-2 text-fg">&lt;b&gt;&amp;</div>');
  expect([...out.classes]).toEqual(["p-2", "text-fg"]);
});

test("handlers get stable path ids and log names", () => {
  const view = (n: number) => (
    <div>
      <span>{n}</span>
      <button name="go" onClick={() => {}}>Go</button>
    </div>
  );
  const a = normalize(view(1)), b = normalize(view(2));
  expect([...a.handlers.keys()]).toEqual([...b.handlers.keys()]);
  const h = [...a.handlers.values()][0]!;
  expect(h.kind).toBe("click");
  expect(h.name).toBe("go");
  expect(h.label).toBe("Go");
});

test("diff replaces only the changed subtree", () => {
  const view = (n: number) => (
    <div>
      <p class="a">same</p>
      <p class="b">value {n}</p>
    </div>
  );
  const ops = diff(normalize(view(1)).root, normalize(view(2)).root)!;
  expect(ops).toHaveLength(1);
  expect(ops[0]!.p).toEqual([0, 1]);
  expect(ops[0]!.h).toBe('<p class="b">value 2</p>');
});

test("diff returns [] for identical trees and null when root shape changes", () => {
  expect(diff(normalize(<i>x</i>).root, normalize(<i>x</i>).root)).toEqual([]);
  expect(diff(normalize(<i>x</i>).root, normalize([<i>x</i>, <b>y</b>]).root)).toBeNull();
});

test("tables get a tbody so client paths match the browser DOM", () => {
  const out = normalize(<table><tr><td>1</td></tr></table>);
  expect(html(out.root)).toContain("<table><tbody><tr>");
});

test("components render", () => {
  const out = normalize(
    <Card title="T">
      <Metric label="CPU" value={3} unit="%" />
      <Table columns={["a"]} rows={[{ a: 1 }]} />
      <LineChart series={{ name: "x", data: [0, 1, 1, 0] }} />
    </Card>,
  );
  const s = innerHtml(out.root);
  expect(s).toContain("CPU");
  expect(s).toContain("<svg");
  // tick labels are distinct even for tiny integer ranges
  const ticks = [...s.matchAll(/text-anchor="end">([^<]*)</g)].map((m) => m[1]);
  expect(new Set(ticks).size).toBe(ticks.length);
});

test("long sequences reserve a row for repeated lane names", async () => {
  const { Sequence } = await import("../src/diagram");
  const msgs = Array.from({ length: 22 }, (_, i) => ({ from: i % 2 ? "a" : "b", to: i % 2 ? "b" : "a", label: `m${i}` }));
  const s = innerHtml(normalize(<Sequence participants={[{ id: "a" }, { id: "b" }]} messages={msgs} />).root);
  const ys = (re: RegExp) => [...s.matchAll(re)].map((m) => +m[1]!);
  const msgY = ys(/<line x1="[\d.]+" x2="[\d.]+" y1="([\d.]+)"/g);
  const laneY = ys(/<g class="aui-lane" data-at="[\d.]+ ([\d.]+)"/g);
  expect(laneY.length).toBeGreaterThan(0);
  for (const ly of laneY) for (const my of msgY) expect(Math.abs(ly - my)).toBeGreaterThan(12);
});

test("parseInterval", () => {
  expect(parseInterval("500ms")).toBe(500);
  expect(parseInterval("5m")).toBe(300_000);
  expect(parseInterval("1.5h")).toBe(5_400_000);
  expect(() => parseInterval("soon")).toThrow();
});
