/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Built-in components. Everything renders on the server to HTML + Tailwind classes.
// Override hooks on every component:
//   class    — merged last; a utility from the same group replaces the default (tailwind-merge)
//   classes  — per-part classes, e.g. <Metric classes={{ value: "text-accent" }} />
//   data-aui="<component>" on the root and data-part="<part>" on parts, for page CSS (`export const css`)
import { h, Fragment, raw, type ActionEvent } from "./jsx";
import { t as tr, lang, tz } from "./i18n";
import { marked } from "marked";
import { extendTailwindMerge } from "tailwind-merge";
import iconNodes from "lucide-static/icon-nodes.json" with { type: "json" };
import { CopyButton } from "./feedback";

void Fragment;

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "accent";
type Parts<K extends string> = Partial<Record<K, string>>;

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["title", "body", "meta", "tiny", "figure"],
      radius: ["card", "ctl"],
      "font-weight": ["reg", "med", "strong"],
    },
  },
});

/** Join classes; later utilities replace earlier ones from the same group (`p-4` then `p-2` → `p-2`). */
export function cx(...xs: any[]): string {
  return twMerge(xs.flat(Infinity as 1).filter((x) => typeof x === "string" && x).join(" "));
}

// ---------- icons ----------

/** Old / common lucide names → names in the bundled lucide-static. */
const ICON_ALIASES: Record<string, string> = {
  "circle-alert": "circle-exclamation-point", "alert-circle": "circle-exclamation-point", "triangle-alert": "triangle-exclamation-point", "alert-triangle": "triangle-exclamation-point",
  "help-circle": "circle-question-mark", "circle-help": "circle-question-mark", "history": "clock-arrow-left", "shield-alert": "shield-exclamation-point", "octagon-alert": "octagon-exclamation-point",
  "check-circle": "circle-check", "x-circle": "circle-x", "alert-octagon": "octagon-exclamation-point", "message-circle-warning": "message-circle-exclamation-point",
};
/** Any lucide icon by name (https://lucide.dev/icons). Unknown names show a question-mark icon. Decorative unless `label` is given. */
export function Icon({ name, size = 16, class: c, label, stroke = 2 }: { name: string; size?: number; class?: string; label?: string; stroke?: number }) {
  const nodes = iconNodes as any;
  const n = (nodes[name] ?? nodes[ICON_ALIASES[name] ?? ""] ?? nodes["circle-question-mark"] ?? []) as [string, Record<string, string>][];
  return (
    <svg class={cx("icon", c)} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden={label ? undefined : "true"} role={label ? "img" : undefined} aria-label={label}>
      {label && <title>{label}</title>}
      {n.map(([tag, attrs]) => h(tag, attrs))}
    </svg>
  );
}

export const ink: Record<Tone, string> = { neutral: "text-fg2", good: "text-good-ink", warn: "text-warn-ink", bad: "text-bad-ink", info: "text-accent-ink", accent: "text-accent-ink" };
export const soft: Record<Tone, string> = { neutral: "bg-fill text-fg2", good: "bg-good-soft text-good-ink", warn: "bg-warn-soft text-warn-ink", bad: "bg-bad-soft text-bad-ink", info: "bg-accent-soft text-accent-ink", accent: "bg-accent-soft text-accent-ink" };
export const solid: Record<Tone, string> = { neutral: "bg-fg3", good: "bg-good", warn: "bg-warn", bad: "bg-bad", info: "bg-accent", accent: "bg-accent" };
export const toneVar: Record<Tone, string> = { neutral: "var(--aui-fg3)", good: "var(--aui-good)", warn: "var(--aui-warn)", bad: "var(--aui-bad)", info: "var(--aui-accent)", accent: "var(--aui-accent)" };
const toneIcon: Record<Tone, string> = { neutral: "circle-dot", good: "circle-check", warn: "triangle-exclamation-point", bad: "circle-x", info: "info", accent: "circle-dot" };
const toneWordEn: Record<Tone, string> = { neutral: "", good: "OK", warn: "Needs attention", bad: "Failing", info: "Info", accent: "" };
const toneWord = new Proxy(toneWordEn, { get: (o, k: string) => (o as any)[k] ? tr((o as any)[k]) : "" }) as Record<Tone, string>;

// ---------- time & number helpers ----------

export function ago(ts: number | string | Date | undefined | null, now = Date.now()): string {
  if (ts == null || ts === "") return tr("never");
  const t = typeof ts === "number" ? ts : new Date(ts).getTime();
  if (!isFinite(t)) return "?";
  let s = Math.round((now - t) / 1000);
  const fut = s < 0;
  s = Math.abs(s);
  if (lang() === "zh") {
    const z = s < 45 ? `${s} 秒` : s < 3600 ? `${Math.round(s / 60)} 分钟` : s < 86400 ? `${Math.round(s / 3600)} 小时` : `${Math.round(s / 86400)} 天`;
    return fut ? `${z}后` : `${z}前`;
  }
  const v = s < 45 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
  return fut ? `in ${v}` : `${v} ago`;
}

export function fmt(n: number | null | undefined, opts: { digits?: number; unit?: string; compact?: boolean } = {}): string {
  if (n == null || !isFinite(n)) return "–";
  const d = opts.digits ?? (Math.abs(n) >= 100 || Number.isInteger(n) ? 0 : 1);
  const s = opts.compact
    ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n)
    : n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d });
  return opts.unit ? `${s}${opts.unit}` : s;
}

export function bytes(n: number): string {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (Math.abs(n) >= 1024 && i < u.length - 1) (n /= 1024), i++;
  return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
}

/** "x / y" with thin spaces, as used across aui. */
export const ratio = (x: any, y: any) => `${x} / ${y}`;

/** Relative time that keeps ticking in the browser ("3m ago"). */
export function Time({ ts, class: c }: { ts: number | string | Date | undefined | null; class?: string }) {
  if (ts == null) return <span class={c}>{tr("never")}</span>;
  const t = typeof ts === "number" ? ts : new Date(ts).getTime();
  return (
    <time class={cx("tabular-nums", c)} datetime={new Date(t).toISOString()} data-aui-ago={String(t)} title={clock(t)}>
      {ago(t)}
    </time>
  );
}

export function countdownText(ms: number) {
  const late = ms < 0;
  let m = Math.round(Math.abs(ms) / 60_000);
  let hh = Math.floor(m / 60);
  m %= 60;
  if (hh >= 48) {
    const dd = Math.floor(hh / 24);
    hh %= 24;
    if (lang() === "zh") return late ? `已晚 ${dd} 天 ${hh} 小时` : `还剩 ${dd} 天 ${hh} 小时`;
    return late ? `${dd}d ${hh}h late` : `${dd}d ${hh}h left`;
  }
  if (lang() === "zh") {
    const z = hh ? `${hh} 小时 ${m} 分` : `${m} 分钟`;
    return late ? `已晚 ${z}` : `还剩 ${z}`;
  }
  const s = hh ? `${hh}h ${m}m` : `${m}m`;
  return late ? `${s} late` : `${s} left`;
}

/** Live countdown to a deadline, ticking in the browser ("1h 12m left" / "8m late"); warn/bad near/after it. */
export function Countdown({ to, warnMins = 30, class: c }: { to: number | string | Date; warnMins?: number; class?: string }) {
  const t = typeof to === "number" ? to : new Date(to).getTime();
  const left = t - Date.now();
  const tone: Tone = left < 0 ? "bad" : left < warnMins * 60_000 ? "warn" : "good";
  return (
    <span data-aui="countdown" class={cx("tabular-nums font-med", ink[tone], c)} data-aui-countdown={String(t)} data-warn={String(warnMins)}>
      {countdownText(left)}
    </span>
  );
}

/** Format a time in the page language and time zone (`export const tz`). */
export function clock(t: number | string | Date, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }) {
  return new Date(t).toLocaleString(lang() === "zh" ? "zh-CN" : "en-GB", { timeZone: tz(), ...opts });
}

/** Where the data came from and when. Put one at the end of every page (snapshot = not live). */
export function DataSource({ children, at, snapshot }: { children: any; at?: number | string | null; snapshot?: boolean }) {
  return (
    <div data-aui="source" class="flex items-start gap-1.5 px-1 text-tiny text-fg3">
      <Icon name={snapshot ? "archive" : "database"} size={12} class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">
      <span>{children}</span>
      {at != null && (
        <span class="ml-1 inline-flex items-center gap-1 whitespace-nowrap">
          {`· ${tr(snapshot ? "snapshot" : "updated")} `}
          {snapshot ? <span class="tabular-nums">{clock(at)}</span> : <Time ts={at} />}
        </span>
      )}
      </span>
    </div>
  );
}

// ---------- layout ----------

/** Lead with the conclusion: one sentence the human should read first. */
export function Headline({ title, tone = "neutral", children, updated, icon, class: c, classes = {} }: { title: any; tone?: Tone; children?: any; updated?: number | null; icon?: string; class?: string; classes?: Parts<"title" | "icon" | "body" | "text"> }) {
  const ic = icon ?? (tone !== "neutral" ? toneIcon[tone] : undefined);
  return (
    <header data-aui="headline" class={cx("flex flex-col gap-1.5 pt-1", c)}>
      <div class="flex items-start gap-2.5">
        {ic && (
          <span data-part="icon" class={cx("mt-[3px]", ink[tone], classes.icon)}>
            <Icon name={ic} size={22} label={toneWord[tone] || undefined} />
          </span>
        )}
        <h1 data-part="title" class={cx("text-title font-strong tracking-[-0.01em]", classes.title)}>{title}</h1>
      </div>
      {(children || updated != null) && (
        <div data-part="body" class={cx("flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-fg2", ic && "pl-[32px]", classes.body)}>
          {children && <div data-part="text" class={cx("max-w-prose", classes.text)}>{children}</div>}
          {updated != null && (
            <span class="inline-flex items-center gap-1 text-fg3">
              <Icon name="clock" size={13} />
              <Time ts={updated} />
            </span>
          )}
        </div>
      )}
    </header>
  );
}

