import { test, expect, describe, afterEach, beforeEach } from "bun:test";
import { normalize, innerHtml, diff } from "../src/render";
import { setLang, setTz } from "../src/i18n";
import { dayKey } from "../src/calendar";
import { Switch, Combobox, TagInput, DatePicker, DateRangePicker, TimePicker, SearchBar, formatDay, formatRange } from "../src/inputs";
import { Form } from "../src/components";
import { Items, Item } from "../src/layout";
import clientInputs from "../src/client-inputs.js" with { type: "text" };

// the browser module's helpers (client-inputs.js exposes them on window.__auiInputsMath when loaded without a page)
const win: any = {};
new Function("window", clientInputs)(win);
const M = win.__auiInputsMath;

const html = (n: any) => innerHtml(normalize(n).root);
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;
const handlers = (n: any) => [...normalize(n).handlers.values()];
// other suites may leave the language / time zone set: start every test from English, server zone
const reset = () => {
  setLang("en");
  setTz(undefined);
};
beforeEach(reset);
afterEach(reset);

describe("Switch", () => {
  test("a checkbox with role=switch; settings row with label + hint; Form value 'on'", () => {
    const h = html(<Switch name="notify" label="Alerts" hint="push to phone" checked />);
    expect(h).toContain('data-aui="switch"');
    expect(h).toContain('<input type="checkbox" role="switch" class="sr-only" name="notify" value="on" checked=""');
    expect(h).toContain("push to phone");
    expect(h).toContain('<span class="aui-sw" aria-hidden="true"><span class="aui-sw-knob"></span></span>');
    expect(html(<Switch name="x" />)).toContain('aria-label="x"'); // no label: named for screen readers
    expect(html(<Switch name="x" tone="good" />)).toContain("--aui-sw-on:var(--aui-good)");
    expect(html(<Switch name="x" disabled />)).toContain('disabled=""');
    expect(html(<Form onSubmit={() => {}}><Switch name="x" /></Form>)).toContain('name="x" value="on"');
  });
  test("onChange gets a boolean and is logged under the name", () => {
    let got: any;
    const [hd] = handlers(<Switch name="notify" label="Alerts" onChange={(on) => (got = on)} />);
    expect(hd!.kind).toBe("change");
    expect(hd!.name).toBe("notify");
    hd!.fn({ value: true, seq: 1 });
    expect(got).toBe(true);
    hd!.fn({ value: false, seq: 2 });
    expect(got).toBe(false);
  });
});

