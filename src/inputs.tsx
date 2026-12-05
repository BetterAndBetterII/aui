/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Inputs: Switch, Combobox / TagInput, DatePicker / DateRangePicker / TimePicker, SearchBar.
// The server renders the control with its current value; picking happens in the browser (src/client-inputs.js): a
// bottom sheet on phones, a popover on wider screens. The picked value lives in hidden inputs, so the controls work in
// a <Form> by `name`; with `onPick` every pick is also a server action (logged like any other).
import { h, Fragment, raw, type ActionEvent } from "./jsx";
import { Icon, cx, type Tone } from "./components";
import { dayKey } from "./calendar";
import { lang, tz as pageTz, t as tr, addStrings } from "./i18n";

void Fragment;

addStrings("zh", {
  Search: "搜索",
  "Search…": "搜索…",
  "Pick…": "请选择",
  "Pick a date": "选择日期",
  "Pick dates": "选择日期范围",
  "Pick a time": "选择时间",
  "No matches": "没有匹配的结果",
  Remove: "移除",
  Clear: "清除",
  Done: "完成",
});

type Handler<V> = (value: V, ev: ActionEvent) => unknown;
const zh = () => lang() === "zh";
// stable across renders (a counter would change every render and turn each render into a patch)
const idFor = (name: string) => `aui-l-${name.replace(/[^\w-]/g, "_")}`;

