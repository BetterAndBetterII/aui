/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Diagrams rendered on the server as SVG: layered graph (architecture / modules / dependencies),
// animated diff between two graphs, class (UML) diagram, sequence diagram. All sit on a PanZoom surface in
// semantic mode: zooming moves and grows the boxes, but text stays 13 / 12 px and lines keep their width.
//
// Semantic SVG protocol (client-map.js does the zooming):
//   <svg data-sem> … <g data-cam> world-px content </g>     the client sets the camera transform on data-cam
//   <g data-at="x y">                                        drawn around (0,0) in screen px; stays unscaled at world (x, y)
//   <g data-at="x y" data-rot="deg">                         same, rotated (arrow heads)
//   <g data-n="id" data-wh="w h" data-grow>                  a graph node: the box grows a little with zoom
//   <g data-edge="from to">                                  a graph edge: its path is recomputed from the node boxes
//   any element with data-zoom-min="1.4"                     shown only from that zoom on
import { h, Fragment, type ActionEvent } from "./jsx";
import { cx, PanZoom, seriesColor, toneVar, type Tone } from "./components";
import { lang } from "./i18n";

void Fragment;

export interface GNode {
  id: string;
  label: string;
  sub?: string;
  group?: string;
  tone?: Tone;
  /** compartments (class diagram): each entry is a list of lines */
  sections?: string[][];
  /** stereotype shown above the label, e.g. "interface" */
  kind?: string;
}
export interface GEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  tone?: Tone;
  /** arrow head: "arrow" (default), "triangle" (extends), "diamond" (has), "none" */
  head?: "arrow" | "triangle" | "diamond" | "none";
  weight?: number;
  /** draw faded (0–1 opacity), e.g. imports behind runtime calls */
  fade?: number;
}
export interface GraphDiff {
  added?: string[];
  removed?: string[];
  changed?: string[];
  /** edge keys "from->to" */
  addedEdges?: string[];
  removedEdges?: string[];
}

const charW = (s: string, px = 12) => [...s].reduce((w, ch) => w + (/[⺀-￿]/.test(ch) ? px : px * 0.6), 0);
const f1 = (n: number) => String(Math.round(n * 10) / 10);

interface Placed extends GNode {
  x: number;
  y: number;
  w: number;
  h: number;
  rank: number;
}

/** Vertical layout of a node's text, top-based (y = baseline from the box top). `h0` = height without the sub line. */
function nodeLines(n: GNode) {
  const items: { t: "kind" | "label" | "sub" | "sec" | "sep"; text?: string; y: number; y0?: number }[] = [];
  const kindH = n.kind ? 14 : 0;
  let y = kindH;
  if (n.kind) items.push({ t: "kind", text: `«${n.kind}»`, y: 15, y0: 15 });
  const head = n.sub ? 52 : 40;
  if (n.sub) {
    items.push({ t: "label", text: n.label, y: y + 22, y0: y + 24.5 });
    items.push({ t: "sub", text: n.sub, y: y + 38 });
  } else items.push({ t: "label", text: n.label, y: y + 24.5, y0: y + 24.5 });
  y += head;
  for (const sec of n.sections ?? []) {
    items.push({ t: "sep", y: y });
    sec.forEach((ln, i) => items.push({ t: "sec", text: ln, y: y + 17 + i * 16 }));
    y += 8 + sec.length * 16;
  }
  if (n.sections?.length) y += 4;
  return { items, h: Math.max(40, y), h0: kindH + 40 + (y - kindH - head) };
}