describe("Combobox / TagInput", () => {
  const people = [{ value: "u1", label: "Ann Lee", hint: "platform", group: "Eng" }, { value: "u2", label: "Bo Chen" }, "carol", { value: "u4", label: "Dee", disabled: true }];
  test("value in hidden inputs, label shown, options as inert JSON", () => {
    const h = html(<Combobox name="owner" label="Owner" options={people} value="u1" />);
    expect(h).toContain('data-aui="combobox"');
    expect(h).toContain('data-aui-pk="combo" data-name="owner" data-value="[&quot;u1&quot;]"');
    expect(h).toContain('<input type="hidden" name="owner" value="u1">');
    expect(h).toContain('<span class="aui-pk-text">Ann Lee</span>');
    expect(h).toContain('<span id="aui-l-owner" class="text-meta font-med text-fg2">Owner</span>');
    expect(h).toContain('aria-labelledby="aui-l-owner"');
    const json = /<script type="application\/json" class="aui-pk-data">(.*?)<\/script>/.exec(h)![1]!;
    // [value, label (0 = same as value), hint, group, disabled]
    expect(JSON.parse(json)).toEqual([["u1", "Ann Lee", "platform", "Eng"], ["u2", "Bo Chen"], ["carol", 0], ["u4", "Dee", 0, 0, 1]]);
    // nothing picked: the placeholder; unknown values show as themselves
    expect(html(<Combobox name="o" options={people} />)).toContain('<span class="aui-pk-ph">Pick…</span>');
    expect(html(<Combobox name="o" options={people} value="zed" />)).toContain('<span class="aui-pk-text">zed</span>');
    setLang("zh");
    expect(html(<Combobox name="o" options={people} />)).toContain("请选择");
  });
  test("a </script> inside an option cannot break out of the JSON", () => {
    const h = html(<Combobox name="o" options={["</script><b>x"]} />);
    expect(h).not.toContain("</script><b>");
    expect(h).toContain("\\u003c/script>");
  });
  test("multiple: chips with ×, always an array in a Form (data-aui-multi), max, creatable", () => {
    const h = html(<Combobox name="rv" options={people} value={["u1", "u2"]} multiple max={3} />);
    expect(h).toContain("data-multi=\"\"");
    expect(h).toContain('data-aui-multi=""');
    expect(count(h, /class="aui-pk-chip"/g)).toBe(2);
    expect(h).toContain('data-pk-x="u2" aria-label="Remove Bo Chen"');
    expect(count(h, /<input type="hidden" name="rv"/g)).toBe(2);
    expect(h).toContain('data-max="3"');
    const t = html(<TagInput name="tags" value={["urgent"]} suggestions={["urgent", "docs"]} />);
    expect(t).toContain('data-create=""');
    expect(t).toContain('data-multi=""');
    expect(t).toContain("Add tags");
  });
  test("onPick: a string (single) or string[] (multiple), logged under the name", () => {
    let got: any;
    const [one] = handlers(<Combobox name="owner" options={people} onPick={(v) => (got = v)} />);
    expect(one!.name).toBe("owner");
    one!.fn({ value: "u2", seq: 1 });
    expect(got).toBe("u2");
    const [many] = handlers(<Combobox name="rv" multiple options={people} onPick={(v) => (got = v)} />);
    many!.fn({ value: ["u1", "u2"], seq: 2 });
    expect(got).toEqual(["u1", "u2"]);
    many!.fn({ value: "u1", seq: 3 });
    expect(got).toEqual(["u1"]);
    many!.fn({ value: undefined, seq: 4 });
    expect(got).toEqual([]);
  });
  test("clearable / required / disabled / error", () => {
    expect(html(<Combobox name="o" options={people} value="u1" clearable />)).toContain('data-pk-clear="" aria-label="Clear"');
    expect(html(<Combobox name="o" options={people} clearable />)).toMatch(/data-pk-clear="" aria-label="Clear" hidden=""/);
    expect(html(<Combobox name="o" options={people} required />)).toContain('data-required=""');
    const d = html(<Combobox name="o" options={people} value="u1" disabled />);
    expect(d).toContain('data-disabled=""');
    expect(d).toContain('tabindex="-1"');
    expect(d).toContain('<input type="hidden" name="o" value="u1" disabled="">');
    const e = html(<Combobox name="o" options={people} error="Pick someone" />);
    expect(e).toContain('data-invalid=""');
    expect(e).toContain("Pick someone");
  });
});

