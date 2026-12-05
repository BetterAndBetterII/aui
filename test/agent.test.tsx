import { test, expect, afterEach } from "bun:test";
import { normalize, innerHtml } from "../src/render";
import { setLang } from "../src/i18n";
import { Trace, Message, MessageList, ProgressSteps, fmtMs, type TraceStep } from "../src/agent";
import clientAgent from "../src/client-agent.js" with { type: "text" };

const win: any = {};
new Function("window", clientAgent)(win);
const M = win.__auiAgentMath;
const html = (t: any) => innerHtml(normalize(t).root);
afterEach(() => setLang("en"));

test("durations, server and browser agree", () => {
  for (const [ms, s] of [[320, "320 ms"], [1500, "1.5 s"], [12_345, "12.3 s"], [125_000, "2m 05s"], [3_725_000, "1h 02m"]] as const) {
    expect(fmtMs(ms)).toBe(s);
    expect(M.fmtMs(ms)).toBe(s);
  }
  expect(fmtMs(null)).toBe("");
});

const t0 = Date.UTC(2026, 11, 5, 9, 0, 0);
const steps: TraceStep[] = [
  { kind: "llm", title: "Plan", name: "claude-opus-5-5", status: "ok", start: t0, end: t0 + 2000, tokens: { in: 900, out: 100 }, output: "do it" },
  { kind: "tool", title: "Read file", name: "read_file", status: "ok", start: t0 + 2000, end: t0 + 3000 },
  {
    kind: "agent", title: "Sub task", status: "ok", start: t0 + 3000, end: t0 + 8000,
    children: [{ kind: "tool", title: "Check", status: "error", start: t0 + 3000, end: t0 + 4000, input: { cmd: "bun run check" }, error: "TS2322" }],
  },
  { kind: "tool", title: "Screenshot", status: "running", start: t0 + 8000 },
  { title: "Wait for review", status: "pending" },
];

test("Trace: header summary, per-step status / kind / chip / duration, waterfall, details only when there is something", () => {
  const h = html(<Trace title="Batch 2" steps={steps} />);
  // a retried sub-step failure doesn't fail the run; a running step makes it running
  expect(h).toContain('data-aui="trace" class="aui-trace" data-status="running"');
  expect(h).toContain("6 steps · Running · ");
  expect(h).toContain(`data-aui-since="${t0}"`);
  expect(h).toContain("1,000 tok");
  expect(h).toContain('<span class="aui-trace-chip">claude-opus-5-5</span>');
  expect(h).toContain(">2 s<");
  expect(h).toContain(">1 s<");
  // ok step with output: closed details; plain row for a step without content
  expect(h).toMatch(/<details class="aui-trace-s" data-status="ok" data-aui-own="open" style="--depth:0"><summary class="aui-trace-r">.*Plan/);
  expect(h).toContain('<div class="aui-trace-s" data-status="ok" style="--depth:0"><div class="aui-trace-r">');
  // the failed sub-step starts open, shows its error and input as JSON
  expect(h).toMatch(/<details class="aui-trace-s" data-status="error" open="" data-aui-own="open" style="--depth:1">/);
  expect(h).toContain("TS2322");
  expect(h).toContain('<span class="tk-p">&quot;cmd&quot;</span>');
  // running step ticks in the browser; waterfall bar positions
  expect(h).toContain(`<span data-aui-since="${t0 + 8000}">`);
  expect(h).toMatch(/<i data-tone="good" style="left:0.00%;width:[\d.]+%"><\/i>/);
  expect(h).toContain('class="icon spin"');
  // explicit status, no waterfall
  setLang("zh");
  const z = html(<Trace steps={[{ title: "a", status: "error", ms: 900 }]} waterfall={false} />);
  expect(z).toContain("1 步 · 失败 · 900 ms");
  expect(z).not.toContain("aui-trace-wf");
});

test("Message: roles, markdown, streaming caret flag, errors, tool calls", () => {
  const u = html(<Message role="user" content="hi **there**" time="09:41" />);
  expect(u).toContain('class="aui-msg aui-msg-user" data-role="user"');
  expect(u).toContain("<strong>there</strong>");
  expect(u).toContain("<span>09:41</span>");
  const a = html(<Message role="assistant" name="Claude" content="Typing" streaming />);
  expect(a).toContain('data-role="assistant" data-streaming=""');
  expect(a).toContain('<span class="font-med text-fg2">Claude</span>');
  expect(a).toContain('class="aui-msg-av"');
  expect(html(<Message role="assistant" content="x" markdown={false} error="send failed" />)).toContain('class="aui-msg-err"');
  const s = html(<Message role="system" content="Session started" />);
  expect(s).toBe('<div data-aui="message" class="aui-msg aui-msg-sys" data-role="system"><span><span class="whitespace-pre-wrap">Session started</span></span></div>');
  const tl = html(<Message role="tool" tool={{ name: "web_search", input: { q: "x" }, status: "running" }} />);
  expect(tl).toContain('<span class="aui-trace-chip">web_search</span>');
  expect(tl).toContain('class="icon spin"');
  expect(tl).toContain("Input");
});

test("MessageList: scroll box with browser-owned pill / animation flag; empty state", () => {
  const h = html(<MessageList height={420} messages={[{ role: "user", content: "a" }, { role: "assistant", content: "b" }]} />);
  expect(h).toContain('data-aui="messagelist" class="aui-msgs" data-aui-own="data-ready" style="--h:420px"');
  expect(h).toContain('<div class="aui-msgs-scroll" data-aui-msgs="">');
  expect((h.match(/data-aui="message"/g) ?? []).length).toBe(2);
  expect(h).toContain('data-aui-msgs-jump="" data-aui-own="hidden" hidden=""');
  setLang("zh");
  expect(html(<MessageList height="50vh" />)).toContain("还没有消息");
  expect(html(<MessageList height="50vh" />)).toContain("--h:50vh");
});

test("ProgressSteps: statuses from `current`, explicit statuses win, vertical on narrow screens when many, labels for screen readers", () => {
  const h = html(<ProgressSteps current={2} steps={[{ title: "Build", time: "09:30" }, { title: "Test" }, { title: "Approve", sub: "waiting for Ann" }, { title: "Ship" }, { title: "Done" }]} />);
  expect(h).toContain('<ol class="aui-ps" data-o="auto" data-many="" aria-label="Step 3 of 5">');
  expect([...h.matchAll(/data-s="(\w+)"/g)].map((m) => m[1])).toEqual(["done", "done", "current", "pending", "pending"]);
  expect(h).toContain('aria-current="step"');
  expect(h).toContain('<span class="aui-ps-time">09:30</span>');
  expect(h).toContain('<span class="aui-ps-sub">waiting for Ann</span>');
  expect((h.match(/aui-ps-line/g) ?? []).length).toBe(4);
  expect(h).toContain("(current)");
  const e = html(<ProgressSteps orientation="vertical" steps={[{ title: "a", status: "done" }, { title: "b", status: "error" }, { title: "c", status: "running" }, { title: "d", status: "skipped" }]} />);
  expect(e).toContain('data-o="vertical"');
  expect(e).not.toContain("data-many");
  expect(e).toContain('data-s="error" data-next="running"');
  expect(e).toContain('class="icon spin"');
  setLang("zh");
  expect(html(<ProgressSteps current={-1} steps={[{ title: "x" }]} />)).toContain(" (未开始)");
});
