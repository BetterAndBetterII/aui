/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Phone layout primitives: Tabs, Seg, Push views, Stage/Panel, Menu, Swipe, Dock, and the phone list / headline pieces.
// Everything renders on the server in one pass; which tab / segment / sub-page / panel detent is showing is browser view
// state (src/client-layout.js), kept in `data-aui-own` attributes so a server re-render never jumps back.
import { h, Fragment, type ActionEvent, type Child } from "./jsx";
import { Icon, cx, ink, soft, type Tone } from "./components";
import { lang } from "./i18n";

void Fragment;

type Handler = (ev: ActionEvent) => unknown;
const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);
const toneIcon: Partial<Record<Tone, string>> = { good: "circle-check", warn: "triangle-exclamation-point", bad: "circle-x", info: "info" };

/** flatten JSX children into a list of nodes (fragments are arrays) */
function flat(c: any, out: any[] = []): any[] {
  if (Array.isArray(c)) c.forEach((x) => flat(x, out));
  else if (c != null && c !== false && c !== true && c !== "") out.push(c);
  return out;
}
/** mark the child pane whose `attr` equals `id` as shown (`data-on`) — panes are built before their container */
function markOn(children: any, attr: string, id: string | undefined) {
  return flat(children).map((c) => (c && c.kind === "el" && c.props?.[attr] != null ? { ...c, props: { ...c.props, "data-on": c.props[attr] === id ? "" : undefined } } : c));
}
function idsOf(children: any, attr: string): string[] {
  return flat(children)
    .filter((c) => c && c.kind === "el" && c.props?.[attr] != null)
    .map((c) => String(c.props[attr]));
}
const hashLink = (param: string, id: string) => `#${encodeURIComponent(param)}=${encodeURIComponent(id)}`;

// ---------------------------------------------------------------- Tabs

export interface TabSpec {
  id: string;
  label: string;
  /** lucide icon name */
  icon: string;
  /** count on the icon (phone) / at the row end (desktop); 0, "" and null hide it */
  badge?: number | string | null;
  /** badge colour: red (default) for "needs you", amber for "soon" */
  badgeTone?: "bad" | "warn";
}

/**
 * 3–5 sections of a page. Phones (< 1024 px): fixed bottom bar (icon + short label + badge) in the thumb zone.
 * ≥ 1024 px: the same sections become a left sidebar. All sections render on the server; switching happens in the
 * browser (no request), each section remembers its scroll position, `#tab=<id>` opens one directly.
 */