export function Section({ title, children, aside, class: c, id }: { title?: any; children?: any; aside?: any; class?: string; id?: string }) {
  return (
    <section data-aui="section" id={id} class={cx("flex min-w-0 flex-col gap-2.5", c)}>
      {(title || aside) && (
        <div class="flex min-h-6 items-center justify-between gap-2 px-1">
          <h2 data-part="title" class="text-meta font-strong text-fg2">{title}</h2>
          {aside && <div class="flex items-center gap-2 text-meta text-fg3">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const hasContent = (x: any) => x != null && x !== false && !(Array.isArray(x) && x.every((y) => y == null || y === false));

export function Card({ title, subtitle, aside, tone, icon, children, footer, class: c, classes = {}, pad = true, id, scrollKey, push, menu }: { title?: any; subtitle?: any; aside?: any; tone?: Tone; icon?: string; children?: any; footer?: any; class?: string; classes?: Parts<"header" | "title" | "body" | "footer">; pad?: boolean; id?: string; /** when this value changes (e.g. the selected item id), the browser scrolls the card into view */ scrollKey?: string | number | null; /** tap opens the <Push param id> sub-page (layout.tsx) */ push?: [string, string]; /** long-press / right-click opens the <Menu id> */ menu?: string }) {
  const ic = icon ?? (tone && tone !== "neutral" ? toneIcon[tone] : undefined);
  const body = hasContent(children);
  return (
    <div data-aui="card" id={id} data-aui-scroll={scrollKey != null ? String(scrollKey) : undefined} data-aui-push={push ? `${push[0]}=${push[1]}` : undefined} role={push ? "link" : undefined} tabindex={push ? "0" : undefined} data-aui-menu={menu} class={cx("min-w-0 scroll-mt-16 rounded-card bg-card shadow-[var(--aui-shadow-card)] ring-1 ring-hair", push && "cursor-pointer", tone === "bad" && "ring-[1.5px] ring-bad/55", tone === "warn" && "ring-[1.5px] ring-warn/60", c)}>
      {(title || aside) && (
        <div data-part="header" class={cx("flex items-start justify-between gap-3 px-4 pt-3.5", !body && !footer && "pb-3.5", classes.header)}>
          <div class="flex min-w-0 items-start gap-2">
            {ic && (
              <span class={cx("mt-[3px]", ink[tone ?? "neutral"])}>
                <Icon name={ic} size={16} label={tone ? toneWord[tone] || undefined : undefined} />
              </span>
            )}
            <div class="min-w-0">
              {title && <h3 data-part="title" class={cx("text-body font-strong", classes.title)}>{title}</h3>}
              {subtitle && <div class="mt-0.5 text-meta text-fg3">{subtitle}</div>}
            </div>
          </div>
          {aside && <div class="flex shrink-0 items-center gap-2 pt-px text-meta text-fg3">{aside}</div>}
        </div>
      )}
      {body && <div data-part="body" class={cx(pad && "px-4 py-3.5", "flex flex-col gap-3.5", classes.body)}>{children}</div>}
      {footer && <div data-part="footer" class={cx("mx-4 border-t border-hair py-3 text-meta text-fg3", classes.footer)}>{footer}</div>}
    </div>
  );
}

export function Grid({ cols = 2, children, class: c, wide }: { cols?: number; children?: any; class?: string; /** columns from 1024px up */ wide?: number }) {
  const sm = cols <= 3 ? cols : 2;
  return <div data-aui="grid" class={cx("grid gap-2.5", `grid-cols-${sm}`, cols > 3 && `md:grid-cols-${cols}`, wide && `lg:grid-cols-${wide}`, c)}>{children}</div>;
}

/** Main + side column on wide screens (≥1024px), stacked on phones. */
export function Split({ children, side, class: c, sideFirst }: { children?: any; side?: any; class?: string; /** on phones put the side column above the main one (e.g. controls above a map) */ sideFirst?: boolean }) {
  return (
    <div data-aui="split" class={cx("flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start", c)}>
      <div class="flex min-w-0 flex-col gap-4">{children}</div>
      {side && <div class={cx("flex min-w-0 flex-col gap-4", sideFirst && "max-lg:order-first")}>{side}</div>}
    </div>
  );
}

export function Row({ children, class: c, gap = 2 }: { children?: any; class?: string; gap?: number }) {
  return <div class={cx("flex flex-wrap items-center", `gap-${gap}`, c)}>{children}</div>;
}

export function Stack({ children, class: c, gap = 3 }: { children?: any; class?: string; gap?: number }) {
  return <div class={cx("flex flex-col", `gap-${gap}`, c)}>{children}</div>;
}

export function Divider() {
  return <hr class="border-hair" />;
}

/** Collapsible details, closed by default; details stay out of the first screen. */
export function Disclosure({ summary, children, open, aside, class: c, icon, tone }: { summary: any; children?: any; open?: boolean; aside?: any; class?: string; icon?: string; tone?: Tone }) {
  return (
    <details data-aui="disclosure" class={cx("group/disc", c)} open={open}>
      <summary class="flex min-h-11 items-center gap-2.5 rounded-ctl py-1.5 select-none">
        {icon && (
          <span class={ink[tone ?? "neutral"]}>
            <Icon name={icon} size={16} />
          </span>
        )}
        <span class="min-w-0 flex-1">{summary}</span>
        {aside && <span class="shrink-0 text-meta text-fg3">{aside}</span>}
        <Icon name="chevron-down" size={16} class="shrink-0 text-fg3 transition-transform group-open/disc:rotate-180" />
      </summary>
      <div class="aui-collapse">
        <div>
          <div class="pt-2 pb-1">{children}</div>
        </div>
      </div>
    </details>
  );
}

// ---------- text-ish ----------

export function Badge({ tone = "neutral", icon, children, class: c }: { tone?: Tone; icon?: string; children?: any; class?: string }) {
  return (
    <span data-aui="badge" class={cx("inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-tiny font-med whitespace-nowrap", soft[tone], c)}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

/** Status with icon + label (color never carries meaning alone). */
export function Status({ tone = "neutral", icon, children, class: c }: { tone?: Tone; icon?: string; children?: any; class?: string }) {
  return (
    <span data-aui="status" class={cx("inline-flex items-center gap-1.5 text-meta font-med", ink[tone], c)}>
      <Icon name={icon ?? toneIcon[tone]} size={15} />
      {children}
    </span>
  );
}

export function Alert({ tone = "info", title, children, action, icon }: { tone?: Tone; title?: any; children?: any; action?: any; icon?: string }) {
  const needs = tone === "warn" || tone === "bad";
  return (
    <div data-aui="alert" class={cx("flex items-start gap-3 rounded-ctl px-3.5 py-3", needs ? soft[tone] : "bg-fill text-fg")}>
      <span class={cx("mt-px", ink[tone])}>
        <Icon name={icon ?? toneIcon[tone]} size={18} />
      </span>
      <div class="min-w-0 flex-1 text-meta">
        {title && <div class="text-body font-strong">{title}</div>}
        {children && <div class={cx(title && "mt-0.5", needs ? "" : "text-fg2")}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ title, children, icon = "inbox", action }: { title?: any; children?: any; icon?: string; action?: any }) {
  // v1 usage: <Empty>text</Empty> → the text is the title
  const t = title ?? children ?? tr("Nothing here yet");
  const body = title ? children : undefined;
  return (
    <div data-aui="empty" class="flex flex-col items-center gap-1.5 px-4 pt-5 pb-6 text-center">
      <span class="mb-1 text-fg3">
        <Icon name={icon} size={32} stroke={1.75} />
      </span>
      <h3 class="text-body font-strong">{t}</h3>
      {body && <p class="max-w-xs text-meta text-fg2">{body}</p>}
      {action && <div class="mt-2">{action}</div>}
    </div>
  );
}

export function Code({ children, class: c, copy }: { children?: any; class?: string; /** a small copy button after it (true = copy the code's text, or the string to copy) */ copy?: boolean | string }) {
  const code = <code class={cx("rounded-md bg-fill px-1.5 py-0.5 font-mono text-[0.86em]", copy && "min-w-0 break-all", c)}>{children}</code>;
  if (!copy) return code;
  return (
    <span data-aui="code" class="inline-flex max-w-full items-center gap-0.5 align-middle">
      {code}
      <CopyButton text={typeof copy === "string" ? copy : undefined} class="-my-1.5" />
    </span>
  );
}

marked.setOptions({ gfm: true, breaks: false });
export function Markdown({ children, text, class: c }: { children?: string | string[]; text?: string; class?: string }) {
  const src = text ?? (Array.isArray(children) ? children.join("") : (children ?? ""));
  return raw(marked.parse(String(src), { async: false }) as string, "div", { class: cx("aui-md", c), "data-aui": "markdown" });
}

/** Key/value rows. `copy`: a copy button after every value (true) or after the values of these keys. */
export function KV({ items, class: c, copy }: { items: [any, any][] | Record<string, any>; class?: string; copy?: boolean | string[] }) {
  const rows = Array.isArray(items) ? items : Object.entries(items);
  const copyable = (k: any) => copy === true || (Array.isArray(copy) && copy.includes(String(k)));
  return (
    <dl data-aui="kv" class={cx("flex flex-col", c)}>
      {rows.map(([k, v]) => (
        <div class="flex min-h-10 items-center justify-between gap-4 border-b border-hair py-1.5 last:border-0">
          <dt class="shrink-0 whitespace-nowrap text-fg2">{k}</dt>
          {copyable(k) ? (
            <dd class="-mr-1.5 flex min-w-0 items-center justify-end gap-0.5 text-right tabular-nums">
              <span class="min-w-0 break-words">{v}</span>
              <CopyButton text={typeof v === "string" || typeof v === "number" ? String(v) : undefined} class="shrink-0" />
            </dd>
          ) : (
            <dd class="min-w-0 text-right tabular-nums break-words">{v}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

// ---------- numbers ----------

export function Metric({ label, value, unit, delta, deltaGood = "up", hint, tone, spark, icon, class: c, classes = {} }: { label: any; value: any; unit?: string; delta?: number | string; deltaGood?: "up" | "down"; hint?: any; tone?: Tone; spark?: number[]; icon?: string; class?: string; classes?: Parts<"label" | "value" | "unit" | "hint"> }) {
  let dNode: any = null;
  if (typeof delta === "number" && delta !== 0) {
    const dTone: Tone = (delta > 0) === (deltaGood === "up") ? "good" : "bad";
    dNode = (
      <span class={cx("tabular-nums inline-flex items-center gap-0.5 font-med", ink[dTone])}>
        <Icon name={delta > 0 ? "arrow-up" : "arrow-down"} size={12} />
        {fmt(Math.abs(delta))}
      </span>
    );
  } else if (typeof delta === "string" && delta) dNode = <span class="font-med text-fg2">{delta}</span>;
  const len = String(value).length;
  return (
    <div data-aui="metric" class={cx("flex min-w-0 flex-col gap-1 rounded-card bg-card px-3.5 py-3 shadow-[var(--aui-shadow-card)] ring-1 ring-hair", c)}>
      <div data-part="label" class={cx("flex items-center gap-1.5 text-meta text-fg2", classes.label)}>
        {icon && <Icon name={icon} size={14} class="text-fg3" />}
        <span class="leading-tight">{label}</span>
      </div>
      <div class="flex items-baseline gap-1">
        <span data-part="value" class={cx(len > 9 ? "text-[1.125rem]" : len > 7 ? "text-[1.375rem]" : "text-figure", "tabular-nums font-strong tracking-[-0.02em] whitespace-nowrap", tone && tone !== "neutral" && ink[tone], classes.value)}>
          {value}
        </span>
        {unit && <span data-part="unit" class={cx("text-meta text-fg3", classes.unit)}>{unit}</span>}
      </div>
      {(dNode || hint) && (
        <div data-part="hint" class={cx("flex items-center gap-2 text-tiny", classes.hint)}>
          {dNode}
          {hint && <span class="line-clamp-2 min-w-0 text-fg3">{hint}</span>}
        </div>
      )}
      {spark && spark.length > 1 && <Sparkline data={spark} tone={tone} />}
    </div>
  );
}

/** value/max. Neutral until it needs attention: warn from `warnAt` (75%), bad from `badAt` (90%), unless `tone` is given. */
export function Progress({ value, max = 100, label, tone, detail, warnAt = 0.75, badAt = 0.9, invert }: { value: number; max?: number; label?: any; tone?: Tone; detail?: any; warnAt?: number; badAt?: number; /** low is bad (free space, battery) */ invert?: boolean }) {
  const r = Math.max(0, Math.min(1, value / (max || 1)));
  const lvl = invert ? 1 - r : r;
  const t: Tone = tone ?? (lvl >= badAt ? "bad" : lvl >= warnAt ? "warn" : "neutral");
  return (
    <div data-aui="progress" class="flex flex-col gap-2">
      {(label || detail !== undefined) && (
        <div class="flex items-baseline justify-between gap-3">
          <span class="min-w-0 truncate">{label}</span>
          <span class={cx("shrink-0 tabular-nums text-meta", t === "neutral" ? "text-fg2" : cx(ink[t], "font-med"))}>{detail ?? `${Math.round(r * 100)}%`}</span>
        </div>
      )}
      <div class="h-1.5 overflow-hidden rounded-full bg-fill-strong" role="progressbar" aria-valuenow={String(value)} aria-valuemax={String(max)}>
        <div class={cx("h-full rounded-full", t === "neutral" ? "bg-fg3" : solid[t])} style={{ width: `${(r * 100).toFixed(1)}%` }} />
      </div>
    </div>
  );
}

// ---------- table ----------

export type Column<R> = string | { key: string; label?: any; align?: "left" | "right" | "center"; render?: (row: R, i: number) => any; class?: string; hideOnPhone?: boolean };

export function Table<R extends Record<string, any>>({ columns, rows, empty, class: c, dense }: { columns?: Column<R>[]; rows: R[] | any[][]; empty?: any; class?: string; dense?: boolean }) {
  const cols = (columns ?? (rows[0] && !Array.isArray(rows[0]) ? Object.keys(rows[0]) : (rows[0] as any[] | undefined)?.map((_, i) => String(i)) ?? [])).map((col) =>
    typeof col === "string" ? { key: col, label: col } : { label: col.key, ...col },
  ) as any[];
  if (!rows.length) return <Empty>{empty ?? tr("No rows")}</Empty>;
  return (
    <div data-aui="table" class={cx("aui-scrollx -mx-4 overflow-x-auto", c)}>
      <table class="w-full border-collapse">
        <thead>
          <tr>
            {cols.map((col) => (
              <th class={cx("h-9 px-4 text-tiny font-med whitespace-nowrap text-fg3", col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left", col.hideOnPhone && "max-sm:hidden")}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row: any, i) => (
            <tr class="border-t border-hair">
              {cols.map((col, ci) => {
                const v = col.render ? col.render(row, i) : Array.isArray(row) ? row[ci] : row[col.key];
                return <td class={cx("px-4 align-middle", dense ? "h-10" : "h-[52px] py-1.5", col.align === "right" && "text-right tabular-nums", col.align === "center" && "text-center", ci === 0 && "font-med max-sm:max-w-[46vw] break-words", col.hideOnPhone && "max-sm:hidden", col.class)}>{v as any}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- charts (server-rendered SVG) ----------

// blue, orange, teal, amber, violet, pink first; the green (s6) and red (s8) slots come last so they rarely
// read as "good" / "bad". Same order as the approved phone kit.
const SERIES = ["s1", "s2", "s3", "s4", "s7", "s5", "s6", "s8"];
/** Categorical color for series slot i (fixed order, never cycled past 8). */
export const seriesColor = (i: number) => `var(--aui-${SERIES[i % 8]})`;

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) (max = min + 1), (min = min - (min === 0 ? 0 : 1));
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? mag * 10;
  const lo = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= max + step * 0.5; v += step) out.push(+v.toFixed(10));
  return out;
}

export interface Series {
  name: string;
  data: (number | null)[];
  /** fixed color, e.g. "var(--aui-s2)" (same meaning → same color everywhere) */
  color?: string;
  /** dashed reference line: no area, no end dot */
  dashed?: boolean;
}

/** A dashed reference series (「平均」「上周」「11 月上旬日均」): one value for the whole width or one per point. */
export interface Baseline {
  name: string;
  data: (number | null)[] | number;
  color?: string;
}

/**
 * Line / area chart. `labels` are x-axis labels (same length as data). One axis only.
 * Lines stretch to any width; all text is HTML so it never scales with the chart. Tap / hover a column for its values.
 */
export function LineChart({ series, labels, height = 150, format = (n: number) => fmt(n), min, max, area, stacked, baseline, endLabel, marks, tips }: { series: Series[] | Series; labels?: string[]; height?: number; format?: (n: number) => string; min?: number; max?: number; area?: boolean; /** stack the series as filled areas (parts of a total over time) */ stacked?: boolean; /** dashed reference series (「平均」「上周」) */ baseline?: Baseline | Baseline[]; /** write each line's last value at its right end */ endLabel?: boolean; /** horizontal reference lines (limits, budgets) */ marks?: { value: number; label?: string; tone?: Tone }[]; /** tap text per point (default: label + every series) */ tips?: string[] }) {
  const main = Array.isArray(series) ? series : [series];
  const n = Math.max(0, ...main.map((s) => s.data.length));
  if (n < 2) return <Empty icon="activity" title={tr("Collecting data")}>{tr("The chart appears after the second sample.")}</Empty>;
  const ok = (v: any): v is number => typeof v === "number" && isFinite(v);
  const run: number[] = Array(n).fill(0);
  const drawn = main.map((s, k) => {
    const own = Array.from({ length: n }, (_, i) => (ok(s.data[i]) ? (s.data[i] as number) : null));
    const vals = stacked ? own.map((v, i) => (run[i] = run[i]! + (v ?? 0))) : own;
    return { name: s.name, color: s.color ?? seriesColor(k), dashed: !!s.dashed, own, vals: vals as (number | null)[], base: false };
  });
  const bls = (baseline == null ? [] : Array.isArray(baseline) ? baseline : [baseline]).map((b) => {
    const own = typeof b.data === "number" ? Array(n).fill(b.data) : Array.from({ length: n }, (_, i) => (ok((b.data as any[])[i]) ? (b.data as number[])[i]! : null));
    return { name: b.name, color: b.color ?? "var(--aui-fg2)", dashed: true, own, vals: own, base: true };
  });
  const ss = [...drawn, ...bls];
  const vals = ss.flatMap((s) => s.vals.filter(ok));
  for (const m of marks ?? []) vals.push(m.value);
  const lo = min ?? Math.min(0, ...vals), hi = max ?? Math.max(...vals);
  let ticks = niceTicks(lo, hi);
  for (let c = 3; c >= 1 && new Set(ticks.map(format)).size < ticks.length; c--) ticks = niceTicks(lo, hi, c);
  if (new Set(ticks.map(format)).size < ticks.length) ticks = [ticks[0]!, ticks[0]! + Math.max(1, ticks[ticks.length - 1]! - ticks[0]!)];
  // niceTicks may stop half a step under the max: add a tick so nothing is drawn above the chart
  if (max == null && ticks.length > 1 && ticks[ticks.length - 1]! < hi) ticks.push(+(ticks[ticks.length - 1]! + (ticks[1]! - ticks[0]!)).toFixed(10));
  const y0 = ticks[0]!, y1 = ticks[ticks.length - 1]!;
  const H = height, W = 1000, T = 6, B = 4;
  const xp = (i: number) => (i / (n - 1)) * 100; // percent
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (v: number) => T + (1 - (v - y0) / (y1 - y0 || 1)) * (H - T - B);
  const lblIdx = labels ? [...new Set([0, Math.floor((n - 1) / 2), n - 1])] : [];
  const colW = W / (n - 1);
  const lastOf = (a: (number | null)[]) => {
    for (let i = a.length - 1; i >= 0; i--) if (ok(a[i])) return i;
    return -1;
  };
  const line = (a: (number | null)[]) => a.map((v, i) => (ok(v) ? `${i === 0 || !ok(a[i - 1]) ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}` : "")).join("");
  // stacked: only the top line (the total) gets an end dot / label
  const topK = drawn.length - 1;
  const ended = ss.filter((s, k) => !stacked || k >= topK);
  // end labels: each line's last value at its right end, pushed apart so they never overlap (≥ 15 px)
  const ends = endLabel
    ? ended
        .map((s) => ({ s, i: lastOf(s.vals) }))
        .filter((e) => e.i >= 0)
        .map((e) => ({ y: y(e.s.vals[e.i]!), text: format(stacked && !e.s.base ? e.s.vals[e.i]! : e.s.own[e.i]!), color: e.s.dashed ? "var(--aui-fg2)" : e.s.color, strong: !e.s.dashed }))
        .sort((a, b) => a.y - b.y)
    : [];
  for (const e of ends) e.y = Math.min(H - 7, Math.max(7, e.y));
  for (let i = 1; i < ends.length; i++) ends[i]!.y = Math.max(ends[i]!.y, ends[i - 1]!.y + 15);
  for (let i = ends.length - 1; i >= 0; i--) ends[i]!.y = Math.min(ends[i]!.y, i === ends.length - 1 ? H - 7 : ends[i + 1]!.y - 15);
  const tipOf = (i: number) =>
    tips?.[i] ?? [labels?.[i] ?? "", ...ss.map((s) => `${s.name} ${ok(s.own[i]) ? format(s.own[i]!) : "—"}`)].filter(Boolean).join("\n");
  const showLegend = ss.length > 1;
  return (
    <div data-aui="linechart" data-aui-chart class="flex flex-col gap-2.5">
      {showLegend && (
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-meta">
          {ss.map((s) => {
            const li = lastOf(s.own);
            return (
              <span class="inline-flex items-center gap-1.5 text-fg2">
                {s.dashed ? <span class="h-0 w-3.5 border-t-2 border-dashed" style={{ borderColor: s.color }} /> : <span class="h-[3px] w-3.5 rounded-full" style={{ background: s.color }} />}
                {s.name}
                {!endLabel && li >= 0 && <span class="font-med text-fg tabular-nums">{format(s.own[li]!)}</span>}
              </span>
            );
          })}
        </div>
      )}
      <div class={cx("grid gap-x-2", endLabel ? "grid-cols-[auto_minmax(0,1fr)_auto]" : "grid-cols-[auto_minmax(0,1fr)]")}>
        <div class="relative text-right text-tiny leading-none text-fg3 tabular-nums" style={{ height: `${H}px` }}>
          {ticks.map((t) => (
            <div class="pr-0.5 whitespace-nowrap" style={{ position: "relative", top: `${y(t) - 6}px`, height: "0" }}>{format(t)}</div>
          ))}
          <div class="invisible h-0 overflow-hidden">{ticks.map((t) => <div>{format(t)}</div>)}</div>
        </div>
        <div class="relative" style={{ height: `${H}px` }}>
          <svg class="aui-chart absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={ss.map((s) => s.name).join(", ")}>
            {ticks.map((t) => <line class="grid" x1="0" x2={W} y1={y(t)} y2={y(t)} vector-effect="non-scaling-stroke" />)}
            {(marks ?? []).map((m) => <line x1="0" x2={W} y1={y(m.value)} y2={y(m.value)} stroke={toneVar[m.tone ?? "warn"]} stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />)}
            {drawn.map((s, k) => {
              if (s.dashed || !(area || stacked)) return null;
              const fi = s.vals.findIndex(ok), li = lastOf(s.vals);
              if (fi < 0) return null;
              const below = stacked && k > 0 ? drawn[k - 1]!.vals : null;
              const back = below ? Array.from({ length: li - fi + 1 }, (_, j) => li - j).map((i) => `L${x(i).toFixed(1)},${y(below[i] ?? y0).toFixed(1)}`).join("") : `L${x(li).toFixed(1)},${y(y0).toFixed(1)}L${x(fi).toFixed(1)},${y(y0).toFixed(1)}`;
              return <path data-tw d={`${line(s.vals)}${back}Z`} fill={s.color} fill-opacity={stacked ? "0.8" : "0.12"} />;
            })}
            {ss.map((s) => (
              <path data-tw d={line(s.vals)} fill="none" stroke={s.color} stroke-width={s.dashed ? "1.5" : "2"} stroke-dasharray={s.dashed ? "5 4" : undefined} stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
            ))}
            {Array.from({ length: n }, (_, i) => (
              <g class="pt aui-col" data-tip={tipOf(i)}>
                <rect x={Math.max(0, x(i) - colW / 2).toFixed(1)} y="0" width={colW.toFixed(1)} height={H} fill="transparent" />
                <line class="tip" x1={x(i)} x2={x(i)} y1="0" y2={H} stroke="var(--aui-fg3)" stroke-width="1" vector-effect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
          {ended.map((s) => {
            if (s.dashed) return null;
            const li = lastOf(s.vals);
            return li < 0 ? null : <span class="aui-tr pointer-events-none absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card" style={{ left: `${xp(li)}%`, top: `${y(s.vals[li]!).toFixed(1)}px`, background: s.color }} />;
          })}
          {(marks ?? []).map((m) => (m.label ? <span class="pointer-events-none absolute right-0 -translate-y-full pb-0.5 text-tiny leading-none font-med" style={{ top: `${y(m.value)}px`, color: toneVar[m.tone ?? "warn"] }}>{m.label}</span> : null))}
        </div>
        {endLabel && (
          <div class="relative text-tiny leading-none tabular-nums" style={{ height: `${H}px` }}>
            {ends.map((e) => (
              <span class={cx("aui-tr absolute left-0 -translate-y-1/2 whitespace-nowrap", e.strong ? "font-strong text-fg" : "text-fg2")} style={{ top: `${e.y.toFixed(1)}px` }}>{e.text}</span>
            ))}
            <div class="invisible h-0 overflow-hidden font-strong">{ends.map((e) => <div>{e.text}</div>)}</div>
          </div>
        )}
        {labels && <span />}
        {labels && (
          <div class="relative mt-1 h-4 text-tiny leading-none text-fg3 tabular-nums">
            {lblIdx.map((i) => (
              <span class={cx("absolute whitespace-nowrap", i === 0 ? "" : i === n - 1 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${xp(i)}%` }}>
                {labels[i]}
              </span>
            ))}
          </div>
        )}
        {labels && endLabel && <span />}
      </div>
    </div>
  );
}

/** Trend only, no axes; the last point is dotted. Full width by default; `width` = fixed px (inline, e.g. in list rows). */
export function Sparkline({ data, height = 26, tone, width, dot = true, tip, class: c }: { data: number[]; height?: number; tone?: Tone; /** fixed px width (inline); default stretches to the parent */ width?: number; /** dot on the last point */ dot?: boolean; tip?: string; class?: string }) {
  const ds = data.filter((v) => typeof v === "number" && isFinite(v));
  if (ds.length < 2) return null;
  const mn = Math.min(...ds), mx = Math.max(...ds);
  const W = width ?? 120, H = height, P = width ? 3 : 0;
  const X = (i: number) => P + (i / (ds.length - 1)) * (W - 2 * P);
  const Y = (v: number) => H - 3 - ((v - mn) / (mx - mn || 1)) * (H - 6);
  const pts = ds.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const color = tone && tone !== "neutral" ? (tone === "info" || tone === "accent" ? "var(--aui-s1)" : toneVar[tone]) : "var(--aui-fg3)";
  const ly = Y(ds[ds.length - 1]!);
  if (width)
    return (
      <svg data-aui="sparkline" data-tip={tip} class={cx("inline-block shrink-0 align-middle", c)} width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden={tip ? undefined : "true"}>
        <polyline points={pts} fill="none" stroke={color} stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" />
        {dot && <circle cx={X(ds.length - 1).toFixed(1)} cy={ly.toFixed(1)} r="2.5" fill={color} />}
      </svg>
    );
  return (
    <span data-aui="sparkline" data-tip={tip} class={cx("relative mt-1 block w-full", c)} style={{ height: `${H}px` }} aria-hidden={tip ? undefined : "true"}>
      <svg class="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <polyline points={pts} fill="none" stroke={color} stroke-width="1.75" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />
      </svg>
      {dot && <span class="absolute right-0 size-[5px] translate-x-1/2 -translate-y-1/2 rounded-full" style={{ top: `${ly.toFixed(1)}px`, background: color }} />}
    </span>
  );
}

export interface Bar {
  label: any;
  /** null = no data (shown as "–", no bar) */
  value: number | null;
  tone?: Tone;
  hint?: any;
  color?: string;
}

/** Bars. Horizontal: label + value on one line, full-width bar below (phone friendly). Vertical: columns. */
export function BarChart({ data, format = (n: number) => fmt(n), max, vertical, height = 130 }: { data: Bar[]; format?: (n: number) => string; max?: number; vertical?: boolean; height?: number }) {
  if (!data.length) return <Empty>{tr("No data")}</Empty>;
  const mx = max ?? Math.max(...data.map((d) => d.value ?? 0), 0);
  const show = (v: number | null) => (v == null ? "—" : format(v));
  const tipOf = (d: Bar) => `${typeof d.label === "string" || typeof d.label === "number" ? `${d.label} · ` : ""}${show(d.value)}${typeof d.hint === "string" ? ` · ${d.hint}` : ""}`;
  if (!vertical)
    return (
      <div data-aui="barchart" data-aui-chart class="flex flex-col gap-3">
        {data.map((d) => (
          <div class="aui-mark flex flex-col gap-1.5" data-tip={tipOf(d)}>
            <div class="flex items-baseline justify-between gap-3 text-meta">
              <span class="min-w-0 truncate text-fg2">{d.label}</span>
              <span class="shrink-0 tabular-nums font-med">
                {d.value == null ? <span class="text-fg3">—</span> : format(d.value)}
                {d.hint && <span class="ml-1.5 font-reg text-fg3">{d.hint}</span>}
              </span>
            </div>
            <div class="h-2 rounded-full bg-fill">
              {d.value != null && <div class={cx("aui-tr h-full rounded-full", d.tone ? solid[d.tone] : !d.color && "bg-s1")} style={{ width: `${mx ? Math.max(0.5, (d.value / mx) * 100).toFixed(1) : 0}%`, ...(d.color ? { background: d.color } : {}) }} />}
            </div>
          </div>
        ))}
      </div>
    );
  const labelEvery = Math.ceil(data.length / 8);
  return (
    <div data-aui="barchart" data-aui-chart class="flex flex-col gap-1">
      <div class="flex items-end gap-[2px] border-b border-hair" style={{ height: `${height}px` }}>
        {data.map((d, i) => {
          const pct = mx && d.value != null ? (d.value / mx) * 100 : 0;
          const last = i === data.length - 1;
          return (
            <div class="aui-mark relative flex h-full min-w-0 flex-1 flex-col items-center justify-end" data-tip={tipOf(d)}>
              {last && <span class="mb-1 text-tiny leading-none font-strong tabular-nums text-fg">{show(d.value)}</span>}
              <span class="aui-tr w-full max-w-[22px] rounded-t-[4px]" style={{ height: `${pct.toFixed(1)}%`, minHeight: (d.value ?? 0) > 0 ? "2px" : "0", background: d.color ?? (d.tone ? toneVar[d.tone] : last ? "var(--aui-s1)" : "color-mix(in oklab, var(--aui-s1) 45%, var(--aui-card))") }} />
            </div>
          );
        })}
      </div>
      <div class="flex gap-[2px] text-tiny leading-none text-fg3 tabular-nums">
        {data.map((d, i) => (
          <span class="min-w-0 flex-1 text-center whitespace-nowrap">{i % labelEvery === 0 || i === data.length - 1 ? d.label : ""}</span>
        ))}
      </div>
    </div>
  );
}

// ---------- boards & lists ----------

export interface BoardItem {
  title: any;
  meta?: any;
  tone?: Tone;
  tags?: string[];
  href?: string;
  /** tap → onPress(value) on the server */
  value?: string;
  onPress?: (value: string, ev: ActionEvent) => unknown;
  selected?: boolean;
  /** action-log name for this card (default "<board name>:select") */
  name?: string;
}
export interface BoardColumn {
  title: any;
  items: BoardItem[];
  tone?: Tone;
  /** total shown in the header (defaults to items.length) */
  count?: number;
  /** one small line under the column header */
  note?: any;
  /** a "show N more" row at the end */
  more?: { label: any; onPress: (ev: ActionEvent) => unknown; name?: string };
}
export function Kanban({ columns, name = "board" }: { columns: BoardColumn[]; name?: string }) {
  return (
    <div data-aui="kanban" class="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:auto-cols-fr lg:grid-flow-col lg:overflow-visible lg:px-0">
      {columns.map((col) => (
        <div class="flex w-[78%] max-w-72 shrink-0 snap-start flex-col gap-2 rounded-card bg-fill p-2 lg:w-auto lg:max-w-none">
          <div class="flex h-8 items-center justify-between px-1.5">
            <span class="inline-flex items-center gap-1.5 text-meta font-strong">
              {col.tone && <span class={cx("size-2 rounded-full", solid[col.tone])} />}
              {col.title}
            </span>
            <span class="tabular-nums text-tiny text-fg3">{col.count ?? col.items.length}</span>
          </div>
          {col.note && <div class="-mt-1 px-1.5 text-tiny text-fg3">{col.note}</div>}
          {col.items.length === 0 && <div class="px-1.5 py-3 text-center text-meta text-fg3">—</div>}
          {col.items.map((it) => {
            const inner = [
              <div class="flex items-start gap-2">
                {it.tone && it.tone !== "neutral" && (
                  <span class={cx("mt-[3px]", ink[it.tone])}>
                    <Icon name={toneIcon[it.tone]} size={14} />
                  </span>
                )}
                <div class="min-w-0 leading-snug break-words">{it.title}</div>
              </div>,
              (it.meta || it.tags) && (
                <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-tiny text-fg3">
                  {it.meta}
                  {it.tags?.map((t) => <Badge>{t}</Badge>)}
                </div>
              ),
            ];
            const cls = cx("block w-full rounded-ctl bg-card px-3 py-2.5 text-left shadow-[var(--aui-shadow-card)] ring-1 ring-hair", it.selected && "ring-2 ring-accent", (it.onPress || it.href) && "transition hover:bg-fill-strong/40 cursor-pointer");
            if (it.onPress)
              return (
                <button type="button" class={cls} value={it.value} onClick={(ev: ActionEvent) => it.onPress!(String(ev.value ?? it.value ?? ""), ev)} action={it.name ?? `${name}:select`} aria-pressed={it.selected ? "true" : "false"}>
                  {inner}
                </button>
              );
            return it.href ? <a class={cls} href={it.href}>{inner}</a> : <div class={cls}>{inner}</div>;
          })}
          {col.more && (
            <button type="button" class="flex h-9 items-center justify-center gap-1 rounded-ctl text-meta font-med text-accent-ink hover:bg-fill-strong" onClick={col.more.onPress} action={col.more.name ?? `${name}:more`}>
              {col.more.label}
              <Icon name="chevron-down" size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export interface TimelineItem {
  /** number/Date → relative ("3 分钟前") or a clock time with `clock`; a string is shown as given ("17:05") */
  time?: number | string | Date;
  title: any;
  body?: any;
  tone?: Tone;
}
export function Timeline({ items, empty, clock: showClock }: { items: TimelineItem[]; empty?: any; /** show absolute times (page tz) instead of "3 分钟前" */ clock?: boolean }) {
  if (!items.length) return <Empty icon="clock">{empty ?? tr("No events")}</Empty>;
  return (
    <ol data-aui="timeline" class="flex flex-col">
      {items.map((it, i) => (
        <li class="relative flex gap-3 pb-3.5 last:pb-0">
          {i < items.length - 1 && <span class="absolute top-4 bottom-0 left-[4.5px] w-px bg-hair" />}
          <span class={cx("relative mt-[6px] size-2.5 shrink-0 rounded-full", it.tone && it.tone !== "neutral" ? solid[it.tone] : "bg-fill-strong")} />
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline justify-between gap-3">
              <div class="min-w-0">{it.title}</div>
              {it.time != null &&
                (typeof it.time === "string" && isNaN(Date.parse(it.time)) ? (
                  <span class="shrink-0 text-tiny text-fg3 tabular-nums">{it.time}</span>
                ) : showClock ? (
                  <span class="shrink-0 text-tiny text-fg3 tabular-nums">{clock(it.time as any, { hour: "2-digit", minute: "2-digit" })}</span>
                ) : (
                  <Time ts={it.time as any} class="shrink-0 text-tiny text-fg3" />
                ))}
            </div>
            {it.body && <div class="mt-0.5 text-meta text-fg3">{it.body}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Scrolling log pane that sticks to the bottom. Timestamps dimmed; warning/error lines colored. */
export function Log({ lines, height = 240, class: c, empty, levels = true }: { lines: string[]; height?: number; class?: string; empty?: any; levels?: boolean }) {
  return (
    <div data-aui="log" class={cx("overflow-auto rounded-ctl bg-fill px-3 py-2.5 font-mono text-[12px] leading-[1.6] text-fg2", c)} style={{ maxHeight: `${height}px` }} data-aui-autoscroll="">
      {lines.length === 0 ? (
        <div class="text-fg3">{empty ?? tr("No output yet")}</div>
      ) : (
        lines.map((l) => {
          const lvl = !levels ? "" : /\b(error|fail(ed|ure)?|panic|fatal)\b/i.test(l) ? "text-bad-ink" : /\bwarn(ing)?\b/i.test(l) ? "text-warn-ink" : "";
          const m = levels ? /^(\w{3} \d+ [\d:]+|\d{4}-\d\d-\d\d[T ][\d:.]+Z?)\s+(.*)$/.exec(l) : null;
          return <div class={cx("break-all whitespace-pre-wrap", lvl)}>{m ? [<span class="text-fg3">{m[1]} </span>, m[2]] : l || " "}</div>;
        })
      )}
    </div>
  );
}

// ---------- interaction ----------

type Handler = (ev: ActionEvent) => unknown;

const btnTone = {
  primary: "bg-accent text-on-accent font-strong",
  secondary: "bg-fill-strong/75 text-fg font-med hover:bg-fill-strong",
  default: "bg-fill-strong/75 text-fg font-med hover:bg-fill-strong",
  ghost: "bg-transparent text-accent-ink font-med hover:bg-fill",
  danger: "bg-bad text-white font-strong",
  "danger-soft": "bg-bad-soft text-bad-ink font-med",
  good: "bg-good text-white font-strong",
};
export type ButtonTone = keyof typeof btnTone;

function Spin() {
  return (
    <span class="aui-spin-slot">
      <Icon name="loader-circle" size={16} class="spin" />
    </span>
  );
}

export function Button({ children, onPress, tone = "secondary", confirm, danger, name, value, submit, disabled, size = "md", class: c, href, icon, full, onUndo, undoText, undoMs, undoAction, confirmTitle, confirmOk }: { children?: any; onPress?: Handler; tone?: ButtonTone; confirm?: string; /** confirm sheet uses a red action */ danger?: boolean; name?: string; value?: string; submit?: boolean; disabled?: boolean; size?: "sm" | "md" | "lg"; class?: string; href?: string; icon?: string; full?: boolean; /** undo window: a toast with「撤销」for `undoMs` (5000) after the press; tapping it runs this (logged as "undo:<name>"); `aui wait` returns the press only after the window */ onUndo?: Handler; undoText?: string; undoMs?: number; undoAction?: string; /** confirm sheet title (bold) above the `confirm` text */ confirmTitle?: string; /** confirm sheet action word, e.g. "发测试告警" (default: the button text) */ confirmOk?: string }) {
  const isSolid = tone === "primary" || tone === "danger" || tone === "good";
  const cls = cx(
    "relative inline-flex items-center justify-center gap-1.5 rounded-ctl whitespace-nowrap select-none transition active:scale-[.98] cursor-pointer",
    size === "sm" ? "h-8 px-3 text-meta" : size === "lg" ? "h-12 px-5 text-body" : "h-10 px-4 text-body",
    disabled ? (isSolid ? "bg-fill text-fg3 font-med cursor-default" : "bg-transparent text-fg3 cursor-default") : btnTone[tone],
    full && "w-full",
    c,
  );
  if (href)
    return (
      <a data-aui="button" class={cls} href={href}>
        {icon && <Icon name={icon} size={16} />}
        {children}
      </a>
    );
  return (
    <button data-aui="button" type={submit ? "submit" : "button"} class={cls} onClick={onPress} confirm={confirm} data-aui-confirm-title={confirmTitle} data-aui-confirm-ok={confirmOk} data-aui-danger={danger || tone === "danger" || tone === "danger-soft" ? "" : undefined} name={name} value={value} action={name} disabled={disabled} onUndo={onPress ? onUndo : undefined} undoText={undoText} undoMs={undoMs} undoAction={undoAction}>
      <Spin />
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

export interface Option {
  value: string;
  label?: any;
  hint?: any;
  tone?: Tone;
  icon?: string;
  /** Ask before running the callback for this option. */
  confirm?: string;
  /** Mark as the suggested choice (Decision). */
  primary?: boolean;
  /** Decision card: what happens if picked, ≤ 16 字 (second line of the button; the suggested one shows `why` instead) */
  sub?: any;
  /** Decision card: can't be taken back — short tag with a lock, e.g. "花钱收不回"; always asks to confirm (red) */
  lock?: string;
  /** Decision card: why this one is suggested, one line (shown on the solid button as「推荐 · …」) */
  why?: any;
  /** Decision card: a mockup of this option — image URL or TSX (drawn at the Decision's `previewSize`, thumbnails above the options, tap = full screen) */
  preview?: string | any;
  /** confirm sheet: bold one-line title, e.g. "往值班告警群真发一条测试告警？" (`confirm` becomes the line under it) */
  confirmTitle?: string;
  /** confirm sheet: action word on the main button, e.g. "发测试告警" (default: the option label) */
  confirmOk?: string;
}
const opt =(o: Option | string): Option => (typeof o === "string" ? { value: o, label: o } : { label: o.value, ...o });

/**
 * Single or multi choice. `variant`: "chips" (default), "segmented" (one row of equal parts: A/B/C, view switches), "list" (rows).
 * With `onPick` it fires immediately (string, or string[] when `multiple`). Inside a <Form> just give it a `name`.
 */
export function Choice({ name, options, value, multiple, onPick, label, columns, variant, class: c }: { name: string; options: (Option | string)[]; value?: string | string[]; multiple?: boolean; onPick?: (value: any, ev: ActionEvent) => unknown; label?: any; columns?: boolean; variant?: "chips" | "segmented" | "list"; class?: string }) {
  const v = variant ?? (columns ? "list" : "chips");
  const sel = new Set(Array.isArray(value) ? value : value != null ? [value] : []);
  const os = options.map(opt);
  const box = v === "segmented" ? "grid auto-cols-fr grid-flow-col gap-1 rounded-ctl bg-fill p-1" : v === "list" ? "flex flex-col overflow-hidden rounded-ctl bg-fill" : "flex flex-wrap gap-2";
  return (
    <fieldset data-aui="choice" class={cx("flex min-w-0 flex-col gap-2", c)} onChange={onPick ? (ev: ActionEvent) => onPick(ev.value, ev) : undefined} action={name} aria-label={typeof label === "string" ? label : undefined} data-aui-multi={multiple ? "" : undefined}>
      {label && <legend class="mb-2 text-meta font-med text-fg2">{label}</legend>}
      <div class={box}>
        {os.map((o, i) => (
          <label class="relative min-w-0 cursor-pointer">
            <input class="peer sr-only" type={multiple ? "checkbox" : "radio"} name={name} value={o.value} checked={sel.has(o.value)} />
            {v === "list" ? (
              <span class={cx("flex min-h-12 items-center gap-3 px-3.5 py-2 transition peer-checked:bg-fill-strong peer-checked:[&_.ck]:inline-flex", i > 0 && "border-t border-hair")}>
                {o.icon && <Icon name={o.icon} size={16} class="text-fg2" />}
                <span class="min-w-0 flex-1">
                  <span class={cx("block", o.tone === "bad" && "text-bad-ink")}>{o.label}</span>
                  {o.hint && <span class="block text-meta text-fg3">{o.hint}</span>}
                </span>
                <span class="ck hidden text-accent-ink">
                  <Icon name="check" size={16} />
                </span>
              </span>
            ) : v === "segmented" ? (
              <span class={cx("flex h-9 items-center justify-center gap-1.5 rounded-[7px] text-meta text-fg2 transition peer-checked:bg-card peer-checked:font-med peer-checked:text-fg peer-checked:shadow-[0_1px_2px_rgb(0_0_0/0.1)] peer-focus-visible:shadow-[var(--aui-ring)]", os.length > 4 ? "px-0.5" : "px-2")}>
                {o.icon && <Icon name={o.icon} size={15} />}
                <span class={os.length > 4 ? "whitespace-nowrap" : "truncate"}>{o.label}</span>
              </span>
            ) : (
              <span class="inline-flex h-9 items-center gap-1.5 rounded-ctl bg-fill px-3.5 text-body text-fg2 transition peer-checked:bg-fill-strong peer-checked:font-med peer-checked:text-fg peer-checked:[&>.ck]:inline-flex peer-focus-visible:shadow-[var(--aui-ring)]">
                <span class="ck hidden">
                  <Icon name="check" size={15} />
                </span>
                {o.icon && <Icon name={o.icon} size={15} />}
                <span class="truncate">{o.label}</span>
                {o.hint && <span class="text-meta text-fg3">{o.hint}</span>}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Numeric slider; `onChange` runs on release with the number. The value label updates while dragging. */
export function Slider({ name, label, value, min = 0, max = 100, step = 1, format, onChange, ticks }: { name: string; label?: any; value: number; min?: number; max?: number; step?: number; format?: (n: number) => string; onChange?: (value: number, ev: ActionEvent) => unknown; ticks?: string[] }) {
  return (
    <div data-aui="slider" class="flex flex-col gap-2" data-labels={format && (max - min) / step <= 600 ? JSON.stringify(Object.fromEntries(Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => { const v = +(min + i * step).toFixed(6); return [String(v), format(v)]; }))) : undefined}>
      {label && (
        <div class="flex items-baseline justify-between gap-3">
          <span class="text-meta font-med text-fg2">{label}</span>
          <output class="tabular-nums font-med">{format ? format(value) : String(value)}</output>
        </div>
      )}
      <input class="aui-range w-full" type="range" name={name} min={String(min)} max={String(max)} step={String(step)} value={String(value)} onChange={onChange ? (ev: ActionEvent) => onChange(Number(ev.value), ev) : undefined} action={name} aria-label={typeof label === "string" ? label : name} />
      {ticks && (
        <div class="flex justify-between text-tiny text-fg3">
          {ticks.map((t) => (
            <span>{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}

const field = "w-full rounded-ctl bg-fill px-3.5 text-[16px] sm:text-body text-fg placeholder:text-fg3 ring-focus transition-shadow";

export function Select({ name, options, value, onPick, label }: { name: string; options: (Option | string)[]; value?: string; onPick?: (value: string, ev: ActionEvent) => unknown; label?: any }) {
  const sel = (
    <span class="relative block">
      <select name={name} class={cx(field, "h-11 appearance-none pr-10")} onChange={onPick ? (ev: ActionEvent) => onPick(ev.value, ev) : undefined} action={name}>
        {options.map(opt).map((o) => (
          <option value={o.value} selected={o.value === value}>
            {typeof o.label === "string" ? o.label : o.value}
          </option>
        ))}
      </select>
      <Icon name="chevron-down" size={16} class="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-fg3" />
    </span>
  );
  return label ? <Field label={label}>{sel}</Field> : sel;
}

export function Field({ label, hint, error, children }: { label?: any; hint?: any; error?: any; children?: any }) {
  return (
    <label data-aui="field" class="flex flex-col gap-1.5">
      {label && <span class="text-meta font-med text-fg2">{label}</span>}
      {children}
      {error ? (
        <span class="inline-flex items-center gap-1 text-tiny text-bad-ink">
          <Icon name="circle-x" size={13} />
          {error}
        </span>
      ) : (
        hint && <span class="text-tiny text-fg3">{hint}</span>
      )}
    </label>
  );
}

export function Input({ name, label, hint, error, value, placeholder, type = "text", required, onChange }: { name: string; label?: any; hint?: any; error?: any; value?: string | number; placeholder?: string; type?: string; required?: boolean; onChange?: (value: string, ev: ActionEvent) => unknown }) {
  const el = <input class={cx(field, "h-11", error && "shadow-[0_0_0_1px_var(--aui-bad)]")} name={name} type={type} value={value == null ? undefined : String(value)} placeholder={placeholder} required={required} autocomplete={type === "password" ? "off" : undefined} onChange={onChange ? (ev: ActionEvent) => onChange(ev.value, ev) : undefined} action={name} />;
  return label || hint || error ? (
    <Field label={label} hint={hint} error={error}>
      {el}
    </Field>
  ) : (
    el
  );
}

export function Textarea({ name, label, hint, value, placeholder, rows = 3, required }: { name: string; label?: any; hint?: any; value?: string; placeholder?: string; rows?: number; required?: boolean }) {
  const el = (
    <textarea class={cx(field, "py-2.5 leading-[1.45]")} name={name} rows={String(rows)} placeholder={placeholder} required={required}>
      {value ?? ""}
    </textarea>
  );
  return label || hint ? (
    <Field label={label} hint={hint}>
      {el}
    </Field>
  ) : (
    el
  );
}

export function Checkbox({ name, label, checked, onChange }: { name: string; label: any; checked?: boolean; onChange?: (checked: boolean, ev: ActionEvent) => unknown }) {
  return (
    <label data-aui="checkbox" class="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" class="peer sr-only" name={name} value="on" checked={checked} onChange={onChange ? (ev: ActionEvent) => onChange(!!ev.value, ev) : undefined} action={name} />
      <span class="grid size-[22px] shrink-0 place-items-center rounded-[7px] bg-fill text-transparent ring-1 ring-fg3/35 ring-inset transition peer-checked:bg-accent peer-checked:text-on-accent peer-checked:ring-0 peer-focus-visible:shadow-[var(--aui-ring)]">
        <Icon name="check" size={15} stroke={3} />
      </span>
      <span>{label}</span>
    </label>
  );
}

/**
 * A form whose values are sent to `onSubmit` on the server.
 * Values: { [name]: string | string[] }. Fields named like password/secret/token are redacted in the action log.
 */
export function Form({ onSubmit, children, submit = "Submit", confirm, danger, name, tone = "primary", keep }: { onSubmit: (values: Record<string, any>, ev: ActionEvent) => unknown; children?: any; submit?: any; confirm?: string; danger?: boolean; name?: string; tone?: ButtonTone; keep?: boolean }) {
  return (
    <form data-aui="form" class="flex flex-col gap-4" onSubmit={(ev: ActionEvent) => onSubmit(ev.values ?? {}, ev)} action={name ?? "form"} confirm={confirm} data-aui-danger={danger ? "" : undefined} data-aui-keep={keep ? "" : undefined}>
      {children}
      {submit && (
        <Button submit tone={tone} class="w-full sm:w-auto sm:self-start">
          {submit}
        </Button>
      )}
    </form>
  );
}

/**
 * A decision for the human. Options are rows; the pick (+ optional note) goes to `onPick` on the server
 * and into the action log, so an Agent can `aui wait --name <id>` for it.
 * Mark the suggested option `primary: true`; options with `confirm` ask twice (shield icon).
 */
export interface DecisionProps {
  /** "toggle" (default): a one-line "+ 补充说明" above the options that opens the note box; "above": always open; "below": under the options */
  notePosition?: "toggle" | "above" | "below";
  /** recorded with the pick, filterable with `aui wait --where key=value` (e.g. { project, agent }) */
  context?: Record<string, string>;
  id: string;
  title: any;
  children?: any;
  options: (Option | string)[];
  chosen?: { value: string; note?: string; at?: number } | string | null;
  /** the pick; with layout="card" also `value = "other"` when the human only sent a note (read `note`) */
  onPick: (value: string, note: string | undefined, ev: ActionEvent) => unknown;
  note?: boolean | string;
  tone?: Tone;
  meta?: any;
  /** show a "Change" button after deciding */
  onReopen?: Handler;
  /** extra content under the body (cost of waiting, links) */
  extra?: any;
  class?: string;
  /** "card": one phone screen per question — 22px question, big option buttons in the thumb zone (use inside <Deck>, or alone) */
  layout?: "list" | "card";
  /** card: what waiting costs, one line with an icon, e.g. { tone: "warn", icon: "hourglass", text: "不答：三个榜单缺数据" } */
  cost?: { tone?: Tone; icon?: string; text: any };
  /** card: who is asking, one line under the question (agent · machine) */
  who?: any;
  /** card: "你离开后" — 2–3 short bullets */
  since?: any[];
  /** card: what「原话和链接 ›」opens (half-screen panel): the agent's own words, links */
  more?: any;
  moreLabel?: any;
  /** card: small tag top-right (e.g. a stale-snapshot tag) */
  tag?: any;
  /** card: the Agent stopped waiting — grey card, options disabled, this text in a banner */
  closed?: any;
  /** card:「跳过」text button (logged as "skip:<id>", no context) */
  onSkip?: (ev: ActionEvent) => unknown;
  /** card:「稍后」opens an action sheet with `snooze` choices (logged as "snooze:<id>" value=<choice value>, no context) */
  onSnooze?: (value: string, ev: ActionEvent) => unknown;
  snooze?: { label: string; value: string; icon?: string }[];
  /** undo window for the pick (and skip / snooze): toast「已选「…」· 撤销」for `undoMs` (5000); undo is logged as "undo:<id>".
   *  `what` is the picked value, or "skip" / "snooze". `aui wait` hands the pick to Agents only after the window. */
  onUndo?: (what: string, ev: ActionEvent) => unknown;
  undoMs?: number;
  /** card: native size of TSX previews (px), default [240, 260]; thumbnails are drawn at ~0.47× */
  previewSize?: [number, number];
}

const zhOr = (en: string, zh: string) => (lang() === "zh" ? zh : en);
const plain = (x: any) => (typeof x === "string" || typeof x === "number" ? String(x) : undefined);

/** Confirm-sheet attributes of an option: `lock` always asks (red), `confirm` / `confirmTitle` ask (shield, blue action). */
function confirmAttrs(o: Option) {
  const ask = o.confirm || o.lock || o.confirmTitle;
  const label = plain(o.label) ?? o.value;
  return {
    "data-aui-confirm": ask ? (o.confirm ?? (o.lock ? zhOr(`${o.lock}: this can't be taken back.`, `${o.lock}：做了就收不回。`) : "")) : undefined,
    "data-aui-confirm-title": ask ? (o.confirmTitle ?? (o.lock && !o.confirm ? zhOr(`Really "${label}"?`, `确定「${label}」？`) : undefined)) : undefined,
    "data-aui-confirm-ok": ask ? o.confirmOk : undefined,
    "data-aui-lock": o.lock ? "" : undefined,
    "data-aui-danger": o.tone === "bad" || o.lock ? "" : undefined,
  };
}

/** Snooze choices when the page gives none: in 2 hours, tomorrow 09:00 (page time zone). */
function defaultSnooze(now = Date.now()): { label: string; value: string; icon: string }[] {
  const two = new Date(now + 2 * 3600_000);
  const hm = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: tz(), hour: "2-digit", minute: "2-digit" });
  // tomorrow 09:00 in the page zone: walk from now+1d to the 09:00 wall-clock hour of that date
  const dayStr = new Date(now + 86_400_000).toLocaleDateString("en-CA", { timeZone: tz() }); // YYYY-MM-DD
  const guess = Date.parse(`${dayStr}T09:00:00Z`);
  const off = Date.parse(new Date(guess).toLocaleString("en-US", { timeZone: tz() }) + " UTC") - guess;
  const morning = new Date(guess - off);
  return [
    { label: zhOr(`In 2 hours (${hm(two)})`, `2 小时后（${hm(two)}）`), value: two.toISOString(), icon: "clock" },
    { label: zhOr("Tomorrow 9:00", "明早 9 点"), value: morning.toISOString(), icon: "sunrise" },
  ];
}

/** Option button of a card: ≥ 56 px, the suggested one solid with「推荐 · why」, lock / shield tags. */
function CardOption({ o, i, num, disabled, picked }: { o: Option; i: number; num?: boolean; disabled?: boolean; picked?: boolean }) {
  const rec = !!o.primary;
  const line2 = rec ? (o.why ? [zhOr("Suggested · ", "推荐 · "), o.why] : o.sub ? [zhOr("Suggested · ", "推荐 · "), o.sub] : tr("Suggested")) : (o.sub ?? o.hint);
  const ask = o.confirm || o.confirmTitle;
  return (
    <button type="submit" name="choice" value={o.value} disabled={disabled} {...confirmAttrs(o)} data-label={plain(o.label)} data-i={String(i)} data-rec={rec ? "" : undefined} data-picked={picked ? "" : undefined}
      class={cx("aui-qopt relative flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[14px] px-4 py-2 text-left transition active:scale-[.99]", rec ? "bg-accent text-on-accent" : "bg-fill text-fg hover:bg-fill-strong")}>
      <span class={cx("aui-qnum size-6 shrink-0 place-items-center rounded-full text-meta font-strong", num ? "grid" : "hidden lg:grid", rec ? "bg-white/25" : "bg-fill-strong")}>{i + 1}</span>
      {o.icon && <Icon name={o.icon} size={18} class="shrink-0" />}
      <span class="min-w-0 flex-1">
        <span class="flex min-w-0 items-center gap-2">
          <span class={cx("min-w-0 truncate text-body", rec ? "font-strong" : "font-med", o.tone === "bad" && !rec && "text-bad-ink")}>{o.label}</span>
          {o.lock ? (
            <span class={cx("aui-qtag inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-meta font-med", rec ? "bg-white/20" : "bg-bad-soft text-bad-ink")}><Icon name="lock" size={13} />{o.lock}</span>
          ) : ask ? (
            <span class={cx("aui-qtag inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-meta font-med", rec ? "bg-white/20" : "bg-warn-soft text-warn-ink")}><Icon name="shield-exclamation-point" size={13} />{zhOr("Confirm", "要确认")}</span>
          ) : null}
        </span>
        {line2 && <span class={cx("aui-qsub block truncate text-meta", rec ? "text-on-accent/85" : "text-fg2")}>{line2}</span>}
        <span class="aui-qdone hidden text-meta">{zhOr("Picked · undo within 5 s", "已选 · 5 秒内可撤销")}</span>
      </span>
      <Icon name="circle-check" size={22} class="aui-qcheck hidden shrink-0" />
    </button>
  );
}

/** layout="card": one screen per question (see DecisionProps). */
function DecisionCard(p: DecisionProps) {
  const { id, title, children, options, chosen, onPick, context, class: c, cost, who, since, more, tag, closed, onSkip, onSnooze, onUndo, undoMs, extra } = p;
  const ch = typeof chosen === "string" ? { value: chosen } : chosen;
  const os = options.map(opt);
  const [pw, ph] = p.previewSize ?? [240, 260];
  const k = 112 / pw;
  const hasPv = os.some((o) => o.preview != null);
  const big = os.length > 3 ? os.slice(0, 3) : os;
  const rest = os.length > 3 ? os.slice(3) : [];
  const noteOn = p.note !== false;
  const placeholder = typeof p.note === "string" ? p.note : zhOr("Something else…", "其他意见…");
  const undo = (what: string) => (onUndo ? (ev: ActionEvent) => onUndo(what, ev) : undefined);
  const sheet = (summary: any, body: any, cls?: string, label?: string) => (
    <details class={cx("aui-qsheet", cls)}>
      <summary aria-label={label}>{summary}</summary>
      <div class="aui-qsheet-body" role="dialog">{body}</div>
    </details>
  );
  const snoozeList = onSnooze ? (p.snooze ?? defaultSnooze()) : [];
  return (
    <div data-aui="decision" data-aui-layout="card" data-aui-q={id} data-chosen={ch ? ch.value : undefined} data-closed={closed ? "" : undefined} data-aui-own="data-noting data-busy data-guard"
      class={cx("aui-qcard relative flex min-h-0 flex-col gap-2.5 rounded-[20px] bg-card px-4 pt-4 pb-3 shadow-[0_6px_24px_rgb(0_0_0/0.10)] ring-1 ring-hair", c)}>
      {closed && (
        <div class="flex min-h-12 items-center gap-2.5 rounded-[12px] bg-fill px-3 py-2 text-meta text-fg2"><Icon name="unplug" size={18} class="shrink-0" /><span class="min-w-0 flex-1 font-med">{closed}</span></div>
      )}
      {(cost || tag) && (
        <div class="aui-qcost flex items-start gap-2">
          {cost && (
            <div class={cx("inline-flex max-w-full items-start gap-1.5 self-start rounded-[10px] px-2.5 py-1 text-meta font-med", soft[cost.tone ?? "neutral"])}>
              <Icon name={cost.icon ?? (cost.tone === "bad" ? "flame" : cost.tone === "warn" ? "hourglass" : "clock")} size={15} class="mt-0.5 shrink-0" />
              <span>{cost.text}</span>
            </div>
          )}
          {tag && <span class="ml-auto shrink-0">{tag}</span>}
        </div>
      )}
      <div>
        <h2 data-part="title" class={cx("text-title font-strong [overflow-wrap:anywhere] [word-break:keep-all]", closed && "text-fg2")}>{title}</h2>
        {who && <div class="mt-1 text-meta text-fg2">{who}</div>}
      </div>
      {children && <div class="aui-qbody text-meta text-fg2">{children}</div>}
      {since && since.length > 0 && (
        <div class="aui-qsince rounded-[14px] bg-fill px-3.5 py-2.5">
          <div class="flex items-center gap-1.5 text-meta font-strong text-fg2">
            <Icon name="clock-arrow-up" size={16} />
            {zhOr("Since you left", "你离开后")}
            {more && sheet(<span class="inline-flex items-center font-med text-accent-ink">{p.moreLabel ?? zhOr("Original words & links", "原话和链接")}<Icon name="chevron-right" size={15} /></span>, <div class="flex flex-col gap-3">{more}</div>, "ml-auto aui-qmore")}
          </div>
          <ul class="mt-1.5 flex flex-col gap-1">
            {since.map((t) => (
              <li class="flex gap-2 text-meta"><span class="mt-[7px] size-1.5 shrink-0 rounded-full bg-fg3" /><span class="min-w-0">{t}</span></li>
            ))}
          </ul>
        </div>
      )}
      {extra && <div>{extra}</div>}
      {!since?.length && more && <div class="flex">{sheet(<span class="inline-flex min-h-11 items-center text-meta font-med text-accent-ink">{p.moreLabel ?? zhOr("Original words & links", "原话和链接")}<Icon name="chevron-right" size={15} /></span>, <div class="flex flex-col gap-3">{more}</div>, "aui-qmore")}</div>}
      {hasPv && (
        <div class="aui-qthumbs -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1" data-pw={String(pw)} data-ph={String(ph)}>
          {os.map((o, i) =>
            o.preview == null ? null : (
              <button type="button" data-aui-pv={String(i)} aria-label={`${zhOr("Preview", "样稿")} ${i + 1}`} class={cx("relative shrink-0 overflow-hidden rounded-[12px] bg-fill p-1", o.primary && "ring-2 ring-accent")}>
                <div class="aui-pv overflow-hidden rounded-[8px] bg-page" style={{ width: `${Math.round(pw * k)}px`, height: `${Math.round(ph * k)}px` }}>
                  {typeof o.preview === "string" ? (
                    <img src={o.preview} alt="" class="aui-pv-img size-full object-cover object-top" loading="lazy" />
                  ) : (
                    <div class="aui-pv-in origin-top-left text-fg" style={{ width: `${pw}px`, height: `${ph}px`, transform: `scale(${Math.round(k * 1000) / 1000})` }}>{o.preview}</div>
                  )}
                </div>
                <span class={cx("absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-full text-meta font-strong", o.primary ? "bg-accent text-on-accent" : "bg-fg text-page")}>{i + 1}</span>
                <span class="absolute right-1.5 bottom-1.5 grid size-7 place-items-center rounded-full bg-overlay/90 text-fg shadow"><Icon name="maximize-2" size={14} /></span>
              </button>
            ),
          )}
        </div>
      )}
      <div class="flex-1" />
      {ch ? (
        <div class="flex flex-col gap-2" aria-label={tr("Decided")}>
          {big.concat(rest).map((o, i) => (o.value === ch.value ? (
            <div class="flex min-h-14 items-center gap-3 rounded-[14px] bg-good px-4 py-2 text-white"><span class="min-w-0 flex-1"><span class="block truncate text-body font-strong">{o.label}</span>{onUndo && ch.at && Date.now() - ch.at < (undoMs ?? 5000) ? (
                <span class="block text-meta text-white/90" data-aui-until={String(ch.at + (undoMs ?? 5000))} data-aui-after={zhOr("Picked", "已选")}>{zhOr("Picked · undo within 5 s", "已选 · 5 秒内可撤销")}</span>
              ) : (
                <span class="block text-meta text-white/90">{zhOr("Picked", "已选")}</span>
              )}</span><Icon name="circle-check" size={22} /></div>
          ) : (
            <div class="flex min-h-14 items-center gap-3 rounded-[14px] bg-fill px-4 py-2 opacity-45"><span class="min-w-0 truncate text-body font-med">{o.label}</span></div>
          )))}
          {ch.value === "other" && <div class="flex min-h-14 items-center gap-3 rounded-[14px] bg-good px-4 py-2 text-white"><span class="flex-1 text-body font-strong">{zhOr("Note only", "只发了意见")}</span><Icon name="circle-check" size={22} /></div>}
          {ch.note && <p class="text-meta text-fg2">“{ch.note}”</p>}
        </div>
      ) : (
        <form class="aui-qform flex flex-col gap-2" action={id} aria-label={plain(title) ?? id} data-aui-keep=""
          onSubmit={(ev: ActionEvent) => {
            const vs = ev.values ?? {};
            // "其他意见" attached to an option counts as that option; alone it is value "other"
            const v = String(vs.choice ?? ev.value ?? "other");
            onPick(v === "other" && vs.attach && vs.attach !== "other" ? String(vs.attach) : v, vs.note || undefined, ev);
          }}
          onUndo={onUndo ? (ev: ActionEvent) => onUndo(String(ev.value ?? ""), ev) : undefined} undoMs={undoMs} undoAction={`undo:${id}`}>
          {Object.entries(context ?? {}).map(([k2, v]) => <input type="hidden" name={k2} value={v} />)}
          <div class="aui-qopts flex flex-col gap-2">
            {big.map((o, i) => <CardOption o={o} i={i} num={hasPv} disabled={!!closed} />)}
            {rest.length > 0 && sheet(
              <span class="flex h-11 items-center justify-center gap-1 text-body text-accent-ink">{zhOr(`${rest.length} more option${rest.length > 1 ? "s" : ""}`, `更多选项（${rest.length}）`)}<Icon name="chevron-right" size={16} /></span>,
              <div class="flex flex-col gap-2">{rest.map((o, j) => <CardOption o={o} i={j + 3} num={hasPv} disabled={!!closed} />)}</div>,
              "aui-qrest",
            )}
          </div>
          {noteOn && !closed && (
            <div class="aui-qattach hidden flex-col gap-1.5">
              <span class="text-meta text-fg2">{zhOr("Attach this note to:", "这句意见附在：")}</span>
              <div class="grid auto-cols-fr grid-flow-col gap-1 rounded-[10px] bg-fill p-0.5">
                {[{ value: "other", label: zhOr("Note only", "只发意见") }, ...os].map((o, i) => (
                  <label class="relative min-w-0 cursor-pointer">
                    <input class="peer sr-only" type="radio" name="attach" value={o.value} checked={i === 0} />
                    <span class="flex h-9 items-center justify-center rounded-[8px] px-1 text-meta text-fg2 transition peer-checked:bg-card peer-checked:font-med peer-checked:text-fg peer-checked:shadow-[0_1px_3px_rgb(0_0_0/0.12)]"><span class="truncate">{plain(o.label) ?? o.value}</span></span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {!closed && (noteOn || onSkip || onSnooze) && (
            <div class="aui-qfoot flex items-end gap-1">
              {noteOn && (
                <label class="aui-qnote flex min-h-11 min-w-0 flex-1 cursor-text items-start gap-2 rounded-[12px] bg-fill px-3">
                  <Icon name="message-square-text" size={17} class="mt-[13px] shrink-0 text-fg3" />
                  <textarea name="note" rows="1" placeholder={placeholder} aria-label={placeholder} class="min-h-11 w-full resize-none bg-transparent py-2.5 text-[16px] leading-6 text-fg placeholder:text-fg3 focus:outline-none" />
                </label>
              )}
              {noteOn && (
                <button type="submit" name="choice" value="other" data-label={zhOr("Note", "其他意见")} aria-label={zhOr("Send", "发送")} class="aui-qsend hidden size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent"><Icon name="arrow-up" size={22} /></button>
              )}
              {onSkip && (
                <button type="button" class="aui-qtext inline-flex h-11 shrink-0 items-center gap-1 px-1 text-body text-accent-ink" onClick={(ev: ActionEvent) => onSkip(ev)} action={`skip:${id}`} data-aui-skip="" onUndo={undo("skip")} undoMs={undoMs} undoAction={`undo:${id}`} undoText={zhOr("Skipped: moved to the end", "跳过了，排到最后")}>
                  <Icon name="skip-forward" size={17} />{zhOr("Skip", "跳过")}
                </button>
              )}
              {onSnooze && sheet(
                <span class="aui-qtext inline-flex h-11 shrink-0 items-center gap-1 px-1 text-body text-accent-ink"><Icon name="alarm-clock" size={17} />{zhOr("Later", "稍后")}</span>,
                <div class="flex flex-col gap-2">
                  <div class="overflow-hidden rounded-[14px] bg-overlay">
                    <div class="px-4 pt-3 pb-2 text-center text-meta text-fg2">{zhOr("When should I ask again?", "什么时候再问你这件？")}</div>
                    {snoozeList.map((s) => (
                      <button type="button" value={s.value} onClick={(ev: ActionEvent) => onSnooze(String(ev.value ?? s.value), ev)} action={`snooze:${id}`} data-aui-snooze="" onUndo={undo("snooze")} undoMs={undoMs} undoAction={`undo:${id}`} undoText={zhOr(`OK, ${s.label}`, `${s.label}再问你`)}
                        class="flex h-14 w-full items-center justify-center gap-2 border-t border-hair text-body text-accent-ink">
                        <Icon name={s.icon ?? "clock"} size={18} />{s.label}
                      </button>
                    ))}
                    {onSkip && <button type="button" data-aui-sheet-skip="" class="flex h-14 w-full items-center justify-center gap-2 border-t border-hair text-body text-accent-ink"><Icon name="skip-forward" size={18} />{zhOr("Skip for now, move to the end", "先跳过，排到最后")}</button>}
                  </div>
                  <button type="button" data-aui-sheet-close="" class="flex h-14 w-full items-center justify-center rounded-[14px] bg-overlay text-body font-strong text-accent-ink">{zhOr("Cancel", "取消")}</button>
                </div>,
                "aui-qlater aui-qsheet-actions",
                zhOr("Later", "稍后"),
              )}
            </div>
          )}
        </form>
      )}
    </div>
  );
}

export function Decision(props: DecisionProps) {
  if (props.layout === "card") return DecisionCard(props);
  const { id, title, children, options, chosen, onPick, note, notePosition = "toggle", meta, onReopen, extra, context, class: c, onUndo, undoMs } = props;
  const ch = typeof chosen === "string" ? { value: chosen } : chosen;
  const os = options.map(opt);
  const picked = ch ? os.find((o) => o.value === ch.value) : undefined;
  return (
    <div data-aui="decision" class={cx("min-w-0 rounded-card bg-card shadow-[var(--aui-shadow-card)] ring-1 ring-hair", c)}>
      <div class="flex items-start gap-2.5 px-4 pt-3.5">
        <span class={cx("mt-[3px]", ch ? "text-good-ink" : "text-warn-ink")}>
          <Icon name={ch ? "circle-check" : "hand"} size={18} label={ch ? tr("Decided") : tr("Waiting for you")} />
        </span>
        <div class="min-w-0 flex-1">
          <h3 data-part="title" class="text-body font-strong">{title}</h3>
          {meta && !ch && <div class="mt-0.5 text-tiny text-fg3">{meta}</div>}
        </div>
        {ch?.at && <Time ts={ch.at} class="shrink-0 pt-0.5 text-tiny text-fg3" />}
      </div>
      {children && !ch && <div class="px-4 pt-1.5 pl-[42px] text-meta text-fg2">{children}</div>}
      {extra && !ch && <div class="px-4 pt-2 pl-[42px]">{extra}</div>}
      {ch ? (
        <div class="flex flex-col gap-2 px-4 pt-2.5 pb-3.5 pl-[42px]">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex min-h-8 items-center gap-1.5 rounded-ctl bg-good-soft px-3 py-1 font-med text-good-ink">
              <Icon name="check" size={15} />
              {picked?.label ?? ch.value}
            </span>
            {onReopen && (
              <Button tone="ghost" size="sm" onPress={onReopen} name={`${id}:reopen`}>
                {tr("Change")}
              </Button>
            )}
          </div>
          {ch.note && <p class="text-meta text-fg2">“{ch.note}”</p>}
        </div>
      ) : (
        <form class="flex flex-col gap-2.5 px-3 pt-3 pb-3" onSubmit={(ev: ActionEvent) => onPick(String(ev.values?.choice ?? ev.value), ev.values?.note || undefined, ev)} action={id} aria-label={typeof title === "string" ? title : id} data-aui-keep="" onUndo={onUndo ? (ev: ActionEvent) => onUndo(String(ev.value ?? ""), ev) : undefined} undoMs={undoMs} undoAction={`undo:${id}`}>
          {Object.entries(context ?? {}).map(([k, v]) => <input type="hidden" name={k} value={v} />)}
          {note && notePosition === "above" && <textarea class={cx(field, "mx-1 w-auto py-2.5")} name="note" rows="2" placeholder={typeof note === "string" ? note : tr("Add a note (optional)")} />}
          {note && notePosition === "toggle" && (
            <details class="group/note mx-1">
              <summary class="inline-flex min-h-8 cursor-pointer items-center gap-1.5 text-meta font-med text-accent-ink">
                <Icon name="plus" size={14} class="transition-transform group-open/note:rotate-45" />
                {tr("Add a note")}
              </summary>
              <textarea class={cx(field, "mt-1.5 py-2.5")} name="note" rows="2" placeholder={typeof note === "string" ? note : tr("Add a note (optional)")} />
            </details>
          )}
          <div class="flex flex-col overflow-hidden rounded-ctl bg-fill">
            {os.map((o, i) => (
              <button type="submit" name="choice" value={o.value} {...confirmAttrs(o)} data-label={plain(o.label)} class={cx("flex min-h-[52px] w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-left transition hover:bg-fill-strong active:bg-fill-strong", i > 0 && "border-t border-hair", o.tone === "bad" && "bg-bad-soft/50")}>
                {o.icon && <Icon name={o.icon} size={16} class="text-fg2" />}
                <span class="min-w-0 flex-1">
                  <span class={cx("flex flex-wrap items-center gap-x-2 gap-y-0.5", o.tone === "bad" && "text-bad-ink")}>
                    {o.label}
                    {o.primary && <Badge tone="accent">{tr("Suggested")}</Badge>}
                    {o.lock && <Badge tone="bad" icon="lock">{o.lock}</Badge>}
                  </span>
                  {(o.hint ?? o.sub) && <span class="block text-meta text-fg3">{o.hint ?? o.sub}</span>}
                </span>
                {o.confirm || o.lock || o.confirmTitle ? <Icon name={o.lock ? "lock" : "shield-exclamation-point"} size={16} class={o.lock ? "text-bad-ink" : "text-warn-ink"} label={tr("Asks to confirm")} /> : <Icon name="circle" size={18} class="text-fg3" label={tr("Pick")} />}
              </button>
            ))}
          </div>
          {note && notePosition === "below" && <textarea class={cx(field, "mx-1 w-auto py-2.5")} name="note" rows="2" placeholder={typeof note === "string" ? note : tr("Add a note (optional; fill in before tapping an option)")} />}
        </form>
      )}
    </div>
  );
}

/** Wrap content to make it draggable; `value` is what a DropZone receives. On touch: tap it, then tap a zone. */
export function Draggable({ value, children, class: c }: { value: string; children?: any; class?: string }) {
  return (
    <div data-aui-drag={value} draggable="true" class={cx("select-none", c)}>
      {children}
    </div>
  );
}

/** Drop target. `onDrop(value, target)` runs on the server; logged as kind "drop". */
export function DropZone({ target, onDrop, children, class: c, label }: { target: string; onDrop: (value: string, target: string, ev: ActionEvent) => unknown; children?: any; class?: string; label?: string }) {
  return (
    <div data-aui="dropzone" data-zone={target} class={c} onDrop={(ev: ActionEvent) => onDrop(String(ev.value), target, ev)} action={`drop:${target}`} aria-label={label ?? target}>
      {children}
    </div>
  );
}

/**
 * Pan & zoom surface (drag, pinch, double-tap, ctrl+wheel — plain wheel with `fill` — and 44 px +/−/fit buttons).
 * The browser only moves the camera (browser state: re-renders keep it); content is server-rendered.
 * - plain children zoom as a picture (CSS scale); the current zoom is in `--k` for page CSS.
 * - `semantic` children (an `<svg data-sem>` in world px, see diagram.tsx): positions and boxes zoom, text and line
 *   widths keep their pixel size; `<g data-at="x y">` groups stay unscaled at (x, y); `data-zoom-min="1.4"` elements
 *   appear from that zoom on.
 * - `focus` = [x, y, w, h] in content px: the camera flies there (600 ms) whenever the value changes.
 */
export function PanZoom({ children, height = 360, width, contentHeight, class: c, fixed, fill, focus, semantic, kMin, controls = true, id, steps, stepSeg, top }: { /** narrow screens: a fitted picture sits at the top of the surface instead of the middle */ top?: boolean; /** browser-side steps (see Graph `steps`): [{ f: focus box | null, h: highlighted node ids }] */ steps?: { f: number[] | null; h: string[] }[]; /** name of the <Seg> whose value is the step index */ stepSeg?: string; children?: any; /** max visible height; the panel shrinks to the fitted content unless `fixed` */ height?: number; /** natural content size in px */ width?: number; contentHeight?: number; class?: string; fixed?: boolean; /** fill the parent (a <Stage>) */ fill?: boolean; /** content box to fly to (changes animate) */ focus?: [number, number, number, number] | null; /** content is an svg[data-sem]: text keeps its size while zooming */ semantic?: boolean; /** smallest zoom the fitted view may use (text stays readable); the user can still pinch out further */ kMin?: number; /** built-in zoom buttons (default true) */ controls?: boolean; /** DOM id (target for <ZoomButtons target>) */ id?: string }) {
  return (
    <div data-aui="panzoom" id={id} class={cx("aui-pz", fill && "aui-pz-fill", c)} style={fill ? undefined : { height: `${height}px` }} data-aui-pz={fill ? "fill" : fixed ? "fixed" : "auto"} data-max={String(height)} data-w={width ? String(width) : undefined} data-h={contentHeight ? String(contentHeight) : undefined} data-sem={semantic ? "" : undefined} data-kmin={kMin != null ? String(Math.round(kMin * 1000) / 1000) : undefined} data-focus={focus ? focus.map((n) => Math.round(n * 10) / 10).join(",") : undefined} data-steps={steps ? JSON.stringify(steps) : undefined} data-step-seg={stepSeg} data-top={top ? "" : undefined}>
      <div class="aui-pz-in" style={width ? { width: `${width}px`, height: `${contentHeight ?? height}px` } : {}}>
        {children}
      </div>
      {controls && <ZoomButtons class="aui-zoom-in-view" />}
    </div>
  );
}

/**
 * Round 44 px zoom buttons (+, −, fit). Inside a MapView / PanZoom they drive it; elsewhere (a Stage's `float`) they
 * drive the map / diagram whose DOM id is `target`, or the first visible one on the page.
 */
export function ZoomButtons({ target, fit = "scan", class: c }: { target?: string; /** icon of the "fit everything" button (lucide name; false = no fit button) */ fit?: string | false; class?: string }) {
  return (
    <div class={cx("aui-zoom", c)} data-zoom-for={target}>
      <button type="button" data-zoom="in" aria-label={tr("Zoom in")}>
        <Icon name="plus" size={20} />
      </button>
      <button type="button" data-zoom="out" aria-label={tr("Zoom out")}>
        <Icon name="minus" size={20} />
      </button>
      {fit !== false && (
        <button type="button" data-zoom="fit" aria-label={tr("Fit")}>
          <Icon name={fit} size={20} />
        </button>
      )}
    </div>
  );
}

/** List of pages (used by the server index). */
export function PageList({ pages }: { pages: { title: string; name: string; status: string; updated?: number | null; errors?: number; icon?: string; description?: string }[] }) {
  const st: Record<string, [Tone, string]> = { stopped: ["neutral", "Stopped"], crashed: ["bad", "Crashed"], backoff: ["bad", "Restarting"], starting: ["info", "Starting"] };
  return (
    <div data-aui="pagelist" class="overflow-hidden rounded-card bg-card shadow-[var(--aui-shadow-card)] ring-1 ring-hair">
      {pages.map((p, i) => (
        <a href={`/p/${p.name}`} class={cx("flex min-h-[60px] items-center gap-3 px-4 py-2 transition hover:bg-fill", i > 0 && "border-t border-hair")}>
          <span class="grid size-9 shrink-0 place-items-center rounded-ctl bg-fill text-fg2">
            <Icon name={p.icon ?? "layout-dashboard"} size={18} />
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex flex-wrap items-center gap-x-2">
              <span class="truncate font-med">{p.title}</span>
              {st[p.status] && <Status tone={st[p.status]![0]}>{st[p.status]![1]}</Status>}
              {p.errors ? (
                <Badge tone="warn" icon="triangle-exclamation-point">
                  {p.errors}
                </Badge>
              ) : null}
            </span>
            <span class="block truncate text-meta text-fg3">{p.description ?? `/p/${p.name}`}</span>
          </span>
          {p.updated ? <Time ts={p.updated} class="shrink-0 text-meta text-fg3" /> : null}
          <Icon name="chevron-right" size={16} class="shrink-0 text-fg3" />
        </a>
      ))}
    </div>
  );
}

/**
 * A panel over the page for details (server-rendered; open while `open` is true).
 * Phones: bottom sheet (max 85% height). Wide screens: right-side drawer. The × / backdrop call onClose.
 */
export function Sheet({ open, title, subtitle, children, onClose, footer, name = "sheet" }: { open: boolean; title?: any; subtitle?: any; children?: any; onClose: (ev: ActionEvent) => unknown; footer?: any; name?: string }) {
  if (!open) return null;
  return (
    <div data-aui="sheet" class="fixed inset-0 z-40">
      <button type="button" class="absolute inset-0 h-full w-full cursor-default bg-black/35" aria-label={tr("Close")} onClick={onClose} action={`${name}:close`} />
      <div class="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-[20px] bg-overlay shadow-[var(--aui-shadow-pop)] lg:inset-y-0 lg:right-0 lg:left-auto lg:max-h-none lg:w-[480px] lg:rounded-none lg:rounded-l-[20px]" role="dialog" aria-modal="true">
        <div class="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-fill-strong lg:hidden" />
        <div class="flex shrink-0 items-start gap-3 px-5 pt-3 pb-2 lg:pt-5">
          <div class="min-w-0 flex-1">
            {title && <h3 class="text-body font-strong">{title}</h3>}
            {subtitle && <div class="mt-0.5 text-meta text-fg3">{subtitle}</div>}
          </div>
          <button type="button" class="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center" aria-label={tr("Close")} onClick={onClose} action={`${name}:close`}>
            <span class="grid size-8 place-items-center rounded-full bg-fill text-fg2">
              <Icon name="x" size={16} />
            </span>
          </button>
        </div>
        <div class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain px-5 pt-1 pb-[max(20px,env(safe-area-inset-bottom))]">{children}</div>
        {footer && <div class="shrink-0 border-t border-hair px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}
