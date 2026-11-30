/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Charts (phone first): Gauge, GaugeRow, Donut, HBars, VBars, Funnel, Treemap, Sankey, Legend.
// One rule for text everywhere: all words and numbers are HTML at fixed px sizes (12 px minimum), never SVG text that
// scales with a viewBox. Shapes are either fixed-px SVG (Gauge, Donut) or stretch to any width with
// preserveAspectRatio="none" + non-scaling strokes (VBars baseline, Sankey bands); bars and tiles are HTML boxes.
// Every mark carries data-tip="first line\nmore lines": client-charts.js shows it on tap (phones) / hover (desktop).
// Values change with CSS transitions (charts 400 ms, gauges 600 ms) because the client morphs attributes in place.
import { h, Fragment } from "./jsx";
import { cx, Icon, fmt, seriesColor, toneVar, ink, Sparkline, type Tone } from "./components";
import { lang } from "./i18n";
import type { Part } from "./viz";

void Fragment;

const zh = () => lang() === "zh";
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : isFinite(x) ? x : 0);
const finite = (v: any): v is number => typeof v === "number" && isFinite(v);
const pctOf = (v: number, total: number) => (total > 0 ? Math.round((v / total) * 100) : 0);
const defFmt = (n: number) => fmt(n);
/** what a missing value looks like everywhere */
export const NO_VALUE = "—";
const OTHER = "var(--aui-fg3)";

/** Colour of part i: explicit color > tone > categorical series colour. */
export function partColor(p: { color?: string; tone?: Tone }, i: number): string {
  return p.color ?? (p.tone && p.tone !== "neutral" ? toneVar[p.tone] : seriesColor(i));
}

/** Keep at most `max` parts: the biggest `max - 1` plus one grey「其他（N 项）」holding the rest. */
export function foldParts<P extends Part>(parts: P[], max = 5, format: (n: number) => string = defFmt): Part[] {
  const ps = parts.filter((p) => finite(p.value) && p.value > 0);
  if (ps.length <= max) return ps;
  const sorted = [...ps].sort((a, b) => b.value - a.value);
  const keep = sorted.slice(0, Math.max(1, max - 1));
  const rest = sorted.slice(keep.length);
  const sum = rest.reduce((s, p) => s + p.value, 0);
  const label = zh() ? `其他（${rest.length} 项）` : `Other (${rest.length})`;
  const tip = `${label} · ${format(sum)}\n${rest.slice(0, 4).map((p) => `${p.label} ${format(p.value)}`).join(" · ")}${rest.length > 4 ? " · …" : ""}`;
  return [...keep, { label, value: sum, color: OTHER, tip }];
}

// ---------------------------------------------------------------- legend

export interface LegendItem {
  name: any;
  color?: string;
  /** dashed line swatch (baselines like「上周」「平均」) */
  dashed?: boolean;
  value?: any;
}