describe("dates", () => {
  test("formatDay / formatRange in both languages; the year only when it is not this year", () => {
    expect(formatDay("2026-12-05", { today: "2026-12-01" })).toBe("Sat 5 Dec");
    expect(formatDay("2027-01-03", { today: "2026-12-01" })).toBe("Sun 3 Jan 2027");
    expect(formatRange("2026-12-01", "2026-12-07", "2026-12-01")).toBe("1 Dec – 7 Dec");
    expect(formatRange("2026-12-01", "2026-12-01", "2026-12-01")).toBe("Tue 1 Dec");
    setLang("zh");
    expect(formatDay("2026-12-05", { today: "2026-12-01" })).toBe("12月5日 周六");
    expect(formatDay("2027-01-03", { today: "2026-12-01" })).toBe("2027年1月3日 周日");
    expect(formatRange("2026-11-29", "2026-12-05", "2026-12-01")).toBe("11月29日 – 12月5日");
  });

  test("the browser formats exactly like the server", () => {
    for (const [d, t] of [["2026-12-05", "2026-12-01"], ["2027-01-03", "2026-12-01"], ["2024-02-29", "2026-12-01"]] as const) {
      expect(M.fmtDay(d, t, false)).toBe(formatDay(d, { today: t }));
      setLang("zh");
      expect(M.fmtDay(d, t, true)).toBe(formatDay(d, { today: t }));
      setLang("en");
    }
    setLang("zh");
    expect(M.fmtRange("2026-11-29", "2026-12-05", "2026-12-01", true)).toBe(formatRange("2026-11-29", "2026-12-05", "2026-12-01"));
  });

  test("DatePicker: value, today in the page time zone, presets, min / max; bad values ignored", () => {
    setTz("Asia/Shanghai");
    const h = html(<DatePicker name="due" label="Due" value="2026-12-05" min="2026-12-01" />);
    expect(h).toContain('data-aui="datepicker"');
    expect(h).toContain('<input type="hidden" name="due" value="2026-12-05">');
    expect(h).toContain('data-tz="Asia/Shanghai"');
    expect(h).toContain(`data-today="${dayKey(Date.now(), "Asia/Shanghai")}"`);
    expect(h).toContain('data-ws="1"');
    expect(h).toContain('data-min="2026-12-01"');
    expect(h).toContain('data-presets="[&quot;today&quot;,&quot;tomorrow&quot;,&quot;nextMonday&quot;]"');
    // the weekday is its own part: it gives way first in a narrow field
    expect(h).toContain('<span class="aui-pk-text aui-pk-dt aui-pk-dt-rev"><span class="aui-pk-dm">5 Dec</span><span class="aui-pk-wd">Sat</span></span>');
    setLang("zh");
    expect(html(<DatePicker name="due" value="2026-12-05" />)).toContain('<span class="aui-pk-text aui-pk-dt"><span class="aui-pk-dm">12月5日</span><span class="aui-pk-wd">周六</span></span>');
    setLang("en");
    expect(html(<DatePicker name="d" value="5 Dec" />)).toContain("Pick a date");
    expect(html(<DatePicker name="d" presets={false} />)).not.toContain("data-presets");
    expect(html(<DatePicker name="d" presets={["today", { label: "Launch", value: "2027-01-10" }]} />)).toContain("Launch");
    expect(html(<DatePicker name="d" weekStart={0} tz="UTC" />)).toContain('data-tz="UTC" data-today');
  });

  test("DateRangePicker: two hidden inputs in order, array in a Form, onPick([from, to])", () => {
    const h = html(<DateRangePicker name="span" value={["2026-12-07", "2026-12-01"]} />);
    expect(h).toContain('data-aui-multi=""');
    expect(h).toMatch(/name="span" value="2026-12-01">.*name="span" value="2026-12-07">/);
    let got: any;
    const [hd] = handlers(<DateRangePicker name="span" onPick={(r) => (got = r)} />);
    hd!.fn({ value: ["2026-12-01", "2026-12-07"], seq: 1 });
    expect(got).toEqual(["2026-12-01", "2026-12-07"]);
    hd!.fn({ value: [], seq: 2 });
    expect(got).toEqual([]);
    expect(html(<DateRangePicker name="s" />)).toContain("last7");
  });

  test("TimePicker: HH:MM, step / min / max for the list", () => {
    const h = html(<TimePicker name="at" value="9:30" step={15} min="07:00" max="22:00" />);
    expect(h).toContain('<input type="hidden" name="at" value="09:30">');
    expect(h).toContain('data-step="15" data-min="07:00" data-max="22:00"');
    expect(h).toContain('data-aui="timepicker"');
    expect(html(<TimePicker name="at" value="nine" />)).toContain("Pick a time");
  });

  test("browser date math: month grid, quick picks in the page's today", () => {
    const g = M.monthGrid("2026-12", 1);
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-11-30"); // Monday before Dec 1 (a Tuesday)
    expect(M.monthGrid("2026-12", 0)[0]).toBe("2026-11-29");
    expect(M.addMonths("2026-12", 1)).toBe("2027-01");
    expect(M.addDays("2027-03-01", -1)).toBe("2027-02-28");
    const today = "2026-12-05"; // a Saturday
    const p = (x: any, range = false, zh = true) => M.preset(x, today, 1, range, zh);
    expect(p("today")).toEqual({ label: "今天", value: today });
    expect(p("tomorrow").value).toBe("2026-12-06");
    expect(p("nextMonday").value).toBe("2026-12-07");
    expect(M.preset("nextMonday", "2026-12-07", 1, false, true).value).toBe("2026-12-14"); // Monday → the next one
    expect(p("+3", false, false)).toEqual({ label: "In 3 days", value: "2026-12-08" });
    expect(p("thisWeek", true).value).toEqual(["2026-11-30", "2026-12-06"]);
    expect(p("last7", true)).toEqual({ label: "近 7 天", value: ["2026-11-29", today] });
    expect(p("thisMonth", true).value).toEqual(["2026-12-01", "2026-12-31"]);
    expect(p("last30", true).value).toEqual(["2026-11-06", today]);
    expect(p("today", true).value).toEqual([today, today]);
    expect(p("thisWeek")).toBeNull(); // not a single-day pick
    expect(p({ label: "Launch", value: "2027-01-10" }).value).toBe("2027-01-10");
    expect(M.todayIn("Asia/Shanghai")).toBe(dayKey(Date.now(), "Asia/Shanghai"));
  });

  test("browser list helpers: filtering thousands, time list", () => {
    const opts = Array.from({ length: 1200 }, (_, i) => ({ v: `u${i}`, l: `Person ${i}`, h: i % 2 ? "ops" : "dev" }));
    const all = M.filterOpts(opts, "", 150);
    expect(all.list).toHaveLength(150);
    expect(all.total).toBe(1200);
    const r = M.filterOpts(opts, "person 11 ops", 150);
    expect(r.list.every((o: any) => o.l.includes("11") && o.h === "ops")).toBe(true);
    expect(r.total).toBe(r.list.length);
    expect(M.timeList(30, "09:00", "11:00")).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
    expect(M.timeList(60)).toHaveLength(24);
  });
});

