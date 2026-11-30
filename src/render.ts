// Normalize a JSX tree, serialize it to HTML, register event handlers by stable path, and diff trees.
import type { Child } from "./jsx";

/** Classes of the page container rendered by the server shell (must always be in the CSS). */
export const ROOT_CLASS = "mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pt-3 pb-16";
/** Classes used by the server shell (error card, placeholders); always compiled into page CSS. */
export const SHELL_CLASSES = "flex items-start gap-2.5 rounded-ctl bg-bad-soft px-3.5 py-3 text-bad-ink mt-px min-w-0 flex-1 text-body font-strong mt-0.5 text-meta mt-2 font-med overflow-x-auto rounded-lg bg-card/60 p-2.5 font-mono text-[11.5px] leading-5 text-fg2 inline-flex h-8 items-center gap-1.5 bg-card/70 px-3 icon spin p-8 text-center text-fg3";
/** Page container for `export const wide = true` (dashboards on desktop). */
export const ROOT_CLASS_WIDE = "mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-3 pb-16 lg:px-6";

export type NNode = NEl | string;
export interface NEl {
  tag: string;
  attrs: [string, string][];
  children: NNode[];
  raw?: string; // trusted inner HTML
  key: string; // tag + serialized attrs, for quick comparison
}

export interface HandlerInfo {
  fn: (ev: any) => unknown;
  kind: "click" | "change" | "submit" | "drop" | "undo";
  name: string;
  label: string;
  confirm?: string;
  /** the element also has `onUndo`: the action gets an undo window of this many ms (recorded as `settle`) */
  undoMs?: number;
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const EVENT_PROPS: Record<string, HandlerInfo["kind"]> = { onClick: "click", onPress: "click", onChange: "change", onPick: "change", onSubmit: "submit", onDrop: "drop", onUndo: "undo" };
/** Undo window props (with `onUndo`): rendered as data-aui-undo-* for the browser, never as plain attributes. */
const UNDO_PROPS = new Set(["undoMs", "undoText", "undoAction"]);
export const UNDO_MS = 5000;

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function styleToString(s: any): string {
  if (typeof s === "string") return s;
  return Object.entries(s)
    .filter(([, v]) => v != null && v !== false)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}:${v}`)
    .join(";");
}

export interface RenderOut {
  root: NEl;
  handlers: Map<string, HandlerInfo>;
  classes: Set<string>;
}

function textOf(c: any): string {
  if (c == null || c === false || c === true) return "";
  if (typeof c === "string" || typeof c === "number") return String(c);
  if (Array.isArray(c)) return c.map(textOf).join("");
  if (c.kind === "el") return c.children.map(textOf).join("");
  return "";
}

export function normalize(tree: Child, rootAttrs: [string, string][] = []): RenderOut {
  const handlers = new Map<string, HandlerInfo>();
  const classes = new Set<string>();

  function el(tag: string, props: Record<string, any>, kids: Child[], path: string, rawHtml?: string): NEl {
    tag = tag.toLowerCase();
    const attrs: [string, string][] = [];
    let confirm: string | undefined;
    if (typeof props.confirm === "string") confirm = props.confirm;
    const undoMs = typeof props.onUndo === "function" ? Math.max(500, Number(props.undoMs) || UNDO_MS) : undefined;
    for (const [k0, v] of Object.entries(props)) {
      if (k0 === "key" || k0 === "ref" || k0 === "action" || k0 === "confirm" || k0 === "dangerouslySetInnerHTML") continue;
      if (UNDO_PROPS.has(k0)) continue;
      if (v == null || v === false) continue;
      if (k0 in EVENT_PROPS && typeof v === "function") {
        const kind = EVENT_PROPS[k0]!;
        const id = `${path}${kind[0]}`;
        const label = String(props["aria-label"] ?? (kind === "click" || kind === "undo" ? textOf(kids).trim().slice(0, 80) : "") ?? "") || String(props.action ?? props.name ?? tag);
        const main = String(props.action ?? props.name ?? label);
        // the undo of action "x" is logged as "undo:x" unless the page names it (undoAction)
        const name = kind === "undo" ? String(props.undoAction ?? `undo:${main}`) : main;
        handlers.set(id, { fn: v, kind, name, label, confirm: kind === "undo" ? undefined : confirm, ...(undoMs && kind !== "undo" ? { undoMs } : {}) });
        attrs.push([`data-aui-${kind}`, id]);
        // forms and undoable controls carry their log name: queued resends ask for it by name (worker: `expect`)
        if ((kind === "submit" || undoMs || props.action != null) && kind !== "undo") attrs.push(["data-aui-name", name]);
        if (kind === "undo") {
          attrs.push(["data-aui-undo-ms", String(undoMs)]);
          if (props.undoText != null) attrs.push(["data-aui-undo-text", String(props.undoText)]);
          attrs.push(["data-aui-undo-name", name]);
        }
        continue;
      }
      if (typeof v === "function") continue;
      let k = k0 === "className" ? "class" : k0 === "htmlFor" ? "for" : k0;
      if (k === "class") {
        const cls = String(v).trim().split(/\s+/).filter(Boolean);
        for (const c of cls) classes.add(c);
        const prev = attrs.find((a) => a[0] === "class");
        if (prev) prev[1] = (prev[1] + " " + cls.join(" ")).trim();
        else attrs.push(["class", cls.join(" ")]);
        continue;
      }
      if (k === "style") {
        attrs.push(["style", styleToString(v)]);
        continue;
      }
      attrs.push([k, v === true ? "" : String(v)]);
    }
    if (confirm) attrs.push(["data-aui-confirm", confirm]);
    if (props.dangerouslySetInnerHTML?.__html != null) rawHtml = String(props.dangerouslySetInnerHTML.__html);
    const children: NNode[] = [];
    if (rawHtml == null && !VOID.has(tag)) {
      let flat: Child[] = [];
      const pushAll = (c: Child) => {
        if (Array.isArray(c)) c.forEach(pushAll);
        else flat.push(c);
      };
      kids.forEach(pushAll);
      // browsers insert <tbody>; mirror that so client paths line up
      if (tag === "table" && flat.some((c: any) => c && c.kind === "el" && c.tag === "tr")) {
        flat = [{ kind: "el", tag: "tbody", props: {}, children: flat } as any];
      }
      for (const c of flat) {
        if (c == null || c === false || c === true || c === "") continue;
        if (typeof c === "string" || typeof c === "number") {
          const s = String(c);
          const last = children[children.length - 1];
          if (typeof last === "string") children[children.length - 1] = last + s;
          else children.push(s);
          continue;
        }
        const idx = children.length;
        const p = `${path}${idx}.`;
        if ((c as any).kind === "raw") {
          const r = c as any;
          children.push(el(r.tag, r.props, [], p, r.html));
        } else if ((c as any).kind === "el") {
          const e = c as any;
          children.push(el(e.tag, e.props, e.children, p));
        } else {
          children.push(String(c));
        }
      }
    }
    const key = tag + " " + attrs.map(([k, v]) => `${k}=${v}`).join("\u0001") + (rawHtml != null ? "\u0002" + rawHtml : "");
    return { tag, attrs, children, raw: rawHtml, key };
  }

  const root = el("main", Object.fromEntries(rootAttrs), [tree], "");
  return { root, handlers, classes };
}

export function toHtml(n: NNode, out: string[] = []): string {
  if (typeof n === "string") {
    out.push(esc(n));
    return "";
  }
  out.push("<", n.tag);
  for (const [k, v] of n.attrs) out.push(" ", k, '="', esc(v), '"');
  out.push(">");
  if (VOID.has(n.tag)) return "";
  if (n.raw != null) out.push(n.raw);
  else for (const c of n.children) toHtml(c, out);
  out.push("</", n.tag, ">");
  return "";
}

export function html(n: NNode): string {
  const out: string[] = [];
  toHtml(n, out);
  return out.join("");
}

export function innerHtml(n: NEl): string {
  const out: string[] = [];
  if (n.raw != null) return n.raw;
  for (const c of n.children) toHtml(c, out);
  return out.join("");
}

export interface PatchOp {
  p: number[]; // childNodes index path from root
  t: string; // expected tagName (upper case) for sanity checking on the client
  h: string; // replacement outer HTML
}

/** Returns ops replacing changed subtrees, or null if the root itself must be replaced. */
export function diff(a: NEl, b: NEl): PatchOp[] | null {
  const ops: PatchOp[] = [];
  function same(x: NEl, y: NEl): boolean {
    // shallow compatibility: same element, same attrs, same child shape and texts
    if (x.key !== y.key || x.children.length !== y.children.length) return false;
    for (let i = 0; i < x.children.length; i++) {
      const xc = x.children[i]!, yc = y.children[i]!;
      if (typeof xc === "string" || typeof yc === "string") {
        if (xc !== yc) return false;
      } else if (xc.tag !== yc.tag) return false;
    }
    return true;
  }
  function walk(x: NEl, y: NEl, path: number[]) {
    for (let i = 0; i < x.children.length; i++) {
      const xc = x.children[i]!, yc = y.children[i]!;
      if (typeof xc === "string" || typeof yc === "string") continue;
      const p = [...path, i];
      if (same(xc, yc)) walk(xc, yc, p);
      else ops.push({ p, t: yc.tag.toUpperCase(), h: html(yc) });
    }
  }
  if (!same(a, b)) return null;
  walk(a, b, []);
  return ops;
}
