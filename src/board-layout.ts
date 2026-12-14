// Board layout engine (pure, no JSX): whiteboard-style architecture boards in the "diagram-style" spec.
// Nodes sit on a grid (`rows`), zones (frames) wrap groups of nodes and nest, gaps grow to fit zone insets and edge
// labels, edges are routed orthogonally (straight / L / Z / U-shaped loops / junctions) around boxes and titles, edge
// labels sit in capsules that split the line, and lintBoard() checks the result (diagonals, overlaps, lines through
// boxes or titles, capsules on frames, text density, size).
//
// Everything here is deterministic and runs on the server at render time; results are memoised by input.

export type BoardKind = "st" | "core" | "plain" | "green" | "todo" | "salmon";
export type BoardShape = "rounded" | "database" | "diamond";
export type BoardSide = "top" | "right" | "bottom" | "left";
export type BoardChange = "added" | "changed" | "removed";
export type BoardBadgeTone = "good" | "warn" | "bad" | "info" | "neutral" | "star";

export interface BoardNode {
  id: string;
  /** title of the box (wraps; keep it ≤ 2 lines) */
  label: string;
  /** colour role: st (the one protagonist), core (1–2 key platforms), plain (existing / external), green (talks to the
   *  protagonist directly), todo (not done / optional), salmon (secondary group / executor / partner). Default plain. */
  kind?: BoardKind;
  shape?: BoardShape;
  /** up to 5 bullet lines under the title (each wraps by CJK / Latin width, never truncated) */
  lines?: string[];
  /** circled number at the top-left corner (①…) */
  num?: number;
  /** small pill on the top edge: status ("已合入", "P0") or "★" */
  badge?: string;
  badgeTone?: BoardBadgeTone;
  /** lucide icon before the title */
  icon?: string;
  /** person: initials avatar before the title (the name or its initials) */
  avatar?: string;
  /** BoardDeck: id of the sub-board this box drills into (a "+" corner hint is drawn) */
  drill?: string;
  /** BoardDeck / page: id of a detail drawer (<Push param="detail" id>) opened by a tap */
  detail?: string;
  /** plain link opened by a tap */
  href?: string;
  /** fixed outer width in px (text wraps inside) */
  w?: number;
  /** max text width before wrapping (default 196) */
  maxW?: number;
  /** layer ids this box is shown in (BoardDeck / Board layer switch); default: every layer */
  layers?: string[];
  /** what changed (diff layer marks; the "only changes" filter keeps these lit) */
  change?: BoardChange;
  /** hover text */
  tip?: string;
}

export interface BoardEdge {
  from: string;
  to: string;
  /** text on the line, drawn in a capsule that splits the line (A — capsule → B) */
  label?: string;
  /** "loop": U-shaped return line around the outside of both boxes on `loopSide` (default bottom) */
  route?: "auto" | "loop";
  loopSide?: BoardSide;
  /** force the side the line leaves / enters by */
  fromSide?: BoardSide;
  toSide?: BoardSide;
  /** edges sharing a junction id merge (same `to`) or fan out (same `from`) at one dot */
  junction?: string;
  /** arrow heads on both ends */
  both?: boolean;
  /** capsule in the todo colour (not done yet) */
  todo?: boolean;
  /** override the automatic colour: green solid touches the protagonist (st), blue dashed otherwise */
  color?: "green" | "blue";
  dashed?: boolean;
  layers?: string[];
  change?: BoardChange;
}

export interface BoardZone {
  id: string;
  label: string;
  /** member node ids and nested zone ids */
  nodes: string[];
  /** title corner: top-left (default) or bottom-left (when lines enter from the top) */
  pos?: "top" | "bottom";
  layers?: string[];
  change?: BoardChange;
  drill?: string;
  detail?: string;
}

export interface BoardSpec {
  /** the grid: one array per row, node ids by column; null / "" = empty cell; repeating an id spans cells */
  rows: (string | null | undefined)[][];
  nodes: BoardNode[];
  edges?: BoardEdge[];
  zones?: BoardZone[];
  /** heading drawn on the board (top-left) */
  title?: string;
  subtitle?: string;
  /** legend row at the bottom (default on); an object renames entries: { st: "本人", core: "平台" } */
  legend?: boolean | Partial<Record<string, string>>;
  /** one green sentence under the legend */
  conclusion?: string;
  /** minimum gaps between boxes (default col 80, row 56; they grow for frames and labels) */
  gap?: { col?: number; row?: number };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Pt = [number, number];

export interface PlacedNode extends Omit<BoardNode, "w">, Box {
  /** the fixed width the node asked for (BoardNode.w) */
  fixedW?: number;
  kind: BoardKind;
  shape: BoardShape;
  c0: number;
  c1: number;
  r0: number;
  r1: number;
  /** wrapped title / body lines and their font */
  title: string[];
  body: string[];
  font: number;
  weight: number;
  lh: number;
  /** outer box incl. corner badges (for overlap checks) */
  outer: Box;
}
export interface PlacedZone extends BoardZone, Box {
  depth: number;
  parent?: string;
  /** title text box */
  tbox: Box;
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}
export interface Capsule extends Box {
  lines: string[];
  /** index of the route segment it sits on */
  seg: number;
}
export interface PlacedEdge extends BoardEdge {
  i: number;
  /** full route, first point on the `from` box, last on the `to` box (or at a junction dot) */
  pts: Pt[];
  /** drawn pieces: [before capsule, after capsule] or [whole] (a junction trunk is drawn by one edge of its group) */
  parts: Pt[][];
  /** the stretch this edge draws (whole route, or its junction branch) */
  draw: Pt[];
  cap?: Capsule;
  green: boolean;
  dash: boolean;
  /** arrow at the end of the last part / at the start of the first part */
  headEnd: boolean;
  headStart: boolean;
  ok: boolean;
}
export interface Junction {
  id: string;
  x: number;
  y: number;
  green: boolean;
}
export interface LegendItem {
  key: string;
  label: string;
  swatch: "box" | "line" | "dash" | "db" | "diamond" | "dot" | "chg";
  kind?: BoardKind;
  change?: BoardChange;
}
export interface BoardIssue {
  level: "error" | "warn" | "info";
  code: string;
  msg: string;
  ids?: string[];
}
export interface BoardLayout {
  width: number;
  height: number;
  nodes: PlacedNode[];
  zones: PlacedZone[];
  edges: PlacedEdge[];
  junctions: Junction[];
  legend: { items: LegendItem[]; rows: { x: number; item: LegendItem; w: number }[][]; y: number; conclusion: string[]; cy: number; h: number };
  title?: { text: string; sub?: string; h: number };
  issues: BoardIssue[];
  /** layer ids used by any element */
  layers: string[];
  spec: BoardSpec;
}

// ---------------------------------------------------------------- style constants (diagram-style)

export const KIND_FONT: Record<BoardKind, { size: number; weight: number }> = {
  st: { size: 15, weight: 700 },
  core: { size: 17, weight: 700 },
  plain: { size: 14, weight: 500 },
  green: { size: 14, weight: 500 },
  todo: { size: 14, weight: 500 },
  salmon: { size: 14, weight: 500 },
};
const SHAPE_FONT = 13;
const BODY_FONT = 12;
const BODY_LH = 17;
const PAD_X = 14;
const PAD_Y = 10;
const ICON_W = 24;
const ZONE_PAD = 30;
const ZONE_TITLE_FONT = 12;
/** zone side with the title: 8 above the title + 16 title line + ≥ 8 to the nodes, rounded up */
const ZONE_TITLE_INSET = 34;
export const CAP_FONT = 11;
const CAP_LH = 14;
export const CAP_H = 32;
const CAP_MAX_W = 132;
const NODE_CLEAR = 5;
const LEGEND_FONT = 12;

// ---------------------------------------------------------------- text measuring and wrapping

/** Approximate advance width of one character in em (sans-serif UI fonts; errs on the wide side). */
export function charEm(ch: string): number {
  const c = ch.codePointAt(0)!;
  if (c >= 0x1f000 || (c >= 0x2600 && c <= 0x27bf)) return 1.15; // emoji, symbols
  if ((c >= 0x2e80 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef) || (c >= 0x3000 && c <= 0x303f) || (c >= 0x2460 && c <= 0x24ff) || (c >= 0x2190 && c <= 0x21ff)) return 1;
  if (c === 0x2014 || c === 0x2026) return 1; // — …
  if (c > 0x7f) return 0.62;
  if (ch === " ") return 0.28;
  if ("il.,:;'|!`".includes(ch)) return 0.28;
  if ("fjtrI()[]{}/\\".includes(ch)) return 0.38;
  if ("mwMW@%".includes(ch)) return 0.9;
  if (ch >= "A" && ch <= "Z") return 0.68;
  if (ch >= "0" && ch <= "9") return 0.58;
  if ("-_\"".includes(ch)) return 0.42;
  if ("+=<>~^*#$&?".includes(ch)) return 0.6;
  return 0.56;
}
/** Text width in px at `px` font size (bold is ~6 % wider); includes a 4 % safety margin. */
export function textW(s: string, px: number, weight = 400): number {
  let em = 0;
  for (const ch of s) em += charEm(ch);
  return em * px * (weight >= 600 ? 1.06 : weight >= 500 ? 1.03 : 1) * 1.04;
}
const NO_START = "，。、；：！？）》」』】,.;:!?)]}%";
const isCjk = (ch: string) => charEm(ch) >= 1 && ch.codePointAt(0)! < 0x1f000;
/** Wrap text to lines no wider than `maxW` px: breaks at spaces for Latin words, between CJK characters, never
 *  starts a line with closing punctuation; a word wider than the line is broken by character. */
export function wrapText(s: string, maxW: number, px: number, weight = 400): string[] {
  const text = String(s ?? "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  if (textW(text, px, weight) <= maxW) return [text];
  // tokens: a CJK char, a Latin word (+ trailing punctuation), or a space
  const toks: string[] = [];
  let cur = "";
  for (const ch of text) {
    if (ch === " ") {
      if (cur) toks.push(cur), (cur = "");
      toks.push(" ");
    } else if (isCjk(ch) && !NO_START.includes(ch)) {
      if (cur) toks.push(cur), (cur = "");
      toks.push(ch);
    } else if (NO_START.includes(ch) && !cur && toks.length && toks[toks.length - 1] !== " ") toks[toks.length - 1] += ch;
    else cur += ch;
  }
  if (cur) toks.push(cur);
  const lines: string[] = [];
  let line = "";
  const push = () => {
    const t = line.trim();
    if (t) lines.push(t);
    line = "";
  };
  for (let t of toks) {
    if (t === " ") {
      if (line) line += " ";
      continue;
    }
    if (textW(line + t, px, weight) <= maxW) {
      line += t;
      continue;
    }
    if (line.trim()) push();
    // a single token wider than the line: break it by character
    while (textW(t, px, weight) > maxW && t.length > 1) {
      let k = 1;
      const chars = [...t];
      while (k < chars.length && textW(chars.slice(0, k + 1).join(""), px, weight) <= maxW) k++;
      lines.push(chars.slice(0, k).join(""));
      t = chars.slice(k).join("");
    }
    line = t;
  }
  push();
  return lines;
}

// ---------------------------------------------------------------- geometry helpers

const r1 = (n: number) => Math.round(n * 10) / 10;
export function inflate(b: Box, d: number): Box {
  return { x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d };
}
export function boxesOverlap(a: Box, b: Box, eps = 0.5): boolean {
  return a.x < b.x + b.w - eps && b.x < a.x + a.w - eps && a.y < b.y + b.h - eps && b.y < a.y + a.h - eps;
}
/** Does the axis-parallel segment p→q pass through the inside of box b (touching the border does not count)? */
export function segHitsBox(p: Pt, q: Pt, b: Box, eps = 0.5): boolean {
  const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
  return x1 > b.x + eps && x0 < b.x + b.w - eps && y1 > b.y + eps && y0 < b.y + b.h - eps;
}
const segLen = (p: Pt, q: Pt) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
/** merge consecutive collinear points */
export function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const q: Pt = [r1(p[0]), r1(p[1])];
    const a = out[out.length - 1];
    if (a && Math.abs(a[0] - q[0]) < 0.05 && Math.abs(a[1] - q[1]) < 0.05) continue;
    if (out.length >= 2) {
      const b = out[out.length - 2]!;
      if ((Math.abs(b[0] - a![0]) < 0.05 && Math.abs(a![0] - q[0]) < 0.05) || (Math.abs(b[1] - a![1]) < 0.05 && Math.abs(a![1] - q[1]) < 0.05)) out[out.length - 1] = q;
      else out.push(q);
    } else out.push(q);
  }
  return out;
}

