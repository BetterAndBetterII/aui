// Server-side JSX runtime. JSX evaluates eagerly into a plain tree; nothing runs in the browser.

export type Child = VNode | string | number | boolean | null | undefined | Child[];

export interface ElementNode {
  kind: "el";
  tag: string;
  props: Record<string, any>;
  children: Child[];
}
export interface RawNode {
  kind: "raw";
  html: string;
  tag: string;
  props: Record<string, any>;
}
export type VNode = ElementNode | RawNode;

// typed `any`: with classic JSX (tsconfig.types.json) the checker treats it as the <>…</> factory and a bare symbol
// type is "not callable" (TS2604, reported nondeterministically by tsgo across files)
export const Fragment: any = Symbol.for("aui.fragment");

export type Component<P = any> = (props: P) => Child;

export function jsx(type: any, props: Record<string, any> | null, _key?: any): any {
  const p = props ?? {};
  if (type === Fragment) return p.children ?? null;
  if (typeof type === "function") return type(p);
  const { children, ...rest } = p;
  return { kind: "el", tag: String(type), props: rest, children: children === undefined ? [] : [children] } satisfies ElementNode;
}
export const jsxs = jsx;
export const jsxDEV = jsx;

/** Classic pragma helper, used internally: h(tag, props, ...children). */
export function h(type: any, props: Record<string, any> | null, ...children: Child[]): any {
  const p = { ...(props ?? {}) };
  if (children.length) p.children = children.length === 1 ? children[0] : children;
  return jsx(type, p);
}

/** Insert trusted HTML (e.g. rendered markdown) as a single unit, wrapped in `tag`. */
export function raw(html: string, tag = "div", props: Record<string, any> = {}): RawNode {
  return { kind: "raw", html, tag, props };
}

type Handler<E = any> = (event: E) => unknown;

export interface ActionEvent {
  /** Value of the control (radio/select/checkbox/input) */
  value?: any;
  /** Form values for onSubmit */
  values?: Record<string, any>;
  /** Action log sequence number */
  seq: number;
  /** In an `onUndo` callback: seq of the action being taken back */
  undoes?: number;
}

interface BaseProps {
  class?: string;
  className?: string;
  id?: string;
  style?: string | Record<string, string | number>;
  title?: string;
  children?: any;
  /** Name recorded in the action log (defaults to `name`, aria-label or text). */
  action?: string;
  /** Ask the human to confirm before the server callback runs. */
  confirm?: string;
  onClick?: Handler<ActionEvent>;
  onChange?: Handler<ActionEvent>;
  onSubmit?: Handler<ActionEvent>;
  onDrop?: Handler<ActionEvent>;
  /** Undo window: after the action the browser shows「撤销」for `undoMs` (default 5000); tapping it runs this.
   *  `aui wait` hands the action to Agents only after the window, and never if it was undone. */
  onUndo?: Handler<ActionEvent>;
  undoMs?: number;
  /** toast text, default「已选「…」」*/
  undoText?: string;
  /** log name of the undo action (default "undo:<action name>") */
  undoAction?: string;
  [attr: string]: any;
}

export declare namespace JSX {
  type Element = any;
  interface ElementChildrenAttribute {
    children: {};
  }
  interface IntrinsicElements {
    [tag: string]: BaseProps;
  }
}
