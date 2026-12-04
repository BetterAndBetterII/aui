/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Day-based calendars: MonthView (month grid → tap a day → that day's rows), AgendaView (the next N days as a list
// grouped by day) and groupByDay / dayKey for building your own day lists from the same events.
// Every month in range and every day's rows render on the server in one pass; which month / day is showing is browser
// view state (src/client-calendar.js, `data-aui-own` attributes + `#<name>=YYYY-MM-DD`), so re-renders never jump.
import { h, Fragment, type ActionEvent } from "./jsx";
import { cx, Icon, Empty, toneVar, type Tone } from "./components";
import { Item, Items } from "./layout";
import { lang, tz as pageTz } from "./i18n";

void Fragment;

const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);
const DAY = 86_400_000;

/** One thing on a calendar day (a bill, a deadline, an expiry). Extra fields of your own are fine (`sum` / `push` get them back). */
export interface DayEvent {
  /** "YYYY-MM-DD" (taken as that calendar day) or a moment (ms, Date, ISO string with a time), placed on its day in `tz` */
  date: string | number | Date;
  title: string;
  /** right side of the row: amount, "18:00", a Badge… */
  value?: any;
  /** second line of the row (default: the group's label) */
  sub?: any;
  /** warn / bad: corner badge on the day, tinted row; good / info only tint the row's icon */
  tone?: Tone;
  /** key into `groups` (account, card, project, kind) — sets the dot colour */
  group?: string;
  /** dot colour without groups: "s1"…"s8", a tone name, or any CSS colour */
  color?: string;
  /** lucide icon for the row (default: a dot in the group colour; warn / bad show their tone icon) */
  icon?: string;
  id?: string;
  /** this row opens <Push param id> (overrides the view's `push`) */
  push?: [string, string];
  href?: string;
}