/** Layered (Sugiyama-style) layout: cycles broken, ranks by longest path, order by barycenter sweeps. */
export function layout(nodes: GNode[], edges: GEdge[], dir: "LR" | "TB" = "LR", gap = { rank: 70, node: 18 }) {
  const ids = new Set(nodes.map((n) => n.id));
  const es = edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  const out = new Map<string, string[]>();
  for (const n of nodes) out.set(n.id, []);
  for (const e of es) out.get(e.from)!.push(e.to);
  // break cycles (DFS back edges)
  const state = new Map<string, number>();
  const back = new Set<string>();
  const dfs = (u: string) => {
    state.set(u, 1);
    for (const v of out.get(u)!) {
      if (state.get(v) === 1) back.add(`${u}->${v}`);
      else if (!state.get(v)) dfs(v);
    }
    state.set(u, 2);
  };
  for (const n of nodes) if (!state.get(n.id)) dfs(n.id);
  const dag = es.filter((e) => !back.has(`${e.from}->${e.to}`));
  // ranks by longest path
  const rank = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let it = 0; it < nodes.length; it++) {
    let changed = false;
    for (const e of dag) if (rank.get(e.to)! < rank.get(e.from)! + 1) rank.set(e.to, rank.get(e.from)! + 1), (changed = true);
    if (!changed) break;
  }
  const maxRank = Math.max(0, ...rank.values());
  const layers: string[][] = Array.from({ length: maxRank + 1 }, () => []);
  for (const n of nodes) layers[rank.get(n.id)!]!.push(n.id);
  const pos = new Map<string, number>();
  const setPos = () => layers.forEach((l) => l.forEach((id, i) => pos.set(id, i)));
  setPos();
  const preds = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const succs = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of dag) preds.get(e.to)!.push(e.from), succs.get(e.from)!.push(e.to);
  const bary = (id: string, nb: Map<string, string[]>) => {
    const xs = nb.get(id)!.map((x) => pos.get(x)!);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : pos.get(id)!;
  };
  for (let sweep = 0; sweep < 6; sweep++) {
    const down = sweep % 2 === 0;
    const order = down ? layers.slice(1) : layers.slice(0, -1).reverse();
    for (const l of order) {
      l.sort((a, b) => bary(a, down ? preds : succs) - bary(b, down ? preds : succs));
      l.forEach((id, i) => pos.set(id, i));
    }
  }
  // sizes (text is 13 px bold for the label, 12 px for everything else)
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const size = (n: GNode) => {
    const lines = [n.sub ?? "", n.kind ? `«${n.kind}»` : "", ...(n.sections ?? []).flat()];
    const w = Math.max(96, Math.ceil(Math.max(charW(n.label, 14.2), ...lines.map((l) => charW(l, 12.5)))) + 28);
    return { w, h: nodeLines(n).h };
  };
  const placed = new Map<string, Placed>();
  const sizes = new Map(nodes.map((n) => [n.id, size(n)]));
  let along = 0;
  const layerBreadth = layers.map((l) => l.reduce((s, id) => s + (dir === "LR" ? sizes.get(id)!.h : sizes.get(id)!.w) + gap.node, -gap.node));
  const maxBreadth = Math.max(...layerBreadth, 0);
  const depths: number[] = [];
  layers.forEach((l, r) => {
    const depth = Math.max(...l.map((id) => (dir === "LR" ? sizes.get(id)!.w : sizes.get(id)!.h)), 0);
    depths.push(depth);
    let across = (maxBreadth - layerBreadth[r]!) / 2;
    for (const id of l) {
      const s = sizes.get(id)!;
      const n = byId.get(id)!;
      if (dir === "LR") placed.set(id, { ...n, ...s, rank: r, x: along + (depth - s.w) / 2, y: across }), (across += s.h + gap.node);
      else placed.set(id, { ...n, ...s, rank: r, x: across, y: along + (depth - s.h) / 2 }), (across += s.w + gap.node);
    }
    along += depth + gap.rank;
  });
  const W = Math.max(...[...placed.values()].map((p) => p.x + p.w), 1);
  const H = Math.max(...[...placed.values()].map((p) => p.y + p.h), 1);
  // smallest zoom at which fixed-size boxes still don't touch (neighbours in a layer, consecutive layers)
  let kMin = 0.3;
  for (const l of layers)
    for (let i = 1; i < l.length; i++) {
      const a = placed.get(l[i - 1]!)!, b = placed.get(l[i]!)!;
      const d = dir === "LR" ? b.y + b.h / 2 - (a.y + a.h / 2) : b.x + b.w / 2 - (a.x + a.w / 2);
      const need = (dir === "LR" ? (a.h + b.h) / 2 : (a.w + b.w) / 2) + 8;
      if (d > 0) kMin = Math.max(kMin, need / d);
    }
  for (let r = 1; r < depths.length; r++) kMin = Math.max(kMin, ((depths[r - 1]! + depths[r]!) / 2 + 24) / ((depths[r - 1]! + depths[r]!) / 2 + gap.rank));
  return { placed, edges: es, width: W, height: H, back, dir, kMin: Math.min(1, kMin) };
}

export type GraphLayout = ReturnType<typeof layout>;

/** Outer box [x, y, w, h] of some nodes in a Graph's content px (what `focus` takes); all nodes when `ids` is empty. */
export function graphBox(L: GraphLayout, ids: string[] = [], pad = 16): [number, number, number, number] {
  const ns = [...L.placed.values()].filter((n) => !ids.length || ids.includes(n.id));
  if (!ns.length) return [0, 0, L.width + pad * 2, L.height + pad * 2];
  const x0 = Math.min(...ns.map((n) => n.x)), y0 = Math.min(...ns.map((n) => n.y));
  const x1 = Math.max(...ns.map((n) => n.x + n.w)), y1 = Math.max(...ns.map((n) => n.y + n.h));
  return [x0 + pad, y0 + pad, x1 - x0, y1 - y0];
}