// ---------------------------------------------------------------- node sizing

function nodeFont(n: BoardNode) {
  const shape = n.shape ?? "rounded";
  if (shape !== "rounded") return { size: SHAPE_FONT, weight: 600 };
  return KIND_FONT[n.kind ?? "plain"];
}
const lhOf = (size: number) => Math.round(size * 1.38);

/** natural outer width of a node (before the column makes it wider) */
function naturalW(n: BoardNode): number {
  if (n.w) return n.w;
  const f = nodeFont(n);
  const shape = n.shape ?? "rounded";
  const lead = n.icon || n.avatar ? ICON_W : 0;
  const maxW = n.maxW ?? (shape === "diamond" ? 120 : 196);
  const tw = Math.min(maxW, textW(n.label, f.size, f.weight) + lead);
  const bw = Math.min(maxW, Math.max(0, ...(n.lines ?? []).map((l) => textW(l, BODY_FONT))));
  const inner = Math.ceil(Math.max(tw, bw));
  if (shape === "diamond") return Math.max(116, inner * 2 + 16);
  if (shape === "database") return Math.max(100, inner + 2 * 18);
  return Math.max(92, inner + 2 * PAD_X);
}
/** wrap a node's text for an outer width; returns lines + outer height */
function fitText(n: BoardNode, outerW: number) {
  const f = nodeFont(n);
  const shape = n.shape ?? "rounded";
  const lead = n.icon || n.avatar ? ICON_W : 0;
  let inner = shape === "diamond" ? (outerW - 16) / 2 : shape === "database" ? outerW - 36 : outerW - 2 * PAD_X;
  inner = Math.max(24, inner);
  const title = wrapText(n.label, inner - lead, f.size, f.weight);
  const body: string[] = [];
  for (const l of n.lines ?? []) body.push(...wrapText(l, inner, BODY_FONT));
  const lh = lhOf(f.size);
  const textH = title.length * lh + (body.length ? 4 + body.length * BODY_LH : 0);
  let h: number;
  if (shape === "diamond") h = Math.max(64, textH * 2 + 12);
  else if (shape === "database") h = Math.max(58, textH + 2 * PAD_Y + 16);
  else h = Math.max(44, textH + 2 * PAD_Y);
  return { title, body, font: f.size, weight: f.weight, lh, h: Math.ceil(h), inner };
}

// ---------------------------------------------------------------- the layout

interface GridInfo {
  C: number;
  R: number;
  cells: Map<string, { c0: number; c1: number; r0: number; r1: number }>;
  issues: BoardIssue[];
}
function readGrid(spec: BoardSpec): GridInfo {
  const issues: BoardIssue[] = [];
  const cells = new Map<string, { c0: number; c1: number; r0: number; r1: number }>();
  const count = new Map<string, number>();
  let C = 0;
  spec.rows.forEach((row, r) => {
    C = Math.max(C, row.length);
    row.forEach((id, c) => {
      if (!id) return;
      const b = cells.get(id);
      if (!b) cells.set(id, { c0: c, c1: c, r0: r, r1: r });
      else (b.c0 = Math.min(b.c0, c)), (b.c1 = Math.max(b.c1, c)), (b.r0 = Math.min(b.r0, r)), (b.r1 = Math.max(b.r1, r));
      count.set(id, (count.get(id) ?? 0) + 1);
    });
  });
  for (const [id, b] of cells) {
    const area = (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1);
    if (area !== count.get(id)) issues.push({ level: "error", code: "span-gap", msg: `"${id}" repeats in cells that do not form a rectangle`, ids: [id] });
  }
  return { C, R: spec.rows.length, cells, issues };
}

const memo = new Map<string, BoardLayout>();

/** Lay out a board (memoised by input). */
export function layoutBoard(spec: BoardSpec, lang: "zh" | "en" = "zh"): BoardLayout {
  const key = lang + JSON.stringify(spec);
  const hit = memo.get(key);
  if (hit) return hit;
  let L = attempt(spec, lang, 0, 0);
  // labels that found no clean spot / lines that found no route: widen the gaps and try again (twice at most)
  for (let k = 1; k <= 2 && L.issues.some((i) => i.code === "no-route" || i.code === "capsule-overlap" || i.code === "capsule-on-border" || i.code === "capsule-fit"); k++) {
    const L2 = attempt(spec, lang, 24 * k, 16 * k);
    if (L2.issues.filter((i) => i.level !== "info").length < L.issues.filter((i) => i.level !== "info").length) L = L2;
  }
  if (memo.size > 64) memo.delete(memo.keys().next().value!);
  memo.set(key, L);
  return L;
}