export function Tabs({ tabs, children, initial, name = "tab", class: c }: { tabs: TabSpec[]; children?: any; /** shown when the URL has no `#tab=` and this browser tab has no remembered choice */ initial?: string; /** hash key (default "tab"); only needed for two Tabs on one page */ name?: string; class?: string }) {
  const first = initial ?? tabs[0]?.id;
  return (
    <div data-aui="tabs" class={cx("aui-tabs", c)} data-aui-tabs={name} data-initial={first}>
      <nav class="aui-tabbar" role="tablist">
        {tabs.map((t) => (
          <button type="button" role="tab" class="aui-tab-btn" data-tab-btn={t.id} aria-selected={t.id === first ? "true" : "false"} data-aui-own="aria-selected">
            <Icon name={t.icon} size={24} stroke={2} />
            <span class="aui-tab-label">{t.label}</span>
            {t.badge != null && t.badge !== 0 && t.badge !== "" && (
              <span class="aui-tab-badge num" data-tone={t.badgeTone ?? "bad"}>
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div class="aui-panes">{markOn(children, "data-tab-id", first)}</div>
    </div>
  );
}

/** One section of <Tabs>. */
export function Tab({ id, children, class: c }: { id: string; children?: any; class?: string }) {
  return (
    <section data-aui="tab" class={cx("aui-tabpane", c)} data-tab-id={id} role="tabpanel" data-aui-own="data-on">
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- Seg

export type SegItem = string | { id: string; label?: any; badge?: number | string | null };
const segItem = (x: SegItem) => (typeof x === "string" ? { id: x, label: x, badge: undefined } : { label: x.id, ...x });

/**
 * Segmented control: options share one row equally (≥ 44 px).
 * With `onPick` every pick is a server action (logged like any other, `name` is the action name).
 * Without `onPick` it switches its <SegPane id> children in the browser (view state, nothing is sent).
 */
export function Seg({ items, value, onPick, name, children, class: c, keys, escTo }: { items: SegItem[]; value?: string; onPick?: (value: string, ev: ActionEvent) => unknown; /** action name (onPick) or remembered-choice key (browser mode) */ name?: string; children?: any; class?: string; /** browser mode, desktop: ← / → step through the items while this control is on screen (guided tours, step lists) */ keys?: boolean; /** browser mode: Esc jumps to this item (e.g. "home" to leave a tour) */ escTo?: string }) {
  const its = items.map(segItem);
  const label = (x: (typeof its)[number]) => (
    <>
      <span class="truncate">{x.label}</span>
      {x.badge != null && x.badge !== "" && <span class="aui-seg-n num">{x.badge}</span>}
    </>
  );
  if (onPick) {
    const nm = name ?? "seg";
    return (
      <fieldset data-aui="seg" class={cx("aui-segctl", c)} onChange={(ev: ActionEvent) => onPick(String(ev.value), ev)} action={nm}>
        <div class="aui-seg-row">
          {its.map((x) => (
            <label class="aui-seg-item">
              {/* no `name`: two Segs with the same action name (one per tab) must not become one radio group;
                  client-layout.js unchecks the siblings inside this fieldset */}
              <input class="sr-only" type="radio" data-seg-radio="" value={x.id} checked={x.id === value} />
              <span>{label(x)}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  const ids = idsOf(children, "data-seg-id");
  const cur = value ?? ids[0] ?? its[0]?.id;
  return (
    <div data-aui="seg" class={cx("aui-segctl", c)} data-aui-seg={name ?? ""} data-initial={cur} data-seg-keys={keys ? "" : undefined} data-seg-esc={escTo}>
      <div class="aui-seg-row" role="tablist">
        {its.map((x) => (
          <button type="button" role="tab" class="aui-seg-item" data-seg-btn={x.id} aria-selected={x.id === cur ? "true" : "false"} data-aui-own="aria-selected">
            <span>{label(x)}</span>
          </button>
        ))}
      </div>
      {ids.length > 0 && <div class="aui-seg-panes">{markOn(children, "data-seg-id", cur)}</div>}
    </div>
  );
}

/** Content for one option of a browser-mode <Seg>. */
export function SegPane({ id, children, class: c }: { id: string; children?: any; class?: string }) {
  return (
    <div data-aui="segpane" class={cx("aui-segpane", c)} data-seg-id={id} role="tabpanel" data-aui-own="data-on">
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- Push (sub-page / drawer)

/**
 * A sub-page that opens when the URL hash has `param=id` (e.g. `#machine=edge-2`, set by <PushLink> / `push=`).
 * Phones: slides in over the page with its own back bar ("‹ 机器"); back = browser back, the page underneath keeps its
 * scroll position. ≥ 1024 px: a 480 px drawer on the right. Rendered on the server like everything else (hidden until
 * opened), so it stays live. Put it at the top level of a Tab or the page, not inside a Panel / Swipe.
 */
export function Push({ param, id, title, back, aside, children, class: c }: { param: string; id: string; title?: any; /** back button label, e.g. the section name */ back?: string; /** right side of the bar, e.g. a <Menu> */ aside?: any; children?: any; class?: string }) {
  return (
    <div data-aui="push" class="aui-push" data-push-param={param} data-push-id={id} data-aui-own="data-open data-closing" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
      <div class="aui-push-panel">
        <div class="aui-push-bar">
          <button type="button" class="aui-push-back" data-aui-push-back="">
            <Icon name="chevron-left" size={22} />
            <span class="aui-push-back-t">{back ?? L("Back", "返回")}</span>
          </button>
          <span class="aui-push-title">{title}</span>
          <span class="aui-push-aside">
            {aside}
            <button type="button" class="aui-push-x" data-aui-push-back="" aria-label={L("Close", "关闭")}>
              <Icon name="x" size={18} />
            </button>
          </span>
        </div>
        <div class={cx("aui-push-body", c)}>{children}</div>
      </div>
    </div>
  );
}

/** A link that opens the <Push param id> sub-page (keeps the other hash keys, e.g. the current tab). */
export function PushLink({ param, id, children, class: c }: { param: string; id: string; children?: any; class?: string }) {
  return (
    <a href={hashLink(param, id)} data-aui-push={`${param}=${id}`} class={cx("text-accent-ink", c)}>
      {children}
    </a>
  );
}

// ---------------------------------------------------------------- Stage + Panel

/**
 * Full-screen main view (map, diagram): fills the space under the top bar and above the bottom tab bar.
 * `panel` is a <Panel>; `float` are round buttons that ride on the panel's top edge (hidden at "full").
 * ≥ 1024 px: the panel becomes a 400 px column over the left edge of the view.
 * The browser keeps `--aui-cover-top|bottom|left` on the stage = px of the view hidden by the panel (live while
 * dragging); MapView / PanZoom / Graph `fill` read them to fit, focus and place their scale / buttons.
 */
export function Stage({ children, panel, float, class: c }: { children?: any; panel?: any; float?: any; class?: string }) {
  const fl = float ? (
    <div class="aui-float" data-aui="float">
      {float}
    </div>
  ) : null;
  let p = panel;
  if (fl && p && p.kind === "el" && p.props?.["data-aui"] === "panel") {
    // the floating buttons live inside the moving sheet so they follow its top edge
    const sheet = p.children.find((x: any) => x && x.kind === "el" && x.props?.["data-aui"] === "panel-sheet");
    if (sheet) p = { ...p, children: p.children.map((x: any) => (x === sheet ? { ...sheet, children: [...sheet.children, fl] } : x)) };
  }
  return (
    <div data-aui="stage" class={cx("aui-stage", panel && "aui-stage-has-panel", c)} data-aui-own="style">
      <div class="aui-stage-main">{children}</div>
      {p}
      {!panel && fl}
    </div>
  );
}

export type Detent = "peek" | "half" | "full";

/**
 * Bottom panel over a <Stage> with three detents: peek (`peek` px visible), half, full. Drag the handle / header
 * (or the body when not full) and it snaps; tapping the handle steps through. The detent is browser state; with an
 * `id` it is also kept in the URL hash (`#<id>=half`).
 */
export function Panel({ id, detent = "half", peek = 148, title, aside, children, class: c }: { id?: string; detent?: Detent; peek?: number; title?: any; aside?: any; children?: any; class?: string }) {
  return (
    <div data-aui="panel" class="aui-panel" data-aui-panel={id ?? ""} style={`--aui-peek:${peek}px`}>
      <div data-aui="panel-sheet" class="aui-panel-sheet" data-detent={detent} data-aui-own="data-detent style">
        <div class="aui-panel-head">
          <button type="button" class="aui-panel-grip" data-aui-panel-grip="" aria-label={L("Resize panel", "调整面板")}>
            <span />
          </button>
          {(title || aside) && (
            <div class="aui-panel-title">
              <span class="min-w-0 flex-1 truncate text-body font-strong">{title}</span>
              {aside}
            </div>
          )}
        </div>
        <div class={cx("aui-panel-body", c)}>{children}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Menu

export interface MenuItem {
  label: string;
  icon?: string;
  tone?: Tone;
  onPress: Handler;
  /** ask before running (confirm sheet) */
  confirm?: string;
  /** red confirm button */
  danger?: boolean;
  /** action-log name (default: the label) */
  action?: string;
  /** undo window (see Button): toast with「撤销」after the press; tapping it runs this; `aui wait` returns the press only after the window */
  onUndo?: Handler;
  undoText?: string;
  undoMs?: number;
  undoAction?: string;
}

/**
 * Action menu: a "…" button (44×44) opens it — a bottom action sheet on phones, a popover on wide screens.
 * Any element with `menu="<id>"` (or Card/Item `menu=`) opens the same menu on long-press (500 ms) or right-click,
 * with the element lifted above the dimmed page. Each item is a normal action (action log as usual).
 */
export function Menu({ id, items, title, trigger = true, label, class: c }: { id: string; items: MenuItem[]; title?: any; /** false: no "…" button (long-press / right-click only); or custom button content */ trigger?: boolean | Child; /** accessible name of the "…" button */ label?: string; class?: string }) {
  return (
    <>
      {trigger !== false && (
        <button type="button" class={cx("aui-menu-btn", c)} data-aui-menu-open={id} aria-haspopup="menu" aria-label={label ?? L("More actions", "更多操作")}>
          {trigger === true ? <Icon name="ellipsis" size={20} /> : trigger}
        </button>
      )}
      <div class="aui-menu" data-aui-menu-id={id} role="menu" hidden>
        {title && <div class="aui-menu-title">{title}</div>}
        {items.map((x) => (
          <button type="button" role="menuitem" class={cx("aui-menu-item", x.tone && x.tone !== "neutral" && ink[x.tone])} onClick={x.onPress} action={x.action ?? x.label} confirm={x.confirm} data-aui-danger={x.danger || x.tone === "bad" ? "" : undefined} onUndo={x.onUndo} undoText={x.undoText} undoMs={x.undoMs} undoAction={x.undoAction}>
            <span class="flex-1 text-left">{x.label}</span>
            {x.icon && <Icon name={x.icon} size={18} />}
          </button>
        ))}
        <button type="button" class="aui-menu-cancel" data-aui-menu-close="">
          {L("Cancel", "取消")}
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Swipe

export interface SwipeAction {
  label: string;
  icon?: string;
  tone?: Tone;
  onPress: Handler;
  confirm?: string;
  danger?: boolean;
  action?: string;
  /** undo window, as on MenuItem / Button */
  onUndo?: Handler;
  undoText?: string;
  undoMs?: number;
  undoAction?: string;
}

/**
 * A row that reveals action buttons when swiped left (past 30 % it snaps open, otherwise springs back). Replaces a
 * repeated per-row button. Wide screens with a mouse: the same buttons appear on hover at the row's right.
 */
export function Swipe({ children, actions, class: c }: { children?: any; actions: SwipeAction[]; class?: string }) {
  return (
    <div data-aui="swipe" class={cx("aui-swipe", c)} data-aui-own="data-open" style={`--aui-swipe-w:${actions.length * 76}px`}>
      <div class="aui-swipe-acts">
        {actions.map((a) => (
          <button type="button" class="aui-swipe-act" data-tone={a.tone ?? "neutral"} onClick={a.onPress} action={a.action ?? a.label} confirm={a.confirm} data-aui-danger={a.danger || a.tone === "bad" ? "" : undefined} onUndo={a.onUndo} undoText={a.undoText} undoMs={a.undoMs} undoAction={a.undoAction}>
            {a.icon && <Icon name={a.icon} size={20} />}
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <div class="aui-swipe-front" data-aui-own="style">
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Dock

/** Bottom thumb zone (above the tab bar) for the screen's one full-width primary button. Content gets room automatically. */
export function Dock({ children, class: c }: { children?: any; class?: string }) {
  return (
    // `class` also goes on the slot: visibility utilities (lg:hidden = phone only) must hide the whole thing — on the
    // fixed inner bar alone they lose to .aui-dock's own display
    <div data-aui="dock" class={cx("aui-dock-slot", c)} data-aui-own="style">
      <div class={cx("aui-dock", c)}>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- headline & list pieces

/** Page conclusion: one sentence (≤ 20 字, ≤ 1 number) in 22 px; optional icon (defaults from tone) and one line under it. */
export function Lead({ children, tone = "neutral", icon, sub, class: c }: { children?: any; tone?: Tone; icon?: string; sub?: any; class?: string }) {
  const ic = icon ?? toneIcon[tone];
  return (
    <header data-aui="lead" class={cx("flex items-start gap-2.5 pt-1", c)}>
      {ic && (
        <span class={cx("mt-[3px] shrink-0", ink[tone])}>
          <Icon name={ic} size={24} />
        </span>
      )}
      <div class="min-w-0 flex-1">
        <h1 class="text-title font-strong tracking-[-0.01em] text-pretty">{children}</h1>
        {sub && <p class="mt-1 text-meta text-fg2">{sub}</p>}
      </div>
    </header>
  );
}

/** Key figure: 32 px value (+ unit), short label above, optional relative change below. ≤ 3 per card. */
export function Big({ value, unit, label, delta, tone, small, class: c }: { value: any; unit?: string; label: any; delta?: { text: any; tone?: Tone; dir?: "up" | "down" }; tone?: Tone; /** 26 px, for a second figure inside a card */ small?: boolean; class?: string }) {
  return (
    <div data-aui="big" class={cx("min-w-0", c)}>
      <div class="text-meta text-fg2">{label}</div>
      <div class={cx("flex items-baseline gap-1 tabular-nums", tone && tone !== "neutral" && ink[tone])}>
        <span class={cx(small ? "text-[26px] leading-8" : "text-figure", "font-strong tracking-[-0.02em]")}>{value}</span>
        {unit && <span class="text-body text-fg2">{unit}</span>}
      </div>
      {delta && (
        <div class={cx("flex items-center gap-0.5 text-meta", ink[delta.tone ?? "neutral"])}>
          {delta.dir && <Icon name={delta.dir === "up" ? "arrow-up-right" : "arrow-down-right"} size={15} />}
          {delta.text}
        </div>
      )}
    </div>
  );
}

/**
 * List row, ≥ 56 px: optional icon tile, title (2-line clamp) + subtitle, one thing on the right, optional chevron.
 * Tappable with `push` (opens a sub-page), `href`, or `onPress` (server action). `menu` = long-press menu id.
 */
export function Item({ icon, iconTone, title, sub, right, chevron, tone, href, onPress, push, menu, action, confirm, lead, class: c }: { icon?: string; iconTone?: Tone; title: any; sub?: any; right?: any; chevron?: boolean; tone?: Tone; href?: string; onPress?: Handler; /** [param, id] of a <Push> */ push?: [string, string]; menu?: string; action?: string; confirm?: string; /** custom thing before the title (e.g. a mini gauge) */ lead?: any; class?: string }) {
  const tap = !!(href || onPress || push);
  // an array, not <>…</> (see MoreLink)
  const body = [
    lead,
    icon && (
      <span class={cx("grid size-9 shrink-0 place-items-center rounded-[10px]", soft[iconTone ?? "neutral"])}>
        <Icon name={icon} size={18} />
      </span>
    ),
    <span class="block min-w-0 flex-1">
      <span class={cx("line-clamp-2 text-body", tone && tone !== "neutral" && ink[tone])}>{title}</span>
      {sub && <span class="block truncate text-meta text-fg2">{sub}</span>}
    </span>,
    right != null && right !== false && <span class="shrink-0 text-right text-body tabular-nums">{right}</span>,
    (chevron ?? (!!push || !!href)) && <Icon name="chevron-right" size={18} class="shrink-0 text-fg3" />,
  ];
  const cls = cx("aui-item flex min-h-14 w-full items-center gap-3 py-2 text-left", tap && "cursor-pointer", c);
  const m = menu ? { "data-aui-menu": menu } : {};
  if (push)
    return (
      <a data-aui="item" class={cls} href={hashLink(push[0], push[1])} data-aui-push={`${push[0]}=${push[1]}`} {...m}>
        {body}
      </a>
    );
  if (href)
    return (
      <a data-aui="item" class={cls} href={href} {...m}>
        {body}
      </a>
    );
  if (onPress)
    return (
      <button data-aui="item" type="button" class={cls} onClick={onPress} action={action ?? (typeof title === "string" ? title : undefined)} confirm={confirm} {...m}>
        {body}
      </button>
    );
  return (
    <div data-aui="item" class={cls} {...m}>
      {body}
    </div>
  );
}

/** Rows with hairline dividers. Put it in a padded <Card>; <Swipe> rows reach the card edges. */
export function Items({ children, class: c }: { children?: any; class?: string }) {
  return (
    <div data-aui="items" class={cx("aui-items flex flex-col", c)}>
      {children}
    </div>
  );
}

/** "全部 N 个 ›" under a short list: opens a sub-page (`push`), a URL (`href`) or runs a server action (`onPress`). */
export function MoreLink({ children, href, push, onPress, action, class: c }: { children?: any; href?: string; push?: [string, string]; onPress?: Handler; action?: string; class?: string }) {
  const cls = cx("flex h-11 w-full items-center justify-center gap-1 text-body text-accent-ink", c);
  // an array, not <>…</>: the declaration build (classic JSX, tsconfig.types.json) rejects a fragment held in a const here
  const body = [children, <Icon name="chevron-right" size={16} />];
  if (push)
    return (
      <a data-aui="more" class={cls} href={hashLink(push[0], push[1])} data-aui-push={`${push[0]}=${push[1]}`}>
        {body}
      </a>
    );
  if (href)
    return (
      <a data-aui="more" class={cls} href={href}>
        {body}
      </a>
    );
  return (
    <button data-aui="more" type="button" class={cls} onClick={onPress} action={action}>
      {body}
    </button>
  );
}

/** The one "数据说明 ⓘ" entry at the bottom of a page; tapping opens a panel with sources and definitions (`children`). */
export function InfoLink({ title, children, class: c }: { title?: any; children?: any; class?: string }) {
  const t = title ?? L("About this data", "数据说明");
  return (
    <div data-aui="info" class={cx("aui-info flex justify-center", c)}>
      <button type="button" class="inline-flex h-11 items-center gap-1.5 px-2 text-meta text-fg2" data-aui-info="">
        <Icon name="info" size={15} />
        {t}
      </button>
      <div class="aui-info-body" hidden>
        <div class="aui-info-title">{t}</div>
        <div class="flex flex-col gap-3 text-body text-fg2">{children}</div>
      </div>
    </div>
  );
}

/** Small amber tag for snapshot / stale data ("快照 4 小时前"). Only on data that is not live. */
export function SnapTag({ children, icon = "archive", class: c }: { children?: any; icon?: string; class?: string }) {
  return (
    <span data-aui="snaptag" class={cx("inline-flex h-6 items-center gap-1 rounded-full px-2 text-meta font-med whitespace-nowrap", soft.warn, c)}>
      <Icon name={icon} size={13} />
      {children}
    </span>
  );
}
