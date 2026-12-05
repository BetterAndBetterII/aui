/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Overlays: Dialog, AlertDialog, Popover, Tooltip, HoverCard. Server-rendered like everything else; whether one is open
// is browser state (client-overlay.js) — re-renders keep it, nothing is logged unless a button inside runs an action.
// Dialogs are native <dialog> elements opened with showModal() (top layer: never clipped by a card); popovers use the
// native popover attribute (light dismiss, Esc) and are positioned next to their trigger by the browser module.
import { h, Fragment, type ActionEvent } from "./jsx";
import { lang } from "./i18n";
import { cx, Icon, ink, type Tone, type ButtonTone } from "./components";

void Fragment;
const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);
type Handler = (ev: ActionEvent) => unknown;

/** "edit-1" → a DOM-safe id fragment */
const safe = (s: string) => String(s).replace(/[^\w-]/g, "_");

// ---------------------------------------------------------------- Dialog

export interface DialogProps {
  /** stable id: <DialogTrigger for={id}> opens it, `#dialog=<id>` in the URL opens it on load */
  id: string;
  title?: any;
  description?: any;
  children?: any;
  /** shown at the bottom (buttons). Wrap a button in <DialogClose> to close the dialog when it is tapped. */
  footer?: any;
  /** inline trigger, rendered where the Dialog is (e.g. a <Button>); a tap opens the dialog */
  trigger?: any;
  /** width on wide screens: sm 400 · md 520 (default) · lg 720 · xl 960 */
  size?: "sm" | "md" | "lg" | "xl";
  /** phones (< 640 px): bottom sheet (default) or a centered dialog (`false`) */
  sheet?: boolean;
  /** open it from the server: the browser opens the dialog whenever this turns true (and closes it when false) */
  open?: boolean;
  /** close after a form inside it was submitted successfully (default true) */
  closeOnSubmit?: boolean;
  /** server callback when the human closes it (×, Esc, backdrop, <DialogClose>); logged as `<id>:close` */
  onClose?: Handler;
  /** no × in the corner */
  hideClose?: boolean;
  class?: string;
}

/**
 * Modal dialog for any content (forms, details, previews). Phones: a bottom sheet (drag-free, max 90 % height, its body
 * scrolls); ≥ 640 px: centered. Open with `trigger`, a <DialogTrigger for={id}>, `#dialog=<id>` or `open`.
 * Esc, the backdrop and × close it. Open / closed is per browser (not logged) unless `onClose` is given.
 */
export function Dialog({ id, title, description, children, footer, trigger, size = "md", sheet = true, open, closeOnSubmit = true, onClose, hideClose, class: c }: DialogProps) {
  const did = `aui-dlg-${safe(id)}`;
  return (
    <>
      {trigger != null && <DialogTrigger for={id}>{trigger}</DialogTrigger>}
      <dialog id={did} data-aui="dialog" class={cx("aui-dlg", c)} data-aui-dialog={id} data-size={size} data-sheet={sheet ? "" : undefined} data-open={open ? "" : undefined} data-submit-close={closeOnSubmit ? "" : undefined} data-aui-own="open" aria-labelledby={title ? `${did}-t` : undefined} aria-describedby={description ? `${did}-d` : undefined}>
        <div class="aui-dlg-grip" aria-hidden="true" />
        {(title || description || !hideClose) && (
          <div class="aui-dlg-head">
            <div class="min-w-0 flex-1">
              {title && (
                <h2 id={`${did}-t`} class="aui-dlg-title">
                  {title}
                </h2>
              )}
              {description && (
                <p id={`${did}-d`} class="aui-dlg-desc">
                  {description}
                </p>
              )}
            </div>
            {!hideClose && (
              <button type="button" class="aui-dlg-x" data-aui-dialog-close="" aria-label={L("Close", "关闭")}>
                <span>
                  <Icon name="x" size={16} />
                </span>
              </button>
            )}
          </div>
        )}
        {children != null && <div class="aui-dlg-body">{children}</div>}
        {footer && <div class="aui-dlg-foot">{footer}</div>}
        {onClose && <button type="button" hidden data-aui-dialog-onclose="" onClick={onClose} action={`${id}:close`} aria-label={L("Close", "关闭")} />}
      </dialog>
    </>
  );
}

/** Wrap any element (a Button, a row) so a tap opens the <Dialog id>. */
export function DialogTrigger({ for: target, children, class: c }: { for: string; children?: any; class?: string }) {
  return (
    <span class={cx("aui-dlg-trigger", c)} data-aui-dialog-open={target}>
      {children}
    </span>
  );
}

