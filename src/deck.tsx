/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Decision cards: Deck (a card flow over many Decision layout="card"), its helpers, and the queue it needs.
// Server side renders every card at once; which one is on screen is the browser's own state (`#q=<id>` + localStorage,
// per browser), see client-deck.js. The server only stores answers / skips / snoozes (page state()).
import { h, Fragment } from "./jsx";
import { Icon, cx, type Tone } from "./components";
import { lang } from "./i18n";

void Fragment;

const zhOr = (en: string, zh: string) => (lang() === "zh" ? zh : en);

export interface DeckItem {
  /** Decision id ("q-…"); also the `#q=<id>` deep link */
  id: string;
  /** project / group: cards are grouped, a summary card (`interludes[group]`) is shown when a group is finished */
  group?: string;
  /** the card: usually <Decision layout="card" …/> */
  node: any;
  /** server-known state: "done" answered (anywhere), "skipped" (comes back after the others), "later" (snoozed, not shown) */
  status?: "open" | "done" | "skipped" | "later";
  /** label of the answer when done — shown as「你在别处答了这一张：<answer>」if it was answered on another device */
  answer?: string;
  /** short question for the desktop list (default: the Decision title when it is a string) */
  title?: any;
  /** head line after「第 n/N 件 · group」, e.g. "等了 11 天" */
  meta?: any;
  /** desktop list icon + tone (e.g. cost level: flame / hourglass / clock) */
  icon?: string;
  tone?: Tone;
}

export interface DeckProps {
  id: string;
  items: DeckItem[];
  /** card shown after the last card of a group (only when that group has nothing open left); put <DeckNext/> in it */
  interludes?: Record<string, any>;
  /** a group's summary card only after groups with at least this many cards (default 2; the last group always ends on it) */
  minInterlude?: number;
  /** card shown when this browser just answered the last open card */
  done?: any;
  /** card shown when nothing is open (opened later, or everything answered elsewhere) */
  empty?: any;
  /** segmented progress bar + head line (default true) */
  progress?: boolean;
  /** phone top bar title (default: none) and back label (default「全部」) */
  title?: any;
  back?: any;
  /**
   * "hash" (default): on phones the deck is a full-screen layer that opens when the URL has `#q=<id>` (link to it with
   * deckHref()) and closes with back; on ≥ 1024 px it is always shown inline as list + detail.
   * "always": shown inline everywhere (phone: fills the screen height below the top bar).
   */
  open?: "hash" | "always";
  class?: string;
}

const isDecision = (n: any) => n && typeof n === "object" && n.kind === "el" && n.props?.["data-aui"] === "decision";
const titleOf = (it: DeckItem) => it.title ?? (isDecision(it.node) ? findTitle(it.node) : undefined) ?? it.id;
function findTitle(n: any): any {
  if (!n || typeof n !== "object") return undefined;
  if (Array.isArray(n)) {
    for (const c of n) {
      const t = findTitle(c);
      if (t !== undefined) return t;
    }
    return undefined;
  }
  if (n.kind === "el" && n.props?.["data-part"] === "title") return n.children;
  return n.kind === "el" ? findTitle(n.children) : undefined;
}

/** URL that opens the deck at card `id` (phone: full screen). `from: "notify"` adds the「从通知打开」line. */
export function deckHref(id: string, o: { from?: string } = {}): string {
  return `#q=${encodeURIComponent(id)}${o.from ? `&from=${encodeURIComponent(o.from)}` : ""}`;
}

/** Client-side button: go to the next open card (on interlude cards:「继续（还剩 N 件）」). `{left}` is filled live. */
export function DeckNext({ children, class: c, icon = "arrow-right" }: { children?: any; class?: string; icon?: string }) {
  return (
    <button type="button" data-aui-deck-next="" data-aui-own="data-none" data-default={children == null ? "" : undefined} class={cx("flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-accent text-body font-strong text-on-accent", c)}>
      <Icon name={icon} size={19} />
      {children == null && <span class="aui-deck-next-none">{zhOr("Finish this round", "完成这一轮")}</span>}
      <span class="aui-deck-next-text">
        {children ?? (
          <>
            {zhOr("Continue (", "继续（还剩 ")}
            <DeckLeft />
            {zhOr(" left)", " 件）")}
          </>
        )}
      </span>
    </button>
  );
}

/** Live count of open cards left in this browser's pass (number only). */
export function DeckLeft() {
  return <span data-aui-deck-left="" class="tabular-nums" />;
}

/** Client-side text button: leave the card flow (phone: back to the page under it). */
export function DeckClose({ children, class: c }: { children?: any; class?: string }) {
  return (
    <button type="button" data-aui-deck-close="" class={cx("inline-flex h-11 items-center gap-1 px-1 text-body text-accent-ink", c)}>
      {children ?? zhOr("Take a break", "先歇一下，回首页")}
    </button>
  );
}

