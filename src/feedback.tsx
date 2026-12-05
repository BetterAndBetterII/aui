/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Feedback: toast() from server callbacks, Skeleton / Spinner placeholders, <Loaded> for a source's first load,
// CopyButton. Browser side: src/client-feedback.js (draws toasts, copies to the clipboard).
import { AsyncLocalStorage } from "node:async_hooks";
import { h, Fragment, type Child } from "./jsx";
import { Icon, Alert, Button, cx, type Tone } from "./components";
import { normalize, innerHtml } from "./render";
import { t as tr, addStrings } from "./i18n";

void Fragment;

addStrings("zh", {
  Loading: "加载中",
  "Loading…": "加载中…",
  Copy: "复制",
  Copied: "已复制",
  "Could not load": "加载失败",
  "Refresh failed — showing the last good data": "刷新失败，显示的是上次成功的数据",
});

// ---------------------------------------------------------------- toast

export interface ToastOptions {
  /** colour + icon: good ✓, warn ⚠, bad ✕, info ⓘ; neutral (default) has no icon */
  tone?: Tone;
  /** "me" (default inside a callback): only the browser whose tap ran the callback.
   *  "all": every browser that has this page open (also the default outside callbacks, e.g. in `every`). */
  to?: "me" | "all";
  /** how long it stays on screen, ms (default 2600; warn / bad 5000). Tapping it closes it early. */
  ms?: number;
  /** lucide icon name instead of the tone's */
  icon?: string;
}
/** What travels to the browser. */
export interface ToastMsg {
  k: string;
  text: string;
  tone: Tone;
  ms: number;
  /** icon markup */
  svg?: string;
}

/** Set by the page process while a callback runs (src/worker.ts): which browser tab tapped, toasts raised so far. */
export const actionScope = new AsyncLocalStorage<{ tid?: string; toasts: ToastMsg[]; /** the callback has answered: timers it started (a source's refresh) no longer belong to that tap */ done?: boolean }>();
let sink: ((t: ToastMsg, tid: string | undefined) => void) | null = null;
/** The page process wires this to the server (src/worker.ts). */
export function setToastSink(fn: ((t: ToastMsg, tid: string | undefined) => void) | null) {
  sink = fn;
}
const TONE_ICON: Partial<Record<Tone, string>> = { good: "circle-check", warn: "triangle-exclamation-point", bad: "circle-x", info: "info" };
let seq = 0;

/**
 * A short message in the browser: `toast("已保存", { tone: "good" })`. Call it from a server callback (onPress,
 * onSubmit, onPick…) — by default only the browser that tapped sees it — or with `{ to: "all" }` / from a data source
 * to tell every open browser. Looks and sits like the undo toast (bottom on phones, top right on desktop); not logged.
 */