export interface DayGroup {
  label: string;
  /** "s1"…"s8" (series colours), a tone name, or any CSS colour */
  color?: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const toneNames = new Set(["neutral", "good", "warn", "bad", "info", "accent"]);

/** The calendar day ("YYYY-MM-DD") of a date in `tz` (default: the page's `export const tz`). "YYYY-MM-DD" strings are kept as they are. */
export function dayKey(d: string | number | Date, tz: string | undefined = pageTz()): string | null {
  if (typeof d === "string" && ISO_DAY.test(d)) return d;
  const t = d instanceof Date ? d.getTime() : typeof d === "number" ? d : Date.parse(d);
  if (!Number.isFinite(t)) return null;
  // sv-SE formats as YYYY-MM-DD
  return new Date(t).toLocaleDateString("sv-SE", { timeZone: tz });
}

/** Events grouped by calendar day, days ascending, events in their original order. Same events as MonthView / AgendaView. */
export function groupByDay<E extends { date: string | number | Date }>(events: E[], opts: { tz?: string } = {}): { date: string; events: E[] }[] {
  const tz = opts.tz ?? pageTz();
  const by = new Map<string, E[]>();
  for (const e of events) {
    const k = dayKey(e.date, tz);
    if (!k) continue;
    const list = by.get(k);
    if (list) list.push(e);
    else by.set(k, [e]);
  }
  return [...by.keys()].sort().map((date) => ({ date, events: by.get(date)! }));
}

// ---------------------------------------------------------------- civil-date helpers (UTC arithmetic, no tz drift)

const parts = (k: string) => k.split("-").map(Number) as [number, number, number];
const utc = (k: string) => {
  const [y, m, d] = parts(k);
  return Date.UTC(y, m - 1, d);
};
const keyOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (k: string, n: number) => keyOf(utc(k) + n * DAY);
const monthOf = (k: string) => k.slice(0, 7);
function addMonths(m: string, n: number): string {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const i = y * 12 + (mo - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
const monthIndex = (m: string) => {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return y * 12 + mo - 1;
};
/** 42 day keys (6 weeks) covering `month`, starting on `weekStart` (0 = Sunday, 1 = Monday) */
function gridDays(month: string, weekStart: number): string[] {
  const first = utc(`${month}-01`);
  const lead = (new Date(first).getUTCDay() - weekStart + 7) % 7;
  return Array.from({ length: 42 }, (_, i) => keyOf(first + (i - lead) * DAY));
}

const ZH_WD = "日一二三四五六";
function monthTitle(m: string) {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return lang() === "zh" ? `${y}年${mo}月` : new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
/** "12月4日 周五" / "Fri 4 Dec" */
export function dayTitle(k: string) {
  const [, mo, d] = parts(k);
  const t = utc(k);
  return lang() === "zh" ? `${mo}月${d}日 周${ZH_WD[new Date(t).getUTCDay()]}` : new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
function relDay(k: string, today: string | null) {
  if (!today) return "";
  const n = Math.round((utc(k) - utc(today)) / DAY);
  if (n === 0) return L("Today", "今天");
  if (n === 1) return L("Tomorrow", "明天");
  if (n === -1) return L("Yesterday", "昨天");
  return "";
}
const countText = (n: number) => L(`${n} ${n === 1 ? "event" : "events"}`, `${n} 项`);

// ---------------------------------------------------------------- colours, tones, rows

function colorVar(c: string | undefined): string | undefined {
  if (!c) return undefined;
  if (/^s[1-8]$/.test(c)) return `var(--aui-${c})`;
  if (toneNames.has(c)) return toneVar[c as Tone];
  return c;
}
function colorOf(e: DayEvent, groups?: Record<string, DayGroup>) {
  return colorVar(e.group ? groups?.[e.group]?.color : undefined) ?? colorVar(e.color) ?? (e.tone && e.tone !== "neutral" ? toneVar[e.tone] : "var(--aui-s1)");
}
const flagTone = (es: DayEvent[]): "bad" | "warn" | undefined => (es.some((e) => e.tone === "bad") ? "bad" : es.some((e) => e.tone === "warn") ? "warn" : undefined);
const TONE_ICON: Partial<Record<Tone, string>> = { bad: "circle-x", warn: "triangle-alert" };

/** one event as a list row (Item): group-coloured dot (or the tone icon), title, sub = group label, value on the right */
function EventRow<E extends DayEvent>({ e, groups, push }: { e: E; groups?: Record<string, DayGroup>; push?: (e: E) => [string, string] | null | undefined }) {
  const col = colorOf(e, groups);
  const alert = e.tone === "bad" || e.tone === "warn" ? e.tone : undefined;
  const ic = e.icon ?? (alert ? TONE_ICON[alert] : undefined);
  const lead = (
    <span class="aui-cal-lead" data-tone={alert} style={`--c:${col}`}>
      {ic ? <Icon name={ic} size={18} /> : <span class="aui-cal-lead-dot" />}
    </span>
  );
  const p = e.push ?? push?.(e) ?? undefined;
  return <Item lead={lead} title={e.title} sub={e.sub ?? (e.group ? groups?.[e.group]?.label : undefined)} right={e.value} tone={alert} push={p} href={p ? undefined : e.href} />;
}

/** day header line: "今天 · 12月4日 周五" left, "2 项 · AUD 39.80" right */
function DayHead({ k, today, n, total }: { k: string; today: string | null; n: number; total?: any }) {
  const rel = relDay(k, today);
  return (
    <div class="aui-cal-dh">
      <h4 class="aui-cal-dh-t">
        {rel && <span class="text-accent-ink">{rel} · </span>}
        {dayTitle(k)}
      </h4>
      <span class="aui-cal-dh-s num">{hasTotal(total) ? [countText(n), " · ", total] : countText(n)}</span>
    </div>
  );
}
const hasTotal = (x: any) => x != null && x !== "" && x !== false;
/** "今天 · 12月5日 周六" */
function labelFor(k: string, today: string | null) {
  const rel = relDay(k, today);
  return `${rel ? rel + " · " : ""}${dayTitle(k)}`;
}

// ---------------------------------------------------------------- MonthView

export interface MonthViewProps<E extends DayEvent> {
  events: E[];
  /** month shown first, "YYYY-MM" (default: this month in `tz`); ‹ › and swipes change it in the browser */
  month?: string;
  /** group key → { label, color }: dot colours + the row's subtitle + a legend under the grid */
  groups?: Record<string, DayGroup>;
  /** highlight today (default true); a "YYYY-MM-DD" sets which day counts as today */
  today?: boolean | string;
  /** day selected at first (default: today if it is in `month`, else the month's first day with events) */
  selected?: string;
  /** first and last month the arrows reach, "YYYY-MM" (default: the months of the events + `month`; at most 24) */
  from?: string;
  to?: string;
  /** 1 = Monday (default), 0 = Sunday */
  weekStart?: 0 | 1;
  /** total for a set of events (one day, one month), e.g. same-currency amounts added up; null / "" hides it */
  sum?: (events: E[]) => any;
  /** tapping a row opens <Push param id> — return [param, id] (or null for no sub-page) */
  push?: (e: E) => [string, string] | null | undefined;
  /** also tell the server which day was tapped (an action named `name`, value "YYYY-MM-DD"); without it a tap is browser-only */
  onPick?: (date: string, ev: ActionEvent) => unknown;
  /** URL hash key / action name (default "day": `#day=2026-12-04` opens that day). Give each MonthView on a page its own. */
  name?: string;
  /** time zone for events given as moments and for "today" (default: the page's `export const tz`) */
  tz?: string;
  /** legend of the groups under the grid (default: on when `groups` is given) */
  legend?: boolean;
  class?: string;
}

/**
 * Month calendar for day-based events (bills, deadlines, expiries, rota). Phones: 6 × 7 grid that fits a 390 px
 * screen; a day shows only dots (one per colour) + a count, and a "!" badge for warn / bad. Tap a day → its rows
 * (Item style, `push` opens a sub-page) right under the grid. ‹ › or a sideways swipe change the month (browser
 * state, nothing is logged). When the view is ≥ 600 px wide (desktop) the days show their first titles + "+N";
 * ≥ 960 px the day's rows move to a column on the right.
 */
export function MonthView<E extends DayEvent>({ events, month, groups, today = true, selected, from, to, weekStart = 1, sum, push, onPick, name = "day", tz = pageTz(), legend, class: c }: MonthViewProps<E>) {
  const realToday = dayKey(Date.now(), tz)!;
  const todayK = today === false ? null : typeof today === "string" && ISO_DAY.test(today) ? today : realToday;
  const byDay = new Map(groupByDay(events, { tz }).map((g) => [g.date, g.events]));
  const evMonths = [...byDay.keys()].map(monthOf).sort();
  const ym = (x?: string) => (x && /^\d{4}-\d{2}$/.test(x) ? x : undefined);
  const initial = ym(month) ?? monthOf(todayK ?? realToday);
  // range: given, else every month with events + the first month shown (≤ 12 months back, ≤ 24 in all)
  let lo = ym(from) ?? [initial, evMonths[0] ?? initial].sort()[0]!;
  let hi = ym(to) ?? [initial, evMonths[evMonths.length - 1] ?? initial].sort()[1]!;
  if (monthIndex(lo) > monthIndex(initial)) lo = initial;
  if (monthIndex(hi) < monthIndex(initial)) hi = initial;
  if (monthIndex(initial) - monthIndex(lo) > 12) lo = addMonths(initial, -12);
  if (monthIndex(hi) - monthIndex(lo) > 23) hi = addMonths(lo, 23);
  const months: string[] = [];
  for (let m = lo; monthIndex(m) <= monthIndex(hi); m = addMonths(m, 1)) months.push(m);

  const firstWithEvents = (m: string) => [...byDay.keys()].filter((k) => monthOf(k) === m).sort()[0];
  const defaultSel = (m: string) => (todayK && monthOf(todayK) === m ? todayK : firstWithEvents(m));
  const sel = selected && ISO_DAY.test(selected) && monthOf(selected) === initial ? selected : defaultSel(initial);

  const loc = lang() === "zh" ? "zh-CN" : "en-GB";
  const wd = Array.from({ length: 7 }, (_, i) => {
    const t = Date.UTC(2024, 0, 7 + weekStart + i); // 2024-01-07 is a Sunday
    return lang() === "zh" ? ZH_WD[new Date(t).getUTCDay()] : new Date(t).toLocaleDateString(loc, { weekday: "short", timeZone: "UTC" });
  });

  const usedGroups = groups ? Object.keys(groups).filter((g) => events.some((e) => e.group === g)) : [];
  const showLegend = legend ?? usedGroups.length > 0;
  const shownDays = new Set<string>();
  const total = (es: E[]) => (sum && es.length ? sum(es) : null);

  const cell = (k: string, m: string) => {
    const es = byDay.get(k) ?? [];
    const out = monthOf(k) !== m;
    const isToday = k === todayK;
    if (es.length) shownDays.add(k);
    const flag = flagTone(es);
    const cols: string[] = [];
    for (const e of es) {
      const col = colorOf(e, groups);
      if (!cols.includes(col)) cols.push(col);
    }
    const label = `${labelFor(k, todayK)}${es.length ? L(`, ${countText(es.length)}`, `，${countText(es.length)}`) : ""}${flag ? L(", needs attention", "，需处理") : ""}`;
    const chips = es.length > 3 ? es.slice(0, 2) : es;
    return (
      <button type="button" class="aui-mv-c" data-mv-date={k} data-out={out ? "" : undefined} data-today={isToday ? "" : undefined} data-n={es.length || undefined} aria-pressed={!out && k === sel ? "true" : "false"} data-aui-own="aria-pressed" aria-label={label} onClick={onPick ? (ev: ActionEvent) => onPick(k, ev) : undefined} action={onPick ? name : undefined} value={onPick ? k : undefined}>
        <span class="aui-mv-n num">{Number(k.slice(8))}</span>
        {flag && (
          <span class="aui-mv-flag" data-tone={flag} aria-hidden="true">
            !
          </span>
        )}
        {es.length > 0 && (
          <span class="aui-mv-marks" aria-hidden="true">
            {cols.slice(0, 3).map((col) => (
              <i style={`--c:${col}`} />
            ))}
            {es.length > 1 && <span class="aui-mv-cnt num">{es.length}</span>}
          </span>
        )}
        {es.length > 0 && (
          <span class="aui-mv-chips" aria-hidden="true">
            {chips.map((e) => (
              <span class="aui-mv-chip" style={`--c:${colorOf(e, groups)}`} data-tone={e.tone === "bad" || e.tone === "warn" ? e.tone : undefined} title={e.title}>
                {e.title}
              </span>
            ))}
            {es.length > 3 && <span class="aui-mv-more num">{L(`+${es.length - 2} more`, `+${es.length - 2} 项`)}</span>}
          </span>
        )}
      </button>
    );
  };

  const monthPanes = months.map((m) => (
    <div class="aui-mv-month" data-mv-month={m} data-first={defaultSel(m) ?? ""} data-on={m === initial ? "" : undefined} data-aui-own="data-on data-anim" role="group" aria-label={monthTitle(m)}>
      {gridDays(m, weekStart).map((k) => cell(k, m))}
    </div>
  ));
  const byMonth = new Map<string, E[]>();
  for (const [k, es] of byDay) byMonth.set(monthOf(k), [...(byMonth.get(monthOf(k)) ?? []), ...es]);
  const titles = months.map((m) => {
    const es = byMonth.get(m) ?? [];
    return (
      <div class="aui-mv-title" data-mv-title={m} data-on={m === initial ? "" : undefined} data-aui-own="data-on">
        <h3 class="aui-mv-title-t">{monthTitle(m)}</h3>
        <div class="aui-mv-title-s num">{!es.length ? L("Nothing this month", "这个月没有事件") : hasTotal(total(es)) ? [countText(es.length), " · ", total(es)] : countText(es.length)}</div>
      </div>
    );
  });
  const dayKeys = [...shownDays].sort();

  return (
    <div data-aui="monthview" class={cx("aui-mv", c)} data-aui-mv={name} data-initial={initial} data-sel={sel ?? ""} data-today={todayK ?? ""} data-today-month={todayK ? monthOf(todayK) : ""}>
      <div class="aui-mv-wrap">
        <div class="aui-mv-cal">
          <div class="aui-mv-head">
            <div class="aui-mv-titles">{titles}</div>
            {todayK && months.includes(monthOf(todayK)) && (
              <button type="button" class="aui-mv-todaybtn" data-mv-today="" hidden={sel === todayK ? true : undefined} data-aui-own="hidden">
                {L("Today", "今天")}
              </button>
            )}
            <button type="button" class="aui-mv-step" data-mv-step="-1" aria-label={L("Previous month", "上个月")} disabled={initial === months[0] ? true : undefined} data-aui-own="disabled">
              <Icon name="chevron-left" size={20} />
            </button>
            <button type="button" class="aui-mv-step" data-mv-step="1" aria-label={L("Next month", "下个月")} disabled={initial === months[months.length - 1] ? true : undefined} data-aui-own="disabled">
              <Icon name="chevron-right" size={20} />
            </button>
          </div>
          <div class="aui-mv-dow" aria-hidden="true">
            {wd.map((w) => (
              <span>{w}</span>
            ))}
          </div>
          <div class="aui-mv-months">{monthPanes}</div>
          {showLegend && (
            <div class="aui-mv-legend">
              {usedGroups.map((g) => (
                <span>
                  <i style={`--c:${colorVar(groups![g]!.color) ?? "var(--aui-s1)"}`} />
                  {groups![g]!.label}
                </span>
              ))}
              {events.some((e) => e.tone === "bad" || e.tone === "warn") && (
                <span>
                  <b class="aui-mv-flag" data-tone="warn" aria-hidden="true">
                    !
                  </b>
                  {L("needs attention", "需处理")}
                </span>
              )}
            </div>
          )}
        </div>
        <div class="aui-mv-detail" aria-live="polite">
          {dayKeys.map((k) => {
            const es = byDay.get(k)!;
            return (
              <section class="aui-mv-day" data-mv-day={k} data-on={k === sel ? "" : undefined} data-aui-own="data-on">
                <DayHead k={k} today={todayK} n={es.length} total={total(es)} />
                <Items>
                  {es.map((e) => (
                    <EventRow e={e} groups={groups} push={push} />
                  ))}
                </Items>
              </section>
            );
          })}
          <section class="aui-mv-day" data-mv-day="" data-on={sel && !byDay.has(sel) ? "" : undefined} data-aui-own="data-on">
            <div class="aui-cal-dh">
              <span class="aui-cal-dh-t aui-mv-label" data-label={sel && !byDay.has(sel) ? labelFor(sel, todayK) : ""} data-aui-own="data-label" />
            </div>
            <p class="aui-mv-none">{L("Nothing on this day", "这天没有事件")}</p>
          </section>
          <section class="aui-mv-day" data-mv-day="-" data-on={sel ? undefined : ""} data-aui-own="data-on">
            <p class="aui-mv-none">{L("Tap a day to see what is on it", "点日期看当天明细")}</p>
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- AgendaView

/**
 * The list version of MonthView: the next `days` days (from `from`, default today) as day headers ("明天 · 12月5日
 * 周六 · 2 项 · AUD 39.80") with that day's rows (Item style) under each. Days without events are left out.
 * Put it next to a MonthView in a `<Seg>` ("月历 / 列表") — both take the same events.
 */
export function AgendaView<E extends DayEvent>({ events, groups, from, days = 14, sum, push, tz = pageTz(), today = true, empty, limit, class: c }: { events: E[]; groups?: Record<string, DayGroup>; /** first day, "YYYY-MM-DD" (default today in `tz`) */ from?: string; /** how many days from `from` (default 14) */ days?: number; sum?: (events: E[]) => any; push?: (e: E) => [string, string] | null | undefined; tz?: string; /** "今天 / 明天" labels (default true); a "YYYY-MM-DD" sets which day counts as today */ today?: boolean | string; /** shown when nothing falls in the window */ empty?: any; /** at most this many days (the rest is left to a MoreLink) */ limit?: number; class?: string }) {
  const realToday = dayKey(Date.now(), tz)!;
  const todayK = today === false ? null : typeof today === "string" && ISO_DAY.test(today) ? today : realToday;
  const start = from && ISO_DAY.test(from) ? from : (todayK ?? realToday);
  const end = addDays(start, Math.max(1, days));
  let groupsByDay = groupByDay(events, { tz }).filter((g) => g.date >= start && g.date < end);
  if (limit != null) groupsByDay = groupsByDay.slice(0, limit);
  if (!groupsByDay.length) return <Empty icon="calendar-check">{empty ?? L(`Nothing in the next ${days} days`, `未来 ${days} 天没有事件`)}</Empty>;
  return (
    <div data-aui="agenda" class={cx("aui-agenda flex flex-col gap-4", c)}>
      {groupsByDay.map((g) => (
        <section class="aui-agenda-day" data-day={g.date}>
          <DayHead k={g.date} today={todayK} n={g.events.length} total={sum ? sum(g.events) : null} />
          <div class="aui-agenda-card">
            <Items>
              {g.events.map((e) => (
                <EventRow e={e} groups={groups} push={push} />
              ))}
            </Items>
          </div>
        </section>
      ))}
    </div>
  );
}