/** Same curve as client-map.js edgePath(): boxes are {x, y, w, h} (top-left + size). */
export function edgePath(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, dir: "LR" | "TB") {
  let x1: number, y1: number, x2: number, y2: number, c1x: number, c1y: number, c2x: number, c2y: number;
  if (dir === "LR") {
    const fwd = b.x + b.w / 2 > a.x + a.w / 2;
    (x1 = fwd ? a.x + a.w : a.x), (y1 = a.y + a.h / 2), (x2 = fwd ? b.x : b.x + b.w), (y2 = b.y + b.h / 2);
    const dx = Math.max(30, Math.abs(x2 - x1) / 2) * (fwd ? 1 : -1);
    (c1x = x1 + dx), (c1y = y1), (c2x = x2 - dx), (c2y = y2);
  } else {
    const fwd = b.y + b.h / 2 > a.y + a.h / 2;
    (x1 = a.x + a.w / 2), (y1 = fwd ? a.y + a.h : a.y), (x2 = b.x + b.w / 2), (y2 = fwd ? b.y : b.y + b.h);
    const dy = Math.max(26, Math.abs(y2 - y1) / 2) * (fwd ? 1 : -1);
    (c1x = x1), (c1y = y1 + dy), (c2x = x2), (c2y = y2 - dy);
  }
  // point on the curve at t = 0.5 (where its label goes)
  const mx = (x1 + 3 * c1x + 3 * c2x + x2) / 8, my = (y1 + 3 * c1y + 3 * c2y + y2) / 8;
  return { d: `M${f1(x1)},${f1(y1)} C${f1(c1x)},${f1(c1y)} ${f1(c2x)},${f1(c2y)} ${f1(x2)},${f1(y2)}`, x2, y2, mx, my, angle: Math.atan2(y2 - c2y, x2 - c2x) };
}

/** Arrow head pointing along +x with its tip at (0,0) (the client rotates and places it). */
function headPath(kind: GEdge["head"], color: string) {
  if (kind === "none") return null;
  if (kind === "triangle") return <path d="M0,0 L-11,-6 L-11,6 Z" fill="var(--aui-card)" stroke={color} stroke-width="1.3" />;
  if (kind === "diamond") return <path d="M0,0 L-7,-4.5 L-14,0 L-7,4.5 Z" fill={color} />;
  return <path d="M-8,-4.5 L0,0 L-8,4.5" fill="none" stroke={color} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />;
}
const deg = (rad: number) => Math.round((rad * 180) / Math.PI * 10) / 10;
const at = (x: number, y: number, rot?: number) => ({ "data-at": `${f1(x)} ${f1(y)}`, "data-rot": rot ? String(rot) : undefined, transform: `translate(${f1(x)},${f1(y)})${rot ? ` rotate(${rot})` : ""}` });

/**
 * Layered graph: modules and dependencies, services and calls, classes and relations.
 * - `highlight`: ids to emphasize (others fade, 600 ms cross-fade) — for guided tours
 * - `focus`: node ids (or a content box) the camera flies to (600 ms) whenever it changes
 * - `diff` + `run`: animate what changed (added pop in, removed fade, changed outlined); bump `run` to replay
 * - `subZoom`: the `sub` line (file counts…) shows only from this zoom on (e.g. 1.4)
 * - `onNode`: a node was tapped (its id)
 * - `enter` / `leave`: this graph is the inside of node `enter` of the previous graph (zooms out of that box), or the
 *   previous graph was the inside of node `leave` of this one (pulls back out of it)
 * Groups get fixed categorical colors (legend shown when there are ≥2 groups).
 */
type GraphProps = { nodes: GNode[]; edges: GEdge[]; dir?: "LR" | "TB" | "auto"; highlight?: string[]; focus?: string[] | [number, number, number, number] | null; diff?: GraphDiff; run?: number; height?: number; fill?: boolean; groups?: string[]; legend?: boolean; subZoom?: number; onNode?: (id: string, ev: ActionEvent) => unknown; enter?: string; leave?: string; id?: string; controls?: boolean; class?: string; /** browser-side guided tour: one entry per step; the camera flies to `focus` and `highlight` cross-fades when the <Seg name={stepSeg}> value (the step index, "0", "1", …) changes — no server round trip, each browser on its own step */ steps?: { focus?: string[]; highlight?: string[] }[]; stepSeg?: string };

