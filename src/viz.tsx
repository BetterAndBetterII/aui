/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Data views: heatmap, part-of-whole bar, calendar week/day view, guided steps.
import { h, Fragment, type ActionEvent } from "./jsx";
import { cx, Icon, fmt, seriesColor, toneVar, ink, Button, type Tone } from "./components";
import { t as tr, lang, tz as pageTz } from "./i18n";

void Fragment;

/**
 * Heatmap: rows × columns of values, one hue light→dark (magnitude). Good for "hour of day × day".
 * `cells[r][c]` = number | null. Hover shows `title(r, c, v)`.
 */
export function Heatmap({ rows, cols, cells, color = "var(--aui-s1)", max, title, colEvery = 1, legend, onPick, name }: { rows: string[]; cols: string[]; cells: (number | null)[][]; color?: string; max?: number; title?: (r: number, c: number, v: number | null) => string; colEvery?: number; legend?: [string, string]; onPick?: (cell: string, ev: ActionEvent) => unknown; name?: string }) {
  const mx = max ?? Math.max(1, ...cells.flat().filter((v): v is number => v != null));
  return (
    <div data-aui="heatmap" class="flex flex-col gap-2">
      <div class="grid items-center gap-[2px]" style={{ gridTemplateColumns: `auto repeat(${cols.length}, minmax(0, 1fr))`, maxWidth: `${cols.length * 34 + 70}px` }}>
        <span />
        {cols.map((c, i) => (
          <span class="text-center text-tiny whitespace-nowrap text-fg3 tabular-nums">{i % colEvery === 0 ? c : ""}</span>
        ))}
        {rows.map((r, ri) => [
          <span class="pr-2 text-tiny whitespace-nowrap text-fg2">{r}</span>,
          ...cols.map((_, ci) => {
            const v = cells[ri]?.[ci] ?? null;
            // smallest non-zero values still get a clearly visible shade (≥ 22%)
            const pct = v == null || v === 0 ? 0 : Math.max(22, Math.round((v / mx) * 100));
            const bg = v == null ? "transparent" : pct === 0 ? "var(--aui-fill)" : `color-mix(in oklab, ${color} ${pct}%, var(--aui-fill))`;
            const t = title ? title(ri, ci, v) : `${r} ${cols[ci]}: ${v ?? "–"}`;
            return onPick ? (
              <button type="button" class="h-[18px] rounded-[3px]" style={{ background: bg }} data-tip={t} onClick={(ev: ActionEvent) => onPick(`${ri}:${ci}`, ev)} action={name ?? "heatmap"} value={`${ri}:${ci}`} aria-label={t} />
            ) : (
              <span class="h-[18px] rounded-[3px]" style={{ background: bg }} data-tip={t} />
            );
          }),
        ])}
      </div>
      {legend && (
        <div class="flex items-center justify-end gap-1.5 text-tiny text-fg3">
          {legend[0]}
          {[0, 25, 50, 75, 100].map((p) => (
            <span class="size-2.5 rounded-[2px]" style={{ background: p ? `color-mix(in oklab, ${color} ${p}%, var(--aui-fill))` : "var(--aui-fill)" }} />
          ))}
          {legend[1]}
        </div>
      )}
    </div>
  );
}

export interface Part {
  label: string;
  value: number;
  color?: string;
  /** colour by meaning instead of a series colour (bad / warn only for what needs handling) */
  tone?: Tone;
  hint?: any;
  /** tap / hover text (charts default to "label · value · share") */
  tip?: string;
}

const segColor = (p: Part, i: number) => p.color ?? (p.tone && p.tone !== "neutral" ? toneVar[p.tone] : seriesColor(i));