export function toast(text: any, opts: ToastOptions = {}): ToastMsg {
  const tone: Tone = opts.tone ?? "neutral";
  const icon = opts.icon ?? TONE_ICON[tone];
  const msg: ToastMsg = {
    k: `${Date.now().toString(36)}-${(++seq).toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text: String(text ?? ""),
    tone,
    ms: Math.max(800, Number(opts.ms) || (tone === "bad" || tone === "warn" ? 5000 : 2600)),
    ...(icon ? { svg: innerHtml(normalize(<Icon name={icon} size={18} />).root) } : {}),
  };
  const s0 = actionScope.getStore();
  const scope = s0 && !s0.done ? s0 : undefined;
  if (scope && opts.to !== "all") {
    // back to the tapping browser: in the /act answer (always) and over its live connection (right away)
    scope.toasts.push(msg);
    if (scope.tid) sink?.(msg, scope.tid);
  } else sink?.(msg, undefined);
  return msg;
}

// ---------------------------------------------------------------- Skeleton / Spinner

export type SkeletonVariant = "text" | "rows" | "card" | "metric" | "chart" | "table" | "block";

const bar = (w: string, hcls = "h-3.5", extra?: string) => <span class={cx("aui-skel block rounded-full", hcls, extra)} style={{ width: w }} />;
const W = ["92%", "78%", "86%", "64%", "88%", "70%"];

/**
 * Grey pulsing placeholder in the shape of what is coming. `variant`: text (lines) · rows (list rows like <Items>) ·
 * card · metric · chart · table · block (one box, `height` / `width`). Calm: no shimmer when reduced motion is on.
 */
export function Skeleton({ variant = "text", lines = 3, rows = 4, height, width, class: c, label }: { variant?: SkeletonVariant; /** text / card: number of lines */ lines?: number; /** rows / table: number of rows */ rows?: number; /** chart / block height in px */ height?: number; /** block width (CSS), default 100% */ width?: string; class?: string; /** screen-reader text, default "Loading" */ label?: string }) {
  const sr = <span class="sr-only">{label ?? tr("Loading")}</span>;
  const wrap = (cls: string, kids: any) => (
    <div data-aui="skeleton" data-variant={variant} class={cx(cls, c)} role="status" aria-busy="true">
      {sr}
      {kids}
    </div>
  );
  const textLines = (n: number) => Array.from({ length: Math.max(1, n) }, (_, i) => bar(i === n - 1 && n > 1 ? "58%" : W[i % W.length]!));
  switch (variant) {
    case "rows":
      return wrap(
        "flex flex-col",
        Array.from({ length: Math.max(1, rows) }, (_, i) => (
          <div class={cx("flex min-h-14 items-center gap-3 py-2", i > 0 && "border-t border-hair")}>
            <span class="aui-skel block size-9 shrink-0 rounded-[10px]" />
            <span class="flex min-w-0 flex-1 flex-col gap-2">
              {bar(W[i % W.length]!.replace(/\d+/, (d) => String(Math.round(+d * 0.62))))}
              {bar(W[(i + 2) % W.length]!.replace(/\d+/, (d) => String(Math.round(+d * 0.4))), "h-3")}
            </span>
            {bar("3.5rem", "h-3.5", "shrink-0")}
          </div>
        )),
      );
    case "card":
      return wrap("flex flex-col gap-3 rounded-card bg-card px-4 py-4 shadow-[var(--aui-shadow-card)] ring-1 ring-hair", [bar("42%", "h-4"), <div class="flex flex-col gap-2.5">{textLines(lines)}</div>]);
    case "metric":
      return wrap("flex min-w-0 flex-col gap-2.5 rounded-card bg-card px-3.5 py-3 shadow-[var(--aui-shadow-card)] ring-1 ring-hair", [bar("46%", "h-3.5"), bar("64%", "h-8", "rounded-[10px]"), bar("38%", "h-3")]);
    case "chart": {
      const hs = [46, 70, 38, 84, 60, 92, 52, 76];
      return wrap(
        "flex items-end gap-2 pt-2",
        hs.map((p) => <span class="aui-skel block min-w-0 flex-1 rounded-t-[6px]" style={{ height: `${Math.round(((height ?? 150) * p) / 100)}px` }} />),
      );
    }
    case "table":
      return wrap(
        "flex flex-col",
        [
          <div class="flex h-9 items-center gap-4">{[bar("22%", "h-3"), bar("18%", "h-3"), bar("14%", "h-3", "ml-auto")]}</div>,
          ...Array.from({ length: Math.max(1, rows) }, (_, i) => <div class="flex h-[52px] items-center gap-4 border-t border-hair">{[bar(i % 2 ? "30%" : "36%"), bar(i % 3 ? "20%" : "26%"), bar("12%", "h-3.5", "ml-auto")]}</div>),
        ],
      );
    case "block":
      return wrap("", <span class="aui-skel block rounded-ctl" style={{ height: `${height ?? 120}px`, width: width ?? "100%" }} />);
    default:
      return wrap("flex flex-col gap-2.5 py-1", textLines(lines));
  }
}

/** Spinning circle, optionally with a word ("加载中"). `block`: centred in its own padded row (a card body). */
export function Spinner({ size = 18, label, block, tone, class: c }: { size?: number; label?: any; block?: boolean; tone?: Tone; class?: string }) {
  const toneCls = tone && tone !== "neutral" ? { good: "text-good-ink", warn: "text-warn-ink", bad: "text-bad-ink", info: "text-accent-ink", accent: "text-accent-ink" }[tone] : "text-fg3";
  return (
    <span data-aui="spinner" role="status" aria-live="polite" class={cx("inline-flex items-center gap-2 text-meta", toneCls, block && "flex w-full justify-center py-6", c)}>
      <Icon name="loader-circle" size={size} class="spin" />
      {label != null ? <span class="text-fg2">{label}</span> : <span class="sr-only">{tr("Loading")}</span>}
    </span>
  );
}

// ---------------------------------------------------------------- <Loaded> — a source's first load in one line

/** Anything with the shape of a data source (every / watch / tail / exec / ingest). */
export interface Loadable<T = any> {
  readonly value?: T;
  readonly items?: any[];
  readonly error?: string;
  readonly updatedAt?: number;
  readonly loading?: boolean;
  refresh?(): Promise<void>;
}

/** True until the source's first successful run (and it has not failed yet): show a placeholder instead of "0 items". */
export function isFirstLoad(src: Loadable | null | undefined): boolean {
  return !!src && src.updatedAt == null && !src.error;
}

/**
 * `<Loaded source={repos} skeleton="rows">{(list) => <Items>…</Items>}</Loaded>` — a Skeleton until the source's first
 * run finishes, a red card with 重试 if that run failed, then `children(value)`. A later failed refresh keeps showing
 * the last good value with a warning line above it (never let stale data look fresh).
 */
export function Loaded<T = any>({ source, skeleton = "text", lines, rows, height, children, stale = true }: { source: Loadable<T>; /** placeholder: a Skeleton variant, or any node (e.g. <Spinner block />) */ skeleton?: SkeletonVariant | Child; lines?: number; rows?: number; height?: number; children: (value: T) => any; /** warn above the content when the latest refresh failed (default true) */ stale?: boolean }) {
  const value = (source.value !== undefined ? source.value : (source.items as any)) as T;
  if (isFirstLoad(source)) return typeof skeleton === "string" ? <Skeleton variant={skeleton as SkeletonVariant} lines={lines} rows={rows} height={height} /> : skeleton;
  const retry = source.refresh ? (
    <Button size="sm" icon="refresh-cw" onPress={() => source.refresh!()} name="retry">
      {tr("Retry")}
    </Button>
  ) : undefined;
  if (source.error && source.updatedAt == null)
    return (
      <Alert tone="bad" title={tr("Could not load")} action={retry}>
        {source.error}
      </Alert>
    );
  const body = typeof children === "function" ? children(value) : children;
  if (source.error && stale)
    return (
      <div data-aui="loaded" class="flex flex-col gap-2.5">
        <div class="flex items-start gap-2 rounded-ctl bg-warn-soft px-3 py-2 text-meta text-warn-ink">
          <Icon name="triangle-exclamation-point" size={15} class="mt-0.5" />
          <span class="min-w-0 flex-1">{tr("Refresh failed — showing the last good data")}</span>
        </div>
        {body}
      </div>
    );
  return body;
}

// ---------------------------------------------------------------- CopyButton

/**
 * Copies text to the clipboard in the browser (works on plain-http tailnet pages too) and flips to a check +「已复制」
 * for a moment. `text` is what gets copied; without it the button copies the text of the element right before it.
 * Nothing goes to the server unless you give `onCopy` (then it is also an ordinary logged action).
 */
export function CopyButton({ text, label, size = "sm", variant = "icon", class: c, onCopy, name }: { text?: string; /** button word (variant "button"), default「复制」 */ label?: any; size?: "sm" | "md"; /** "icon": a small icon button (inline next to a value); "button": icon + word */ variant?: "icon" | "button"; class?: string; onCopy?: (ev: any) => unknown; name?: string }) {
  const word = label ?? tr("Copy");
  const s = size === "md" ? 18 : 15;
  const icon = variant === "icon";
  return (
    <button
      type="button"
      data-aui="copy"
      class={cx("aui-copy", icon ? (size === "md" ? "aui-copy-i size-10" : "aui-copy-i size-8") : cx("aui-copy-b", size === "md" ? "h-10 px-4 text-body" : "h-8 px-3 text-meta"), c)}
      data-aui-copy={text != null ? String(text) : undefined}
      data-aui-copy-prev={text == null ? "" : undefined}
      data-done={tr("Copied")}
      aria-label={icon ? (typeof word === "string" ? word : tr("Copy")) : undefined}
      title={icon ? (typeof word === "string" ? word : tr("Copy")) : undefined}
      onClick={onCopy}
      action={onCopy ? (name ?? "copy") : undefined}
    >
      <span class="aui-copy-ic">
        <Icon name="copy" size={s} />
      </span>
      <span class="aui-copy-ok">
        <Icon name="check" size={s} stroke={2.5} />
      </span>
      {!icon && <span class="aui-copy-t">{word}</span>}
    </button>
  );
}