/** Pick the direction that shows the graph biggest in a box of `boxW` × `boxH`. */
function bestDir(nodes: GNode[], edges: GEdge[], boxW: number, boxH: number): "LR" | "TB" {
  const sc = (d: "LR" | "TB") => {
    const l = layout(nodes, edges, d);
    return Math.min(boxW / (l.width + 32), boxH / (l.height + 32));
  };
  return sc("TB") > sc("LR") * 1.08 ? "TB" : "LR";
}

export function Graph(props: GraphProps) {
  if (props.dir !== "auto") return GraphPanel(props as GraphProps & { dir?: "LR" | "TB" });
  const boxH = props.height ?? 380;
  return (
    <div data-aui="graph-auto" class={cx(props.fill && "h-full", props.class)}>
      <div class={cx("lg:hidden", props.fill && "h-full")}>{GraphPanel({ ...props, class: undefined, id: props.id, dir: bestDir(props.nodes, props.edges, 330, props.fill ? 600 : boxH) })}</div>
      <div class={cx("max-lg:hidden", props.fill && "h-full")}>{GraphPanel({ ...props, class: undefined, id: props.id ? `${props.id}-wide` : undefined, dir: bestDir(props.nodes, props.edges, 760, props.fill ? 800 : boxH) })}</div>
    </div>
  );
}