/** One whole split into parts (cost by model, time by project…): a thin bar + a legend with values and shares. */
export function SegmentBar({ parts, format = (n: number) => fmt(n), total, max = 6 }: { parts: Part[]; format?: (n: number) => string; total?: number; /** fold the rest into "Other" */ max?: number }) {
  const sorted = [...parts].sort((a, b) => b.value - a.value);
  // never fold a single part into「其他（1 项）」: show it instead
  const keep = sorted.length === max + 1 ? max + 1 : max;
  let ps = sorted.slice(0, keep);
  const rest = sorted.slice(keep);
  if (rest.length) ps = [...ps, { label: lang() === "zh" ? `其他（${rest.length} 项）` : `Other (${rest.length})`, value: rest.reduce((s, p) => s + p.value, 0), color: "var(--aui-fg3)" }];
  const sum = total ?? ps.reduce((s, p) => s + p.value, 0);
  return (
    <div data-aui="segmentbar" class="flex flex-col gap-3">
      <div class="flex h-2.5 gap-[2px] overflow-hidden rounded-full">
        {ps.map((p, i) =>
          p.value > 0 ? <span data-tip={p.tip ?? `${p.label} · ${format(p.value)}${sum ? ` · ${Math.round((p.value / sum) * 100)}%` : ""}`} style={{ flexGrow: String(p.value), flexBasis: "0", background: segColor(p, i) }} /> : null,
        )}
      </div>
      <div class="flex flex-col">
        {ps.map((p, i) => (
          <div class="flex min-h-9 items-center gap-2.5 border-b border-hair text-meta last:border-0">
            <span class="size-2.5 shrink-0 rounded-[3px]" style={{ background: segColor(p, i) }} />
            <span class="min-w-[3rem] flex-1 break-words leading-tight">{p.label}</span>
            {p.hint && <span class="shrink-0 text-fg3">{p.hint}</span>}
            <span class="w-9 shrink-0 text-right tabular-nums text-fg3">{sum ? `${Math.round((p.value / sum) * 100)}%` : "–"}</span>
            <span class="min-w-[3.25rem] shrink-0 text-right tabular-nums font-med">{format(p.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface CalEvent {
  /** ms timestamps */
  start: number;
  end: number;
  title: string;
  sub?: string;
  tone?: Tone;
  /** category color (fixed per kind: classes, meetings, deadlines…) */
  color?: string;
  icon?: string;
  /** shown in the all-day row (also events lasting ≥ 20 h) */
  allDay?: boolean;
}
export interface CalSlot {
  start: number;
  end: number;
  label: string;
  tone?: Tone;
  icon?: string;
}

const hhmm = (t: number, tz?: string) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });

/** Assign side-by-side lanes to overlapping events (greedy, per day). */
function lanes<T extends { start: number; end: number }>(evs: T[]) {
  const sorted = [...evs].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: { ev: T; lane: number; of: number }[] = [];
  let group: { ev: T; lane: number; of: number }[] = [];
  let groupEnd = -Infinity;
  const laneEnds: number[] = [];
  const flush = () => {
    const n = Math.max(1, ...group.map((g) => g.lane + 1));
    for (const g of group) g.of = n;
    out.push(...group);
    group = [];
    laneEnds.length = 0;
  };
  for (const ev of sorted) {
    if (ev.start >= groupEnd && group.length) flush();
    let lane = laneEnds.findIndex((e) => e <= ev.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = ev.end;
    group.push({ ev, lane, of: 1 });
    groupEnd = Math.max(groupEnd, ev.end);
  }
  if (group.length) flush();
  return out;
}

/**
 * Week / day calendar. `days` are midnight timestamps (one column each; one day = day view, full width).
 * Events are placed by time; overlapping ones share the column side by side; all-day events get a row on top.
 * With `onDrop`, every hour cell is a drop target: onDrop(value, slotStartMs). Phones scroll horizontally.
 */
export function WeekView({ days, events, slots = [], startHour = 7, endHour = 24, hourPx = 44, now = Date.now(), onDrop, tz = pageTz(), dayLabel }: { days: number[]; events: CalEvent[]; slots?: CalSlot[]; startHour?: number; endHour?: number; hourPx?: number; now?: number; onDrop?: (value: string, slotStart: number, ev: ActionEvent) => unknown; tz?: string; dayLabel?: (day: number) => string }) {
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const H = hours.length * hourPx;
  const top = (t: number, day: number) => ((t - day) / 3_600_000 - startHour) * hourPx;
  const loc = lang() === "zh" ? "zh-CN" : "en-GB";
  const label = dayLabel ?? ((d: number) => new Date(d).toLocaleDateString(loc, { weekday: "short", day: "numeric", timeZone: tz }));
  const single = days.length === 1;
  const isAllDay = (e: CalEvent) => e.allDay || e.end - e.start >= 20 * 3_600_000;
  const allDay = events.filter(isAllDay);
  const timed = events.filter((e) => !isAllDay(e));
  const colCls = single ? "min-w-0 flex-1" : "w-[118px] shrink-0 snap-start lg:w-auto lg:min-w-0 lg:flex-1";
  const slotName = (t: number) => new Date(t).toLocaleString("sv-SE", { timeZone: tz, hour12: false }).slice(0, 16);
  return (
    <div data-aui="weekview" class={cx(single ? "" : "-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0")}>
      <div class={cx("flex", single ? "" : "min-w-max lg:min-w-0")}>
        <div class="sticky left-0 z-10 w-10 shrink-0 bg-card">
          <div class="h-9" />
          {allDay.length > 0 && <div class="mb-2 flex h-7 items-center justify-end border-b border-hair pr-1 text-tiny whitespace-nowrap text-fg3">{lang() === "zh" ? "全天" : "all day"}</div>}
          {hours.map((hr) => (
            <div class="relative text-right text-tiny leading-none text-fg3 tabular-nums" style={{ height: `${hourPx}px` }}>
              <span class="absolute -top-1.5 right-1">{String(hr).padStart(2, "0")}</span>
            </div>
          ))}
        </div>
        {days.map((d) => {
          const dayEnd = d + 86_400_000;
          const isToday = now >= d && now < dayEnd;
          const evs = lanes(timed.filter((e) => e.end > d && e.start < dayEnd));
          const ad = allDay.filter((e) => e.end > d && e.start < dayEnd);
          const sl = slots.filter((e) => e.end > d && e.start < dayEnd);
          return (
            <div class={cx(colCls, "border-l border-hair")}>
              <div class={cx("sticky top-0 flex h-9 items-center justify-center text-meta whitespace-nowrap", isToday ? "font-strong text-accent-ink" : "text-fg2")}>{label(d)}</div>
              {allDay.length > 0 && (
                <div class="mb-2 flex h-7 flex-col justify-center gap-0.5 border-b border-hair px-0.5">
                  {ad.slice(0, 1).map((e) => (
                    <div class="truncate rounded px-1.5 text-tiny leading-5 font-med" style={{ background: `color-mix(in oklab, ${e.color ?? toneVar[e.tone ?? "info"]} 22%, var(--aui-card))` }} title={e.title}>
                      {e.title}
                      {ad.length > 1 ? ` +${ad.length - 1}` : ""}
                    </div>
                  ))}
                </div>
              )}
              <div class="relative" style={{ height: `${H}px` }}>
                {hours.map((hr, i) => {
                  const slotStart = d + hr * 3_600_000;
                  const cellCls = cx("absolute inset-x-0 border-t border-hair", i === 0 && "border-t-0");
                  const style = { top: `${i * hourPx}px`, height: `${hourPx}px` };
                  return onDrop ? (
                    <div class={cellCls} style={style} onDrop={(ev: ActionEvent) => onDrop(String(ev.value), slotStart, ev)} action={`drop:${slotName(slotStart)}`} aria-label={`${label(d)} ${hr}:00`} />
                  ) : (
                    <div class={cellCls} style={style} />
                  );
                })}
                {sl.map((s) => {
                  const t0 = Math.max(top(s.start, d), 0), t1 = Math.min(top(s.end, d), H);
                  return (
                    <div class="pointer-events-none absolute inset-x-0.5 flex items-start gap-1 rounded-md px-1.5 pt-1 text-tiny leading-tight font-med" style={{ top: `${t0}px`, height: `${Math.max(14, t1 - t0)}px`, background: `color-mix(in oklab, ${toneVar[s.tone ?? "good"]} 13%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${toneVar[s.tone ?? "good"]} 40%, transparent)`, color: `color-mix(in oklab, ${toneVar[s.tone ?? "good"]} 75%, var(--aui-fg))` }}>
                      {s.icon && <Icon name={s.icon} size={11} class="mt-px" />}
                      <span>{s.label}</span>
                    </div>
                  );
                })}
                {evs.map(({ ev: e, lane, of }) => {
                  const t0 = Math.max(top(e.start, d), 0), t1 = Math.min(top(e.end, d), H);
                  if (t1 <= 0 || t0 >= H) return null;
                  const c = e.color ?? toneVar[e.tone ?? "info"];
                  const w = 100 / of;
                  return (
                    <div class="aui-ev absolute overflow-hidden rounded-md px-1.5 py-1 text-tiny leading-tight" style={{ top: `${t0 + 1}px`, height: `${Math.max(18, t1 - t0 - 2)}px`, left: `calc(${(lane * w).toFixed(2)}% + 2px)`, width: `calc(${w.toFixed(2)}% - 4px)`, background: `color-mix(in oklab, ${c} 20%, var(--aui-card))`, borderLeft: `3px solid ${c}` }} title={`${hhmm(e.start, tz)}–${hhmm(e.end, tz)} ${e.title}${e.sub ? `\n${e.sub}` : ""}`}>
                      <div class="truncate font-med text-fg">{e.title}</div>
                      {t1 - t0 > 30 && <div class="truncate text-fg2 tabular-nums">{hhmm(e.start, tz)}{e.sub ? ` · ${e.sub}` : ""}</div>}
                    </div>
                  );
                })}
                {isToday && top(now, d) > 0 && top(now, d) < H && (
                  <div class="pointer-events-none absolute inset-x-0 z-[1] h-0 border-t-2 border-bad" style={{ top: `${top(now, d)}px` }}>
                    <span class="absolute -top-[5px] -left-[4px] size-2 rounded-full bg-bad" />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Guided steps (tours, wizards). `current` is 0-based; Back/Next call onStep(index). */
export function Steps({ steps, current, onStep, name = "steps" }: { steps: { title: string; body?: any }[]; current: number; onStep: (i: number, ev: ActionEvent) => unknown; name?: string }) {
  const s = steps[current]!;
  return (
    <div data-aui="steps" class="flex flex-col gap-3">
      <div class="flex items-center gap-1" aria-label={`Step ${current + 1} of ${steps.length}`}>
        {steps.map((_, i) => (
          <span class={cx("h-1 flex-1 rounded-full", i <= current ? "bg-accent" : "bg-fill-strong")} />
        ))}
      </div>
      <div class="text-tiny text-fg3 tabular-nums">
        {lang() === "zh" ? `第 ${current + 1} / ${steps.length} 步` : `Step ${current + 1} / ${steps.length}`}
      </div>
      <div>
        <h3 class="text-body font-strong">{s.title}</h3>
        {s.body && <div class="mt-1 text-meta text-fg2">{s.body}</div>}
      </div>
      <div class="flex gap-2">
        <Button size="sm" disabled={current === 0} onPress={(ev) => onStep(current - 1, ev)} name={`${name}:back`} icon="chevron-left">
          {tr("Back")}
        </Button>
        <Button size="sm" tone={current < steps.length - 1 ? "primary" : "secondary"} onPress={(ev) => onStep(current < steps.length - 1 ? current + 1 : 0, ev)} name={`${name}:next`}>
          {current < steps.length - 1 ? tr("Next") : tr("Start over")}
        </Button>
      </div>
    </div>
  );
}

void ink;
