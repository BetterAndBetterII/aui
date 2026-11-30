import { test, expect, beforeEach } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize, innerHtml } from "../src/render";
import { Decision, Button } from "../src/components";
import { Deck, DeckCard, DeckNext, deckHref } from "../src/deck";
import { setLang } from "../src/i18n";
import { annotate, nextAction, readActions, type ActionRecord } from "../src/server";

const home = mkdtempSync(join(tmpdir(), "aui-deck-test-"));
process.env.AUI_HOME = home;
const log = (recs: Partial<ActionRecord>[]) => writeFileSync(join(home, "actions.jsonl"), recs.map((r) => JSON.stringify({ page: "p", kind: "submit", label: "", ok: true, ms: 1, ...r })).join("\n") + "\n");

beforeEach(() => setLang("zh"));

// ---------------------------------------------------------------- onUndo in render.ts

test("onUndo registers an undo handler named undo:<action> and gives the action an undo window", () => {
  const out = normalize(<button name="deploy" onClick={() => {}} onUndo={() => {}} undoText="已部署" undoMs={3000}>Deploy</button>);
  const hs = [...out.handlers.values()];
  const main = hs.find((x) => x.kind === "click")!, undo = hs.find((x) => x.kind === "undo")!;
  expect(main.name).toBe("deploy");
  expect(main.undoMs).toBe(3000);
  expect(undo.name).toBe("undo:deploy");
  expect(undo.undoMs).toBeUndefined();
  const html = innerHtml(out.root);
  expect(html).toContain('data-aui-undo="0.u"');
  expect(html).toContain('data-aui-undo-ms="3000"');
  expect(html).toContain('data-aui-undo-text="已部署"');
  expect(html).toContain('data-aui-undo-name="undo:deploy"');
  expect(html).toContain('data-aui-name="deploy"');
  expect(html).not.toContain("undoms"); // undo props never leak as plain attributes
});

test("without onUndo nothing changes (no undo window, no extra attributes on buttons)", () => {
  const out = normalize(<Button name="go" onPress={() => {}}>Go</Button>);
  const h = [...out.handlers.values()][0]!;
  expect(h.undoMs).toBeUndefined();
  expect(innerHtml(out.root)).not.toContain("data-aui-undo");
  const d = normalize(<Decision id="db" title="Run it?" options={["Run", "Wait"]} onPick={() => {}} />);
  expect(innerHtml(d.root)).not.toContain("data-aui-undo");
  expect([...d.handlers.values()].map((x) => x.name)).toEqual(["db"]);
});

test("Button onUndo uses the page's undoAction name and carries confirm title / action word", () => {
  const out = normalize(<Button name="post" onPress={() => {}} onUndo={() => {}} undoAction="undo:post-x" confirmTitle="发公告？" confirmOk="发">发</Button>);
  expect([...out.handlers.values()].find((x) => x.kind === "undo")!.name).toBe("undo:post-x");
  const html = innerHtml(out.root);
  expect(html).toContain('data-aui-confirm-title="发公告？"');
  expect(html).toContain('data-aui-confirm-ok="发"');
});

// ---------------------------------------------------------------- Decision layout="card"

const opts = [
  { value: "drill", label: "演练一次", primary: true, why: "只差这一路", lock: "真发告警", confirmTitle: "真发一条测试告警？", confirmOk: "发测试告警" },
  { value: "skip", label: "不演练", sub: "以后还能再演练" },
  { value: "c", label: "C", confirm: "会上线" },
  { value: "d", label: "D" },
];