/** Card frame for non-question cards (summaries, done, empty): centred, big check, title, body, actions at the bottom. */
export function DeckCard({ icon = "check", tone = "good", title, children, actions, class: c }: { icon?: string; tone?: Tone; title: any; children?: any; actions?: any; class?: string }) {
  const ring = tone === "good" ? "bg-good-soft text-good-ink" : tone === "warn" ? "bg-warn-soft text-warn-ink" : tone === "bad" ? "bg-bad-soft text-bad-ink" : "bg-accent-soft text-accent-ink";
  return (
    <div data-aui="deck-card" class={cx("relative flex h-full min-h-0 flex-col items-center gap-3 rounded-[20px] bg-card px-5 pt-10 pb-4 text-center shadow-[0_6px_24px_rgb(0_0_0/0.10)] ring-1 ring-hair", c)}>
      <span class={cx("grid size-16 shrink-0 place-items-center rounded-full", ring)}>
        <Icon name={icon} size={34} stroke={2.6} />
      </span>
      <h2 class="text-title font-strong text-balance">{title}</h2>
      {children && <div class="flex w-full flex-col items-center gap-3 text-body text-fg2">{children}</div>}
      <div class="flex-1" />
      {actions && <div class="flex w-full flex-col gap-1">{actions}</div>}
    </div>
  );
}

const SEG_ST: Record<string, string> = { open: "todo", skipped: "todo", done: "done", later: "later" };

/**
 * Full-screen card flow over many decisions (one card per screen, two slivers of the next cards behind it).
 * Position is per browser (`#q=<id>` + localStorage); picks are optimistic (「已选」→ card slides out → next floats in),
 * queued offline with a client key and resent without double logging; left swipe = skip; ≥ 1024 px: list + detail,
 * keys 1/2/3 pick, S skip, L later, Z undo, ↑↓ move.
 */
