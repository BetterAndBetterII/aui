import { test, expect, describe, afterEach } from "bun:test";
import { normalize, innerHtml, diff } from "../src/render";
import { setLang, setTz } from "../src/i18n";
import { MonthView, AgendaView, groupByDay, dayKey, dayTitle, type DayEvent } from "../src/calendar";
import clientCalendar from "../src/client-calendar.js" with { type: "text" };

// the browser module's helpers (client-calendar.js exposes them on window.__auiCalMath when loaded without a page)
const win: any = {};
new Function("window", clientCalendar)(win);
const M = win.__auiCalMath;

const html = (n: any) => innerHtml(normalize(n).root);
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;
afterEach(() => {
  setLang("en");
  setTz(undefined);
});

const bills: (DayEvent & { amount: number })[] = [
  { id: "r1", date: "2026-12-04", title: "WePC", value: "AUD 19.90", tone: "warn", group: "manual", amount: 19.9 },
  { id: "r2", date: "2026-12-04", title: "Hetzner", value: "€42.50", group: "card", amount: 42.5 },
  { id: "r3", date: "2026-12-04", title: "AWS", value: "$63.20", group: "card", amount: 63.2 },
  { id: "r4", date: "2026-12-04", title: "Vultr", value: "$24.00", tone: "bad", group: "card", amount: 24 },
  { id: "r5", date: "2026-12-18", title: "Notion", value: "$10", group: "card", amount: 10 },
  { id: "r9", date: "2027-01-01", title: "OVH", value: "€409.95", group: "card", amount: 409.95 },
];
const groups = { card: { label: "银行卡", color: "s1" }, manual: { label: "手动付", color: "s3" } };
const view = (extra: any = {}) => <MonthView month="2026-12" today="2026-12-04" events={bills} groups={groups} {...extra} />;