function attempt(spec: BoardSpec, lang: "zh" | "en", extraCol: number, extraRow: number): BoardLayout {
  const issues: BoardIssue[] = [];
  const grid = readGrid(spec);
  issues.push(...grid.issues);
  const { C, R } = grid;
  const byId = new Map<string, BoardNode>();
  for (const n of spec.nodes) {
    if (byId.has(n.id)) issues.push({ level: "error", code: "duplicate-id", msg: `two nodes with id "${n.id}"`, ids: [n.id] });
    byId.set(n.id, n);
  }
  for (const id of grid.cells.keys()) if (!byId.has(id)) issues.push({ level: "error", code: "unknown-id", msg: `rows name "${id}" but no node has that id`, ids: [id] });
  for (const n of spec.nodes) if (!grid.cells.has(n.id)) issues.push({ level: "error", code: "not-placed", msg: `node "${n.id}" is not in rows`, ids: [n.id] });
  const zonesIn = spec.zones ?? [];
  const zoneById = new Map(zonesIn.map((z) => [z.id, z]));

  // ---- zone tree
  const parentOf = new Map<string, string>(); // child (node or zone id) → zone id
  for (const z of zonesIn)
    for (const m of z.nodes) {
      if (!byId.has(m) && !zoneById.has(m)) issues.push({ level: "error", code: "unknown-id", msg: `zone "${z.id}" lists unknown "${m}"`, ids: [z.id, m] });
      else if (parentOf.has(m) && zoneById.has(m)) issues.push({ level: "error", code: "zone-tree", msg: `zone "${m}" is inside two zones`, ids: [m] });
      else if (!parentOf.has(m)) parentOf.set(m, z.id);
    }
  // zone cell rects (union of members; nested zones recursively)
  const zcell = new Map<string, { c0: number; c1: number; r0: number; r1: number } | null>();
  const zdepth = new Map<string, number>();
  const visiting = new Set<string>();
  const zoneCells = (id: string): { c0: number; c1: number; r0: number; r1: number } | null => {
    if (zcell.has(id)) return zcell.get(id)!;
    if (visiting.has(id)) {
      issues.push({ level: "error", code: "zone-tree", msg: `zone "${id}" contains itself`, ids: [id] });
      return null;
    }
    visiting.add(id);
    let b: { c0: number; c1: number; r0: number; r1: number } | null = null;
    for (const m of zoneById.get(id)!.nodes) {
      const mb = zoneById.has(m) ? zoneCells(m) : byId.has(m) ? grid.cells.get(m) ?? null : null;
      if (!mb) continue;
      b = b ? { c0: Math.min(b.c0, mb.c0), c1: Math.max(b.c1, mb.c1), r0: Math.min(b.r0, mb.r0), r1: Math.max(b.r1, mb.r1) } : { ...mb };
    }
    visiting.delete(id);
    zcell.set(id, b);
    return b;
  };
  for (const z of zonesIn) zoneCells(z.id);
  const depthOf = (id: string): number => {
    if (zdepth.has(id)) return zdepth.get(id)!;
    let d = 0, p = parentOf.get(id), guard = 0;
    while (p && guard++ < 50) d++, (p = parentOf.get(p));
    zdepth.set(id, d);
    return d;
  };
  const topInset = (z: BoardZone) => ((z.pos ?? "top") === "top" ? ZONE_TITLE_INSET : ZONE_PAD);
  const botInset = (z: BoardZone) => (z.pos === "bottom" ? ZONE_TITLE_INSET : ZONE_PAD);
  // how far zones reach past the outermost box at each grid boundary
  const ext = (z: BoardZone, side: "l" | "r" | "t" | "b"): number => {
    const zc = zcell.get(z.id);
    if (!zc) return 0;
    const own = side === "t" ? topInset(z) : side === "b" ? botInset(z) : ZONE_PAD;
    let inner = 0;
    for (const m of z.nodes) {
      const cz = zoneById.get(m);
      const cc = cz && zcell.get(m);
      if (!cz || !cc) continue;
      const same = side === "l" ? cc.c0 === zc.c0 : side === "r" ? cc.c1 === zc.c1 : side === "t" ? cc.r0 === zc.r0 : cc.r1 === zc.r1;
      if (same) inner = Math.max(inner, ext(cz, side));
    }
    return own + inner;
  };
  const outR = new Array(C).fill(0), outL = new Array(C).fill(0), outT = new Array(R).fill(0), outB = new Array(R).fill(0);
  for (const z of zonesIn) {
    const zc = zcell.get(z.id);
    if (!zc) continue;
    outR[zc.c1] = Math.max(outR[zc.c1], ext(z, "r"));
    outL[zc.c0] = Math.max(outL[zc.c0], ext(z, "l"));
    outT[zc.r0] = Math.max(outT[zc.r0], ext(z, "t"));
    outB[zc.r1] = Math.max(outB[zc.r1], ext(z, "b"));
  }

  // ---- edges: sanity + colours
  const edgesIn = (spec.edges ?? []).filter((e) => {
    const ok = byId.has(e.from) && byId.has(e.to) && grid.cells.has(e.from) && grid.cells.has(e.to);
    if (!ok) issues.push({ level: "error", code: "unknown-id", msg: `edge ${e.from} → ${e.to} names an unknown or unplaced node`, ids: [e.from, e.to] });
    else if (e.from === e.to) issues.push({ level: "error", code: "self-edge", msg: `edge ${e.from} → ${e.to} points at itself`, ids: [e.from] });
    return ok && e.from !== e.to;
  });
  const stIds = new Set(spec.nodes.filter((n) => n.kind === "st").map((n) => n.id));
  const capLines = (label: string) => wrapText(label, CAP_MAX_W, CAP_FONT);
  const capSize = (label: string) => {
    const ls = capLines(label);
    const w = Math.max(44, Math.ceil(Math.max(...ls.map((l) => textW(l, CAP_FONT)))) + 22);
    return { lines: ls, w, h: Math.max(CAP_H, ls.length * CAP_LH + 12) };
  };

  // ---- gaps (they depend on zones and labels only, so they come before sizes)
  const baseCol = Math.max(40, spec.gap?.col ?? 80) + extraCol;
  const baseRow = Math.max(32, spec.gap?.row ?? 56) + extraRow;
  const colNeed = new Array(Math.max(0, C - 1)).fill(0), rowNeed = new Array(Math.max(0, R - 1)).fill(0);
  for (const e of edgesIn) {
    if (!e.label) continue;
    const a = grid.cells.get(e.from)!, b = grid.cells.get(e.to)!;
    const cs = capSize(e.label);
    const rowsMeet = a.r0 <= b.r1 && b.r0 <= a.r1, colsMeet = a.c0 <= b.c1 && b.c0 <= a.c1;
    if (rowsMeet && !colsMeet) {
      // side by side: the label sits on the horizontal run between them
      const lo = Math.min(a.c1, b.c1), hi = Math.max(a.c0, b.c0);
      if (hi - lo === 1) colNeed[lo] = Math.max(colNeed[lo], cs.w + 28);
    } else if (colsMeet && !rowsMeet) {
      const lo = Math.min(a.r1, b.r1), hi = Math.max(a.r0, b.r0);
      if (hi - lo === 1) rowNeed[lo] = Math.max(rowNeed[lo], cs.h + 28);
    }
  }
  const colGap = colNeed.map((need, i) => {
    const out = outR[i] + outL[i + 1];
    return out + Math.max(out ? 44 + extraCol : baseCol, need);
  });
  const rowGap = rowNeed.map((need, j) => {
    const out = outB[j] + outT[j + 1];
    return out + Math.max(out ? 36 + extraRow : baseRow, need);
  });

  // ---- sizes: columns from single-column nodes, then spans; text wraps to the column; rows from heights
  const placedIds = spec.nodes.filter((n) => grid.cells.has(n.id) && byId.get(n.id) === n);
  const colW = new Array(C).fill(0);
  for (const n of placedIds) {
    const g = grid.cells.get(n.id)!;
    if (g.c0 === g.c1 && (n.shape ?? "rounded") === "rounded" && !n.w) colW[g.c0] = Math.max(colW[g.c0], naturalW(n));
  }
  for (const n of placedIds) {
    const g = grid.cells.get(n.id)!;
    if (g.c0 === g.c1 && ((n.shape ?? "rounded") !== "rounded" || n.w)) colW[g.c0] = Math.max(colW[g.c0], naturalW(n));
  }
  for (let c = 0; c < C; c++) if (!colW[c]) colW[c] = 60;
  for (const n of placedIds) {
    const g = grid.cells.get(n.id)!;
    if (g.c0 === g.c1) continue;
    let have = 0;
    for (let c = g.c0; c <= g.c1; c++) have += colW[c] + (c < g.c1 ? colGap[c] : 0);
    const need = naturalW(n);
    if (need > have) colW[g.c1] += need - have;
  }
  const spanW = (g: { c0: number; c1: number }) => {
    let w = 0;
    for (let c = g.c0; c <= g.c1; c++) w += colW[c] + (c < g.c1 ? colGap[c] : 0);
    return w;
  };
  const fitted = new Map<string, ReturnType<typeof fitText> & { w: number }>();
  for (const n of placedIds) {
    const g = grid.cells.get(n.id)!;
    const shape = n.shape ?? "rounded";
    const w = n.w ?? (shape === "rounded" ? spanW(g) : Math.min(spanW(g), naturalW(n)));
    fitted.set(n.id, { ...fitText(n, w), w });
  }
  const rowH = new Array(R).fill(0);
  for (const n of placedIds) {
    const g = grid.cells.get(n.id)!;
    if (g.r0 === g.r1) rowH[g.r0] = Math.max(rowH[g.r0], fitted.get(n.id)!.h);
  }
  for (let r = 0; r < R; r++) if (!rowH[r]) rowH[r] = 44;
  for (const n of placedIds) {
    const g = grid.cells.get(n.id)!;
    if (g.r0 === g.r1) continue;
    let have = 0;
    for (let r = g.r0; r <= g.r1; r++) have += rowH[r] + (r < g.r1 ? rowGap[r] : 0);
    const need = fitted.get(n.id)!.h;
    if (need > have) rowH[g.r1] += need - have;
  }
  const colX: number[] = [], rowY: number[] = [];
  for (let c = 0, x = 0; c < C; c++) colX.push(x), (x += colW[c] + (colGap[c] ?? 0));
  for (let r = 0, y = 0; r < R; r++) rowY.push(y), (y += rowH[r] + (rowGap[r] ?? 0));
  const spanH = (g: { r0: number; r1: number }) => {
    let h = 0;
    for (let r = g.r0; r <= g.r1; r++) h += rowH[r] + (r < g.r1 ? rowGap[r] : 0);
    return h;
  };

  // ---- place nodes: rounded fill the cell (same row = same height, same column = same width); shapes centre
  const nodes: PlacedNode[] = [];
  for (const n of placedIds) {
    const g = grid.cells.get(n.id)!;
    const f = fitted.get(n.id)!;
    const cw = spanW(g), ch = spanH(g);
    const shape = n.shape ?? "rounded";
    const w = f.w;
    const h = shape === "rounded" ? ch : Math.min(ch, f.h);
    const x = colX[g.c0] + (cw - w) / 2, y = rowY[g.r0] + (ch - h) / 2;
    const outer = { x: x - (n.num != null ? 11 : 0), y: y - (n.num != null || n.badge ? 11 : 0), w: w + (n.num != null ? 11 : 0) + (n.drill || n.detail ? 10 : 0), h: h + (n.num != null || n.badge ? 11 : 0) + (n.drill || n.detail || n.change ? 10 : 0) };
    nodes.push({ ...n, fixedW: n.w, kind: n.kind ?? "plain", shape, ...g, x, y, w, h, title: f.title, body: f.body, font: f.font, weight: f.weight, lh: f.lh, outer });
  }
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // ---- zones: union of member boxes + insets (inner first)
  const zones: PlacedZone[] = [];
  const zrect = new Map<string, Box>();
  const zoneRect = (z: BoardZone): Box | null => {
    if (zrect.has(z.id)) return zrect.get(z.id)!;
    let b: { x0: number; y0: number; x1: number; y1: number } | null = null;
    for (const m of z.nodes) {
      const mb = zoneById.has(m) ? zoneRect(zoneById.get(m)!) : nodeById.get(m) ?? null;
      if (!mb) continue;
      b = b ? { x0: Math.min(b.x0, mb.x), y0: Math.min(b.y0, mb.y), x1: Math.max(b.x1, mb.x + mb.w), y1: Math.max(b.y1, mb.y + mb.h) } : { x0: mb.x, y0: mb.y, x1: mb.x + mb.w, y1: mb.y + mb.h };
    }
    if (!b) return null;
    // a zone reaches the column / row edges of its cells (boxes narrower than their column still line up)
    const zc = zcell.get(z.id)!;
    b.x0 = Math.min(b.x0, colX[zc.c0]);
    b.x1 = Math.max(b.x1, colX[zc.c1] + colW[zc.c1]);
    b.y0 = Math.min(b.y0, rowY[zc.r0]);
    b.y1 = Math.max(b.y1, rowY[zc.r1] + rowH[zc.r1]);
    const r: Box = { x: b.x0 - ZONE_PAD, y: b.y0 - topInset(z), w: b.x1 - b.x0 + 2 * ZONE_PAD, h: b.y1 - b.y0 + topInset(z) + botInset(z) };
    zrect.set(z.id, r);
    return r;
  };
  for (const z of zonesIn) {
    const r = zoneRect(z);
    const zc = zcell.get(z.id);
    if (!r || !zc) {
      issues.push({ level: "warn", code: "empty-zone", msg: `zone "${z.id}" has no placed members`, ids: [z.id] });
      continue;
    }
    const tw = textW(z.label, ZONE_TITLE_FONT, 500);
    const tbox: Box = (z.pos ?? "top") === "top" ? { x: r.x + 12, y: r.y + 7, w: tw, h: 17 } : { x: r.x + 12, y: r.y + r.h - 24, w: tw, h: 17 };
    zones.push({ ...z, ...r, depth: depthOf(z.id), parent: parentOf.get(z.id), tbox, ...zc });
  }
  zones.sort((a, b) => a.depth - b.depth);

  // ---- routing
  const obstacles: { b: Box; id: string; kind: "node" | "title" }[] = [];
  for (const n of nodes) obstacles.push({ b: inflate(n, NODE_CLEAR), id: n.id, kind: "node" });
  for (const z of zones) obstacles.push({ b: inflate(z.tbox, 4), id: z.id, kind: "title" });
  const all = [...nodes.map((n) => n as Box), ...zones.map((z) => z as Box)];
  const cb = all.length ? { x0: Math.min(...all.map((b) => b.x)), y0: Math.min(...all.map((b) => b.y)), x1: Math.max(...all.map((b) => b.x + b.w)), y1: Math.max(...all.map((b) => b.y + b.h)) } : { x0: 0, y0: 0, x1: 100, y1: 60 };
  const baseXs: number[] = [];
  const baseYs: number[] = [];
  // outer lanes around everything (loops, detours); lines with a label get lanes far enough out for their capsule
  const outerX = [22, 46], outerY = [22, 46];
  // lanes inside frames (15 px from the border): only lines without a label use them (no room for a capsule there)
  const laneXs: number[] = [], laneYs: number[] = [];
  for (const n of nodes) baseXs.push(n.x + n.w / 2), baseYs.push(n.y + n.h / 2);
  for (let i = 0; i < C - 1; i++) baseXs.push((colX[i] + colW[i] + outR[i] + colX[i + 1] - outL[i + 1]) / 2);
  for (let j = 0; j < R - 1; j++) baseYs.push((rowY[j] + rowH[j] + outB[j] + rowY[j + 1] - outT[j + 1]) / 2);
  for (const z of zones) {
    laneXs.push(z.x + ZONE_PAD / 2, z.x + z.w - ZONE_PAD / 2);
    laneYs.push(z.y + z.h - botInset(z) / 2, z.y + topInset(z) / 2);
  }
  const placedSegs: { p: Pt; q: Pt; e: number; grp: string }[] = [];
  const usedSlots = new Map<string, string>(); // "node:side:offset" → group

  const sideOf = (b: Box, s: BoardSide, off: number): { p: Pt; d: number } => {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (s === "right") return { p: [b.x + b.w, cy + off], d: 0 };
    if (s === "left") return { p: [b.x, cy + off], d: 1 };
    if (s === "bottom") return { p: [cx + off, b.y + b.h], d: 2 };
    return { p: [cx + off, b.y], d: 3 };
  };
  const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
  const SIDES: BoardSide[] = ["right", "left", "bottom", "top"];
  /** port offsets on one side: centre, ±16, ±32, plus offsets lining up with the other box (straight runs) */
  const slots = (n: PlacedNode, s: BoardSide, other: Box | Pt): number[] => {
    const horiz = s === "left" || s === "right";
    const half = (horiz ? n.h : n.w) / 2 - (horiz ? 10 : 14);
    const out = [0, 16, -16, 32, -32].filter((o) => Math.abs(o) <= half);
    const oc = Array.isArray(other) ? (horiz ? other[1] : other[0]) : horiz ? other.y + other.h / 2 : other.x + other.w / 2;
    const mine = horiz ? n.y + n.h / 2 : n.x + n.w / 2;
    if (Math.abs(oc - mine) <= half && Math.abs(oc - mine) > 0.5) out.push(r1(oc - mine));
    if (!Array.isArray(other)) {
      // the other box's extent overlaps ours: a straight run through the middle of the overlap
      const lo = Math.max(horiz ? n.y : n.x, horiz ? other.y : other.x) + 12, hi = Math.min(horiz ? n.y + n.h : n.x + n.w, horiz ? other.y + other.h : other.x + other.w) - 12;
      if (hi >= lo) {
        const o = r1((lo + hi) / 2 - mine);
        if (Math.abs(o) <= half && !out.includes(o)) out.push(o);
      }
    }
    return out;
  };

  interface RouteReq {
    e: number;
    grp: string;
    from: PlacedNode | Pt;
    to: PlacedNode | Pt;
    fromSides?: BoardSide[];
    toSides?: BoardSide[];
    /** arrival directions allowed at a point target (junction) */
    noArrive?: number;
    /** the line carries a label this wide: keep out of the narrow lanes inside frames, outer lanes far enough out */
    labeled?: number;
  }
  const isPt = (x: PlacedNode | Pt): x is Pt => Array.isArray(x);
  function route(req: RouteReq): Pt[] | null {
    const A = req.from, B = req.to;
    const xs = new Set(baseXs.map(r1)), ys = new Set(baseYs.map(r1));
    if (!req.labeled) for (const x of laneXs) xs.add(r1(x));
    if (!req.labeled) for (const y of laneYs) ys.add(r1(y));
    const ox = req.labeled ? Math.max(22, req.labeled / 2 + 10) : 0, oy = req.labeled ? CAP_H / 2 + 12 : 0;
    for (const o of outerX) xs.add(r1(cb.x0 - o - ox)), xs.add(r1(cb.x1 + o + ox));
    for (const o of outerY) ys.add(r1(cb.y0 - o - oy)), ys.add(r1(cb.y1 + o + oy));
    const portsA: { p: Pt; d: number; side?: BoardSide; off?: number; pen: number }[] = [];
    const portsB: { p: Pt; d: number; side?: BoardSide; off?: number; pen: number }[] = [];
    const ctr = (x: PlacedNode | Pt): Pt => (isPt(x) ? x : [x.x + x.w / 2, x.y + x.h / 2]);
    const ca = ctr(A), cbb = ctr(B);
    const sidePen = (s: BoardSide, from: Pt, to: Pt) => {
      // leaving away from the other end costs extra (loops ask for it explicitly)
      const dx = to[0] - from[0], dy = to[1] - from[1];
      if (s === "right") return dx > 0 ? 0 : 60;
      if (s === "left") return dx < 0 ? 0 : 60;
      if (s === "bottom") return dy > 0 ? 0 : 60;
      return dy < 0 ? 0 : 60;
    };
    if (isPt(A)) {
      for (let d = 0; d < 4; d++) portsA.push({ p: A, d, pen: 0 });
      xs.add(r1(A[0])), ys.add(r1(A[1]));
    } else
      for (const s of req.fromSides ?? SIDES)
        for (const o of slots(A, s, isPt(B) ? B : (B as Box))) {
          const key = `${A.id}:${s}:${o}`;
          if (usedSlots.has(key) && usedSlots.get(key) !== req.grp) continue;
          const sp = sideOf(A, s, o);
          portsA.push({ p: sp.p, d: sp.d, side: s, off: o, pen: Math.abs(o) * 0.4 + (req.fromSides ? 0 : sidePen(s, ca, cbb)) });
          if (s === "left" || s === "right") ys.add(r1(sp.p[1]));
          else xs.add(r1(sp.p[0]));
        }
    if (isPt(B)) {
      for (let d = 0; d < 4; d++) if (d !== req.noArrive) portsB.push({ p: B, d, pen: 0 });
      xs.add(r1(B[0])), ys.add(r1(B[1]));
    } else
      for (const s of req.toSides ?? SIDES)
        for (const o of slots(B, s, isPt(A) ? A : (A as Box))) {
          const key = `${B.id}:${s}:${o}`;
          if (usedSlots.has(key) && usedSlots.get(key) !== req.grp) continue;
          const sp = sideOf(B, s, o);
          portsB.push({ p: sp.p, d: sp.d, side: s, off: o, pen: Math.abs(o) * 0.4 + (req.toSides ? 0 : sidePen(s, cbb, ca)) });
          if (s === "left" || s === "right") ys.add(r1(sp.p[1]));
          else xs.add(r1(sp.p[0]));
        }
    const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
    const nx = X.length, ny = Y.length;
    const ownA = isPt(A) ? null : A.id, ownB = isPt(B) ? null : B.id;
    const blocked = (p: Pt, q: Pt, skip?: string | null) => {
      for (const o of obstacles) if (o.id !== skip && segHitsBox(p, q, o.b)) return true;
      return false;
    };
    const inside = (p: Pt) => {
      for (const o of obstacles) if (p[0] > o.b.x + 0.5 && p[0] < o.b.x + o.b.w - 0.5 && p[1] > o.b.y + 0.5 && p[1] < o.b.y + o.b.h - 0.5) return true;
      return false;
    };
    const vid = (i: number, j: number) => j * nx + i;
    const valid = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) valid[vid(i, j)] = inside([X[i]!, Y[j]!]) ? 0 : 1;
    const xi = new Map(X.map((x, i) => [x, i])), yi = new Map(Y.map((y, j) => [y, j]));
    // transition cost (penalties for running along / across lines placed before)
    const stepCost = (p: Pt, q: Pt): number => {
      let c = segLen(p, q);
      const horiz = p[1] === q[1];
      const lo = horiz ? Math.min(p[0], q[0]) : Math.min(p[1], q[1]), hi = horiz ? Math.max(p[0], q[0]) : Math.max(p[1], q[1]);
      const at = horiz ? p[1] : p[0];
      // hugging a box (closer than 18 px alongside it) costs extra: lines keep to the channels when they can
      for (const n of nodes) {
        const nlo = horiz ? n.x : n.y, nhi = horiz ? n.x + n.w : n.y + n.h;
        const ov = Math.min(hi, nhi) - Math.max(lo, nlo);
        if (ov <= 0) continue;
        const a0 = horiz ? n.y : n.x, a1 = horiz ? n.y + n.h : n.x + n.w;
        const d = at < a0 ? a0 - at : at > a1 ? at - a1 : 0;
        if (d > 0 && d < 18) c += ov * 0.6;
      }
      for (const s of placedSegs) {
        const sh = s.p[1] === s.q[1];
        if (sh === horiz) {
          const sat = sh ? s.p[1] : s.p[0];
          const slo = sh ? Math.min(s.p[0], s.q[0]) : Math.min(s.p[1], s.q[1]), shi = sh ? Math.max(s.p[0], s.q[0]) : Math.max(s.p[1], s.q[1]);
          const ov = Math.min(hi, shi) - Math.max(lo, slo);
          if (ov <= 0.5) continue;
          const d = Math.abs(sat - at);
          if (d < 0.5) c += s.grp === req.grp ? 0 : 400 + ov * 2;
          else if (d < 9 && s.grp !== req.grp) c += 24;
        } else {
          const sat = sh ? s.p[1] : s.p[0];
          const slo = sh ? Math.min(s.p[0], s.q[0]) : Math.min(s.p[1], s.q[1]), shi = sh ? Math.max(s.p[0], s.q[0]) : Math.max(s.p[1], s.q[1]);
          if (sat > lo + 0.5 && sat < hi - 0.5 && at > slo + 0.5 && at < shi - 0.5 && s.grp !== req.grp) c += 28;
        }
      }
      return c;
    };
    const BEND = 36;
    // states: vertex * 4 + dir
    const N = nx * ny * 4;
    const dist = new Float64Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    const startOf = new Map<number, { port: (typeof portsA)[number] }>();
    // binary heap of [cost, state]
    const heap: [number, number][] = [];
    const hpush = (c: number, s: number) => {
      heap.push([c, s]);
      let i = heap.length - 1;
      while (i > 0) {
        const pi = (i - 1) >> 1;
        if (heap[pi]![0] <= c) break;
        [heap[pi], heap[i]] = [heap[i]!, heap[pi]!];
        i = pi;
      }
    };
    const hpop = (): [number, number] | undefined => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length && top) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
          if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i]!, heap[m]!];
          i = m;
        }
      }
      return top;
    };
    /** first valid grid vertex along a ray from a port (outside its own box) */
    const rayVertex = (p: Pt, d: number, own: string | null): { i: number; j: number } | null => {
      const own0 = own ? obstacles.find((o) => o.id === own && o.kind === "node")?.b : null;
      let i: number, j: number;
      if (d < 2) {
        const jj = yi.get(r1(p[1]));
        if (jj == null) return null;
        j = jj;
        i = d === 0 ? X.findIndex((x) => x > p[0] + 0.5) : X.length - 1 - [...X].reverse().findIndex((x) => x < p[0] - 0.5);
        if (i < 0 || i >= nx || (d === 1 && !(X[i]! < p[0] - 0.5))) return null;
      } else {
        const ii = xi.get(r1(p[0]));
        if (ii == null) return null;
        i = ii;
        j = d === 2 ? Y.findIndex((y) => y > p[1] + 0.5) : Y.length - 1 - [...Y].reverse().findIndex((y) => y < p[1] - 0.5);
        if (j < 0 || j >= ny || (d === 3 && !(Y[j]! < p[1] - 0.5))) return null;
      }
      for (;;) {
        if (i < 0 || j < 0 || i >= nx || j >= ny) return null;
        const v: Pt = [X[i]!, Y[j]!];
        const inOwn = own0 && v[0] > own0.x - 0.5 && v[0] < own0.x + own0.w + 0.5 && v[1] > own0.y - 0.5 && v[1] < own0.y + own0.h + 0.5;
        if (!inOwn) {
          if (!valid[vid(i, j)]) return null;
          if (blocked(p, v, own)) return null;
          return { i, j };
        }
        i += DX[d]!;
        j += DY[d]!;
      }
    };
    for (const pa of portsA) {
      if (isPt(A)) {
        const i = xi.get(r1(pa.p[0]))!, j = yi.get(r1(pa.p[1]))!;
        const s = vid(i, j) * 4 + pa.d;
        if (dist[s]! > 0) (dist[s] = 0), startOf.set(s, { port: pa }), hpush(0, s);
        continue;
      }
      const v = rayVertex(pa.p, pa.d, ownA);
      if (!v) continue;
      const s = vid(v.i, v.j) * 4 + pa.d;
      const c = pa.pen + stepCost(pa.p, [X[v.i]!, Y[v.j]!]);
      if (c < dist[s]!) (dist[s] = c), startOf.set(s, { port: pa }), hpush(c, s);
    }
    // goal: arriving at vertex u moving towards B's port
    const goals = new Map<number, { port: (typeof portsB)[number]; tail: number }[]>();
    for (const pb of portsB) {
      if (isPt(B)) {
        const i = xi.get(r1(pb.p[0]))!, j = yi.get(r1(pb.p[1]))!;
        // arriving at the point itself, moving in direction d (pb.d is the arrival direction here)
        const k = vid(i, j);
        if (!goals.has(k)) goals.set(k, []);
        goals.get(k)!.push({ port: pb, tail: 0 });
        continue;
      }
      const v = rayVertex(pb.p, pb.d, ownB);
      if (!v) continue;
      const k = vid(v.i, v.j);
      if (!goals.has(k)) goals.set(k, []);
      goals.get(k)!.push({ port: pb, tail: segLen(pb.p, [X[v.i]!, Y[v.j]!]) + pb.pen });
    }
    let best = Infinity, bestState = -1, bestGoal: { port: (typeof portsB)[number]; tail: number } | null = null, bestBend = false;
    const opp = [1, 0, 3, 2];
    for (;;) {
      const top = hpop();
      if (!top) break;
      const [c, s] = top;
      if (c > dist[s]! || c >= best) {
        if (c >= best) break;
        continue;
      }
      const v = s >> 2, d = s & 3;
      const gl = goals.get(v);
      if (gl)
        for (const g of gl) {
          // node target: arrive moving opposite to the port's outward direction; point target: any direction it allows
          const want = isPt(B) ? g.port.d : opp[g.port.d]!;
          let tc = Infinity, bend = false;
          if (d === want) tc = c + g.tail;
          else if (d !== opp[want]!) (tc = c + g.tail + BEND), (bend = true);
          if (tc < best) (best = tc), (bestState = s), (bestGoal = g), (bestBend = bend);
        }
      const i = v % nx, j = (v / nx) | 0;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === opp[d]) continue;
        const ni = i + DX[nd]!, nj = j + DY[nd]!;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny || !valid[vid(ni, nj)]) continue;
        const p: Pt = [X[i]!, Y[j]!], q: Pt = [X[ni]!, Y[nj]!];
        if (blocked(p, q)) continue;
        const ncost = c + stepCost(p, q) + (nd !== d ? BEND : 0);
        const ns = vid(ni, nj) * 4 + nd;
        if (ncost < dist[ns]!) (dist[ns] = ncost), (prev[ns] = s), hpush(ncost, ns);
      }
    }
    if (bestState < 0 || !bestGoal) return null;
    const chain: number[] = [];
    for (let s = bestState; s >= 0; s = prev[s]!) chain.push(s);
    chain.reverse();
    const st = startOf.get(chain[0]!);
    if (!st) return null;
    const pts: Pt[] = [st.port.p];
    for (const s of chain) {
      const v = s >> 2;
      pts.push([X[v % nx]!, Y[(v / nx) | 0]!]);
    }
    void bestBend;
    pts.push(bestGoal.port.p);
    // remember the slots so later lines take other ones
    if (st.port.side && !isPt(A)) usedSlots.set(`${A.id}:${st.port.side}:${st.port.off}`, req.grp);
    if (bestGoal.port.side && !isPt(B)) usedSlots.set(`${B.id}:${bestGoal.port.side}:${bestGoal.port.off}`, req.grp);
    return simplify(pts);
  }

  // junctions: edges sharing a junction id and the same target merge before it (or fan out after the same source)
  const jgroups = new Map<string, number[]>();
  edgesIn.forEach((e, i) => {
    if (e.junction) {
      if (!jgroups.has(e.junction)) jgroups.set(e.junction, []);
      jgroups.get(e.junction)!.push(i);
    }
  });
  const junctions: Junction[] = [];
  const jinfo = new Map<number, { pt: Pt; trunk: "to" | "from"; jid: string }>();
  const rowChannel = (j: number) => (rowY[j]! + rowH[j]! + outB[j] + rowY[j + 1]! - outT[j + 1]) / 2;
  const colChannel = (i: number) => (colX[i]! + colW[i]! + outR[i] + colX[i + 1]! - outL[i + 1]) / 2;
  for (const [jid, idx] of jgroups) {
    const es = idx.map((i) => edgesIn[i]!);
    const sameTo = es.every((e) => e.to === es[0]!.to), sameFrom = es.every((e) => e.from === es[0]!.from);
    if (idx.length < 2 || (!sameTo && !sameFrom)) {
      issues.push({ level: "warn", code: "junction", msg: `junction "${jid}" needs ≥ 2 edges with the same target (or the same source)`, ids: es.map((e) => e.from) });
      continue;
    }
    const hub = nodeById.get(sameTo ? es[0]!.to : es[0]!.from)!;
    const others = es.map((e) => nodeById.get(sameTo ? e.from : e.to)!);
    const ox = others.reduce((s, n) => s + n.x + n.w / 2, 0) / others.length, oy = others.reduce((s, n) => s + n.y + n.h / 2, 0) / others.length;
    const hx = hub.x + hub.w / 2, hy = hub.y + hub.h / 2;
    let pt: Pt;
    if (Math.abs(oy - hy) >= Math.abs(ox - hx)) {
      const above = oy < hy;
      const j = above ? hub.r0 - 1 : hub.r1;
      pt = [hx, j >= 0 && j < R - 1 ? rowChannel(j) : above ? hub.y - 28 : hub.y + hub.h + 28];
    } else {
      const left = ox < hx;
      const i = left ? hub.c0 - 1 : hub.c1;
      pt = [i >= 0 && i < C - 1 ? colChannel(i) : left ? hub.x - 40 : hub.x + hub.w + 40, hy];
    }
    pt = [r1(pt[0]), r1(pt[1])];
    junctions.push({ id: jid, x: pt[0], y: pt[1], green: es.some((e) => stIds.has(e.from) || stIds.has(e.to)) });
    for (const i of idx) jinfo.set(i, { pt, trunk: sameTo ? "to" : "from", jid });
  }

  // route order: junction trunks, straight neighbours, short before long, loops last
  const aligned = (e: BoardEdge) => {
    const a = nodeById.get(e.from)!, b = nodeById.get(e.to)!;
    return Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < 1 || Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)) < 1;
  };
  const manh = (e: BoardEdge) => {
    const a = nodeById.get(e.from)!, b = nodeById.get(e.to)!;
    return Math.abs(a.x + a.w / 2 - b.x - b.w / 2) + Math.abs(a.y + a.h / 2 - b.y - b.h / 2);
  };
  const order = edgesIn.map((_, i) => i).sort((p, q) => {
    const ep = edgesIn[p]!, eq = edgesIn[q]!;
    const rank = (e: BoardEdge, i: number) => (jinfo.has(i) ? 0 : e.route === "loop" ? 3 : aligned(e) ? 1 : 2);
    return rank(ep, p) - rank(eq, q) || manh(ep) - manh(eq) || p - q;
  });
  const routes = new Map<number, Pt[] | null>();
  const drawOf = new Map<number, { own: Pt[]; lo: number; hi: number; owner: boolean; merge: boolean }>();
  const trunkDone = new Map<string, Pt[] | null>();
  const trunkOwner = new Map<string, number>();
  const addSegs = (pts: Pt[], e: number, grp: string) => {
    for (let k = 0; k + 1 < pts.length; k++) placedSegs.push({ p: pts[k]!, q: pts[k + 1]!, e, grp });
  };
  const flip = (s: BoardSide): BoardSide => (s === "top" ? "bottom" : s === "bottom" ? "top" : s === "left" ? "right" : "left");
  const dirFrom = (a: Pt, b: Pt) => (b[0] > a[0] ? 0 : b[0] < a[0] ? 1 : b[1] > a[1] ? 2 : 3);
  for (const i of order) {
    const e = edgesIn[i]!;
    const A = nodeById.get(e.from)!, B = nodeById.get(e.to)!;
    const ji = jinfo.get(i);
    if (ji) {
      const grp = "j:" + ji.jid;
      const hub = ji.trunk === "to" ? B : A;
      if (!trunkDone.has(ji.jid)) {
        // trunk: junction dot ↔ hub, straight
        const t = ji.trunk === "to" ? route({ e: i, grp, from: ji.pt, to: hub }) : route({ e: i, grp, from: hub, to: ji.pt });
        trunkDone.set(ji.jid, t);
        trunkOwner.set(ji.jid, i);
        if (t) addSegs(t, i, grp);
      }
      const trunk = trunkDone.get(ji.jid);
      // a branch may not arrive at the dot along the trunk
      const tdir = trunk && trunk.length > 1 ? (ji.trunk === "to" ? dirFrom(trunk[1]!, trunk[0]!) : dirFrom(trunk[trunk.length - 2]!, trunk[trunk.length - 1]!)) : undefined;
      // bus look: branches leave their boxes (merge) / enter them (fan-out) on the side facing along the trunk
      const along = trunk && trunk.length > 1 ? (ji.trunk === "to" ? dirFrom(trunk[0]!, trunk[1]!) : dirFrom(trunk[trunk.length - 2]!, trunk[trunk.length - 1]!)) : undefined;
      const facing: BoardSide | undefined = along == null ? undefined : ji.trunk === "to" ? (["right", "left", "bottom", "top"] as BoardSide[])[along] : (["left", "right", "top", "bottom"] as BoardSide[])[along];
      const mk = (sides?: BoardSide[]) => (ji.trunk === "to" ? route({ e: i, grp, from: A, to: ji.pt, noArrive: tdir, fromSides: e.fromSide ? [e.fromSide] : sides }) : route({ e: i, grp, from: ji.pt, to: B, toSides: e.toSide ? [e.toSide] : sides }));
      const branch = (facing && mk([facing])) || mk(undefined);
      if (branch) addSegs(branch, i, grp);
      if (branch && trunk) {
        const merge = ji.trunk === "to", owner = trunkOwner.get(ji.jid) === i;
        const full = merge ? [...branch, ...trunk.slice(1)] : [...trunk, ...branch.slice(1)];
        routes.set(i, full);
        const own = owner ? full : branch;
        drawOf.set(i, { own, lo: owner && !merge ? trunk.length - 1 : 0, hi: owner && !merge ? full.length - 1 : branch.length - 1, owner, merge });
      } else routes.set(i, null);
      continue;
    }
    routePlain(i);
  }
  function routePlain(i: number) {
    const e = edgesIn[i]!;
    const A = nodeById.get(e.from)!, B = nodeById.get(e.to)!;
    const grp = "e:" + i;
    const loopSide = e.loopSide ?? "bottom";
    const req: RouteReq = e.route === "loop" ? { e: i, grp, from: A, to: B, fromSides: [e.fromSide ?? loopSide], toSides: [e.toSide ?? loopSide], labeled: e.label ? capSize(e.label).w : undefined } : { e: i, grp, from: A, to: B, fromSides: e.fromSide ? [e.fromSide] : undefined, toSides: e.toSide ? [e.toSide] : undefined, labeled: e.label ? capSize(e.label).w : undefined };
    let r = route(req);
    // a loop / forced side that has no clean way in: let the router pick the sides
    if (!r && (req.fromSides || req.toSides)) r = route({ ...req, fromSides: e.fromSide && e.route !== "loop" ? req.fromSides : undefined, toSides: e.toSide && e.route !== "loop" ? req.toSides : undefined });
    routes.set(i, r);
    if (r) addSegs(r, i, grp);
  }
  void flip;

  // ---- edges: colours and capsules
  const capsules: Capsule[] = [];
  const mkEdge = (e: BoardEdge, i: number): PlacedEdge => {
    const pts = routes.get(i) ?? null;
    const green = e.color ? e.color === "green" : stIds.has(e.from) || stIds.has(e.to);
    const dash = e.dashed ?? !green;
    if (!pts) return { ...e, i, pts: [], parts: [], draw: [], green, dash, headEnd: true, headStart: !!e.both, ok: false };
    const d = drawOf.get(i);
    if (d) return { ...e, i, pts, parts: [d.own], draw: d.own, green, dash, headEnd: !d.merge || d.owner, headStart: !!e.both && (d.merge || d.owner), ok: true };
    return { ...e, i, pts, parts: [pts], draw: pts, green, dash, headEnd: true, headStart: !!e.both, ok: true };
  };
  const edges: PlacedEdge[] = edgesIn.map(mkEdge);
  const titleBoxes = zones.map((z) => inflate(z.tbox, 3));
  const capIssue = new Map<number, BoardIssue>();
  function placeCap(pe: PlacedEdge) {
    capIssue.delete(pe.i);
    if (!pe.ok || !pe.label) return;
    const cs = capSize(pe.label);
    const ji = jinfo.get(pe.i);
    // the part of the route that belongs to this edge alone (a junction branch, not the shared trunk)
    const dd = drawOf.get(pe.i);
    const P = pe.draw;
    const segRange: [number, number] = dd ? [dd.lo, dd.hi] : [0, P.length - 1];
    let best: { c: Capsule; score: number } | null = null;
    for (let k = segRange[0]; k < segRange[1]; k++) {
      const p = P[k]!, q = P[k + 1]!;
      const horiz = Math.abs(p[1] - q[1]) < 0.5;
      const len = segLen(p, q);
      const along = horiz ? cs.w : cs.h;
      const lastSeg = k === P.length - 2;
      const stubA = k === 0 ? 10 : 6, stubB = lastSeg ? 16 : 6;
      if (len < along + stubA + stubB) continue;
      for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]) {
        let m = t * len;
        m = Math.max(stubA + along / 2, Math.min(len - stubB - along / 2, m));
        const dx = Math.sign(q[0] - p[0]), dy = Math.sign(q[1] - p[1]);
        const cx = p[0] + dx * m, cy = p[1] + dy * m;
        const c: Capsule = { x: r1(cx - cs.w / 2), y: r1(cy - cs.h / 2), w: cs.w, h: cs.h, lines: cs.lines, seg: k };
        const ci = inflate(c, 3);
        let bad = 0;
        for (const n of nodes) if (boxesOverlap(ci, n.outer)) bad += 100;
        for (const tb of titleBoxes) if (boxesOverlap(ci, tb)) bad += 100;
        for (const o of capsules) if (o !== pe.cap && boxesOverlap(inflate(c, 5), o)) bad += 100;
        for (const z of zones) if (crossesFrame(c, z)) bad += 60;
        for (const s of placedSegs) if (s.e !== pe.i && !(ji && s.grp === "j:" + ji.jid) && segHitsBox(s.p, s.q, inflate(c, 2))) bad += 50;
        const score = bad + Math.abs(t - 0.5) * 20 - Math.min(len, 400) * 0.02 + (horiz ? 0 : 2);
        if (!best || score < best.score) best = { c, score };
        if (bad === 0 && t === 0.5) break;
      }
    }
    if (pe.cap) capsules.splice(capsules.indexOf(pe.cap), 1), (pe.cap = undefined);
    pe.parts = [pe.draw];
    if (!best) {
      capIssue.set(pe.i, { level: "warn", code: "capsule-fit", msg: `label "${pe.label}" on ${pe.from} → ${pe.to} has no segment long enough`, ids: [pe.from, pe.to] });
      return;
    }
    pe.cap = best.c;
    capsules.push(best.c);
    // split the line at the capsule: A — capsule (no arrow), capsule → B (arrow)
    const k = best.c.seg, p = P[k]!, q = P[k + 1]!;
    const horiz = Math.abs(p[1] - q[1]) < 0.5;
    const cx = best.c.x + best.c.w / 2, cy = best.c.y + best.c.h / 2;
    const dx = Math.sign(q[0] - p[0]), dy = Math.sign(q[1] - p[1]);
    const half = horiz ? best.c.w / 2 : best.c.h / 2;
    const e1: Pt = [r1(cx - dx * half), r1(cy - dy * half)], e2: Pt = [r1(cx + dx * half), r1(cy + dy * half)];
    pe.parts = [simplify([...P.slice(0, k + 1), e1]), simplify([e2, ...P.slice(k + 1)])];
  }
  for (const pe of edges) placeCap(pe);
  // lines that run through another line's label (or labels left without a clean spot): route them again with every
  // label as an obstacle, then place their own labels again (twice at most)
  for (let round = 0; round < 2; round++) {
    const hitsCap = (pe: PlacedEdge) => {
      if (!pe.ok) return false;
      for (const o of edges) {
        if (o === pe || !o.cap || (o.junction && o.junction === pe.junction)) continue;
        for (let k = 0; k + 1 < pe.pts.length; k++) if (segHitsBox(pe.pts[k]!, pe.pts[k + 1]!, o.cap)) return true;
      }
      return false;
    };
    const redo = edges.filter((pe) => !jinfo.has(pe.i) && (hitsCap(pe) || capIssue.has(pe.i) || (pe.cap && capScoreBad(pe))));
    if (!redo.length) break;
    for (const pe of redo) {
      const grp = "e:" + pe.i;
      // its own label found no clean spot here: keep the new line away from that spot
      const own = pe.cap && capScoreBad(pe) ? [{ b: inflate(pe.cap, 2), id: "own-cap", kind: "title" as const }] : [];
      for (let k = placedSegs.length - 1; k >= 0; k--) if (placedSegs[k]!.e === pe.i) placedSegs.splice(k, 1);
      for (const [k, v] of [...usedSlots]) if (v === grp) usedSlots.delete(k);
      if (pe.cap) capsules.splice(capsules.indexOf(pe.cap), 1), (pe.cap = undefined);
      const capObs = [...capsules.map((c, ci) => ({ b: inflate(c, 4), id: "cap:" + ci, kind: "title" as const })), ...own];
      obstacles.push(...capObs);
      routePlain(pe.i);
      obstacles.splice(obstacles.length - capObs.length, capObs.length);
      if (!routes.get(pe.i)) {
        // no way around the labels: keep the old line
        routes.set(pe.i, pe.pts);
        addSegs(pe.pts, pe.i, grp);
      }
      Object.assign(pe, mkEdge(edgesIn[pe.i]!, pe.i), { cap: undefined });
    }
    for (const pe of redo) placeCap(pe);
  }
  function capScoreBad(pe: PlacedEdge): boolean {
    const c = pe.cap!;
    for (const n of nodes) if (boxesOverlap(c, n.outer, 1)) return true;
    for (const z of zones) if (crossesFrame(c, z) || boxesOverlap(c, z.tbox, 1)) return true;
    return false;
  }
  for (const pe of edges) if (!pe.ok) issues.push({ level: "error", code: "no-route", msg: `no clean route for ${pe.from} → ${pe.to}`, ids: [pe.from, pe.to] });
  issues.push(...capIssue.values());

  // ---- title + legend + final frame (shift everything so the drawing starts at the margin)
  const M = 24;
  const drawn: Box[] = [...nodes.map((n) => n.outer), ...zones, ...capsules];
  for (const pe of edges) for (const p of pe.pts) drawn.push({ x: p[0] - 6, y: p[1] - 6, w: 12, h: 12 });
  const bx0 = Math.min(...drawn.map((b) => b.x)), by0 = Math.min(...drawn.map((b) => b.y));
  const bx1 = Math.max(...drawn.map((b) => b.x + b.w)), by1 = Math.max(...drawn.map((b) => b.y + b.h));
  const titleH = spec.title ? (spec.subtitle ? 50 : 32) + 12 : 0;
  const shiftX = M - bx0, shiftY = M + titleH - by0;
  const sh = (b: Box) => ((b.x = r1(b.x + shiftX)), (b.y = r1(b.y + shiftY)));
  for (const n of nodes) sh(n), sh(n.outer);
  for (const z of zones) sh(z), sh(z.tbox);
  for (const c of capsules) sh(c);
  // points can be shared between edges (junction trunks) and between an edge's lists: move each one once
  const seen = new Set<Pt>();
  const mv = (p: Pt) => {
    if (seen.has(p)) return;
    seen.add(p);
    p[0] = r1(p[0] + shiftX);
    p[1] = r1(p[1] + shiftY);
  };
  for (const pe of edges) {
    pe.pts.forEach(mv);
    pe.draw.forEach(mv);
    for (const part of pe.parts) part.forEach(mv);
  }
  for (const j of junctions) (j.x = r1(j.x + shiftX)), (j.y = r1(j.y + shiftY));
  let width = Math.ceil(bx1 - bx0 + 2 * M);
  let y = Math.ceil(by1 - by0 + M + titleH);
  if (spec.title) width = Math.max(width, Math.ceil(textW(spec.title, 18, 700) + 2 * M), Math.ceil(textW(spec.subtitle ?? "", 13) + 2 * M));

  const legendItems = legendOf(spec, nodes, edges, junctions.length > 0, lang);
  const legendRows: { x: number; item: LegendItem; w: number }[][] = [];
  const legendY = y + 18;
  if (legendItems.length) {
    let row: { x: number; item: LegendItem; w: number }[] = [];
    let x = M;
    for (const it of legendItems) {
      const w = 22 + textW(it.label, LEGEND_FONT) + 18;
      if (row.length && x + w > Math.max(width - M, 420)) legendRows.push(row), (row = []), (x = M);
      row.push({ x, item: it, w });
      x += w;
    }
    if (row.length) legendRows.push(row);
    width = Math.max(width, ...legendRows.map((r) => Math.ceil(r[r.length - 1]!.x + r[r.length - 1]!.w + M - 18)));
  }
  let lh = legendRows.length ? 8 + legendRows.length * 22 : 0;
  const conclusion = spec.conclusion ? wrapText(spec.conclusion, Math.max(280, width - 2 * M), 13, 600) : [];
  const concY = legendY + lh + (conclusion.length ? 6 : 0);
  lh += conclusion.length ? 10 + conclusion.length * 20 : 0;
  const height = Math.ceil(y + (lh ? lh + 12 : 0) + M);

  const L: BoardLayout = {
    width,
    height,
    nodes,
    zones,
    edges,
    junctions,
    legend: { items: legendItems, rows: legendRows, y: legendY, conclusion, cy: concY, h: lh },
    title: spec.title ? { text: spec.title, sub: spec.subtitle, h: titleH } : undefined,
    issues,
    layers: [...new Set([...spec.nodes, ...(spec.edges ?? []), ...(spec.zones ?? [])].flatMap((x) => x.layers ?? []))],
    spec,
  };
  L.issues.push(...lintBoardLayout(L));
  return L;
}

