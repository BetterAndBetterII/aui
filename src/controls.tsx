/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Controls: NumberInput / Stepper (− / + with min, max, step), PullRefresh (pull down → refresh the page's data sources
// or run a callback), InfiniteList (reaching the end runs a callback that loads more). The browser module
// (client-controls.js) does the stepping, the pull gesture and the "near the end" detection; servers get ordinary
// logged actions.
import { h, Fragment, type ActionEvent } from "./jsx";
import { lang } from "./i18n";
import { cx, Icon, Time } from "./components";

void Fragment;
const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);
type Handler = (ev: ActionEvent) => unknown;

// ---------------------------------------------------------------- NumberInput / Stepper

const decimals = (n: number) => {
  const s = String(n);
  const i = s.indexOf(".");
  return i < 0 ? 0 : s.length - i - 1;
};
/** clamp to [min, max] and snap to the step grid (counted from min, or 0), with the step's decimals */
export function snapNumber(v: number, step = 1, min?: number, max?: number): number {
  if (!isFinite(v)) v = min ?? 0;
  const base = min ?? 0;
  const d = Math.max(decimals(step), decimals(base));
  let x = base + Math.round((v - base) / step) * step;
  if (min != null && x < min) x = min;
  if (max != null && x > max) x = max;
  return +x.toFixed(d);
}

export interface NumberInputProps {
  /** form field name; also the action-log name of onChange */
  name: string;
  label?: any;
  hint?: any;
  value?: number | null;
  min?: number;
  max?: number;
  /** default 1 (0.5, 0.01 …) */
  step?: number;
  /** shown after the number inside the field ("kg", "份", "%") */
  unit?: string;
  placeholder?: string;
  /** runs on the server with the new number — after the last − / + tap settles (500 ms), on Enter or when the field
   *  loses focus. Without it the number is just a form field (inside a <Form>). */
  onChange?: (value: number, ev: ActionEvent) => unknown;
  disabled?: boolean;
  class?: string;
}

function NumberBox({ name, label, hint, value, min, max, step = 1, unit, placeholder, onChange, disabled, class: c, compact }: NumberInputProps & { compact?: boolean }) {
  const v = value == null ? null : snapNumber(value, step, min, max);
  const atMin = v != null && min != null && v <= min, atMax = v != null && max != null && v >= max;
  const box = (
    <div data-aui={compact ? "stepper" : "numberinput"} class={cx("aui-num", compact && "aui-num-c", !label && c)} data-min={min != null ? String(min) : undefined} data-max={max != null ? String(max) : undefined} data-step={String(step)} onChange={onChange ? (ev: ActionEvent) => onChange(snapNumber(Number(ev.value), step, min, max), ev) : undefined} action={name} data-disabled={disabled ? "" : undefined}>
      <button type="button" class="aui-num-b" data-aui-num="-1" aria-label={L("Decrease", "减少")} disabled={disabled || atMin}>
        <Icon name="minus" size={compact ? 16 : 18} />
      </button>
      <span class="aui-num-mid">
        <input class="aui-num-in" type="text" inputmode={decimals(step) || (min != null && min < 0) ? "decimal" : "numeric"} name={name} value={v == null ? undefined : String(v)} placeholder={placeholder} disabled={disabled} aria-label={typeof label === "string" ? label : name} role="spinbutton" aria-valuenow={v == null ? undefined : String(v)} aria-valuemin={min != null ? String(min) : undefined} aria-valuemax={max != null ? String(max) : undefined} autocomplete="off" />
        {unit && <span class="aui-num-unit">{unit}</span>}
      </span>
      <button type="button" class="aui-num-b" data-aui-num="1" aria-label={L("Increase", "增加")} disabled={disabled || atMax}>
        <Icon name="plus" size={compact ? 16 : 18} />
      </button>
    </div>
  );
  if (!label && !hint) return box;
  return (
    <div class={cx("flex min-w-0 flex-col gap-1.5", c)}>
      {label && <span class="text-meta font-med text-fg2">{label}</span>}
      {box}
      {hint && <span class="text-tiny text-fg3">{hint}</span>}
    </div>
  );
}

