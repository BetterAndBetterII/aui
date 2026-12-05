/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Agent-facing views: Trace (an agent run: steps, tool calls, durations, status, expandable input / output),
// Message + MessageList (chat transcript that streams: new text appended by server updates, the list sticks to the
// bottom), ProgressSteps (a release / approval flow: which step it is at).
import { h, Fragment } from "./jsx";
import { lang } from "./i18n";
import { cx, Icon, Markdown, Time, clock, fmt, ink, type Tone } from "./components";
import { CodeBlock } from "./code";
import { Avatar } from "./media";

void Fragment;
const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);

/** 320 → "320 ms", 12345 → "12.3 s", 125000 → "2m 05s" */
export function fmtMs(ms: number | null | undefined): string {
  if (ms == null || !isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1).replace(/\.?0+$/, "")} s`;
  const m = Math.floor(ms / 60_000), s = Math.round((ms % 60_000) / 1000);
  if (m < 60) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

// ---------------------------------------------------------------- Trace

export type StepStatus = "pending" | "running" | "ok" | "error" | "skipped" | "waiting";

export interface TraceStep {
  id?: string;
  /** llm · tool · thought · retrieval · message · agent · code · file · web (sets the icon) */
  kind?: string;
  title: any;
  /** tool / model name, shown as a chip ("web_search", "claude-opus-5-5") */
  name?: string;
  status?: StepStatus;
  /** ms timestamps; a running step's time keeps ticking in the browser */
  start?: number;
  end?: number;
  /** duration when there are no timestamps */
  ms?: number;
  /** objects are shown as JSON, strings as text */
  input?: any;
  output?: any;
  error?: string;
  tokens?: number | { in?: number; out?: number };
  /** custom content shown when expanded */
  detail?: any;
  children?: TraceStep[];
  /** start expanded */
  open?: boolean;
}

const KIND_ICON: Record<string, string> = { llm: "sparkles", tool: "wrench", thought: "brain", retrieval: "search", message: "message-square", agent: "bot", code: "terminal", file: "file-text", web: "globe", error: "circle-x" };
const STATUS: Record<StepStatus, [string, Tone, string, string]> = {
  pending: ["circle-dashed", "neutral", "Pending", "等待"],
  running: ["loader-circle", "info", "Running", "进行中"],
  ok: ["circle-check", "good", "Done", "完成"],
  error: ["circle-x", "bad", "Failed", "失败"],
  skipped: ["circle-slash", "neutral", "Skipped", "跳过"],
  waiting: ["circle-pause", "warn", "Waiting", "等待中"],
};
const tokText = (t: TraceStep["tokens"]) => {
  if (t == null) return "";
  const n = typeof t === "number" ? t : (t.in ?? 0) + (t.out ?? 0);
  return n ? `${fmt(n, { compact: n >= 10_000 })} tok` : "";
};
const durOf = (s: TraceStep, now: number) => (s.ms != null ? s.ms : s.start != null ? (s.end ?? (s.status === "running" ? now : s.start)) - s.start : null);

function payload(x: any, title: string) {
  if (x == null) return null;
  const isText = typeof x === "string";
  const code = isText ? x : JSON.stringify(x, null, 2);
  return (
    <div class="aui-trace-io">
      <div class="aui-trace-io-t">{title}</div>
      <CodeBlock code={code} lang={isText ? "text" : "json"} lineNumbers={false} maxLines={10} />
    </div>
  );
}

function flatten(steps: TraceStep[]): TraceStep[] {
  return steps.flatMap((s) => [s, ...flatten(s.children ?? [])]);
}

/**
 * An agent run as a list of steps (LLM calls, tool calls, thoughts…): status icon, kind icon, title, tool chip and
 * duration per step, a thin waterfall bar showing when it ran, and the input / output / error behind a tap.
 * Running steps tick; failed and running ones start open. Nested `children` are sub-steps (sub-agents, retries).
 */
export function Trace({ steps, title, status, waterfall = true, class: c }: { steps: TraceStep[]; /** heading, e.g. the task */ title?: any; /** overall status (default: derived from the steps) */ status?: StepStatus; /** timing bars under each step (default true when steps have start times) */ waterfall?: boolean; class?: string }) {
  const now = Date.now();
  const all = flatten(steps);
  // overall: a failed top-level step fails the run; a sub-step that failed and was retried does not
  const st: StepStatus = status ?? (steps.some((s) => s.status === "error") ? "error" : all.some((s) => s.status === "running") ? "running" : all.some((s) => s.status === "waiting") ? "waiting" : all.length && all.every((s) => s.status === "ok" || s.status === "skipped") ? "ok" : "pending");
  const starts = all.map((s) => s.start).filter((x): x is number => x != null);
  const t0 = starts.length ? Math.min(...starts) : null;
  const t1 = t0 != null ? Math.max(...all.map((s) => (s.start != null ? (s.end ?? (s.status === "running" ? now : s.start + (s.ms ?? 0))) : 0))) : null;
  const span = t0 != null && t1 != null ? Math.max(1, t1 - t0) : null;
  const total = span ?? all.reduce((sum, s) => sum + (s.ms ?? 0), 0);
  const toks = all.reduce((sum, s) => sum + (typeof s.tokens === "number" ? s.tokens : (s.tokens?.in ?? 0) + (s.tokens?.out ?? 0)), 0);
  const [sic, stone, sen, szh] = STATUS[st];
  const running = st === "running" && t0 != null;
  const row = (s: TraceStep, depth: number): any => {
    const ss = s.status ?? "ok";
    const [ic, tone, en, zh] = STATUS[ss];
    const d = durOf(s, now);
    const has = s.input != null || s.output != null || s.error || s.detail || (s.children && s.children.length);
    const bar =
      waterfall && span && s.start != null ? (
        <span class="aui-trace-wf" aria-hidden="true">
          <i data-tone={tone} style={{ left: `${(((s.start - t0!) / span) * 100).toFixed(2)}%`, width: `${Math.max(0.8, ((d ?? 0) / span) * 100).toFixed(2)}%` }} />
        </span>
      ) : null;
    const head = [
      <span class={cx("aui-trace-st", ink[tone])} title={L(en, zh)}>
        <Icon name={ic} size={16} class={ss === "running" ? "spin" : undefined} label={L(en, zh)} />
      </span>,
      <span class="aui-trace-main">
        <span class="aui-trace-line">
          <Icon name={KIND_ICON[s.kind ?? ""] ?? "circle-dot"} size={14} class="shrink-0 text-fg3" />
          <span class={cx("aui-trace-title", ss === "error" && "text-bad-ink")}>{s.title}</span>
          {s.name && <span class="aui-trace-chip">{s.name}</span>}
        </span>
        {bar}
      </span>,
      <span class="aui-trace-meta">
        {ss === "running" && s.start != null ? <span data-aui-since={String(s.start)}>{fmtMs(d)}</span> : d != null ? fmtMs(d) : ""}
        {tokText(s.tokens) && <span class="aui-trace-tok">{tokText(s.tokens)}</span>}
      </span>,
    ];
    if (!has)
      return (
        <div class="aui-trace-s" data-status={ss} style={{ "--depth": String(depth) }}>
          <div class="aui-trace-r">
            <span class="aui-trace-chev" />
            {head}
          </div>
        </div>
      );
    const open = s.open ?? (ss === "error" || ss === "running" || ss === "waiting");
    return (
      <details class="aui-trace-s" data-status={ss} open={open ? true : undefined} data-aui-own="open" style={{ "--depth": String(depth) }}>
        <summary class="aui-trace-r">
          <Icon name="chevron-right" size={14} class="aui-trace-chev" />
          {head}
        </summary>
        <div class="aui-trace-body">
          {s.error && (
            <div class="aui-trace-err">
              <Icon name="circle-x" size={15} class="mt-0.5 shrink-0" />
              <span class="min-w-0 break-words whitespace-pre-wrap">{s.error}</span>
            </div>
          )}
          {s.detail}
          {payload(s.input, L("Input", "输入"))}
          {payload(s.output, L("Output", "输出"))}
          {s.children && s.children.length > 0 && <div class="aui-trace-kids">{s.children.map((k) => row(k, depth + 1))}</div>}
        </div>
      </details>
    );
  };
  return (
    <div data-aui="trace" class={cx("aui-trace", c)} data-status={st}>
      <div class="aui-trace-head">
        <span class={cx("aui-trace-hic", ink[stone])}>
          <Icon name={sic} size={18} class={st === "running" ? "spin" : undefined} label={L(sen, szh)} />
        </span>
        <span class="min-w-0 flex-1">
          {title && <span class="block truncate font-strong">{title}</span>}
          <span class="block text-meta text-fg2">
            {[L(`${all.length} steps`, `${all.length} 步`), L(sen, szh)].join(" · ")}
            {total ? " · " : ""}
            {running ? <span data-aui-since={String(t0)}>{fmtMs(total)}</span> : total ? fmtMs(total) : ""}
            {toks ? ` · ${fmt(toks, { compact: toks >= 10_000 })} tok` : ""}
          </span>
        </span>
      </div>
      <div class="aui-trace-list">{steps.map((s) => row(s, 0))}</div>
    </div>
  );
}

// ---------------------------------------------------------------- Message / MessageList

export interface ChatMessage {
  id?: string;
  role: "user" | "assistant" | "system" | "tool";
  /** text (markdown for user / assistant unless markdown={false}) or any JSX */
  content?: any;
  /** display name (assistant / tool) */
  name?: string;
  /** avatar image URL (assistant / user) */
  avatar?: string;
  time?: number | string | Date;
  /** still being written: a blinking caret after the text */
  streaming?: boolean;
  /** failed to send / generate */
  error?: string;
  /** role "tool": the call */
  tool?: { name: string; input?: any; output?: any; status?: StepStatus };
}

/**
 * One chat message. user → right-aligned bubble; assistant → avatar + markdown body (no bubble, full width);
 * system → small centred note; tool → compact call row with input / output behind a tap. `streaming` adds a caret.
 */
export function Message({ role, content, name, avatar, time, streaming, error, tool, markdown = true, class: c }: ChatMessage & { markdown?: boolean; class?: string }) {
  const body = typeof content === "string" ? (markdown && role !== "system" ? <Markdown text={content} /> : <span class="whitespace-pre-wrap">{content}</span>) : content;
  const when = time != null ? (typeof time === "string" && isNaN(Date.parse(time)) ? <span>{time}</span> : <Time ts={time as any} />) : null;
  if (role === "system")
    return (
      <div data-aui="message" class={cx("aui-msg aui-msg-sys", c)} data-role="system">
        <span>{body}</span>
      </div>
    );
  if (role === "tool") {
    const t = tool ?? { name: name ?? "tool" };
    const ss = t.status ?? (streaming ? "running" : "ok");
    const [ic, tone, en, zh] = STATUS[ss];
    return (
      <div data-aui="message" class={cx("aui-msg aui-msg-tool", c)} data-role="tool">
        <details class="aui-msg-call" data-aui-own="open">
          <summary>
            <span class={ink[tone]}>
              <Icon name={ic} size={15} class={ss === "running" ? "spin" : undefined} label={L(en, zh)} />
            </span>
            <Icon name="wrench" size={14} class="text-fg3" />
            <span class="aui-trace-chip">{t.name}</span>
            {content && <span class="min-w-0 flex-1 truncate text-fg2">{typeof content === "string" ? content : null}</span>}
            <Icon name="chevron-right" size={14} class="aui-trace-chev ml-auto" />
          </summary>
          <div class="aui-trace-body">
            {payload(t.input, L("Input", "输入"))}
            {payload(t.output, L("Output", "输出"))}
          </div>
        </details>
      </div>
    );
  }
  const user = role === "user";
  return (
    <div data-aui="message" class={cx("aui-msg", user ? "aui-msg-user" : "aui-msg-bot", c)} data-role={role} data-streaming={streaming ? "" : undefined}>
      {!user && <span class="aui-msg-av">{avatar ? <Avatar name={name ?? "Assistant"} src={avatar} size={28} /> : <Avatar name={name ?? "AI"} icon="bot" size={28} color="var(--aui-accent)" />}</span>}
      <div class="aui-msg-col">
        {(!user && (name || when)) || (user && when) ? (
          <div class="aui-msg-meta">
            {!user && name && <span class="font-med text-fg2">{name}</span>}
            {when}
          </div>
        ) : null}
        <div class="aui-msg-body">{body}</div>
        {error && (
          <div class="aui-msg-err">
            <Icon name="circle-x" size={14} />
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Scrolling transcript. While the human is at the bottom it follows new messages and growing (streaming) text
 * smoothly; scrolled up to read, it stays put and shows a "New messages ↓" pill instead. New messages fade in.
 */
export function MessageList({ messages, children, height = 480, empty, class: c }: { messages?: ChatMessage[]; children?: any; /** px or CSS length (default 480; phones never taller than the screen) */ height?: number | string; empty?: any; class?: string }) {
  const list = messages ?? [];
  const has = list.length > 0 || (children != null && children !== false && !(Array.isArray(children) && !children.length));
  return (
    <div data-aui="messagelist" class={cx("aui-msgs", c)} data-aui-own="data-ready" style={{ "--h": typeof height === "number" ? `${height}px` : height }}>
      <div class="aui-msgs-scroll" data-aui-msgs="">
        <div class="aui-msgs-in">
          {has ? [list.map((m) => <Message {...m} />), children] : <div class="aui-msgs-empty">{empty ?? L("No messages yet", "还没有消息")}</div>}
        </div>
      </div>
      <button type="button" class="aui-msgs-jump" data-aui-msgs-jump="" data-aui-own="hidden" hidden>
        <Icon name="arrow-down" size={14} />
        {L("New messages", "新消息")}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- ProgressSteps

export interface ProgressStep {
  title: any;
  /** one short line under the title (who / what) */
  sub?: any;
  /** default from `current`: before → done, at → current, after → pending */
  status?: "done" | "current" | "running" | "error" | "pending" | "skipped";
  /** when it happened / is due (ms, Date, ISO) — or any text */
  time?: number | string | Date;
}

/**
 * Where a flow stands (release pipeline, approval chain): numbered dots joined by a line, done ones ticked, the
 * current one ringed (spinning when `running`), a failed one red. Horizontal when it fits; phones and narrow columns
 * with more than 4 steps turn it vertical (with room for `sub` and `time`). Not the guided-tour `Steps`.
 */
export function ProgressSteps({ steps, current, orientation = "auto", class: c }: { steps: ProgressStep[]; /** index of the current step (0-based); -1 = not started; steps.length = all done */ current?: number; orientation?: "auto" | "horizontal" | "vertical"; class?: string }) {
  const cur = current ?? steps.findIndex((s) => s.status === "current" || s.status === "running" || s.status === "error");
  const words: Record<string, [string, string]> = { done: ["done", "已完成"], current: ["current", "当前"], running: ["in progress", "进行中"], error: ["failed", "失败"], pending: ["not started", "未开始"], skipped: ["skipped", "已跳过"] };
  const ordered = steps.map((s, i) => s.status ?? (cur < 0 ? "pending" : i < cur ? "done" : i === cur ? "current" : "pending"));
  const doneN = ordered.filter((s) => s === "done" || s === "skipped").length;
  const timeOf = (t: ProgressStep["time"]) => {
    if (t == null) return null;
    if (typeof t === "string" && isNaN(Date.parse(t))) return t;
    const ms = new Date(t as any).getTime();
    const sameDay = new Date(ms).toDateString() === new Date().toDateString();
    return clock(ms, sameDay ? { hour: "2-digit", minute: "2-digit" } : { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };
  return (
    <div data-aui="progresssteps" class={cx("aui-ps-wrap", c)}>
      <ol class="aui-ps" data-o={orientation} data-many={steps.length > 4 ? "" : undefined} aria-label={L(`Step ${Math.min(steps.length, doneN + 1)} of ${steps.length}`, `第 ${Math.min(steps.length, doneN + 1)} / ${steps.length} 步`)}>
        {steps.map((s, i) => {
          const st = ordered[i]!;
          const next = ordered[i + 1];
          return (
            <li class="aui-ps-i" data-s={st} data-next={next} aria-current={st === "current" || st === "running" ? "step" : undefined}>
              <span class="aui-ps-dot" aria-hidden="true">
                {st === "done" ? <Icon name="check" size={14} stroke={3} /> : st === "error" ? <Icon name="x" size={14} stroke={3} /> : st === "running" ? <Icon name="loader-circle" size={15} class="spin" /> : st === "skipped" ? <Icon name="minus" size={14} stroke={3} /> : i + 1}
              </span>
              {i < steps.length - 1 && <span class="aui-ps-line" aria-hidden="true" />}
              <span class="aui-ps-txt">
                <span class="aui-ps-title">
                  {s.title}
                  <span class="sr-only">{` (${L(words[st]![0], words[st]![1])})`}</span>
                </span>
                {s.sub && <span class="aui-ps-sub">{s.sub}</span>}
                {s.time != null && <span class="aui-ps-time">{timeOf(s.time)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