/** does a zone's frame line pass through box c (c straddles the border)? */
function crossesFrame(c: Box, z: Box): boolean {
  const inX = c.x < z.x + z.w && c.x + c.w > z.x, inY = c.y < z.y + z.h && c.y + c.h > z.y;
  const v = (x: number) => c.x < x && c.x + c.w > x && inY;
  const hz = (y: number) => c.y < y && c.y + c.h > y && inX;
  return v(z.x) || v(z.x + z.w) || hz(z.y) || hz(z.y + z.h);
}

// ---------------------------------------------------------------- legend

const LEG_ZH: Record<string, string> = { st: "主角", core: "核心平台", green: "直接交互", plain: "已有 / 外部", salmon: "执行器 / 合作方", todo: "未做 / 待定", database: "存储", diamond: "判断", line: "连主角", dash: "其他调用", dot: "汇合", added: "新增", changed: "变更", removed: "下线" };
const LEG_EN: Record<string, string> = { st: "Focus", core: "Core platform", green: "Direct", plain: "Existing / external", salmon: "Executor / partner", todo: "To do / optional", database: "Storage", diamond: "Decision", line: "To the focus", dash: "Other link", dot: "Merge", added: "Added", changed: "Changed", removed: "Removed" };

function legendOf(spec: BoardSpec, nodes: PlacedNode[], edges: PlacedEdge[], junction: boolean, lang: "zh" | "en"): LegendItem[] {
  if (spec.legend === false) return [];
  const names = { ...(lang === "zh" ? LEG_ZH : LEG_EN), ...(typeof spec.legend === "object" ? (spec.legend as Record<string, string>) : {}) };
  const out: LegendItem[] = [];
  const kinds = new Set(nodes.filter((n) => n.shape === "rounded").map((n) => n.kind));
  for (const k of ["st", "core", "green", "plain", "salmon", "todo"] as BoardKind[]) if (kinds.has(k)) out.push({ key: k, label: names[k]!, swatch: "box", kind: k });
  if (nodes.some((n) => n.shape === "database")) out.push({ key: "database", label: names.database!, swatch: "db" });
  if (nodes.some((n) => n.shape === "diamond")) out.push({ key: "diamond", label: names.diamond!, swatch: "diamond" });
  if (edges.some((e) => e.ok && e.green && !e.dash)) out.push({ key: "line", label: names.line!, swatch: "line" });
  if (edges.some((e) => e.ok && e.dash)) out.push({ key: "dash", label: names.dash!, swatch: "dash" });
  if (junction) out.push({ key: "dot", label: names.dot!, swatch: "dot" });
  for (const c of ["added", "changed", "removed"] as BoardChange[]) if (nodes.some((n) => n.change === c)) out.push({ key: c, label: names[c]!, swatch: "chg", change: c });
  return out.filter((x) => x.label);
}