/** Series legend: swatch + name (+ value). Same look in every chart. */
export function Legend({ items, class: c }: { items: LegendItem[]; class?: string }) {
  return (
    <div data-aui="legend" class={cx("flex flex-wrap gap-x-3 gap-y-1 text-meta text-fg2", c)}>
      {items.map((s, i) => (
        <span class="inline-flex items-center gap-1.5">
          {s.dashed ? (
            <span class="h-0 w-3.5 border-t-2 border-dashed" style={{ borderColor: s.color ?? "var(--aui-fg3)" }} />
          ) : (
            <span class="size-2.5 rounded-[3px]" style={{ background: s.color ?? seriesColor(i) }} />
          )}
          {s.name}
          {s.value != null && <span class="font-med text-fg tabular-nums">{s.value}</span>}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- gauge

export type GaugeSize = "sm" | "lg" | "mini";
const GDIM: Record<GaugeSize, { W: number; sw: number; zw: number; zg: number; dot: number }> = {
  sm: { W: 78, sw: 7, zw: 2, zg: 3, dot: 2 },
  lg: { W: 148, sw: 12, zw: 3, zg: 4, dot: 3 },
  mini: { W: 28, sw: 4, zw: 0, zg: 0, dot: 0 },
};
const A0 = 150, SWEEP = 240;

function polar(c: number, r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)];
}
function arcPath(c: number, r: number, a0: number, a1: number): string {
  if (a1 - a0 < 0.01) a1 = a0 + 0.01;
  const [x0, y0] = polar(c, r, a0), [x1, y1] = polar(c, r, a1);
  return `M${r2(x0)},${r2(y0)} A${r2(r)},${r2(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${r2(x1)},${r2(y1)}`;
}

/** Which zone a value sits in. Higher = worse unless `invert` (free space, battery: lower = worse).
 *  "neutral" when there is no value or no thresholds. */
export function gaugeZone(value: number | null | undefined, { warn, bad, invert }: { warn?: number; bad?: number; invert?: boolean } = {}): Tone {
  if (!finite(value) || (warn == null && bad == null)) return "neutral";
  if (!invert) {
    if (bad != null && value >= bad) return "bad";
    if (warn != null && value >= warn) return "warn";
  } else {
    if (bad != null && value <= bad) return "bad";
    if (warn != null && value <= warn) return "warn";
  }
  return "good";
}

/** Default centre text: one decimal under 10 (9.9, 0.1), whole numbers above. */
export function gaugeText(v: number): string {
  if (Math.abs(v) < 10 && !Number.isInteger(v)) return String(Math.round(v * 10) / 10);
  return String(Math.round(v));
}

/**
 * Arch gauge (240°) for occupancy / quota / status — CPU, memory, disk, budget used. Not for trends.
 * Outer thin arc = zones (green → amber from `warn` → red from `bad`, given by the caller); thick arc + dot = value,
 * coloured by its zone; amber / red also colour the centre number. `null` → 「—」 and no arc. `mute` → grey + bell-off.
 * Sizes: sm 78 px (4 per row in a 390 phone card), lg 148 px (detail / desktop), mini 28 px (no text; a row of healthy machines).
 */
export function Gauge({ value, max = 100, warn, bad, invert, label, show, unit, size = "sm", mute, tip, class: c }: { value: number | null | undefined; max?: number; warn?: number; bad?: number; /** lower is worse (free space, battery) */ invert?: boolean; label: string; /** centre text (defaults to the value, 1 decimal under 10) */ show?: string; unit?: string; size?: GaugeSize; mute?: boolean; /** tap / hover text; defaults to label, value and the thresholds */ tip?: string; class?: string }) {
  const d = GDIM[size] ?? GDIM.sm;
  const { W, sw } = d;
  const cxy = W / 2;
  // the zone line sits outside the thick arc; keep both inside W so 4 gauges in a row never touch
  const R = cxy - sw / 2 - (size === "mini" ? 0.5 : d.zg + d.zw / 2 + 0.5);
  const H = Math.round(cxy + R * Math.sin((30 * Math.PI) / 180) + sw / 2 + (size === "mini" ? 1 : 2));
  const has = finite(value);
  const mx = max > 0 ? max : 100;
  const frac = (v: number) => clamp01(v / mx);
  const at = (v: number) => A0 + frac(v) * SWEEP;
  const zone = gaugeZone(value, { warn, bad, invert });
  const col = mute ? "var(--aui-fg3)" : zone === "neutral" ? "var(--aui-s1)" : toneVar[zone];
  const zones: [number, number, string][] = [];
  if (warn != null || bad != null) {
    if (!invert) {
      zones.push([0, (warn ?? bad)!, "var(--aui-gauge-ok)"]);
      if (warn != null) zones.push([warn, bad ?? mx, toneVar.warn]);
      if (bad != null) zones.push([bad, mx, toneVar.bad]);
    } else {
      if (bad != null) zones.push([0, bad, toneVar.bad]);
      if (warn != null) zones.push([bad ?? 0, warn, toneVar.warn]);
      zones.push([(warn ?? bad)!, mx, "var(--aui-gauge-ok)"]);
    }
  }
  const text = show ?? (has ? gaugeText(value!) : NO_VALUE);
  const u = unit ?? "";
  const th = [warn != null && `${zh() ? "黄线" : "warn"} ${gaugeText(warn)}${u}`, bad != null && `${zh() ? "红线" : "limit"} ${gaugeText(bad)}${u}`].filter(Boolean).join(" · ");
  const tipText = tip ?? [`${label} ${has || show ? text + (has ? u : "") : NO_VALUE}${mute ? (zh() ? " · 已静音" : " · muted") : ""}`, th].filter(Boolean).join("\n");
  const p = has ? r1(frac(value!) * 100) : 0;
  const [dx, dy] = polar(cxy, R, A0);
  const numTone = !mute && (zone === "warn" || zone === "bad") ? ink[zone] : "";
  return (
    <div data-aui="gauge" data-zone={mute ? "muted" : zone} data-warn={warn} data-bad={bad} data-inv={invert || undefined} data-tip={tipText} role="img" aria-label={tipText.replace("\n", " · ")} class={cx("aui-gauge flex min-w-0 flex-col items-center", c)} style={{ width: `${W}px` }}>
      <div class="relative" style={{ width: `${W}px`, height: `${H}px` }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} class="block overflow-visible" aria-hidden="true">
          <path d={arcPath(cxy, R, A0, A0 + SWEEP)} fill="none" stroke="var(--aui-fill-strong)" stroke-width={sw} stroke-linecap="round" />
          {size !== "mini" && zones.map(([a, b, z]) => (b > a ? <path class="zone" d={arcPath(cxy, R + sw / 2 + d.zg, at(a), at(b))} fill="none" stroke={mute ? "var(--aui-fg3)" : z} stroke-opacity="0.55" stroke-width={d.zw} /> : null))}
          {has && <path class="arc" d={arcPath(cxy, R, A0, A0 + SWEEP)} pathLength="100" fill="none" stroke-width={sw} stroke-linecap="round" style={{ stroke: col, strokeDasharray: p > 0 ? `${p} 100` : "0 101" /* p=0: the round cap of the next dash would show as a dot at the end */ }} />}
          {has && d.dot > 0 && (
            <g class="dot" style={{ transform: `rotate(${r1(frac(value!) * SWEEP)}deg)`, transformOrigin: `${cxy}px ${cxy}px` }}>
              <circle cx={r2(dx)} cy={r2(dy)} r={sw / 2 + d.dot} fill="var(--aui-card)" stroke-width={d.dot} style={{ stroke: col }} />
            </g>
          )}
        </svg>
        {size !== "mini" && (
          <div class="absolute inset-x-0 flex justify-center" style={{ top: `${Math.round(H * 0.38)}px` }}>
            <span class={cx("font-strong tabular-nums tracking-[-0.02em] whitespace-nowrap", size === "lg" ? "text-figure" : "text-[17px] leading-6", mute ? "text-fg3" : numTone)}>
              <span data-tw-num={has && show == null ? String(value) : undefined}>{text}</span>
              {u && has && <span class={cx("font-med text-fg2", size === "lg" ? "text-body" : "text-tiny")}>{u}</span>}
            </span>
          </div>
        )}
      </div>
      {size !== "mini" && (
        <span class={cx("flex max-w-full items-center justify-center gap-1 text-center text-fg2", size === "lg" ? "mt-3 text-body" : "mt-1.5 text-meta")}>
          {mute && <Icon name="bell-off" size={size === "lg" ? 16 : 13} class="text-fg3" />}
          <span class="truncate">{label}</span>
        </span>
      )}
    </div>
  );
}

/** A row of gauges: 4 per row (a 390 phone card), `wide` (5) once the row itself is ≥ 416 px wide (desktop cards).
 *  Sized by its own width (container query), so a narrow card on a wide screen still gets 4. `mini` gauges wrap tightly. */
export function GaugeRow({ children, cols = 4, wide = 5, mini, class: c }: { children?: any; cols?: number; wide?: number; mini?: boolean; class?: string }) {
  if (mini) return <div data-aui="gauge-row" data-aui-chart class={cx("flex flex-wrap items-center gap-2", c)}>{children}</div>;
  return (
    <div data-aui="gauge-row" data-aui-chart class="@container">
      <div class={cx("grid justify-items-center gap-y-4", `grid-cols-${cols}`, `@[26rem]:grid-cols-${wide}`, c)}>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- donut

/** Donut for composition with ≤ 5 parts (more are folded into「其他」). Total (or the biggest share) in the centre. */
export function Donut({ parts, center, sub, size = 132, legend = "right", format = defFmt, max = 5, pct, class: c }: { parts: Part[]; center?: any; sub?: any; size?: number; legend?: "right" | "below" | "none"; format?: (n: number) => string; /** max parts before folding into「其他」 */ max?: number; /** show each part's share in the legend */ pct?: boolean; class?: string }) {
  const ps = foldParts(parts, max, format);
  const total = ps.reduce((a, p) => a + p.value, 0);
  const sw = Math.round(size * 0.16);
  const R = size / 2 - sw / 2;
  const C = 2 * Math.PI * R;
  const gap = ps.length > 1 ? 2 : 0;
  let off = 0;
  const segs = ps.map((p, i) => {
    const len = total > 0 ? (p.value / total) * C : 0;
    const s = { p, i, color: partColor(p, i), dash: `${r2(Math.max(0, len - gap))} ${r2(C)}`, off: r2(-off), tip: p.tip ?? `${p.label} · ${format(p.value)} · ${pctOf(p.value, total)}%` };
    off += len;
    return s;
  });
  const lg = legend !== "none" && ps.length > 0 && (
    <div class={cx("flex min-w-0 flex-col gap-1.5", legend === "right" && "flex-1")}>
      {segs.map((s) => (
        <div class="aui-mark flex items-center gap-2 text-meta" data-tip={s.tip}>
          <span class="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
          <span class="min-w-0 flex-1 truncate text-fg2">{s.p.label}</span>
          {pct && <span class="shrink-0 tabular-nums text-fg3">{pctOf(s.p.value, total)}%</span>}
          <span class="shrink-0 tabular-nums">{format(s.p.value)}</span>
        </div>
      ))}
    </div>
  );
  return (
    <div data-aui="donut" data-aui-chart class={cx("aui-donut flex items-center gap-4", legend === "below" && "flex-col items-stretch", c)}>
      <div class="relative shrink-0 self-center" style={{ width: `${size}px`, height: `${size}px` }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} class="block -rotate-90" role="img" aria-label={segs.map((s) => s.tip.split("\n")[0]).join("; ")}>
          <circle cx={size / 2} cy={size / 2} r={r2(R)} fill="none" stroke="var(--aui-fill)" stroke-width={sw} />
          {segs.map((s) => (
            <circle class="aui-mark" data-tip={s.tip} cx={size / 2} cy={size / 2} r={r2(R)} fill="none" stroke={s.color} stroke-width={sw} style={{ strokeDasharray: s.dash, strokeDashoffset: String(s.off) }} />
          ))}
        </svg>
        {(center != null || sub != null) && (
          <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            {center != null && <span class={cx("font-strong tabular-nums tracking-[-0.01em] whitespace-nowrap", size >= 110 ? "text-[22px] leading-7" : "text-body")}>{center}</span>}
            {sub != null && <span class="text-tiny text-fg2">{sub}</span>}
          </div>
        )}
      </div>
      {lg}
    </div>
  );
}

// ---------------------------------------------------------------- horizontal bars

export interface HBarRow {
  label: any;
  /** null = no data: shows「—」and no bar */
  value: number | null;
  /** short grey text next to the label (e.g. machine name) */
  sub?: any;
  tone?: Tone;
  color?: string;
  /** small trend line between the label and the value */
  spark?: number[];
  tip?: string;
}
export interface HBarMark {
  at: number;
  tone?: Tone;
  label?: string;
}

/**
 * Ranking (top 5) or per-item usage. Phone layout: name + value on one line, a full-width bar under it.
 * `marks` draw threshold ticks on every bar (disk 80 / 90 %) and colour bars past them; `avg` draws a dashed tick.
 */
export function HBars({ rows, format = defFmt, max, top = 5, highlight, marks = [], avg, class: c }: { rows: HBarRow[]; format?: (n: number) => string; /** full-bar value (default: biggest value / mark) */ max?: number; /** rows shown (the page adds「全部 N 个 ›」) */ top?: number; /** row index or label to set in bold */ highlight?: number | string; marks?: HBarMark[]; avg?: { value: number; label?: string }; class?: string }) {
  const rs = rows.slice(0, top);
  const M = max ?? Math.max(1e-9, ...rs.map((r) => (finite(r.value) ? r.value : 0)), ...marks.map((m) => m.at), avg?.value ?? 0);
  const ms = [...marks].sort((a, b) => a.at - b.at);
  const toneOf = (r: HBarRow): Tone | undefined => {
    if (r.tone) return r.tone;
    if (!finite(r.value)) return undefined;
    let t: Tone | undefined;
    for (const m of ms) if (r.value >= m.at && m.tone && m.tone !== "neutral") t = m.tone;
    return t;
  };
  const at = (v: number) => `${r1(clamp01(v / M) * 100)}%`;
  const avgLabel = avg ? avg.label ?? (zh() ? "平均" : "avg") : "";
  return (
    <div data-aui="hbars" data-aui-chart class={cx("flex flex-col gap-2.5", c)}>
      {rs.map((r, i) => {
        const t = toneOf(r);
        const hl = typeof highlight === "number" ? highlight === i : highlight != null && highlight === r.label;
        const has = finite(r.value);
        const name = typeof r.label === "string" || typeof r.label === "number" ? String(r.label) : "";
        const tip = r.tip ?? [`${name}${typeof r.sub === "string" ? ` · ${r.sub}` : ""} · ${has ? format(r.value!) : NO_VALUE}`, avg && has ? `${avgLabel} ${format(avg.value)}` : ""].filter(Boolean).join("\n");
        return (
          <div class="aui-mark aui-tr" data-tip={tip}>
            <div class="flex items-center gap-2">
              <span class={cx("min-w-0 flex-1 truncate text-body", hl && "font-strong")}>{r.label}</span>
              {r.sub != null && <span class="shrink-0 text-meta text-fg2">{r.sub}</span>}
              {r.spark && r.spark.length > 1 && <Sparkline data={r.spark} width={56} height={20} tone={t ?? "info"} />}
              <span class={cx("shrink-0 text-body tabular-nums", t && t !== "neutral" ? ink[t] : "", hl && "font-strong", !has && "text-fg3")}>{has ? format(r.value!) : NO_VALUE}</span>
            </div>
            <div class="relative mt-1 h-2 rounded-full bg-fill">
              <div class="aui-tr h-full rounded-full" style={{ width: has ? `${Math.max(1.5, clamp01(r.value! / M) * 100).toFixed(1)}%` : "0%", background: r.color ?? (t && t !== "neutral" ? toneVar[t] : "var(--aui-s1)") }} />
              {ms.map((m) => <span class="absolute -top-[3px] -bottom-[3px] w-[2px] -translate-x-1/2 rounded-full" style={{ left: at(m.at), background: toneVar[m.tone ?? "warn"] }} />)}
              {avg && <span class="absolute -top-[3px] -bottom-[3px] w-0 -translate-x-1/2 border-l-[1.5px] border-dashed border-fg2" style={{ left: at(avg.value) }} />}
            </div>
          </div>
        );
      })}
      {(ms.some((m) => m.label) || avg) && (
        <div class="flex flex-wrap gap-x-3 gap-y-1 text-tiny text-fg2">
          {ms.filter((m) => m.label).map((m) => (
            <span class="inline-flex items-center gap-1.5"><span class="h-3 w-[2px] rounded-full" style={{ background: toneVar[m.tone ?? "warn"] }} />{m.label}</span>
          ))}
          {avg && <span class="inline-flex items-center gap-1.5"><span class="h-3 w-0 border-l-[1.5px] border-dashed border-fg2" />{avgLabel} {format(avg.value)}</span>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- vertical bars

export interface BarSeries {
  name: string;
  data: (number | null)[];
  color?: string;
  tone?: Tone;
}

/**
 * Vertical bars per day / hour, stacked (default) or grouped. Only the 1–2 key bars get a value on top (`mark`);
 * the rest are read by tapping. `baseline` = dashed reference (a value like「上旬日均」or one per bar like「上周」).
 * `current` = the bar to keep bright (others fade, e.g. today).
 */
export function VBars({ labels, series, stacked = true, grouped, height = 150, format = defFmt, mark = [], baseline, current, legend = true, tips, max, class: c }: { labels: string[]; series: BarSeries | BarSeries[]; stacked?: boolean; /** side by side instead of stacked */ grouped?: boolean; /** px, whole chart without the axis labels */ height?: number; format?: (n: number) => string; /** bar indexes that show their total on top (1–2) */ mark?: number[]; baseline?: { value?: number; data?: (number | null)[]; label: string; color?: string }; current?: number; legend?: boolean; /** tap text per bar (default: label, total, each series) */ tips?: string[]; max?: number; class?: string }) {
  const ss = Array.isArray(series) ? series : [series];
  const n = labels.length;
  const stack = stacked && !grouped;
  const val = (s: BarSeries, i: number) => (finite(s.data[i]) ? Math.max(0, s.data[i] as number) : 0);
  const tot = labels.map((_, i) => (stack ? ss.reduce((a, s) => a + val(s, i), 0) : Math.max(0, ...ss.map((s) => val(s, i)))));
  const missing = labels.map((_, i) => ss.every((s) => !finite(s.data[i])));
  const bl: (number | null)[] | null = baseline ? (baseline.data ? labels.map((_, i) => (finite(baseline.data![i]) ? baseline.data![i]! : null)) : labels.map(() => baseline.value ?? null)) : null;
  const M = max ?? Math.max(1e-9, ...tot, ...(bl ?? []).filter(finite));
  const colors = ss.map((s, k) => s.color ?? (s.tone && s.tone !== "neutral" ? toneVar[s.tone] : seriesColor(k)));
  const PAD = 18;
  const every = n <= 8 ? 1 : Math.ceil(n / 7);
  const tipOf = (i: number) => {
    if (tips?.[i]) return tips[i]!;
    const head = `${labels[i]} · ${missing[i] ? NO_VALUE : format(tot[i]!)}`;
    const parts = ss.length > 1 ? ss.map((s) => (finite(s.data[i]) && (s.data[i] as number) > 0 ? `${s.name} ${format(s.data[i] as number)}` : "")).filter(Boolean).join(" · ") : "";
    const b = bl && finite(bl[i]) ? `${baseline!.label} ${format(bl[i]!)}` : "";
    return [head, parts, b].filter(Boolean).join("\n");
  };
  const y = (v: number) => r2(100 - clamp01(v / M) * 100);
  const blLine = bl && bl.some(finite) ? bl.map((v, i) => (finite(v) ? `${i + 0.5},${y(v)}` : "")).filter(Boolean) : null;
  const blConst = baseline && !baseline.data && finite(baseline.value);
  const blLast = bl ? [...bl].reverse().find(finite) : undefined;
  const items: LegendItem[] = ss.length > 1 ? ss.map((s, k) => ({ name: s.name, color: colors[k] })) : [];
  if (baseline) items.push({ name: baseline.label, dashed: true, color: baseline.color, value: blConst ? format(baseline.value!) : undefined });
  // the baseline is named in the legend; only without a legend does it get a label at its right end
  const blInPlot = !(legend && items.length > 0);
  return (
    <div data-aui="vbars" data-aui-chart class={cx("flex flex-col gap-2", c)}>
      {legend && items.length > 0 && <Legend items={items} />}
      <div>
        <div class="relative flex gap-[2px] border-b border-hair" style={{ height: `${height}px` }}>
          {labels.map((l, i) => (
            <div class="aui-mark aui-tr relative flex h-full min-w-0 flex-1 flex-col" data-tip={tipOf(i)} style={{ paddingTop: `${PAD}px` }}>
              <div class={cx("relative flex h-full items-end justify-center", current != null && current !== i && "aui-dim")}>
                {stack ? (
                  <div class="aui-tr flex w-[62%] max-w-[26px] flex-col-reverse" style={{ height: `${r1(clamp01(tot[i]! / M) * 100)}%` }}>
                    {ss.map((s, k) => {
                      const v = val(s, i);
                      return <div class="aui-tr w-full rounded-[3px]" style={{ height: tot[i]! > 0 ? `${r1((v / tot[i]!) * 100)}%` : "0%", background: colors[k], borderBottom: k > 0 && v > 0 ? "1px solid var(--aui-card)" : undefined }} />;
                    })}
                  </div>
                ) : (
                  <div class="flex h-full w-[70%] max-w-[36px] items-end gap-px">
                    {ss.map((s, k) => <div class="aui-tr min-w-0 flex-1 rounded-t-[3px]" style={{ height: `${r1(clamp01(val(s, i) / M) * 100)}%`, background: colors[k] }} />)}
                  </div>
                )}
                {mark.includes(i) && !missing[i] && (
                  <span class="aui-tr pointer-events-none absolute left-1/2 -translate-x-1/2 pb-0.5 text-tiny font-strong whitespace-nowrap tabular-nums text-fg" style={{ bottom: `${r1(clamp01(tot[i]! / M) * 100)}%` }}>
                    {format(tot[i]!)}
                  </span>
                )}
              </div>
            </div>
          ))}
          {blLine && (
            <div class="pointer-events-none absolute inset-x-0 bottom-0" style={{ top: `${PAD}px` }}>
              <svg class="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden="true">
                {blConst ? (
                  <line class="aui-tr" x1="0" x2={n} y1={y(baseline!.value!)} y2={y(baseline!.value!)} stroke={baseline!.color ?? "var(--aui-fg2)"} stroke-width="1.5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" />
                ) : (
                  <path data-tw d={`M${blLine.join("L")}`} fill="none" stroke={baseline!.color ?? "var(--aui-fg2)"} stroke-width="1.5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" />
                )}
              </svg>
              {blInPlot && finite(blLast) && (
                <span class="aui-tr absolute right-0 pb-0.5 text-tiny whitespace-nowrap text-fg2 [text-shadow:0_0_3px_var(--aui-card),0_0_3px_var(--aui-card)]" style={{ bottom: `${r1(100 - y(blLast))}%` }}>
                  {baseline!.label} {format(blLast)}
                </span>
              )}
            </div>
          )}
        </div>
        <div class="mt-1 flex gap-[2px] text-tiny text-fg3 tabular-nums">
          {labels.map((l, i) => (
            <span class={cx("min-w-0 flex-1 text-center whitespace-nowrap", current === i && "font-strong text-fg")}>{i % every === 0 || i === n - 1 || current === i ? l : ""}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- funnel

export interface FunnelStep {
  label: string;
  value?: number | null;
  tone?: Tone;
  /** this step needs data we don't have yet: dashed box with this text, no number */
  pending?: string;
  /** text shown for this step instead of format(value), e.g. "30 个 · $6.8k" or "≥ 17" */
  show?: string;
  /** tap / hover text instead of the default "label · value · % of previous" */
  tip?: string;
}

/** Conversion funnel: one centred bar per step, value inside, % of the previous step on the right. */
export function Funnel({ steps, format = defFmt, class: c }: { steps: FunnelStep[]; format?: (n: number) => string; class?: string }) {
  const M = Math.max(1e-9, ...steps.map((s) => (finite(s.value) ? s.value : 0)));
  let prev: number | null = null;
  return (
    <div data-aui="funnel" data-aui-chart class={cx("flex flex-col gap-1.5", c)}>
      {steps.map((s, i) => {
        const has = finite(s.value) && !s.pending;
        const conv = has && prev != null && prev > 0 ? Math.round((s.value! / prev) * 100) : null;
        if (has) prev = s.value!;
        const mix = Math.max(22, 92 - i * 16);
        const color = s.tone && s.tone !== "neutral" ? toneVar[s.tone] : `color-mix(in oklab, var(--aui-s1) ${mix}%, var(--aui-card))`;
        const light = s.tone && s.tone !== "neutral" ? true : mix >= 70;
        const tip = s.tip ? s.tip : s.pending ? `${s.label} · ${s.pending}` : `${s.label} · ${has ? (s.show ?? format(s.value!)) : NO_VALUE}${conv != null ? (zh() ? ` · 上一步的 ${conv}%` : ` · ${conv}% of previous`) : ""}`;
        return (
          <div class="aui-mark flex items-center gap-2" data-tip={tip}>
            <span class="w-[4.5rem] shrink-0 truncate text-meta text-fg2">{s.label}</span>
            <div class="min-w-0 flex-1">
              {s.pending ? (
                <div class="flex h-10 items-center justify-center rounded-[10px] border-[1.5px] border-dashed border-fg3 px-2 text-meta text-fg2">
                  <span class="truncate">{s.pending}</span>
                </div>
              ) : (
                <div class="aui-tr mx-auto flex h-10 items-center justify-center rounded-[10px] text-body font-strong tabular-nums whitespace-nowrap" style={{ width: `${has ? Math.max(18, (s.value! / M) * 100).toFixed(1) : 18}%`, background: has ? color : "var(--aui-fill)", color: has && light ? "#fff" : "var(--aui-fg)" }}>
                  {has ? (s.show ?? format(s.value!)) : NO_VALUE}
                </div>
              )}
            </div>
            <span class="w-10 shrink-0 text-right text-meta tabular-nums text-fg2">{conv == null ? "" : `${conv}%`}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- treemap

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** index into the input values */
  i: number;
}

/** Squarified treemap layout of `values` (> 0) inside w × h. Rects come back biggest first; `i` = input index. */
export function squarify(values: number[], w: number, h: number): Rect[] {
  const items = values.map((v, i) => ({ v: finite(v) && v > 0 ? v : 0, i })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const total = items.reduce((a, x) => a + x.v, 0);
  const out: Rect[] = [];
  if (!total || w <= 0 || h <= 0) return out;
  let rest = items.map((x) => ({ i: x.i, a: (x.v / total) * w * h }));
  let x = 0, y = 0, W = w, H = h;
  const worst = (row: { a: number }[], side: number) => {
    const s = row.reduce((t, r) => t + r.a, 0);
    let mx = 0, mn = Infinity;
    for (const r of row) (mx = Math.max(mx, r.a)), (mn = Math.min(mn, r.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (rest.length) {
    const side = Math.min(W, H);
    const row = [rest[0]!];
    let k = 1;
    while (k < rest.length && worst([...row, rest[k]!], side) <= worst(row, side)) row.push(rest[k++]!);
    rest = rest.slice(k);
    const s = row.reduce((t, r) => t + r.a, 0);
    if (!rest.length) {
      // last row takes exactly what is left (no float drift at the far edge)
      if (W >= H) {
        let cy = y;
        row.forEach((r, j) => { const ch = j === row.length - 1 ? y + H - cy : (r.a / s) * H; out.push({ x, y: cy, w: W, h: ch, i: r.i }); cy += ch; });
      } else {
        let cx0 = x;
        row.forEach((r, j) => { const cw = j === row.length - 1 ? x + W - cx0 : (r.a / s) * W; out.push({ x: cx0, y, w: cw, h: H, i: r.i }); cx0 += cw; });
      }
      break;
    }
    if (W >= H) {
      const cw = s / H;
      let cy = y;
      for (const r of row) { const ch = r.a / cw; out.push({ x, y: cy, w: cw, h: ch, i: r.i }); cy += ch; }
      x += cw, W -= cw;
    } else {
      const ch = s / W;
      let cx0 = x;
      for (const r of row) { const cw = r.a / ch; out.push({ x: cx0, y, w: cw, h: ch, i: r.i }); cx0 += cw; }
      y += ch, H -= ch;
    }
  }
  return out;
}

/** Treemap: composition with many parts (projects). Small tiles hide their words (tap shows them). */
export function Treemap({ parts, height = 200, format = defFmt, ratio = 1.8, max = 8, class: c }: { parts: Part[]; height?: number; format?: (n: number) => string; /** expected width / height, used for the layout (tiles stretch with the width) */ ratio?: number; /** more parts are folded into「其他」 */ max?: number; class?: string }) {
  const ps = foldParts(parts, max, format);
  const total = ps.reduce((a, p) => a + p.value, 0);
  const W = 100 * ratio, H = 100;
  const rects = squarify(ps.map((p) => p.value), W, H);
  return (
    <div data-aui="treemap" data-aui-chart class={cx("relative w-full overflow-hidden rounded-[12px]", c)} style={{ height: `${height}px` }}>
      {rects.map((r) => {
        const p = ps[r.i]!;
        const tip = p.tip ?? `${p.label} · ${format(p.value)} · ${pctOf(p.value, total)}%`;
        return (
          <div class="aui-mark aui-tr absolute p-px" data-tip={tip} style={{ left: `${r2((r.x / W) * 100)}%`, top: `${r2((r.y / H) * 100)}%`, width: `${r2((r.w / W) * 100)}%`, height: `${r2((r.h / H) * 100)}%` }}>
            <div class="aui-tm-tile flex h-full flex-col justify-between overflow-hidden rounded-[8px] p-2 text-white" style={{ background: p.color || (p.tone && p.tone !== "neutral") || r.i < 6 ? partColor(p, r.i) : `color-mix(in oklab, var(--aui-fg3) ${Math.max(55, 100 - (r.i - 6) * 15)}%, var(--aui-card))` }}>
              <span class="l truncate text-meta font-med">{p.label}</span>
              <span class="v truncate text-body font-strong tabular-nums">{format(p.value)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- sankey

export interface SankeyNode {
  id: string;
  col: number;
  /** px from the top */
  y: number;
  h: number;
  /** max(in, out) */
  value: number;
  in: number;
  out: number;
}
export interface SankeyLink {
  from: string;
  to: string;
  value: number;
  /** thickness, px */
  th: number;
  /** top edge where the band leaves `from` / enters `to`, px */
  y0: number;
  y1: number;
}

/** Sankey layout: nodes stacked per column (centred, `gap` px apart), bands between neighbouring columns. */
export function sankeyLayout(columns: string[][], flows: [string, string, number][], height: number, gap = 8): { nodes: Record<string, SankeyNode>; links: SankeyLink[] } {
  const colOf = new Map<string, number>(), rowOf = new Map<string, number>();
  columns.forEach((c, ci) => c.forEach((id, ri) => (colOf.set(id, ci), rowOf.set(id, ri))));
  const fl = flows.filter(([a, b, v]) => colOf.has(a) && colOf.has(b) && colOf.get(b) === colOf.get(a)! + 1 && finite(v) && v > 0);
  const sumIn = new Map<string, number>(), sumOut = new Map<string, number>();
  for (const [a, b, v] of fl) sumOut.set(a, (sumOut.get(a) ?? 0) + v), sumIn.set(b, (sumIn.get(b) ?? 0) + v);
  const value = (id: string) => Math.max(sumIn.get(id) ?? 0, sumOut.get(id) ?? 0);
  const colTotal = columns.map((c) => c.reduce((a, id) => a + value(id), 0));
  const most = Math.max(1, ...columns.map((c) => c.length));
  const k = Math.max(0, height - gap * (most - 1)) / Math.max(1e-9, ...colTotal);
  const nodes: Record<string, SankeyNode> = {};
  columns.forEach((c, ci) => {
    let yy = (height - (colTotal[ci]! * k + gap * (c.length - 1))) / 2;
    for (const id of c) {
      const hh = value(id) * k;
      nodes[id] = { id, col: ci, y: yy, h: hh, value: value(id), in: sumIn.get(id) ?? 0, out: sumOut.get(id) ?? 0 };
      yy += hh + gap;
    }
  });
  const links: SankeyLink[] = fl.map(([from, to, v]) => ({ from, to, value: v, th: v * k, y0: 0, y1: 0 }));
  const outCur = new Map<string, number>(), inCur = new Map<string, number>();
  // bands leave a node in the order of their targets and enter in the order of their sources (fewer crossings)
  for (const l of [...links].sort((a, b) => rowOf.get(a.from)! - rowOf.get(b.from)! || rowOf.get(a.to)! - rowOf.get(b.to)!)) {
    const y0 = outCur.get(l.from) ?? nodes[l.from]!.y;
    l.y0 = y0;
    outCur.set(l.from, y0 + l.th);
  }
  for (const l of [...links].sort((a, b) => rowOf.get(a.to)! - rowOf.get(b.to)! || rowOf.get(a.from)! - rowOf.get(b.from)!)) {
    const y1 = inCur.get(l.to) ?? nodes[l.to]!.y;
    l.y1 = y1;
    inCur.set(l.to, y1 + l.th);
  }
  return { nodes, links };
}

/** Sankey: where money / time flows (machine → project → model). Bands are coloured by their first-column source. */
export function Sankey({ columns, flows, height = 220, format = defFmt, colors = {}, class: c }: { columns: string[][]; /** [from, to, value]; only between neighbouring columns */ flows: [string, string, number][]; height?: number; format?: (n: number) => string; /** node id → colour (first column defaults to series colours, the rest grey) */ colors?: Record<string, string>; class?: string }) {
  const { nodes, links } = sankeyLayout(columns, flows, height);
  const first = columns[0] ?? [];
  const into = new Map<string, string>();
  for (const l of links) if (!into.has(l.to)) into.set(l.to, l.from);
  const rootOf = (id: string, depth = 0): string => (first.includes(id) || depth > 20 ? id : into.has(id) ? rootOf(into.get(id)!, depth + 1) : id);
  const nodeColor = (id: string) => colors[id] ?? (first.includes(id) ? seriesColor(first.indexOf(id)) : OTHER);
  const bandColor = (id: string) => colors[rootOf(id)] ?? (first.includes(rootOf(id)) ? seriesColor(first.indexOf(rootOf(id))) : OTHER);
  const last = columns.length - 1;
  const tmpl = columns.map(() => "10px").join(" minmax(0,1fr) ");
  const cells: any[] = [];
  columns.forEach((col, ci) => {
    cells.push(
      <div class="relative z-[1]">
        {col.map((id) => {
          const nd = nodes[id]!;
          const tip = `${id} · ${format(nd.value)}`;
          return (
            <div class="aui-tr absolute inset-x-0 rounded-[2px]" data-tip={tip} style={{ top: `${r1(nd.y)}px`, height: `${r1(Math.max(2, nd.h))}px`, background: nodeColor(id) }}>
              {nd.h + 8 >= 16 && (
                <span class={cx("aui-halo pointer-events-none absolute top-1/2 -translate-y-1/2 text-tiny whitespace-nowrap text-fg", ci === last && last > 0 ? "right-[14px] text-right" : "left-[14px]")}>
                  {id} <span class="text-fg2 tabular-nums">{format(nd.value)}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>,
    );
    if (ci < last) {
      const ls = links.filter((l) => nodes[l.from]!.col === ci);
      cells.push(
        <div class="relative">
          <svg class="absolute inset-0 h-full w-full" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
            {ls.map((l) => {
              const a0 = r1(l.y0), a1 = r1(l.y0 + l.th), b0 = r1(l.y1), b1 = r1(l.y1 + l.th);
              return <path data-tw class="aui-mark aui-band" data-tip={`${l.from} → ${l.to} · ${format(l.value)}`} d={`M0,${a0} C50,${a0} 50,${b0} 100,${b0} L100,${b1} C50,${b1} 50,${a1} 0,${a1} Z`} fill={bandColor(l.from)} fill-opacity="0.35" />;
            })}
          </svg>
        </div>,
      );
    }
  });
  return (
    <div data-aui="sankey" data-aui-chart class={cx("grid w-full", c)} style={{ gridTemplateColumns: tmpl, height: `${height}px` }} role="img" aria-label={links.map((l) => `${l.from} → ${l.to} ${format(l.value)}`).join("; ")}>
      {cells}
    </div>
  );
}