describe("day helpers", () => {
  test("dayKey keeps calendar days and places moments in the time zone", () => {
    expect(dayKey("2026-12-04")).toBe("2026-12-04");
    const t = Date.parse("2026-12-04T20:00:00Z");
    expect(dayKey(t, "UTC")).toBe("2026-12-04");
    expect(dayKey(t, "Asia/Shanghai")).toBe("2026-12-05");
    expect(dayKey(new Date(t), "America/Los_Angeles")).toBe("2026-12-04");
    expect(dayKey("2026-12-04T20:00:00Z", "Asia/Shanghai")).toBe("2026-12-05");
    expect(dayKey("not a date")).toBeNull();
    setTz("Asia/Shanghai"); // the page's `export const tz` is the default
    expect(dayKey(t)).toBe("2026-12-05");
  });

  test("groupByDay: days ascending, events in input order, bad dates skipped", () => {
    const g = groupByDay([{ date: "2026-12-18", t: "b" }, { date: "2026-12-04", t: "a1" }, { date: "nope", t: "x" }, { date: "2026-12-04", t: "a2" }]);
    expect(g.map((d) => d.date)).toEqual(["2026-12-04", "2026-12-18"]);
    expect(g[0]!.events.map((e) => e.t)).toEqual(["a1", "a2"]);
    const t = Date.parse("2026-12-04T20:00:00Z");
    expect(groupByDay([{ date: t }], { tz: "Asia/Shanghai" })[0]!.date).toBe("2026-12-05");
  });

  test("dayTitle in both languages", () => {
    expect(dayTitle("2026-12-04")).toBe("Fri 4 Dec");
    setLang("zh");
    expect(dayTitle("2026-12-04")).toBe("12月4日 周五");
  });

  test("browser helpers: month / day steps and hash values", () => {
    expect(M.addMonths("2026-12", 1)).toBe("2027-01");
    expect(M.addMonths("2027-01", -1)).toBe("2026-12");
    expect(M.addMonths("2026-03", -15)).toBe("2024-12");
    expect(M.addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(M.addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(M.parseVal("2026-12-04")).toEqual({ m: "2026-12", s: "2026-12-04" });
    expect(M.parseVal("2026-12")).toEqual({ m: "2026-12", s: null });
    expect(M.parseVal("edge-2")).toBeNull();
  });
});

describe("MonthView", () => {
  test("6 × 7 days per month, padded with greyed days of the next / previous month; weekStart", () => {
    const h = html(view());
    // months in range: Dec 2026 (shown) + Jan 2027 (has an event)
    expect(h).toMatch(/data-mv-month="2026-12" data-first="2026-12-04" data-on="" data-aui-own="data-on data-anim"/);
    expect(h).toMatch(/data-mv-month="2027-01" data-first="2027-01-01" data-aui-own/);
    expect(count(h, /class="aui-mv-c"/g)).toBe(84);
    // Dec 1 2026 is a Tuesday: Monday start → Nov 30 first (greyed); Sunday start → Nov 29
    const dec = h.slice(h.indexOf('data-mv-month="2026-12"'), h.indexOf('data-mv-month="2027-01"'));
    expect(dec.indexOf('data-mv-date="2026-11-30" data-out=""')).toBeGreaterThan(0);
    expect(dec).not.toContain('data-mv-date="2026-11-29"');
    expect(dec).toContain('data-mv-date="2027-01-10" data-out=""'); // 6 full weeks
    const sun = html(view({ weekStart: 0 }));
    expect(sun.slice(sun.indexOf('data-mv-month="2026-12"'))).toContain('data-mv-date="2026-11-29" data-out=""');
    expect(h).toContain('<div class="aui-mv-dow" aria-hidden="true"><span>Mon</span>');
    setLang("zh");
    expect(html(view())).toContain('<div class="aui-mv-dow" aria-hidden="true"><span>一</span><span>二</span>');
  });

  test("a day: number, one dot per colour (≤ 3), a count from 2, and a ! badge for warn / bad (bad wins)", () => {
    setLang("zh");
    const h = html(view());
    const c = h.slice(h.indexOf('data-mv-date="2026-12-04"'), h.indexOf('data-mv-date="2026-12-05"'));
    expect(c).toContain('data-today="" data-n="4" aria-pressed="true" data-aui-own="aria-pressed"');
    expect(c).toContain('aria-label="今天 · 12月4日 周五，4 项，需处理"');
    expect(c).toContain('<span class="aui-mv-flag" data-tone="bad" aria-hidden="true">!</span>');
    expect(count(c, /<i style=/g)).toBe(2); // card (s1) + manual (s3)
    expect(c).toContain('<i style="--c:var(--aui-s3)"></i><i style="--c:var(--aui-s1)"></i>');
    expect(c).toContain('<span class="aui-mv-cnt num">4</span>');
    // desktop chips: 4 events → first 2 titles + "+2"
    expect(count(c, /class="aui-mv-chip"/g)).toBe(2);
    expect(c).toContain('<span class="aui-mv-more num">+2 项</span>');
    // one event: a dot, no count, no badge
    const one = h.slice(h.indexOf('data-mv-date="2026-12-18"'), h.indexOf('data-mv-date="2026-12-19"'));
    expect(one).toContain("<i style=");
    expect(one).not.toContain("aui-mv-cnt");
    expect(one).not.toContain("aui-mv-flag");
    // a quiet day has no marks at all
    const quiet = h.slice(h.indexOf('data-mv-date="2026-12-09"'), h.indexOf('data-mv-date="2026-12-10"'));
    expect(quiet).not.toContain("aui-mv-marks");
  });

  test("the day's rows: Item style, group label as subtitle, value on the right, push from the view or the event", () => {
    const h = html(view({ push: (e: any) => ["bill", e.id], events: [...bills, { id: "x", date: "2026-12-18", title: "Own", push: ["other", "o1"] }] }));
    const day = h.slice(h.indexOf('data-mv-day="2026-12-04"'), h.indexOf('data-mv-day="2026-12-18"'));
    expect(day).toContain('data-on="" data-aui-own="data-on"'); // today is picked first
    expect(count(day, /data-aui="item"/g)).toBe(4);
    expect(day).toContain('href="#bill=r2" data-aui-push="bill=r2"');
    expect(day).toContain('<span class="block truncate text-meta text-fg2">银行卡</span>');
    expect(day).toContain("€42.50");
    // warn / bad rows: tone icon (not colour alone) + tinted title
    expect(day).toMatch(/class="aui-cal-lead" data-tone="bad"[^>]*><svg/);
    expect(day).toContain("text-bad-ink");
    expect(h).toContain('data-aui-push="other=o1"');
    // day header
    expect(day).toContain('<h4 class="aui-cal-dh-t"><span class="text-accent-ink">Today · </span>Fri 4 Dec</h4>');
    // empty-day and nothing-picked placeholders exist (browser shows them)
    expect(h).toContain('data-mv-day="" data-aui-own="data-on"');
    expect(h).toContain('data-mv-day="-" data-aui-own="data-on"');
  });

  test("sum: month total in the title, day total in the day header; null / empty hides it", () => {
    const sum = (es: { amount: number }[]) => "$" + es.reduce((s, e) => s + e.amount, 0).toFixed(2);
    const h = html(view({ sum }));
    expect(h).toContain('<div class="aui-mv-title-s num">5 events · $159.60</div>');
    expect(h).toContain('<span class="aui-cal-dh-s num">4 events · $149.60</span>');
    expect(h).toContain('<div class="aui-mv-title-s num">1 event · $409.95</div>'); // January
    const none = html(view({ sum: () => null }));
    expect(none).toContain('<span class="aui-cal-dh-s num">4 events</span>');
  });

  test("default pick: today when it is in the month, else the month's first day with events; `selected` wins", () => {
    expect(html(view({ today: "2026-11-20" }))).toMatch(/data-mv-date="2026-12-04" data-n="4" aria-pressed="true"/);
    expect(html(view({ today: "2026-11-20" }))).toContain('data-sel="2026-12-04"');
    expect(html(view({ selected: "2026-12-18" }))).toContain('data-sel="2026-12-18"');
    const off = html(view({ today: false }));
    expect(off).not.toMatch(/class="aui-mv-c"[^>]*data-today=""/);
    expect(off).toContain('data-today="" data-today-month=""');
    expect(off).toContain('data-sel="2026-12-04"');
    // nothing that month: nothing picked, the "tap a day" placeholder shows
    const empty = html(<MonthView month="2026-10" today="2026-12-04" events={[]} />);
    expect(empty).toContain('data-sel=""');
    expect(empty).toMatch(/data-mv-day="-" data-on=""/);
    expect(empty).toContain("Nothing this month");
  });

  test("range: from the first to the last month with events (incl. `month`), at most 24; arrows disabled at the ends", () => {
    const h = html(view());
    expect(h).toMatch(/data-mv-step="-1" aria-label="Previous month" disabled=""/);
    expect(h).not.toMatch(/data-mv-step="1" aria-label="Next month" disabled=""/);
    const wide = html(<MonthView month="2026-12" today="2026-12-04" events={[{ date: "2020-01-01", title: "old" }, { date: "2031-01-01", title: "far" }]} />);
    const months = [...wide.matchAll(/data-mv-month="(\d{4}-\d{2})"/g)].map((m) => m[1]);
    expect(months.length).toBe(24);
    expect(months[0]).toBe("2025-12"); // ≤ 12 back from `month`
    expect(months).toContain("2026-12");
    const fixed = html(<MonthView month="2026-12" today="2026-12-04" from="2026-11" to="2027-03" events={[]} />);
    expect([...fixed.matchAll(/data-mv-month="/g)].length).toBe(5);
  });

  test("tz: moments land on their day in the given zone", () => {
    const t = Date.parse("2026-12-04T20:00:00Z");
    const sh = html(<MonthView month="2026-12" today="2026-12-01" tz="Asia/Shanghai" events={[{ date: t, title: "late" }]} />);
    expect(sh).toMatch(/data-mv-date="2026-12-05" data-n="1"/);
    const utc = html(<MonthView month="2026-12" today="2026-12-01" tz="UTC" events={[{ date: t, title: "late" }]} />);
    expect(utc).toMatch(/data-mv-date="2026-12-04" data-n="1"/);
  });

  test("onPick: each day is a logged action named after the view, value = the day; without it a tap is browser-only", async () => {
    let got = "";
    const out = normalize(view({ name: "due", onPick: (d: string) => (got = d) }));
    expect(out.handlers.size).toBe(84);
    const [id, info] = [...out.handlers.entries()].find(([, i]) => i.label.includes("18 Dec"))!;
    expect(info.kind).toBe("click");
    expect(info.name).toBe("due");
    expect(innerHtml(out.root)).toContain(`data-aui-click="${id}"`);
    await info.fn({ value: "2026-12-18", seq: 1 });
    expect(got).toBe("2026-12-18");
    expect(innerHtml(out.root)).toContain('data-aui-mv="due"');
    expect(normalize(view()).handlers.size).toBe(0);
  });

  test("groups legend + the badge's meaning; colours: s1…s8, tone names, CSS colours", () => {
    setLang("zh");
    const h = html(view());
    expect(h).toContain('<div class="aui-mv-legend"><span><i style="--c:var(--aui-s1)"></i>银行卡</span><span><i style="--c:var(--aui-s3)"></i>手动付</span>');
    expect(h).toContain("需处理</span>");
    const c = html(<MonthView month="2026-12" today="2026-12-04" events={[{ date: "2026-12-02", title: "a", color: "good" }, { date: "2026-12-02", title: "b", color: "#ff0000" }, { date: "2026-12-02", title: "c", tone: "warn" }]} />);
    expect(c).toContain('<i style="--c:var(--aui-good)"></i><i style="--c:#ff0000"></i><i style="--c:var(--aui-warn)"></i>');
    expect(c).not.toContain("aui-mv-legend"); // no groups → no legend
  });

  test("a changed amount patches only that day's rows, not the month grids", () => {
    const a = normalize(view()).root;
    const b = normalize(<MonthView month="2026-12" today="2026-12-04" events={bills.map((e) => (e.id === "r2" ? { ...e, value: "€45.00" } : e))} groups={groups} />).root;
    const ops = diff(a, b)!;
    expect(ops.length).toBeGreaterThan(0);
    for (const op of ops) expect(op.h).not.toContain("data-mv-month");
    expect(ops.some((op) => op.h.includes("€45.00"))).toBe(true);
  });
});

describe("AgendaView", () => {
  test("next N days grouped by day, today / tomorrow labels, sums; days outside the window left out", () => {
    setLang("zh");
    const h = html(<AgendaView events={bills} groups={groups} from="2026-12-04" today="2026-12-04" days={14} sum={(es) => `${es.length} 笔`} push={(e) => ["bill", e.id!]} />);
    expect(count(h, /class="aui-agenda-day"/g)).toBe(1); // 12-18 is 14 days later: outside [from, from + 14)
    expect(h).toContain('<span class="text-accent-ink">今天 · </span>12月4日 周五');
    expect(h).toContain("4 项 · 4 笔");
    expect(count(h, /data-aui="item"/g)).toBe(4);
    const longer = html(<AgendaView events={bills} from="2026-12-17" today="2026-12-17" days={30} />);
    expect(longer).toContain('data-day="2026-12-18"');
    expect(longer).toContain("明天 · </span>12月18日 周五");
    expect(longer).toContain('data-day="2027-01-01"');
    expect(html(<AgendaView events={bills} from="2026-12-17" today="2026-12-17" days={30} limit={1} />)).not.toContain('data-day="2027-01-01"');
  });

  test("nothing in the window: an Empty with the window size", () => {
    setLang("zh");
    expect(html(<AgendaView events={bills} from="2028-01-01" days={7} />)).toContain("未来 7 天没有事件");
    expect(html(<AgendaView events={[]} empty="没有账单" />)).toContain("没有账单");
  });
});