describe("SearchBar", () => {
  test("a search box over its children (or a target), nothing sent to the server", () => {
    const out = normalize(
      <SearchBar placeholder="Find" name="machines">
        <Items>
          <Item title="edge-1" />
        </Items>
      </SearchBar>,
    );
    const h = innerHtml(out.root);
    expect(out.handlers.size).toBe(0);
    expect(h).toContain('data-aui="search"');
    expect(h).toContain('data-aui-search="machines"');
    expect(h).toContain('<input type="search" class="aui-search-in" placeholder="Find" aria-label="Find"');
    expect(h).toContain('class="aui-search-body');
    expect(h).toContain('class="aui-search-none" hidden=""');
    const t = html(<SearchBar target="#orders" sticky />);
    expect(t).toContain('data-target="#orders"');
    expect(t).toContain("aui-search-sticky");
    expect(t).not.toContain("aui-search-body");
    setLang("zh");
    expect(html(<SearchBar />)).toContain('placeholder="搜索…"');
  });
});

test("picker renders are stable (a re-render with the same values is not a patch)", () => {
  const v = () => (
    <div>
      <Combobox name="o" options={["a", "b"]} value="a" label="O" />
      <DatePicker name="d" value="2026-12-05" />
      <Switch name="s" checked />
      <SearchBar />
    </div>
  );
  expect(diff(normalize(v()).root, normalize(v()).root)).toEqual([]);
});
