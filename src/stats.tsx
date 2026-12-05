/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Status strips and ranked bars: Tracker (uptime blocks), BarList (ranked rows with bars behind the labels), CategoryBar
// (ranges with a marker). Server-rendered; tap (phones) / hover (desktop) tips come from client-charts.js (data-tip).
import { h, Fragment, type ActionEvent } from "./jsx";
import { lang } from "./i18n";
import { cx, Icon, fmt, solid, toneVar, seriesColor, type Tone } from "./components";

void Fragment;
const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);

// ---------------------------------------------------------------- Tracker

export interface TrackerBlock {
  /** good / warn / bad; neutral (default) = no data */
  tone?: Tone;
  /** fixed colour instead of the tone */
  color?: string;
  /** tap / hover text ("12-04 · 99.2% · 3 min down") */
  tip?: string;
}

/**
 * A row of small blocks, one per period (Tremor-style uptime / status history): green ok, amber degraded, red down,
 * grey no data. Tap / hover a block for its tip. `title` + `value` sit above ("API · 99.9% uptime"),
 * `start` / `end` labels below ("90 days ago" … "today").
 */
export function Tracker({ data, title, value, start, end, height = 32, class: c }: { data: TrackerBlock[]; title?: any; /** right of the title, e.g. "99.9%" */ value?: any; start?: any; end?: any; height?: number; class?: string }) {
  const counts: Record<string, number> = {};
  for (const b of data) counts[b.tone ?? "neutral"] = (counts[b.tone ?? "neutral"] ?? 0) + 1;
  const words: Record<string, string> = { good: L("ok", "正常"), warn: L("degraded", "降级"), bad: L("down", "故障"), neutral: L("no data", "无数据"), info: L("info", "信息"), accent: L("marked", "标记") };
  const aria = Object.entries(counts).map(([k, n]) => `${n} ${words[k] ?? k}`).join(", ");
  const dense = data.length > 60;
  return (
    <div data-aui="tracker" class={cx("flex min-w-0 flex-col gap-2", c)}>
      {(title || value != null) && (
        <div class="flex items-baseline justify-between gap-3">
          <span class="min-w-0 truncate text-meta font-med text-fg2">{title}</span>
          {value != null && <span class="shrink-0 text-meta font-strong tabular-nums">{value}</span>}
        </div>
      )}
      <div data-aui-chart="" class={cx("flex items-stretch", dense ? "gap-px sm:gap-[2px]" : "gap-[2px] sm:gap-[3px]")} style={{ height: `${height}px` }} role="img" aria-label={aria}>
        {data.map((b, i) => (
          <span class={cx("aui-mark min-w-0 flex-1 rounded-[2px] transition-opacity", !b.color && (b.tone && b.tone !== "neutral" ? solid[b.tone] : "bg-fill-strong"), i === 0 && "rounded-l-[4px]", i === data.length - 1 && "rounded-r-[4px]")} style={b.color ? { background: b.color } : undefined} data-tip={b.tip} />
        ))}
      </div>
      {(start != null || end != null) && (
        <div class="flex justify-between gap-3 text-tiny text-fg3">
          <span>{start}</span>
          <span>{end}</span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- BarList

export interface BarListItem {
  name: any;
  value: number;
  /** passed to onPick (default: the name) */
  key?: string;
  icon?: string;
  href?: string;
  /** bar colour ("var(--aui-s3)"); default series 1 */
  color?: string;
  tone?: Tone;
  /** small text after the value ("12%") */
  hint?: any;
}

/**
 * Ranked rows (Tremor BarList): a tinted bar behind each label shows its share of the largest, the value on the right.
 * Sorted largest first unless `sort={false}`. Rows can link (`href`) or call `onPick(key)` on the server.
 */
export function BarList({ data, format = (n: number) => fmt(n), sort = true, max, onPick, name = "barlist", color, more, class: c }: { data: BarListItem[]; format?: (n: number) => string; sort?: boolean; /** rows shown (the rest are summed into the last row's tip) */ max?: number; onPick?: (key: string, ev: ActionEvent) => unknown; name?: string; /** default bar colour */ color?: string; /** e.g. a <MoreLink> under the rows */ more?: any; class?: string }) {
  const rows = sort ? [...data].sort((a, b) => b.value - a.value) : data;
  const shown = max != null ? rows.slice(0, max) : rows;
  const top = Math.max(0, ...rows.map((r) => r.value));
  return (
    <div data-aui="barlist" class={cx("flex min-w-0 flex-col gap-1.5", c)}>
      {shown.map((r) => {
        const pct = top > 0 ? Math.max(1, (r.value / top) * 100) : 0;
        const col = r.color ?? (r.tone && r.tone !== "neutral" ? toneVar[r.tone] : color ?? seriesColor(0));
        const key = r.key ?? (typeof r.name === "string" || typeof r.name === "number" ? String(r.name) : "");
        const inner = [
          <span class="relative block h-9 min-w-0 flex-1 overflow-hidden rounded-[8px]">
            <span class="aui-tr absolute inset-y-0 left-0 rounded-[8px]" style={{ width: `${pct.toFixed(1)}%`, background: `color-mix(in oklab, ${col} 24%, transparent)` }} />
            <span class="relative flex h-full min-w-0 items-center gap-2 px-2.5 text-meta">
              {r.icon && <Icon name={r.icon} size={15} class="shrink-0 text-fg2" />}
              <span class="truncate">{r.name}</span>
            </span>
          </span>,
          <span class="shrink-0 text-right text-meta font-med tabular-nums">
            {format(r.value)}
            {r.hint != null && <span class="ml-1.5 font-reg text-fg3">{r.hint}</span>}
          </span>,
        ];
        const cls = "flex w-full min-w-0 items-center gap-3 rounded-[8px] text-left";
        if (onPick)
          return (
            <button type="button" class={cx(cls, "min-h-11 cursor-pointer transition hover:bg-fill")} value={key} onClick={(ev: ActionEvent) => onPick(String(ev.value ?? key), ev)} action={name}>
              {inner}
            </button>
          );
        if (r.href)
          return (
            <a class={cx(cls, "min-h-11 transition hover:bg-fill")} href={r.href}>
              {inner}
            </a>
          );
        return <div class={cls}>{inner}</div>;
      })}
      {more}
    </div>
  );
}

// ---------------------------------------------------------------- CategoryBar

const defaultCats = (n: number): string[] => (n === 3 ? ["good", "warn", "bad"] : n === 4 ? ["good", "s4", "s2", "bad"] : n === 2 ? ["good", "bad"] : Array.from({ length: n }, (_, i) => `s${(i % 8) + 1}`));
const colOf = (x: string) => (/^(good|warn|bad|info|accent|neutral)$/.test(x) ? toneVar[x as Tone] : /^s\d$/.test(x) ? `var(--aui-${x})` : x);

/**
 * One bar split into ranges (Tremor CategoryBar), e.g. score bands 0–50 bad · 50–80 ok · 80–100 good, with an optional
 * marker for where the current value sits. Boundary numbers under the bar; `labels` names the ranges (legend + tips).
 */
export function CategoryBar({ values, colors, labels, marker, format = (n: number) => fmt(n), ticks = true, class: c }: { /** size of each range, left to right */ values: number[]; /** per range: tone ("good"), series ("s3") or any CSS colour; default green → red for 2–4 ranges */ colors?: string[]; labels?: string[]; marker?: { value: number; tip?: string; label?: any }; format?: (n: number) => string; /** boundary numbers under the bar (default true) */ ticks?: boolean; class?: string }) {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0) || 1;
  const cols = colors ?? defaultCats(values.length);
  const cum: number[] = [0];
  for (const v of values) cum.push(cum[cum.length - 1]! + Math.max(0, v));
  // boundary labels: skip the ones that would collide (< 11 % apart)
  const tickIdx: number[] = [];
  cum.forEach((x, i) => {
    const p = (x / total) * 100;
    const prev = tickIdx.length ? (cum[tickIdx[tickIdx.length - 1]!]! / total) * 100 : -100;
    if (i === cum.length - 1) {
      if (p - prev < 11 && tickIdx.length > 1) tickIdx.pop();
      tickIdx.push(i);
    } else if (p - prev >= 11) tickIdx.push(i);
  });
  const mk = marker ? Math.max(0, Math.min(100, (marker.value / total) * 100)) : null;
  return (
    <div data-aui="categorybar" class={cx("flex min-w-0 flex-col gap-1.5", c)}>
      {marker && (
        <div class="relative h-5">
          <span class={cx("absolute bottom-0 flex flex-col items-center", mk! < 8 ? "" : mk! > 92 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${mk!.toFixed(1)}%` }}>
            {marker.label != null && <span class="mb-0.5 text-tiny leading-none font-strong whitespace-nowrap tabular-nums">{marker.label}</span>}
          </span>
        </div>
      )}
      <div data-aui-chart="" class="relative flex h-2.5 gap-[2px]">
        {values.map((v, i) => (
          <span class={cx("aui-mark h-full min-w-[2px]", i === 0 && "rounded-l-full", i === values.length - 1 && "rounded-r-full")} style={{ flexGrow: String(Math.max(0, v)), flexBasis: "0", background: colOf(cols[i] ?? `s${i + 1}`) }} data-tip={`${labels?.[i] ? `${labels[i]}\n` : ""}${format(cum[i]!)} – ${format(cum[i + 1]!)}`} />
        ))}
        {mk != null && <span class="pointer-events-none absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg ring-2 ring-card" style={{ left: `${mk.toFixed(1)}%` }} data-tip={marker!.tip} />}
      </div>
      {ticks && (
        <div class="relative h-4 text-tiny leading-4 text-fg3 tabular-nums">
          {tickIdx.map((i, k) => {
            const p = (cum[i]! / total) * 100;
            return (
              <span class={cx("absolute whitespace-nowrap", k === 0 ? "" : i === cum.length - 1 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${p.toFixed(1)}%` }}>
                {format(cum[i]!)}
              </span>
            );
          })}
        </div>
      )}
      {labels && (
        <div class="flex flex-wrap gap-x-3 gap-y-1 text-tiny text-fg2">
          {labels.map((l, i) => (
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2 rounded-full" style={{ background: colOf(cols[i] ?? `s${i + 1}`) }} />
              {l}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