function GraphPanel({ nodes, edges, dir = "LR", highlight, focus, diff, run = 0, height = 380, fill, groups: groupOrder, legend = true, subZoom, onNode, enter, leave, id, controls, class: c, steps, stepSeg }: GraphProps & { dir?: "LR" | "TB" }) {
  const L = layout(nodes, edges, dir);
  const pad = 16;
  const W = Math.ceil(L.width + pad * 2), H = Math.ceil(L.height + pad * 2);
  const groups = groupOrder ?? [...new Set(nodes.map((n) => n.group).filter(Boolean) as string[])];
  const gColor = (g?: string) => (g ? seriesColor(Math.max(0, groups.indexOf(g))) : "var(--aui-fg3)");
  const hl = highlight?.length ? new Set(highlight) : null;
  const added = new Set(diff?.added), removed = new Set(diff?.removed), changed = new Set(diff?.changed);
  const addedE = new Set(diff?.addedEdges), removedE = new Set(diff?.removedEdges);
  let delay = 0;
  // edge labels go in their own layer above the nodes, so no node or later line covers them
  const elbs: any[] = [];
  const nextDelay = () => (delay += 90);
  const fbox = focus == null ? null : typeof focus[0] === "number" ? (focus as [number, number, number, number]) : (focus as string[]).length ? graphBox(L, focus as string[], pad) : null;
  const P = (n: Placed) => ({ x: n.x + pad, y: n.y + pad, w: n.w, h: n.h });
  const legendRow = legend && groups.length > 1 && (
    <div class={cx("flex flex-wrap gap-x-3.5 gap-y-1 text-tiny text-fg2", fill && "aui-graph-legend")}>
      {groups.map((g) => (
        <span class="inline-flex items-center gap-1.5">
          <span class="size-2.5 rounded-[3px]" style={{ background: gColor(g) }} />
          {g}
        </span>
      ))}
      {diff && [<span class="inline-flex items-center gap-1.5 text-good-ink">{lang() === "zh" ? "+ 新增" : "+ added"}</span>, <span class="inline-flex items-center gap-1.5 text-bad-ink">{lang() === "zh" ? "− 删除" : "− removed"}</span>, <span class="inline-flex items-center gap-1.5 text-warn-ink">{lang() === "zh" ? "~ 有变化" : "~ changed"}</span>]}
    </div>
  );
  return (
    <div data-aui="graph" class={cx(fill ? "relative h-full" : "flex flex-col gap-2", c)}>
      {legendRow}
      <PanZoom width={W} contentHeight={H} height={height} fill={fill} semantic kMin={L.kMin} focus={fbox} id={id} controls={controls} steps={steps && stepSeg ? steps.map((st) => ({ f: st.focus?.length ? graphBox(L, st.focus, pad).map((n) => Math.round(n * 10) / 10) : null, h: st.highlight ?? st.focus ?? [] })) : undefined} stepSeg={stepSeg}>
        <svg class={cx("aui-sem", diff && "aui-anim")} data-sem="" data-dir={dir} data-gkey={nodes.map((n) => n.id).join(" ").slice(0, 400)} data-enter={enter} data-leave={leave} data-run={String(run)} width={W} height={H} style={{ fontFamily: "var(--font-sans)" }} onPick={onNode ? (ev: ActionEvent) => onNode(String(ev.value), ev) : undefined} action="node">
          <g data-cam="">
            {L.edges.map((e) => {
              const a = L.placed.get(e.from)!, b = L.placed.get(e.to)!;
              const key = `${e.from}->${e.to}`;
              const isAdd = addedE.has(key), isRem = removedE.has(key);
              const dim = hl && !(hl.has(e.from) && hl.has(e.to));
              const col = isAdd ? "var(--aui-good)" : isRem ? "var(--aui-bad)" : e.tone ? toneVar[e.tone] : "var(--aui-fg3)";
              const ep = edgePath(P(a), P(b), dir);
              return (
                <g class="aui-e" data-edge={`${e.from} ${e.to}`} opacity={dim ? "0.08" : e.fade != null ? String(e.fade) : "1"}>
                  <path class={isAdd ? "added" : isRem ? "removed" : undefined} style={isAdd || isRem ? ({ "--d": `${nextDelay()}ms`, "--len": "600" } as any) : undefined} d={ep.d} fill="none" stroke={col} stroke-width={f1(Math.min(3, 1.2 + (e.weight ?? 0) * 0.25))} stroke-dasharray={isRem ? "4 4" : e.dashed ? "5 4" : undefined}>
                    <title>{`${a.label} → ${b.label}${e.label ? `: ${e.label}` : ""}`}</title>
                  </path>
                  {(e.head ?? "arrow") !== "none" && (
                    <g class="aui-eh" {...at(ep.x2, ep.y2, deg(ep.angle))}>
                      {headPath(e.head ?? "arrow", col)}
                    </g>
                  )}
                  {e.label && void elbs.push(
                    <g class="aui-elb" data-elb={`${e.from} ${e.to}`} opacity={dim ? "0.08" : "1"} {...at(ep.mx, ep.my)}>
                      <rect x={f1(-(charW(e.label, 12) + 12) / 2)} y="-10" width={f1(charW(e.label, 12) + 12)} height="20" rx="10" fill="var(--aui-card)" stroke="color-mix(in oklab, var(--aui-fg) 12%, transparent)" stroke-width="1" />
                      <text x="0" y="4" text-anchor="middle" style={{ fill: "var(--aui-fg2)", fontSize: "12px" }}>
                        {e.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            {[...L.placed.values()].map((n) => {
              const isAdd = added.has(n.id), isRem = removed.has(n.id), isChg = changed.has(n.id);
              const dim = hl && !hl.has(n.id);
              const accent = n.tone ? toneVar[n.tone] : gColor(n.group);
              const ring = isAdd ? "var(--aui-good)" : isRem ? "var(--aui-bad)" : isChg ? "var(--aui-warn)" : hl?.has(n.id) ? "var(--aui-accent)" : "color-mix(in oklab, var(--aui-fg) 10%, transparent)";
              const lines = nodeLines(n);
              const zk = subZoom && n.sub ? subZoom : undefined;
              const cy = (y: number) => f1(y - n.h / 2);
              const cy0 = (y: number) => f1(y - lines.h0 / 2);
              const kids: any[] = [];
              for (const it of lines.items) {
                if (it.t === "sep") kids.push(<line class="aui-ns" x1={f1(-n.w / 2)} x2={f1(n.w / 2)} y1={cy(it.y - 2)} y2={cy(it.y - 2)} stroke="color-mix(in oklab, var(--aui-fg) 10%, transparent)" />);
                else if (it.t === "kind") kids.push(<text x="0" y={cy(it.y)} data-y0={zk ? cy0(it.y0!) : undefined} text-anchor="middle" style={{ fill: "var(--aui-fg3)", fontSize: "12px" }}>{it.text}</text>);
                else if (it.t === "label") kids.push(<text class="aui-nl" x="0" y={cy(it.y)} data-y0={zk ? cy0(it.y0!) : undefined} text-anchor="middle" style={{ fill: "var(--aui-fg)", fontSize: "13px", fontWeight: "600" }}>{it.text}</text>);
                else if (it.t === "sub") kids.push(<text x="0" y={cy(it.y)} data-zoom-min={zk ? String(zk) : undefined} text-anchor="middle" style={{ fill: "var(--aui-fg3)", fontSize: "12px" }}>{it.text}</text>);
                else kids.push(<text x={f1(-n.w / 2 + 10)} y={cy(it.y)} style={{ fill: "var(--aui-fg2)", fontSize: "12px", fontFamily: "var(--font-mono)" }}>{it.text}</text>);
              }
              const grow = !n.sections?.length;
              return (
                <g class="aui-n" data-n={n.id} data-wh={`${n.w} ${n.h}`} data-h0={zk ? f1(lines.h0) : undefined} data-zk={zk ? String(zk) : undefined} data-grow={grow ? "" : undefined} {...at(n.x + pad + n.w / 2, n.y + pad + n.h / 2)} opacity={dim ? "0.2" : "1"}>
                  <g class={isAdd ? "added" : isRem ? "removed" : undefined} style={isAdd || isRem ? ({ "--d": `${nextDelay()}ms` } as any) : undefined}>
                    <rect class="aui-nb" x={f1(-n.w / 2)} y={f1(-n.h / 2)} width={n.w} height={n.h} rx="9" fill="var(--aui-card)" stroke={ring} stroke-width={isAdd || isRem || isChg || hl?.has(n.id) ? "2" : "1"} stroke-dasharray={isRem ? "4 3" : undefined} />
                    <rect class="aui-na" x={f1(-n.w / 2)} y={f1(-n.h / 2 + 8)} width="3" height={Math.min(24, n.h - 16)} rx="1.5" fill={accent} />
                    {kids}
                    {(isAdd || isRem || isChg) && (
                      <g class="aui-nc" transform={`translate(${f1(n.w / 2)},${f1(-n.h / 2)})`}>
                        <circle cx="0" cy="0" r="9" fill={ring} stroke="var(--aui-card)" stroke-width="2" />
                        <text x="0" y="4" text-anchor="middle" style={{ fill: "#fff", fontSize: "12px", fontWeight: "700" }}>
                          {isAdd ? "+" : isRem ? "−" : "~"}
                        </text>
                      </g>
                    )}
                    <title>{`${n.label}${n.sub ? ` — ${n.sub}` : ""}`}</title>
                  </g>
                </g>
              );
            })}
            <g class="aui-elbs">{elbs}</g>
          </g>
        </svg>
      </PanZoom>
    </div>
  );
}

/** Union of two graphs with a diff, ready for <Graph diff={...}>. Nodes match by id; `changed` = same id, different sub/sections. */
export function diffGraphs(before: { nodes: GNode[]; edges: GEdge[] }, after: { nodes: GNode[]; edges: GEdge[] }) {
  const bN = new Map(before.nodes.map((n) => [n.id, n])), aN = new Map(after.nodes.map((n) => [n.id, n]));
  const key = (e: GEdge) => `${e.from}->${e.to}`;
  const bE = new Map(before.edges.map((e) => [key(e), e])), aE = new Map(after.edges.map((e) => [key(e), e]));
  const nodes = [...after.nodes, ...before.nodes.filter((n) => !aN.has(n.id))];
  const edges = [...after.edges, ...before.edges.filter((e) => !aE.has(key(e)))];
  const diff: GraphDiff = {
    added: after.nodes.filter((n) => !bN.has(n.id)).map((n) => n.id),
    removed: before.nodes.filter((n) => !aN.has(n.id)).map((n) => n.id),
    changed: after.nodes.filter((n) => bN.has(n.id) && JSON.stringify([n.sub, n.sections]) !== JSON.stringify([bN.get(n.id)!.sub, bN.get(n.id)!.sections])).map((n) => n.id),
    addedEdges: [...aE.keys()].filter((k) => !bE.has(k)),
    removedEdges: [...bE.keys()].filter((k) => !aE.has(k)),
  };
  return { nodes, edges, diff };
}

export interface UmlClass {
  name: string;
  kind?: "class" | "interface" | "module";
  fields?: string[];
  methods?: string[];
  group?: string;
}
/** UML class diagram. relations: extends (hollow triangle), implements (dashed triangle), has (diamond), uses (dashed arrow). */
export function ClassDiagram({ classes, relations, height = 420, dir = "TB", fill, highlight, focus, onNode, id }: { classes: UmlClass[]; relations: { from: string; to: string; kind: "extends" | "implements" | "has" | "uses"; label?: string }[]; height?: number; dir?: "LR" | "TB" | "auto"; fill?: boolean; highlight?: string[]; focus?: string[]; onNode?: (id: string, ev: ActionEvent) => unknown; id?: string }) {
  const nodes: GNode[] = classes.map((c) => ({ id: c.name, label: c.name, kind: c.kind && c.kind !== "class" ? c.kind : undefined, group: c.group, sections: [c.fields ?? [], c.methods ?? []].filter((s) => s.length) }));
  const edges: GEdge[] = relations.map((r) => ({ from: r.from, to: r.to, label: r.label, head: r.kind === "extends" || r.kind === "implements" ? "triangle" : r.kind === "has" ? "diamond" : "arrow", dashed: r.kind === "implements" || r.kind === "uses" }));
  return <Graph nodes={nodes} edges={edges} dir={dir} height={height} fill={fill} highlight={highlight} focus={focus} onNode={onNode} id={id} />;
}

export interface SeqMessage {
  from: string;
  to: string;
  label: string;
  /** "call" solid, "return" dashed, "async" open arrow */
  kind?: "call" | "return" | "async";
  note?: string;
  tone?: Tone;
}
/** Sequence diagram: participants as lifelines, messages top to bottom. Phones (< 640 px) get a numbered step list. */
export function Sequence({ participants, messages, height, fill, focus, id }: { participants: { id: string; label?: string; sub?: string }[]; messages: SeqMessage[]; height?: number; fill?: boolean; /** message indexes (0-based) the camera flies to when this changes */ focus?: number[] | null; id?: string }) {
  const colW = Math.max(118, ...participants.map((p) => charW(p.label ?? p.id, 13) + 30));
  const top = 50, rowH = messages.some((m) => m.note) ? 52 : 40;
  const selfPad = messages.some((m) => m.from === m.to && m.from === participants[participants.length - 1]?.id) ? Math.max(...messages.filter((m) => m.from === m.to).map((m) => charW(m.label, 12) + 40)) : 0;
  const W = participants.length * colW + 24 + selfPad;
  // long sequences get an empty row every 10 steps for the repeated lane names
  const repeat = messages.length > 12;
  const gapsBefore = (i: number) => (repeat ? Math.floor(i / 10) : 0);
  const H = top + (messages.length + gapsBefore(messages.length - 1)) * rowH + 30;
  const xOf = new Map(participants.map((p, i) => [p.id, 14 + i * colW + colW / 2]));
  const nameOf = new Map(participants.map((p) => [p.id, p.label ?? p.id]));
  const rowY = (i: number) => top + 10 + (i + gapsBefore(i)) * rowH + 16;
  const fbox: [number, number, number, number] | null = focus?.length
    ? (() => {
        const xs = focus.flatMap((i) => (messages[i] ? [xOf.get(messages[i]!.from)!, xOf.get(messages[i]!.to)!] : []));
        const ys = focus.filter((i) => messages[i]).map(rowY);
        return xs.length ? [Math.min(...xs) - colW / 2, Math.min(...ys) - 24, Math.max(...xs) - Math.min(...xs) + colW, Math.max(...ys) - Math.min(...ys) + 40] : null;
      })()
    : null;
  return (
    <div data-aui="sequence" class={cx(fill && "h-full")}>
      {/* phones: a numbered step list (a wide diagram would shrink below readable size) */}
      <ol class={cx("flex flex-col sm:hidden", fill && "h-full overflow-y-auto")}>
        {messages.map((m, i) => (
          <li class="flex gap-2.5 border-b border-hair py-2 last:border-0">
            <span class="w-5 shrink-0 pt-px text-right text-tiny text-fg3 tabular-nums">{i + 1}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-1 text-tiny text-fg3">
                <span class="font-med text-fg2">{nameOf.get(m.from)}</span>
                <span>{m.from === m.to ? "↻" : m.kind === "return" ? "↩ →" : "→"}</span>
                {m.from !== m.to && <span class="font-med text-fg2">{nameOf.get(m.to)}</span>}
              </div>
              <div class={m.kind === "return" ? "text-meta text-fg2" : "text-meta"}>{m.label}</div>
              {m.note && <div class="text-tiny text-fg3">{m.note}</div>}
            </div>
          </li>
        ))}
      </ol>
      <div class={cx("max-sm:hidden", fill && "h-full")}>
        <PanZoom width={W} contentHeight={H} height={height ?? Math.min(H, 460)} fill={fill} semantic kMin={Math.min(1, (colW - 8) / colW)} focus={fbox} id={id}>
          <svg class="aui-sem" data-sem="" width={W} height={H} style={{ fontFamily: "var(--font-sans)" }}>
            <g data-cam="">
              {participants.map((p) => {
                const x = xOf.get(p.id)!;
                const bh = p.sub ? 42 : 32;
                return (
                  <g>
                    <line x1={x} x2={x} y1={top - 6} y2={H - 8} stroke="color-mix(in oklab, var(--aui-fg) 14%, transparent)" stroke-dasharray="3 4" />
                    <g class="aui-seq-head" data-stick="" {...at(x, 6 + bh / 2)}>
                      <rect x={f1(-(colW - 16) / 2)} y={f1(-bh / 2)} width={colW - 16} height={bh} rx="9" fill="var(--aui-card)" stroke="color-mix(in oklab, var(--aui-fg) 12%, transparent)" />
                      <text x="0" y={p.sub ? "-3" : "4.5"} text-anchor="middle" style={{ fill: "var(--aui-fg)", fontSize: "13px", fontWeight: "600" }}>
                        {p.label ?? p.id}
                      </text>
                      {p.sub && (
                        <text x="0" y="13" text-anchor="middle" style={{ fill: "var(--aui-fg3)", fontSize: "12px" }}>
                          {p.sub}
                        </text>
                      )}
                    </g>
                  </g>
                );
              })}
              {messages.map((m, i) => {
                const y = rowY(i);
                const x1 = xOf.get(m.from)!, x2 = xOf.get(m.to)!;
                const col = m.tone ? toneVar[m.tone] : m.kind === "return" ? "var(--aui-fg3)" : "var(--aui-fg2)";
                if (x1 === x2)
                  return (
                    <g class="aui-seq-msg">
                      <g {...at(x1, y)}>
                        <path d="M0,-8 h26 v14 h-24" fill="none" stroke={col} stroke-width="1.4" />
                        <path d="M10,1.5 L2,6 L10,10.5" fill="none" stroke={col} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                        <text x="32" y="-1" style={{ fill: "var(--aui-fg)", fontSize: "12px" }}>
                          {m.label}
                        </text>
                      </g>
                      <g {...at(4, y)}>
                        <text x="0" y="4" style={{ fill: "var(--aui-fg3)", fontSize: "12px" }}>
                          {String(i + 1)}
                        </text>
                      </g>
                    </g>
                  );
                const mid = (x1 + x2) / 2;
                const right = x2 > x1;
                return (
                  <g class="aui-seq-msg">
                    <line x1={x1} x2={x2 + (right ? -2 : 2)} y1={y} y2={y} stroke={col} stroke-width="1.4" stroke-dasharray={m.kind === "return" ? "5 4" : undefined} />
                    <g {...at(x2 + (right ? -1 : 1), y, right ? undefined : 180)}>
                      <path d="M-8,-4.5 L0,0 L-8,4.5" fill="none" stroke={col} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                    </g>
                    <g {...at(x1, y)}>
                      <circle cx="0" cy="0" r="2.5" fill={col} />
                    </g>
                    <g {...at(mid, y)}>
                      <text x="0" y="-6" text-anchor="middle" style={{ fill: m.kind === "return" ? "var(--aui-fg2)" : "var(--aui-fg)", fontSize: "12px", paintOrder: "stroke", stroke: "var(--aui-fill)", strokeWidth: "3px" }}>
                        {m.label}
                      </text>
                      {m.note && (
                        <text x="0" y="15" text-anchor="middle" style={{ fill: "var(--aui-fg3)", fontSize: "12px", paintOrder: "stroke", stroke: "var(--aui-fill)", strokeWidth: "3px" }}>
                          {m.note.length > 60 ? m.note.slice(0, 58) + "…" : m.note}
                          <title>{m.note}</title>
                        </text>
                      )}
                    </g>
                    <g {...at(4, y)}>
                      <text x="0" y="4" style={{ fill: "var(--aui-fg3)", fontSize: "12px" }}>
                        {String(i + 1)}
                      </text>
                    </g>
                  </g>
                );
              })}
              {/* long sequences: repeat the lane names every 10 steps so they stay in view */}
              {repeat &&
                Array.from({ length: Math.floor((messages.length - 1) / 10) }, (_, k) => {
                  // centred in the empty row reserved before step (k+1)*10+1
                  const y = top + 10 + ((k + 1) * 10 + k) * rowH + rowH / 2 + 4;
                  return participants.map((p) => (
                    <g class="aui-lane" {...at(xOf.get(p.id)!, y)}>
                      <text x="0" y="0" text-anchor="middle" style={{ fill: "var(--aui-fg3)", fontSize: "12px", fontWeight: "600", paintOrder: "stroke", stroke: "var(--aui-fill)", strokeWidth: "4px" }}>
                        {p.label ?? p.id}
                      </text>
                    </g>
                  ));
                })}
            </g>
          </svg>
        </PanZoom>
      </div>
    </div>
  );
}