// ---------------------------------------------------------------- lint

/** The geometric checks of lintBoard() on an already computed layout (exported for tests and custom layouts). */
export function lintBoardLayout(L: BoardLayout): BoardIssue[] {
  const out: BoardIssue[] = [];
  const { nodes, zones, edges } = L;
  // counts
  if (nodes.length > 40) out.push({ level: "info", code: "too-many-nodes", msg: `${nodes.length} boxes on one board (> 40): split it into sub-boards` });
  const st = nodes.filter((n) => n.kind === "st");
  if (st.length > 1) out.push({ level: "warn", code: "multi-st", msg: `${st.length} protagonist (st) boxes: keep one per board`, ids: st.map((n) => n.id) });
  const core = nodes.filter((n) => n.kind === "core");
  if (core.length > 2) out.push({ level: "warn", code: "too-many-core", msg: `${core.length} core boxes: keep 1–2 per board`, ids: core.map((n) => n.id) });
  // boxes
  for (let a = 0; a < nodes.length; a++)
    for (let b = a + 1; b < nodes.length; b++)
      if (boxesOverlap(nodes[a]!, nodes[b]!)) out.push({ level: "error", code: "node-overlap", msg: `boxes ${nodes[a]!.id} and ${nodes[b]!.id} overlap`, ids: [nodes[a]!.id, nodes[b]!.id] });
  // text density / truncation risk
  for (const n of nodes) {
    const total = n.title.length + n.body.length;
    if (n.body.length > 5) out.push({ level: "warn", code: "text-dense", msg: `${n.id}: ${n.body.length} body lines after wrapping (keep ≤ 5)`, ids: [n.id] });
    if (n.title.length > 2) out.push({ level: "warn", code: "text-dense", msg: `${n.id}: the title wraps to ${n.title.length} lines (keep ≤ 2)`, ids: [n.id] });
    if (n.fixedW && n.shape === "rounded") {
      const longest = Math.max(...[n.label, ...(n.lines ?? [])].flatMap((s) => s.split(/\s+/)).map((t) => textW(t, n.font, n.weight)));
      if (longest > n.fixedW - 2 * PAD_X) out.push({ level: "warn", code: "text-overflow", msg: `${n.id}: a word is wider than the fixed width ${n.fixedW}px (it will be broken mid-word)`, ids: [n.id] });
    }
    if (total > 7) out.push({ level: "info", code: "text-long", msg: `${n.id}: ${total} lines of text in one box`, ids: [n.id] });
  }
  // zones: overlaps between non-nested zones, boxes inside a zone that are not its members
  const anc = (z: PlacedZone): Set<string> => {
    const s = new Set<string>();
    let p = z.parent, g = 0;
    while (p && g++ < 50) s.add(p), (p = zones.find((x) => x.id === p)?.parent);
    return s;
  };
  for (let a = 0; a < zones.length; a++)
    for (let b = a + 1; b < zones.length; b++) {
      const za = zones[a]!, zb = zones[b]!;
      if (anc(za).has(zb.id) || anc(zb).has(za.id)) continue;
      if (boxesOverlap(za, zb)) out.push({ level: "error", code: "zone-overlap", msg: `frames ${za.id} and ${zb.id} overlap`, ids: [za.id, zb.id] });
    }
  const memberOf = (n: PlacedNode, z: PlacedZone): boolean => {
    const direct = (zz: BoardZone): boolean => zz.nodes.includes(n.id) || zz.nodes.some((m) => zones.find((x) => x.id === m) && direct(zones.find((x) => x.id === m)!));
    return direct(z);
  };
  for (const z of zones)
    for (const n of nodes)
      if (!memberOf(n, z) && boxesOverlap(z, n)) out.push({ level: "warn", code: "zone-stray", msg: `box ${n.id} sits inside frame ${z.id} but is not one of its members`, ids: [z.id, n.id] });
  // lines
  const caps = edges.filter((e) => e.cap).map((e) => ({ c: e.cap!, e }));
  for (const e of edges) {
    if (!e.ok) continue;
    const from = nodes.find((n) => n.id === e.from)!, to = nodes.find((n) => n.id === e.to)!;
    for (let k = 0; k + 1 < e.pts.length; k++) {
      const p = e.pts[k]!, q = e.pts[k + 1]!;
      if (Math.abs(p[0] - q[0]) > 0.05 && Math.abs(p[1] - q[1]) > 0.05) out.push({ level: "error", code: "diagonal", msg: `${e.from} → ${e.to}: a slanted segment`, ids: [e.from, e.to] });
      for (const n of nodes) {
        const skip = (n === from && k === 0) || (n === to && k === e.pts.length - 2);
        if (!skip && segHitsBox(p, q, inflate(n, -1))) out.push({ level: "error", code: "edge-through-node", msg: `${e.from} → ${e.to} runs through box ${n.id}`, ids: [e.from, e.to, n.id] });
      }
      for (const z of zones) if (segHitsBox(p, q, z.tbox)) out.push({ level: "warn", code: "edge-through-title", msg: `${e.from} → ${e.to} runs through the title of frame ${z.id}`, ids: [e.from, e.to, z.id] });
      for (const { c, e: o } of caps) if (o !== e && !(o.junction && o.junction === e.junction) && segHitsBox(p, q, c)) out.push({ level: "warn", code: "edge-through-capsule", msg: `${e.from} → ${e.to} runs through the label "${o.label}"`, ids: [e.from, e.to] });
    }
  }
  // shared stretches between different lines (not a junction)
  for (let a = 0; a < edges.length; a++)
    for (let b = a + 1; b < edges.length; b++) {
      const ea = edges[a]!, eb = edges[b]!;
      if (!ea.ok || !eb.ok || (ea.junction && ea.junction === eb.junction)) continue;
      let shared = 0;
      for (let i = 0; i + 1 < ea.pts.length; i++)
        for (let j = 0; j + 1 < eb.pts.length; j++) shared = Math.max(shared, overlapLen(ea.pts[i]!, ea.pts[i + 1]!, eb.pts[j]!, eb.pts[j + 1]!));
      if (shared > 8) out.push({ level: "warn", code: "edge-overlap", msg: `${ea.from} → ${ea.to} and ${eb.from} → ${eb.to} share ${Math.round(shared)} px of line`, ids: [ea.from, ea.to, eb.from, eb.to] });
    }
  // capsules
  for (const { c, e } of caps) {
    for (const n of nodes) if (boxesOverlap(c, n.outer, 1)) out.push({ level: "warn", code: "capsule-overlap", msg: `label "${e.label}" covers box ${n.id}`, ids: [n.id] });
    for (const z of zones) {
      if (boxesOverlap(c, z.tbox, 1)) out.push({ level: "warn", code: "capsule-overlap", msg: `label "${e.label}" covers the title of frame ${z.id}`, ids: [z.id] });
      if (crossesFrame(c, z)) out.push({ level: "warn", code: "capsule-on-border", msg: `label "${e.label}" sits on the border of frame ${z.id}`, ids: [z.id] });
    }
    for (const o of caps) if (o.c !== c && o.e.i > e.i && boxesOverlap(c, o.c, 1)) out.push({ level: "warn", code: "capsule-overlap", msg: `labels "${e.label}" and "${o.e.label}" overlap` });
  }
  return out;
}
function overlapLen(p: Pt, q: Pt, r: Pt, s: Pt): number {
  const h1 = Math.abs(p[1] - q[1]) < 0.5, h2 = Math.abs(r[1] - s[1]) < 0.5;
  if (h1 !== h2) return 0;
  if (h1 ? Math.abs(p[1] - r[1]) > 0.5 : Math.abs(p[0] - r[0]) > 0.5) return 0;
  const a0 = h1 ? Math.min(p[0], q[0]) : Math.min(p[1], q[1]), a1 = h1 ? Math.max(p[0], q[0]) : Math.max(p[1], q[1]);
  const b0 = h1 ? Math.min(r[0], s[0]) : Math.min(r[1], s[1]), b1 = h1 ? Math.max(r[0], s[0]) : Math.max(r[1], s[1]);
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Static checks of a board: slanted lines, overlapping boxes / frames, lines through boxes / titles / labels, labels
 *  on boxes or frame borders, text density, protagonist / core counts, > 40 boxes, unknown ids. */
export function lintBoard(spec: BoardSpec, lang: "zh" | "en" = "zh"): BoardIssue[] {
  return layoutBoard(spec, lang).issues;
}

export interface BoardReport {
  /** boards found (a BoardDeck counts each of its boards) */
  boards: number;
  /** boxes on them */
  nodes: number;
  issues: { level: "error" | "warn" | "info"; code: string; msg: string }[];
}
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** lintBoard() results of every <Board> / <BoardDeck> in a rendered page (they carry them as data-bd-* attributes);
 *  used by `aui check`. Kept here, free of build artifacts, so tests can import it. */
export function boardReport(html: string): BoardReport {
  const out: BoardReport = { boards: 0, nodes: 0, issues: [] };
  for (const m of html.matchAll(/<div\b[^>]*\bdata-aui="(board|boarddeck)"[^>]*>/g)) {
    const tag = m[0];
    const attr = (n: string) => new RegExp(`\\b${n}="([^"]*)"`).exec(tag)?.[1];
    out.boards += m[1] === "boarddeck" ? Number(attr("data-bd-boards") ?? 0) : 1;
    out.nodes += Number(attr("data-bd-n") ?? 0);
    const lint = attr("data-bd-lint");
    if (lint)
      try {
        for (const i of JSON.parse(unesc(lint)) as { l: "error" | "warn" | "info"; c: string; m: string }[]) out.issues.push({ level: i.l, code: i.c, msg: i.m });
      } catch {}
  }
  return out;
}