test("card: big options, suggested one solid with 推荐 · why, lock / shield tags, > 3 options fold into 更多选项", () => {
  const out = normalize(<Decision layout="card" id="q-1" title="要演练吗？" options={opts} onPick={() => {}} cost={{ tone: "warn", text: "不答：没验证" }} who="告警 · eu-dev" since={["a", "b"]} more={<p>原话</p>} context={{ project: "kl" }} />);
  const html = innerHtml(out.root);
  expect(html).toContain('data-aui-layout="card"');
  expect(html).toContain("推荐 · 只差这一路");
  expect(html).toContain("真发告警");
  expect(html).toContain("要确认"); // confirm without lock → shield tag
  expect(html).toContain('data-aui-confirm-title="真发一条测试告警？"');
  expect(html).toContain('data-aui-confirm-ok="发测试告警"');
  expect(html).toMatch(/value="drill"[^>]*data-aui-danger=""/); // lock = red confirm
  expect(html).toContain("更多选项（1）");
  expect(html).toContain("你离开后");
  expect(html).toContain("原话和链接");
  expect(html).toContain('<input type="hidden" name="project" value="kl">');
  expect(html).toContain("其他意见…");
  expect(html).toMatch(/name="choice" value="other"/); // 只发意见
  expect(html).toContain('name="attach" value="other"');
  expect(html).toContain("text-title");
});

test("card: skip / snooze / undo are separate actions with fixed names and no context", () => {
  const out = normalize(<Decision layout="card" id="q-1" title="?" options={["a", "b"]} onPick={() => {}} onSkip={() => {}} onSnooze={() => {}} snooze={[{ label: "明早 9 点", value: "2026-12-01T01:00:00.000Z" }]} onUndo={() => {}} context={{ project: "kl" }} />);
  const names = [...out.handlers.values()].map((h) => `${h.kind}:${h.name}`);
  expect(names).toContain("submit:q-1");
  expect(names).toContain("click:skip:q-1");
  expect(names).toContain("click:snooze:q-1");
  expect(names.filter((n) => n === "undo:undo:q-1").length).toBe(3); // pick, skip, snooze all undo as undo:<id>
  const sub = [...out.handlers.values()].find((h) => h.name === "q-1")!;
  expect(sub.undoMs).toBe(5000);
  expect(innerHtml(out.root)).toContain('value="2026-12-01T01:00:00.000Z"');
});

test("card: other note alone is value=other; attached note counts as that option", () => {
  const seen: [string, string | undefined][] = [];
  const out = normalize(<Decision layout="card" id="q-1" title="?" options={["a", "b"]} onPick={(v, n) => seen.push([v, n])} />);
  const sub = [...out.handlers.values()].find((h) => h.kind === "submit")!;
  sub.fn({ value: "other", values: { choice: "other", attach: "other", note: "hi" }, seq: 1 });
  sub.fn({ value: "other", values: { choice: "other", attach: "b", note: "with b" }, seq: 2 });
  sub.fn({ value: "a", values: { choice: "a", note: "" }, seq: 3 });
  expect(seen).toEqual([["other", "hi"], ["b", "with b"], ["a", undefined]]);
});

test("card: previews draw numbered thumbnails (image URL or TSX) with the suggested one outlined", () => {
  const out = normalize(<Decision layout="card" id="q-1" title="?" previewSize={[200, 100]} options={[{ value: "a", label: "A", primary: true, preview: <div class="pv-a">A</div> }, { value: "b", label: "B", preview: "/img/b.png" }]} onPick={() => {}} />);
  const html = innerHtml(out.root);
  expect(html).toContain('data-aui-pv="0"');
  expect(html).toContain('data-aui-pv="1"');
  expect(html).toContain('class="pv-a"');
  expect(html).toContain('src="/img/b.png"');
  expect(html).toContain('data-pw="200"');
  expect(html).toMatch(/data-aui-pv="0"[^>]*ring-accent/);
});

test("card: chosen shows the pick, closed disables the options", () => {
  const a = innerHtml(normalize(<Decision layout="card" id="q" title="?" options={["a", "b"]} chosen={{ value: "b", note: "ok" }} onPick={() => {}} />).root);
  expect(a).toContain('data-chosen="b"');
  expect(a).toContain("已选");
  expect(a).not.toContain("<form");
  const c = innerHtml(normalize(<Decision layout="card" id="q" title="?" options={["a"]} closed="Agent 不等了" onPick={() => {}} />).root);
  expect(c).toContain("Agent 不等了");
  expect(c).toMatch(/class="aui-qopt[^"]*"[^>]*|disabled=""/);
  expect(c).toContain('disabled=""');
});

// ---------------------------------------------------------------- Deck