/** Wrap a button inside a Dialog: tapping it closes the dialog (its own action, if any, still runs). */
export function DialogClose({ children, class: c }: { children?: any; class?: string }) {
  return (
    <span class={cx("aui-dlg-closer", c)} data-aui-dialog-close="">
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- AlertDialog

export interface AlertDialogProps {
  id: string;
  /** the question, one sentence: "Delete 3 old branches?" */
  title: any;
  /** what happens, and whether it can be undone */
  description?: any;
  children?: any;
  /** the action button's word, e.g. "Delete" (default "Continue") */
  action?: string;
  /** server callback of the action button; the dialog closes when it succeeds */
  onAction: Handler;
  /** action-log name (default `<id>`) */
  name?: string;
  /** cancel button word (default "Cancel") */
  cancel?: string;
  /** server callback when cancelled (logged as `<id>:cancel`); without it cancelling is browser-only */
  onCancel?: Handler;
  /** danger = red action + warning icon (default), primary = accent */
  tone?: "danger" | "primary" | "good";
  icon?: string;
  trigger?: any;
  open?: boolean;
  class?: string;
}

/**
 * A short confirmation that interrupts: title + description + Cancel / action. Phones: bottom sheet with full-width
 * buttons (thumb zone); wide screens: a small centered dialog. The action is an ordinary logged server action.
 */
export function AlertDialog({ id, title, description, children, action, onAction, name, cancel, onCancel, tone = "danger", icon, trigger, open, class: c }: AlertDialogProps) {
  const did = `aui-dlg-${safe(id)}`;
  const t: Tone = tone === "danger" ? "bad" : tone === "good" ? "good" : "info";
  const btn: ButtonTone = tone === "danger" ? "danger" : tone === "good" ? "good" : "primary";
  return (
    <>
      {trigger != null && <DialogTrigger for={id}>{trigger}</DialogTrigger>}
      <dialog id={did} data-aui="alertdialog" role="alertdialog" class={cx("aui-dlg aui-adlg", c)} data-aui-dialog={id} data-size="sm" data-sheet="" data-open={open ? "" : undefined} data-aui-own="open" aria-labelledby={`${did}-t`} aria-describedby={description ? `${did}-d` : undefined}>
        <div class="aui-dlg-grip" aria-hidden="true" />
        <div class="aui-adlg-main">
          <span class={cx("aui-adlg-ic", ink[t])} data-tone={t}>
            <Icon name={icon ?? (tone === "danger" ? "triangle-exclamation-point" : tone === "good" ? "circle-check" : "info")} size={22} />
          </span>
          <div class="min-w-0 flex-1">
            <h2 id={`${did}-t`} class="aui-dlg-title">
              {title}
            </h2>
            {description && (
              <p id={`${did}-d`} class="aui-dlg-desc">
                {description}
              </p>
            )}
            {children != null && <div class="mt-3">{children}</div>}
          </div>
        </div>
        <div class="aui-adlg-btns">
          {onCancel ? (
            <button type="button" class="aui-adlg-btn" data-aui-dialog-close="" onClick={onCancel} action={`${id}:cancel`}>
              {cancel ?? L("Cancel", "取消")}
            </button>
          ) : (
            <button type="button" class="aui-adlg-btn" data-aui-dialog-close="">
              {cancel ?? L("Cancel", "取消")}
            </button>
          )}
          <button type="button" class="aui-adlg-btn" data-tone={btn} data-aui-dialog-ok="" onClick={onAction} action={name ?? id} data-aui-danger={tone === "danger" ? "" : undefined}>
            <span class="aui-spin-slot">
              <Icon name="loader-circle" size={16} class="spin" />
            </span>
            {action ?? L("Continue", "继续")}
          </button>
        </div>
      </dialog>
    </>
  );
}

// ---------------------------------------------------------------- Popover / Tooltip / HoverCard

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";

interface FloatProps {
  /** the element that opens it (any JSX; plain text gets a dotted underline) */
  trigger?: any;
  children?: any;
  /** preferred side; flips when there is no room (default bottom, Tooltip top) */
  side?: Side;
  align?: Align;
  /** max width in px (default 320 · Tooltip 240 · HoverCard 300) */
  width?: number;
  class?: string;
}

function Float({ kind, mode, trigger, children, side, align, width, title, class: c, label }: FloatProps & { kind: "popover" | "tooltip" | "hovercard"; mode: "click" | "hover"; title?: any; label?: string }) {
  const plain = typeof trigger === "string" || typeof trigger === "number";
  return (
    <span data-aui={kind} class={cx("aui-flt", c)} data-mode={mode}>
      <span class={cx("aui-flt-t", plain && "aui-flt-u")} data-aui-flt-trigger="" tabindex={plain ? "0" : undefined} role={plain && mode === "click" ? "button" : undefined} aria-haspopup={mode === "click" ? "dialog" : undefined} aria-label={label}>
        {trigger}
      </span>
      <span popover="manual" class={cx("aui-fpop", `aui-fpop-${kind}`)} data-side={side ?? (kind === "tooltip" ? "top" : "bottom")} data-align={align ?? "center"} role={kind === "tooltip" ? "tooltip" : "dialog"} style={width ? { maxWidth: `min(${width}px, calc(100vw - 16px))` } : undefined}>
        {title && <span class="aui-fpop-title">{title}</span>}
        {children}
      </span>
    </span>
  );
}

/**
 * Rich floating panel anchored to its trigger: a tap / click opens it, a tap outside or Esc closes it. Content is
 * server-rendered and stays live; buttons inside are ordinary actions. Phones and desktop behave the same (tap).
 */
export function Popover(p: FloatProps & { title?: any }) {
  return <Float kind="popover" mode="click" {...p} />;
}

/**
 * Short hint for a control or term. Desktop: on hover / keyboard focus. Phones: tap to show, tap elsewhere to hide.
 * `content` is the hint (text or small JSX); `children` the thing it explains.
 */
export function Tooltip({ content, children, side, align, width, class: c }: { content: any; children?: any; side?: Side; align?: Align; width?: number; class?: string }) {
  return (
    <Float kind="tooltip" mode="hover" trigger={children} side={side} align={align} width={width ?? 240} class={c}>
      {content}
    </Float>
  );
}

/**
 * Preview card for a person, link or item (e.g. an @mention): desktop shows it after hovering 400 ms and keeps it
 * while the pointer is over the card; phones open it with a tap (a link inside the trigger then needs a second tap).
 * Inline in text: put it in a <div> / <span>, not a <p> — HTML ends a <p> at the first block inside the card.
 */
export function HoverCard(p: FloatProps) {
  return <Float kind="hovercard" mode="hover" {...p} width={p.width ?? 300} />;
}