/** A number field with 44 px − / + buttons either side (min / max / step); typing works too (numeric keypad on phones). */
export function NumberInput(p: NumberInputProps) {
  return <NumberBox {...p} />;
}

/** Compact − n + pill (quantities, counts) — same behaviour as NumberInput, sized for a list row. */
export function Stepper(p: NumberInputProps) {
  return <NumberBox {...p} compact />;
}

// ---------------------------------------------------------------- PullRefresh

/**
 * Pull down at the top of the page (phones) to refresh: by default every data source of the page runs again
 * (`every` / `watch` / … — what POST /api/pages/<page>/refresh does); with `onRefresh` that callback runs instead
 * (logged as `name`). Desktop with a mouse gets a small "Refresh" button above the content. `updated` shows when the
 * data last changed.
 */
export function PullRefresh({ children, onRefresh, name = "refresh", updated, class: c }: { children?: any; onRefresh?: Handler; name?: string; /** ms timestamp of the data (e.g. source.updatedAt) */ updated?: number | null; class?: string }) {
  return (
    <div data-aui="pullrefresh" class={cx("aui-ptr", c)} data-mode={onRefresh ? "action" : "page"}>
      <div class="aui-ptr-ind" aria-hidden="true">
        <span class="aui-ptr-ic">
          <Icon name="arrow-down" size={18} class="aui-ptr-arrow" />
          <Icon name="loader-circle" size={18} class="aui-ptr-spin spin" />
        </span>
        <span class="aui-ptr-txt" data-pull={L("Pull to refresh", "下拉刷新")} data-release={L("Release to refresh", "松开刷新")} data-busy={L("Refreshing…", "正在刷新…")}>
          {L("Pull to refresh", "下拉刷新")}
        </span>
      </div>
      <div class="aui-ptr-bar">
        {updated != null && (
          <span class="inline-flex items-center gap-1 text-tiny text-fg3">
            {L("Updated ", "更新于 ")}
            <Time ts={updated} />
          </span>
        )}
        <button type="button" class="aui-ptr-btn" data-aui-ptr-btn="" aria-label={L("Refresh", "刷新")}>
          <Icon name="refresh-cw" size={14} />
          {L("Refresh", "刷新")}
        </button>
      </div>
      {onRefresh && <button type="button" hidden data-aui-ptr-go="" onClick={onRefresh} action={name} aria-label={L("Refresh", "刷新")} />}
      <div class="aui-ptr-body">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- InfiniteList

/**
 * A list that loads more when the human scrolls near its end: `onLoadMore` runs on the server (logged as `name`),
 * the page renders more children, and the next end triggers again — once per new batch, never while one is loading.
 * A "Load more" button stays as a fallback; `hasMore={false}` shows `end` instead. `height` gives the list its own
 * scroll box (default: the page scrolls).
 */
export function InfiniteList({ children, onLoadMore, hasMore, name = "load-more", end, height, count, class: c }: { children?: any; onLoadMore: Handler; hasMore: boolean; name?: string; /** text after the last item (default "No more") */ end?: any; /** px: own scroll box */ height?: number; /** number of items shown (default: counted in the browser); a new batch is detected when it changes */ count?: number; class?: string }) {
  return (
    <div data-aui="infinite" class={cx("aui-inf", height && "aui-inf-box", c)} style={height ? { maxHeight: `${height}px` } : undefined}>
      <div class="aui-inf-items">{children}</div>
      {hasMore ? (
        <button type="button" class="aui-inf-more" data-aui-inf="" data-count={count != null ? String(count) : undefined} onClick={onLoadMore} action={name}>
          <span class="aui-spin-slot">
            <Icon name="loader-circle" size={16} class="spin" />
          </span>
          <span class="aui-inf-lbl">{L("Load more", "加载更多")}</span>
        </button>
      ) : (
        <div class="aui-inf-end">{end ?? L("No more", "没有更多了")}</div>
      )}
    </div>
  );
}