/** Label above + hint / error below; not a <label> (the control inside is a custom button). */
function Labeled({ label, hint, error, id, children, class: c }: { label?: any; hint?: any; error?: any; id: string; children?: any; class?: string }) {
  if (!label && !hint && !error) return children;
  return (
    <div data-aui="field" class={cx("flex min-w-0 flex-col gap-1.5", c)}>
      {label && (
        <span id={id} class="text-meta font-med text-fg2">
          {label}
        </span>
      )}
      {children}
      {error ? (
        <span class="inline-flex items-center gap-1 text-tiny text-bad-ink">
          <Icon name="circle-x" size={13} />
          {error}
        </span>
      ) : (
        hint && <span class="text-tiny text-fg3">{hint}</span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Switch

/**
 * On / off toggle. A settings row by default: label (+ hint) on the left, the switch at the right end (≥ 44 px row).
 * With `onChange(on)` every flip is a server action; inside a <Form> give it a `name` (value "on" when on, absent when off).
 */
export function Switch({ name, label, hint, checked, onChange, disabled, tone = "accent", class: c }: { name: string; label?: any; hint?: any; checked?: boolean; onChange?: (on: boolean, ev: ActionEvent) => unknown; disabled?: boolean; /** colour when on (default accent; good for "enabled / healthy") */ tone?: Tone; class?: string }) {
  const on = tone === "good" ? "var(--aui-good)" : tone === "warn" ? "var(--aui-warn)" : tone === "bad" ? "var(--aui-bad)" : "var(--aui-accent)";
  return (
    <label data-aui="switch" class={cx("aui-switch", label ? "flex min-h-12 w-full items-center gap-3 py-1" : "inline-flex min-h-11 items-center", disabled ? "cursor-default opacity-50" : "cursor-pointer", c)} style={tone !== "accent" ? `--aui-sw-on:${on}` : undefined}>
      {label && (
        <span class="min-w-0 flex-1">
          <span class="block">{label}</span>
          {hint && <span class="block text-meta text-fg3">{hint}</span>}
        </span>
      )}
      <input type="checkbox" role="switch" class="sr-only" name={name} value="on" checked={checked} disabled={disabled} onChange={onChange ? (ev: ActionEvent) => onChange(!!ev.value, ev) : undefined} action={name} aria-label={label ? undefined : name} />
      <span class="aui-sw" aria-hidden="true">
        <span class="aui-sw-knob" />
      </span>
    </label>
  );
}

// ---------------------------------------------------------------- shared picker shell

function Picker({ kind, name, label, hint, error, multi, values, show, onPick, disabled, required, icon, placeholder, clearable, data, class: c, extra }: { kind: "combo" | "date" | "range" | "time"; name: string; label?: any; hint?: any; error?: any; multi?: boolean; values: string[]; show: any; onPick?: (raw: any, ev: ActionEvent) => unknown; disabled?: boolean; required?: boolean; icon?: string; placeholder: string; clearable?: boolean; data: Record<string, string | undefined>; class?: string; extra?: any }) {
  const lid = idFor(name);
  const ctl = (
    <div
      data-aui={kind === "combo" ? "combobox" : kind === "time" ? "timepicker" : kind === "range" ? "daterangepicker" : "datepicker"}
      class={cx("aui-pk", c)}
      data-aui-pk={kind}
      data-name={name}
      data-value={JSON.stringify(values)}
      data-ph={placeholder}
      data-label={typeof label === "string" ? label : undefined}
      data-multi={multi ? "" : undefined}
      data-aui-multi={multi || kind === "range" ? "" : undefined}
      data-required={required ? "" : undefined}
      data-clear={clearable ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      data-invalid={error ? "" : undefined}
      onChange={onPick}
      action={name}
      {...data}
    >
      <span class="aui-pk-vals">
        {values.map((v) => (
          <input type="hidden" name={name} value={v} disabled={disabled} />
        ))}
      </span>
      <div class="aui-pk-btn" role="combobox" tabindex={disabled ? "-1" : "0"} aria-haspopup={kind === "combo" ? "listbox" : "dialog"} aria-expanded="false" aria-labelledby={label ? lid : undefined} aria-label={label ? undefined : placeholder} aria-disabled={disabled ? "true" : undefined}>
        {icon && (
          <span class="aui-pk-ic">
            <Icon name={icon} size={17} />
          </span>
        )}
        <span class="aui-pk-show">{show}</span>
        {clearable && (
          <button type="button" class="aui-pk-clear" data-pk-clear="" aria-label={tr("Clear")} hidden={!values.length}>
            <Icon name="circle-x" size={17} />
          </button>
        )}
        <span class="aui-pk-chev">
          <Icon name="chevron-down" size={16} />
        </span>
      </div>
      {extra}
    </div>
  );
  return (
    <Labeled label={label} hint={hint} error={error} id={lid}>
      {ctl}
    </Labeled>
  );
}

const placeholderEl = (s: string) => <span class="aui-pk-ph">{s}</span>;

// ---------------------------------------------------------------- Combobox / TagInput

export type ComboOption = string | { value: string; label?: string; hint?: string; /** heading the option sits under (while not searching) */ group?: string; disabled?: boolean };
const comboOpt = (o: ComboOption) => (typeof o === "string" ? { value: o, label: o } : { ...o, label: o.label ?? o.value });

function chip(value: string, label: string) {
  return (
    <span class="aui-pk-chip">
      <span class="aui-pk-chip-t">{label}</span>
      <button type="button" class="aui-pk-x" data-pk-x={value} aria-label={`${tr("Remove")} ${label}`}>
        <Icon name="x" size={13} stroke={2.5} />
      </button>
    </span>
  );
}

/**
 * Searchable select. Tap → a bottom sheet with a search box (phones) / a popover under the field (≥ 641 px). Options
 * are filtered in the browser as you type (thousands are fine; only the first matches are drawn).
 * `multiple`: chips, the panel stays open, the pick is sent when it closes. `creatable`: typing a new word offers
 * 「新建「…」」 (tags). With `onPick` the value (string, or string[] with `multiple`) goes to the server; in a <Form>
 * just give it a `name`.
 */
export function Combobox({ name, options, value, onPick, label, hint, error, placeholder, multiple, creatable, clearable, disabled, required, searchPlaceholder, max, class: c }: { name: string; options: ComboOption[]; value?: string | string[] | null; onPick?: Handler<any>; label?: any; hint?: any; error?: any; placeholder?: string; multiple?: boolean; /** typing a value that is not an option offers to add it */ creatable?: boolean; /** single: an × that clears the value */ clearable?: boolean; disabled?: boolean; /** in a Form: submitting with nothing picked is refused */ required?: boolean; searchPlaceholder?: string; /** multiple: at most this many */ max?: number; class?: string }) {
  const os = options.map(comboOpt);
  const vals = (Array.isArray(value) ? value : value != null && value !== "" ? [value] : []).map(String).slice(0, multiple ? undefined : 1);
  const labelOf = new Map(os.map((o) => [o.value, o.label]));
  const ph = placeholder ?? tr("Pick…");
  const show = !vals.length ? placeholderEl(ph) : multiple ? <span class="aui-pk-chips">{vals.map((v) => chip(v, labelOf.get(v) ?? v))}</span> : <span class="aui-pk-text">{labelOf.get(vals[0]!) ?? vals[0]}</span>;
  const enc = os.map((o) => {
    const row: any[] = [o.value, o.label === o.value ? 0 : o.label];
    if (o.hint || o.group || o.disabled) row.push(o.hint ?? 0);
    if (o.group || o.disabled) row.push(o.group ?? 0);
    if (o.disabled) row.push(1);
    return row;
  });
  return (
    <Picker
      kind="combo"
      name={name}
      label={label}
      hint={hint}
      error={error}
      multi={multiple}
      values={vals}
      show={show}
      onPick={onPick ? (ev: ActionEvent) => onPick(multiple ? (Array.isArray(ev.value) ? ev.value.map(String) : ev.value == null || ev.value === "" ? [] : [String(ev.value)]) : ev.value == null ? "" : String(ev.value), ev) : undefined}
      disabled={disabled}
      required={required}
      placeholder={ph}
      clearable={clearable && !multiple}
      class={c}
      data={{ "data-create": creatable ? "" : undefined, "data-search-ph": searchPlaceholder, "data-max": max ? String(max) : undefined }}
      extra={optionsScript(enc)}
    />
  );
}

/** Options as raw JSON in an inert <script> (an attribute would escape every quote: ~2× the bytes for 1 000 options). */
function optionsScript(rows: any[]) {
  const json = JSON.stringify(rows).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return raw(json, "script", { type: "application/json", class: "aui-pk-data" });
}

/** Tags: a multiple, creatable Combobox — pick from `suggestions` or type new ones. `onPick(tags)` / Form value = string[]. */
export function TagInput({ name, value, suggestions = [], onPick, label, hint, error, placeholder, disabled, required, max, class: c }: { name: string; value?: string[]; suggestions?: ComboOption[]; onPick?: Handler<string[]>; label?: any; hint?: any; error?: any; placeholder?: string; disabled?: boolean; required?: boolean; max?: number; class?: string }) {
  return <Combobox name={name} options={suggestions} value={value ?? []} onPick={onPick} label={label} hint={hint} error={error} placeholder={placeholder ?? (zh() ? "添加标签" : "Add tags")} searchPlaceholder={zh() ? "输入标签，回车添加" : "Type a tag, Enter to add"} multiple creatable disabled={disabled} required={required} max={max} class={c} />;
}

// ---------------------------------------------------------------- dates

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WD_ZH = "日一二三四五六";
/** "YYYY-MM-DD" → display in the page language: 12月5日 周六 / Sat 5 Dec (+ the year when it is not this year). */
export function formatDay(k: string, opts: { weekday?: boolean; today?: string } = {}): string {
  if (!ISO_DAY.test(k)) return k;
  const y = +k.slice(0, 4), m = +k.slice(5, 7), d = +k.slice(8, 10);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const thisYear = +(opts.today ?? dayKey(Date.now()) ?? "").slice(0, 4);
  const wk = opts.weekday !== false;
  if (zh()) return `${y !== thisYear ? `${y}年` : ""}${m}月${d}日${wk ? ` 周${WD_ZH[wd]}` : ""}`;
  return `${wk ? `${WD_EN[wd]} ` : ""}${d} ${MON[m - 1]}${y !== thisYear ? ` ${y}` : ""}`;
}
/** The field text of a date: the day, and the weekday as its own part that gives way first in a narrow field. */
function dayShow(k: string, today: string) {
  const wd = new Date(`${k}T00:00:00Z`).getUTCDay();
  return (
    <span class={cx("aui-pk-text aui-pk-dt", !zh() && "aui-pk-dt-rev")}>
      <span class="aui-pk-dm">{formatDay(k, { weekday: false, today })}</span>
      <span class="aui-pk-wd">{zh() ? `周${WD_ZH[wd]}` : WD_EN[wd]}</span>
    </span>
  );
}

/** A range for display: 12月1日 – 12月7日 / 1 Dec – 7 Dec. */
export function formatRange(a: string, b: string, today?: string): string {
  if (!b || a === b) return formatDay(a, { today });
  return `${formatDay(a, { weekday: false, today })} – ${formatDay(b, { weekday: false, today })}`;
}

/** Quick picks. Single dates: today · tomorrow · nextMonday · "+N" (N days from today). Ranges: today · thisWeek ·
 *  last7 · thisMonth · last30. Or your own { label, value } (a "YYYY-MM-DD", or [from, to] for ranges). Worked out in the
 *  browser in the page time zone when the panel opens. */
export type DatePreset = "today" | "tomorrow" | "nextMonday" | "thisWeek" | "last7" | "thisMonth" | "last30" | `+${number}` | { label: string; value: string | [string, string] };

function presetData(p: DatePreset[] | false | undefined, def: DatePreset[]): string | undefined {
  const list = p === false ? [] : (p ?? def);
  return list.length ? JSON.stringify(list) : undefined;
}
function commonDate(tz: string | undefined, weekStart: 0 | 1, min?: string, max?: string) {
  const today = dayKey(Date.now(), tz ?? pageTz()) ?? "";
  return { today, data: { "data-tz": tz ?? pageTz(), "data-today": today, "data-ws": String(weekStart), "data-min": min, "data-max": max } };
}

/**
 * A date ("YYYY-MM-DD"). Phones: bottom sheet with quick picks (今天 / 明天 / 下周一) and a month grid; ≥ 641 px: a
 * popover. "Today" is in the page time zone (`export const tz`, or `tz`). `onPick(day)` or a <Form> field by `name`.
 */
export function DatePicker({ name, value, onPick, label, hint, error, placeholder, presets, min, max, weekStart = 1, clearable, disabled, required, tz, class: c }: { name: string; value?: string | null; onPick?: Handler<string>; label?: any; hint?: any; error?: any; placeholder?: string; /** quick picks (default today / tomorrow / next Monday; false = none) */ presets?: DatePreset[] | false; /** earliest / latest pickable day, "YYYY-MM-DD" */ min?: string; max?: string; /** 1 = Monday (default), 0 = Sunday */ weekStart?: 0 | 1; clearable?: boolean; disabled?: boolean; required?: boolean; tz?: string; class?: string }) {
  const { today, data } = commonDate(tz, weekStart, min, max);
  const v = value && ISO_DAY.test(value) ? value : "";
  const ph = placeholder ?? tr("Pick a date");
  return (
    <Picker kind="date" name={name} label={label} hint={hint} error={error} values={v ? [v] : []} show={v ? dayShow(v, today) : placeholderEl(ph)} onPick={onPick ? (ev: ActionEvent) => onPick(String(ev.value ?? ""), ev) : undefined} disabled={disabled} required={required} icon="calendar" placeholder={ph} clearable={clearable} class={c} data={{ ...data, "data-presets": presetData(presets, ["today", "tomorrow", "nextMonday"]) }} />
  );
}

/**
 * A range of days [from, to] (inclusive). Quick picks 今天 / 本周 / 近 7 天 / 本月 / 近 30 天, then tap the first and the
 * last day. `onPick([from, to])`; in a <Form> the value is a two-item array under `name`.
 */
export function DateRangePicker({ name, value, onPick, label, hint, error, placeholder, presets, min, max, weekStart = 1, clearable, disabled, required, tz, class: c }: { name: string; value?: [string, string] | null; onPick?: Handler<[string, string] | []>; label?: any; hint?: any; error?: any; placeholder?: string; presets?: DatePreset[] | false; min?: string; max?: string; weekStart?: 0 | 1; clearable?: boolean; disabled?: boolean; required?: boolean; tz?: string; class?: string }) {
  const { today, data } = commonDate(tz, weekStart, min, max);
  const ok = Array.isArray(value) && ISO_DAY.test(value[0]) && ISO_DAY.test(value[1]);
  const vs = ok ? (value![0] <= value![1] ? [value![0], value![1]] : [value![1], value![0]]) : [];
  const ph = placeholder ?? tr("Pick dates");
  return (
    <Picker kind="range" name={name} label={label} hint={hint} error={error} values={vs} show={vs.length ? <span class="aui-pk-text">{formatRange(vs[0]!, vs[1]!, today)}</span> : placeholderEl(ph)} onPick={onPick ? (ev: ActionEvent) => onPick(Array.isArray(ev.value) && ev.value.length === 2 ? [String(ev.value[0]), String(ev.value[1])] : [], ev) : undefined} disabled={disabled} required={required} icon="calendar-range" placeholder={ph} clearable={clearable} class={c} data={{ ...data, "data-presets": presetData(presets, ["today", "thisWeek", "last7", "thisMonth", "last30"]) }} />
  );
}

/**
 * A time of day ("HH:MM"): a list every `step` minutes (default 30) between `min` and `max` ("09:00"–"18:00"),
 * scrolled to the current pick. `onPick("14:30")` or a <Form> field by `name`.
 */
export function TimePicker({ name, value, onPick, label, hint, error, placeholder, step = 30, min = "00:00", max = "23:59", clearable, disabled, required, class: c }: { name: string; value?: string | null; onPick?: Handler<string>; label?: any; hint?: any; error?: any; placeholder?: string; /** minutes between choices */ step?: number; min?: string; max?: string; clearable?: boolean; disabled?: boolean; required?: boolean; class?: string }) {
  const v = value && /^\d{1,2}:\d{2}$/.test(value) ? value.padStart(5, "0") : "";
  const ph = placeholder ?? tr("Pick a time");
  return <Picker kind="time" name={name} label={label} hint={hint} error={error} values={v ? [v] : []} show={v ? <span class="aui-pk-text tabular-nums">{v}</span> : placeholderEl(ph)} onPick={onPick ? (ev: ActionEvent) => onPick(String(ev.value ?? ""), ev) : undefined} disabled={disabled} required={required} icon="clock" placeholder={ph} clearable={clearable} class={c} data={{ "data-step": String(Math.max(1, Math.round(step))), "data-min": min, "data-max": max }} />;
}

// ---------------------------------------------------------------- SearchBar

/**
 * Instant search in the browser (no request, nothing logged). Wrap what it filters — `<SearchBar><Items>…</Items></SearchBar>`
 * — or point `target` at a CSS selector elsewhere on the page. Understands Items rows, Table rows, Kanban cards and
 * DataTable (sets its search); anything else: elements with `data-q` (their search text), else the direct children.
 * All words must match (case-insensitive); matches are highlighted where the browser supports it. `/` focuses it on
 * desktop, Esc clears. With `name` the query is remembered in this browser tab.
 */
export function SearchBar({ placeholder, target, name, children, class: c, sticky }: { placeholder?: string; /** CSS selector of what to filter (default: the children) */ target?: string; /** remember the query per browser tab under this key */ name?: string; children?: any; class?: string; /** keep the box at the top while scrolling the list */ sticky?: boolean }) {
  const ph = placeholder ?? tr("Search…");
  return (
    <div data-aui="search" class={cx("aui-search flex min-w-0 flex-col gap-2.5", c)} data-aui-search={name ?? ""} data-target={target}>
      <div class={cx("aui-search-box", sticky && "aui-search-sticky")} role="search">
        <Icon name="search" size={17} class="aui-search-ic" />
        <input type="search" class="aui-search-in" placeholder={ph} aria-label={ph} autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" />
        <span class="aui-search-n tabular-nums" aria-live="polite" />
        <button type="button" class="aui-search-x" aria-label={tr("Clear")} hidden>
          <Icon name="x" size={14} stroke={2.5} />
        </button>
      </div>
      <div class="aui-search-none" hidden>
        <Icon name="search-x" size={18} class="text-fg3" />
        <span class="aui-search-none-t">{tr("No matches")}</span>
      </div>
      {children != null && children !== false && <div class="aui-search-body flex min-w-0 flex-col gap-2.5">{children}</div>}
    </div>
  );
}