test("Deck renders every card, summary cards between groups, progress and the first open card", () => {
  const card = (id: string) => <Decision layout="card" id={id} title={`T ${id}`} options={["x"]} onPick={() => {}} />;
  const out = normalize(
    <Deck id="dq" title="决策台" items={[{ id: "a", group: "G1", node: card("a"), status: "done", answer: "x" }, { id: "b", group: "G1", node: card("b"), meta: "等了 1 天" }, { id: "c", group: "G2", node: card("c"), status: "later" }]} interludes={{ G1: <DeckCard title="G1 答完了" actions={<DeckNext />} /> }} done={<DeckCard title="都答完了" />} empty={<DeckCard title="没有" />} />,
  );
  const html = innerHtml(out.root);
  expect(html).toContain('data-aui-deck="dq"');
  expect(html).toContain("data-aui-queue");
  expect(html).toContain('data-aui-card="a" data-kind="q" data-group="G1" data-st="done" data-answer="x"');
  expect(html).toContain('data-aui-card="~G1" data-kind="interlude"');
  expect(html).toContain('data-aui-card="~done"');
  expect(html).toContain('data-aui-card="~empty"');
  expect(html).toMatch(/data-aui-card="b"[^>]*data-on=""/); // first open card shown before the script runs
  expect(html).toContain("第 2/3 件");
  expect(html).toContain("· G1 · 等了 1 天");
  expect(html).toContain('data-seg="a" data-st="done"');
  expect(html).toContain('data-seg="c" data-st="later"');
  expect(html).toContain("data-aui-deck-left"); // 继续（还剩 N 件）
  expect(html).toContain('data-aui-deck-go="b"'); // desktop list row
  expect(html).toContain("T b"); // list title taken from the Decision title
  expect(deckHref("q-1", { from: "notify" })).toBe("#q=q-1&from=notify");
});

// ---------------------------------------------------------------- undo windows in the action log

test("nextAction: actions in their window block; undone ones and in-window undos are skipped; --now ignores windows", () => {
  const t = 1_000_000;
  log([
    { seq: 1, ts: t, name: "q-1", value: "a", settle: t + 6000, values: { project: "kl" } },
    { seq: 2, ts: t + 2000, kind: "undo", name: "undo:q-1", value: "a", undoes: 1 },
    { seq: 3, ts: t + 3000, name: "q-1", value: "b", settle: t + 9000, values: { project: "kl" } },
    { seq: 4, ts: t + 4000, name: "other" },
  ]);
  const all = readActions({ limit: 10 });
  expect(all.find((r) => r.seq === 1)!.undone).toBe(true);
  expect(all.find((r) => r.seq === 3)!.undone).toBeUndefined();
  // inside #3's window: nothing yet, and #4 is not handed out ahead of it
  expect(nextAction({ since: 0 }, { at: t + 5000 })).toEqual({ pendingUntil: t + 9000 });
  expect(nextAction({ since: 0, where: [["project", "kl"]] }, { at: t + 9001 }).action!.seq).toBe(3);
  expect(nextAction({ since: 3 }, { at: t + 9001 }).action!.seq).toBe(4);
  // --now: at once, still never the undone one, and the in-window undo stays hidden unless asked for by name
  expect(nextAction({ since: 0 }, { now: true, at: t + 5000 }).action!.seq).toBe(3);
  expect(nextAction({ since: 0, name: "undo:*" }, { at: t + 5000 }).action!.seq).toBe(2);
});

test("an undo after the window does not take the action back (the Agent may already have it)", () => {
  const t = 2_000_000;
  const recs = annotate([
    { seq: 1, ts: t, page: "p", kind: "submit", name: "q", label: "", ok: true, ms: 1, settle: t + 6000 },
    { seq: 2, ts: t + 7000, page: "p", kind: "undo", name: "undo:q", label: "", ok: true, ms: 1, undoes: 1 },
  ]);
  expect(recs[0]!.undone).toBeUndefined();
  log(recs);
  expect(nextAction({ since: 1 }, { at: t + 8000 }).action!.seq).toBe(2); // late undo is visible
});

test("actions without settle behave exactly as before", () => {
  log([{ seq: 1, ts: 1, name: "release-window", value: "tuesday" }]);
  expect(nextAction({ since: 0, name: "release-window" }).action!.value).toBe("tuesday");
});