export function Deck({ id, items, interludes = {}, done, empty, progress = true, title, back, open = "hash", minInterlude, class: c }: DeckProps) {
  const groups: { g: string; items: DeckItem[] }[] = [];
  for (const it of items) {
    const g = it.group ?? "";
    const last = groups[groups.length - 1];
    if (last && last.g === g) last.items.push(it);
    else groups.push({ g, items: [it] });
  }
  const N = items.length;
  const firstOpen = items.find((x) => (x.status ?? "open") === "open") ?? items.find((x) => x.status === "skipped");
  const cur = firstOpen?.id ?? (empty ? "~empty" : done ? "~done" : "");
  const left = items.filter((x) => { const s = x.status ?? "open"; return s === "open" || s === "skipped"; }).length;
  const index = new Map(items.map((x, i) => [x.id, i + 1]));
  const shell = (node: any) => (isDecision(node) ? node : <div class="aui-deck-shell h-full">{node}</div>);
  const st = (x: DeckItem) => x.status ?? "open";
  return (
    <section data-aui="deck" data-aui-deck={id} data-open={open} data-min-interlude={minInterlude != null ? String(minInterlude) : undefined} data-total={String(N)} data-left={String(left)} data-aui-queue="" data-aui-own="data-cur data-shown data-from data-mine" class={cx("aui-deck", c)} aria-label={typeof title === "string" ? title : zhOr("Decisions", "决策")}>
      <div class="aui-deck-bar">
        <button type="button" data-aui-deck-close="" class="aui-deck-back"><Icon name="chevron-left" size={20} />{back ?? zhOr("All", "全部")}</button>
        <span class="aui-deck-title">{title}</span>
        <span class="aui-deck-sync" data-aui-own="data-state data-n" aria-live="polite">
          <span class="s-sync"><Icon name="loader-circle" size={15} class="spin" />{zhOr("Syncing", "同步中")}</span>
          <span class="s-fail"><Icon name="cloud-off" size={15} /></span>
        </span>
      </div>
      <div class="aui-deck-body">
        <aside class="aui-deck-list" aria-label={zhOr("All questions", "全部问题")}>
          {groups.map((gr) => (
            <div class="aui-deck-group">
              {gr.g && <div class="px-4 pt-2.5 pb-1 text-meta font-med text-fg2">{gr.g}</div>}
              {gr.items.map((x) => (
                <button type="button" data-aui-deck-go={x.id} data-st={st(x)} data-aui-own="data-on data-cs" class="aui-deck-row mx-2 flex min-h-11 w-[calc(100%-16px)] items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left">
                  <span class={cx("shrink-0", x.tone === "bad" ? "text-bad-ink" : x.tone === "warn" ? "text-warn-ink" : "text-fg3")}><Icon name={x.icon ?? "circle-dot"} size={16} /></span>
                  <span class="min-w-0 flex-1 truncate text-body">{titleOf(x)}</span>
                  {x.meta && <span class="shrink-0 text-meta text-fg2">{x.meta}</span>}
                  <span class="aui-deck-row-ok shrink-0 text-good-ink"><Icon name="circle-check" size={16} /></span>
                </button>
              ))}
            </div>
          ))}
        </aside>
        <div class="aui-deck-main">
          <div class="aui-deck-banner" data-aui-own="data-kind data-text" role="status">
            <Icon name="monitor-smartphone" size={18} class="b-else shrink-0" />
            <Icon name="cloud-off" size={18} class="b-fail shrink-0" />
            <button type="button" data-aui-deck-retry="" class="b-fail shrink-0 rounded-[10px] bg-card px-3 py-2 font-strong text-fg">{zhOr("Retry", "重试")}</button>
          </div>
          <div class="aui-deck-notify">
            <span class="inline-flex h-6 items-center gap-1 rounded-full bg-fill px-2 text-meta font-med text-fg2"><Icon name="bell" size={13} />{zhOr("From a notification", "从通知打开")}</span>
            <button type="button" data-aui-deck-close="" class="ml-auto inline-flex h-11 items-center text-meta text-accent-ink">{zhOr(`See all ${N}`, `看全部 ${N} 件`)}<Icon name="chevron-right" size={15} /></button>
          </div>
          {progress && (
            <div class="aui-deck-head">
              <div class="aui-deck-lines">
                {items.map((x) => (
                  <div class="aui-deck-line" data-for={x.id} data-aui-own="data-on" data-on={x.id === cur ? "" : undefined}>
                    <span class="shrink-0 font-strong">{zhOr(`${index.get(x.id)} of ${N}`, `第 ${index.get(x.id)}/${N} 件`)}</span>
                    {(x.group || x.meta) && <span class="ml-1.5 min-w-0 truncate text-fg2">{x.group ? `· ${x.group}` : ""}{x.meta ? [x.group ? " · " : "· ", x.meta] : ""}</span>}
                  </div>
                ))}
                {groups.map((gr) => gr.g && interludes[gr.g] && <div class="aui-deck-line" data-for={`~${gr.g}`} data-aui-own="data-on"><span class="font-strong">{gr.g}</span><span class="ml-1.5 text-fg2">{zhOr("· gone through", "· 过完了")}</span></div>)}
              </div>
              <div class="aui-deck-progress" aria-hidden="true">
                {groups.map((gr) => (
                  <div class="aui-deck-pg" style={{ flex: `${gr.items.length} ${gr.items.length} 0%` }}>
                    {gr.items.map((x) => <span class="aui-seg" data-seg={x.id} data-st={SEG_ST[st(x)] ?? "todo"} data-aui-own="data-cs" />)}
                  </div>
                ))}
              </div>
            </div>
          )}
          <div class="aui-deck-stack">
            <div class="aui-deck-sliver s2" />
            <div class="aui-deck-sliver s1" />
            {groups.map((gr) => (
              <>
                {gr.items.map((x) => (
                  <div class="aui-deck-card" data-aui-card={x.id} data-kind="q" data-group={gr.g} data-st={st(x)} data-answer={x.answer} data-aui-own="data-on data-cs style" data-on={x.id === cur ? "" : undefined}>
                    {shell(x.node)}
                  </div>
                ))}
                {gr.g && interludes[gr.g] && (
                  <div class="aui-deck-card" data-aui-card={`~${gr.g}`} data-kind="interlude" data-group={gr.g} data-aui-own="data-on style">
                    {shell(interludes[gr.g])}
                  </div>
                )}
              </>
            ))}
            {done && <div class="aui-deck-card" data-aui-card="~done" data-kind="done" data-aui-own="data-on style" data-on={cur === "~done" ? "" : undefined}>{shell(done)}</div>}
            {empty && <div class="aui-deck-card" data-aui-card="~empty" data-kind="empty" data-aui-own="data-on style" data-on={cur === "~empty" ? "" : undefined}>{shell(empty)}</div>}
          </div>
          <div class="aui-deck-keys" aria-hidden="true">
            <span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd>{zhOr("pick", "选")}</span>
            <span><kbd>S</kbd>{zhOr("skip", "跳过")}</span>
            <span><kbd>L</kbd>{zhOr("later", "稍后")}</span>
            <span><kbd>Z</kbd>{zhOr("undo", "撤销")}</span>
            <span><kbd>↑</kbd><kbd>↓</kbd>{zhOr("move", "换题")}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
