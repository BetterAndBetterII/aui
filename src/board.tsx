/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Architecture boards in the whiteboard "diagram-style" (layout, routing and lint in board-layout.ts), and the report
// shell around them:
//   <Board>      one board: grid of boxes in frames, orthogonal lines with label capsules, legend, layers, lint
//   <BoardDeck>  several views (Seg) + sub-boards reached by tapping a box (zoom from the tap point), breadcrumbs /
//                back / Esc / #board=<id> deep links, jump list, layer filter, zoom / fit / full screen / print /
//                SVG export, phone 画板 / 大纲 switch, detail drawers (<Push>) opened by boxes with `detail`
//   <FlowSheet>  a readable sub-page: category pill, question title, 3–4 step cards, a role / detail table, a conclusion
// Navigation, layers and the drawing mode are browser view state (client-board.js); nothing here sends actions
// except a Board's `onNode`.
import { h, Fragment, raw, type ActionEvent } from "./jsx";
import { cx, Icon, PanZoom, type Tone } from "./components";
import { Push } from "./layout";
import { initials, nameSlot } from "./media";
import { lang } from "./i18n";
import iconNodes from "lucide-static/icon-nodes.json" with { type: "json" };
import { layoutBoard, lintBoard, textW, CAP_FONT, type BoardSpec, type BoardLayout, type PlacedNode, type PlacedZone, type PlacedEdge, type Pt, type BoardIssue, type BoardKind, type BoardChange, type LegendItem } from "./board-layout";

export { layoutBoard, lintBoard, wrapText, textW } from "./board-layout";
export type { BoardSpec, BoardNode, BoardEdge, BoardZone, BoardKind, BoardShape, BoardSide, BoardChange, BoardIssue, BoardLayout, BoardBadgeTone } from "./board-layout";

void Fragment;

const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);
const zhOrEn = (): "zh" | "en" => (lang() === "zh" ? "zh" : "en");
const f1 = (n: number) => String(Math.round(n * 10) / 10);
const safeId = (s: string) => String(s).replace(/[^\w-]/g, "_");

// ---------------------------------------------------------------- colours (CSS variables in board.css, light + dark)

const FILL: Record<BoardKind, string> = { st: "var(--bd-st-fill)", core: "var(--bd-core-fill)", plain: "var(--bd-plain-fill)", green: "var(--bd-plain-fill)", todo: "var(--bd-todo-fill)", salmon: "var(--bd-salmon-fill)" };
const STROKE: Record<BoardKind, string> = { st: "var(--bd-green)", core: "var(--bd-blue)", plain: "var(--bd-blue)", green: "var(--bd-green)", todo: "var(--bd-blue)", salmon: "var(--bd-blue)" };
const INK: Record<BoardKind, string> = { st: "var(--bd-st-ink)", core: "var(--bd-core-ink)", plain: "var(--bd-ink)", green: "var(--bd-ink)", todo: "var(--bd-todo-ink)", salmon: "var(--bd-salmon-ink)" };
const INK2: Record<BoardKind, string> = { st: "var(--bd-ink2)", core: "var(--bd-core-ink2)", plain: "var(--bd-ink2)", green: "var(--bd-ink2)", todo: "var(--bd-todo-ink)", salmon: "var(--bd-salmon-ink)" };
const BADGE: Record<string, [string, string]> = { good: ["var(--bd-green)", "#fff"], warn: ["var(--bd-warn)", "#2b1d00"], bad: ["var(--bd-bad)", "#fff"], info: ["var(--bd-blue)", "#fff"], neutral: ["var(--bd-muted)", "#fff"], star: ["var(--bd-warn)", "#2b1d00"] };
const CHG: Record<BoardChange, [string, string, string]> = { added: ["var(--bd-green)", "#fff", "+"], changed: ["var(--bd-warn)", "#2b1d00", "~"], removed: ["var(--bd-bad)", "#fff", "−"] };

function svgIcon(name: string, x: number, y: number, size: number, color: string) {
  const nodes = (iconNodes as any)[name] ?? (iconNodes as any)["circle-question-mark"] ?? [];
  return (
    <g transform={`translate(${f1(x)},${f1(y)}) scale(${f1(size / 24)})`} fill="none" stroke={color} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      {(nodes as [string, Record<string, string>][]).map(([t, a]) => h(t, a))}
    </g>
  );
}

/** avatar text for small circles: one CJK character (two never fit), or up to two Latin initials */
export function avatarText(name: string): string {
  const ini = initials(name);
  return /[⺀-鿿가-힯]/.test(ini) ? [...ini][0]! : ini.slice(0, 2);
}
const lyAttr = (ly?: string[]) => (ly && ly.length ? ly.map(safeId).join(" ") : undefined);

/** rounded polyline: straight runs, 6 px arcs at the bends */
function pathD(pts: Pt[], r = 6): string {
  if (pts.length < 2) return "";
  let d = `M${f1(pts[0]![0])},${f1(pts[0]![1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1]!, c = pts[i]!, n = pts[i + 1]!;
    const l1 = Math.abs(c[0] - p[0]) + Math.abs(c[1] - p[1]), l2 = Math.abs(n[0] - c[0]) + Math.abs(n[1] - c[1]);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const ax = c[0] - Math.sign(c[0] - p[0]) * rr, ay = c[1] - Math.sign(c[1] - p[1]) * rr;
    const bx = c[0] + Math.sign(n[0] - c[0]) * rr, by = c[1] + Math.sign(n[1] - c[1]) * rr;
    d += ` L${f1(ax)},${f1(ay)} Q${f1(c[0])},${f1(c[1])} ${f1(bx)},${f1(by)}`;
  }
  const z = pts[pts.length - 1]!;
  return d + ` L${f1(z[0])},${f1(z[1])}`;
}
/** arrow head at `tip` pointing away from `from` */
function head(tip: Pt, from: Pt, color: string) {
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  return <path class="bd-ah" d="M0,0 L-9,-4.6 L-9,4.6 Z" fill={color} transform={`translate(${f1(tip[0])},${f1(tip[1])}) rotate(${f1((a * 180) / Math.PI)})`} />;
}

function nodeShape(n: PlacedNode) {
  const fill = FILL[n.kind], stroke = STROKE[n.kind];
  const sw = n.kind === "st" ? "2" : "1.5";
  const dash = n.change === "removed" ? "5 4" : undefined;
  if (n.shape === "database") {
    const ry = 8, rx = n.w / 2;
    return [
      <path class="bd-box" d={`M${f1(n.x)},${f1(n.y + ry)} A${f1(rx)},${ry} 0 0 1 ${f1(n.x + n.w)},${f1(n.y + ry)} V${f1(n.y + n.h - ry)} A${f1(rx)},${ry} 0 0 1 ${f1(n.x)},${f1(n.y + n.h - ry)} Z`} fill={fill} stroke={stroke} stroke-width={sw} stroke-dasharray={dash} />,
      <path d={`M${f1(n.x)},${f1(n.y + ry)} A${f1(rx)},${ry} 0 0 0 ${f1(n.x + n.w)},${f1(n.y + ry)}`} fill="none" stroke={stroke} stroke-width={sw} />,
    ];
  }
  if (n.shape === "diamond") {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    return [<path class="bd-box" d={`M${f1(cx)},${f1(n.y)} L${f1(n.x + n.w)},${f1(cy)} L${f1(cx)},${f1(n.y + n.h)} L${f1(n.x)},${f1(cy)} Z`} fill={fill} stroke={stroke} stroke-width={sw} stroke-linejoin="round" stroke-dasharray={dash} />];
  }
  return [<rect class="bd-box" x={f1(n.x)} y={f1(n.y)} width={f1(n.w)} height={f1(n.h)} rx="10" fill={fill} stroke={stroke} stroke-width={sw} stroke-dasharray={dash} />];
}

function nodeText(n: PlacedNode) {
  const out: any[] = [];
  const lead = n.icon || n.avatar ? 24 : 0;
  const bodyH = n.body.length ? 4 + n.body.length * 17 : 0;
  const textH = n.title.length * n.lh + bodyH;
  const top = n.shape === "database" ? n.y + 16 + (n.h - 16 - textH) / 2 : n.y + (n.h - textH) / 2;
  const cx = n.x + n.w / 2;
  n.title.forEach((t, i) => {
    const base = top + i * n.lh + n.lh / 2 + n.font * 0.36;
    const shift = i === 0 && lead ? lead / 2 : 0;
    if (i === 0 && lead) {
      const tw = textW(t, n.font, n.weight) / 1.04;
      const ix = cx + shift - tw / 2 - lead;
      const iy = top + n.lh / 2;
      if (n.avatar) {
        const slot = nameSlot(n.avatar);
        out.push(<circle cx={f1(ix + 9)} cy={f1(iy)} r="9.5" fill={`var(--aui-s${slot})`} />);
        out.push(
          <text x={f1(ix + 9)} y={f1(iy + 3.6)} text-anchor="middle" class="bd-av">
            {avatarText(n.avatar)}
          </text>,
        );
      } else out.push(svgIcon(n.icon!, ix, iy - 9, 18, INK[n.kind]));
    }
    out.push(
      <text x={f1(cx + shift)} y={f1(base)} text-anchor="middle" class="bd-t" style={{ fill: INK[n.kind], fontSize: `${n.font}px`, fontWeight: String(n.weight) }}>
        {t}
      </text>,
    );
  });
  n.body.forEach((t, i) => {
    const base = top + n.title.length * n.lh + 4 + i * 17 + 8.5 + 12 * 0.36;
    out.push(
      <text x={f1(cx)} y={f1(base)} text-anchor="middle" class="bd-l" style={{ fill: INK2[n.kind] }}>
        {t}
      </text>,
    );
  });
  return out;
}

function nodeMarks(n: PlacedNode) {
  const out: any[] = [];
  if (n.num != null)
    out.push(
      <g class="bd-num">
        <circle cx={f1(n.x)} cy={f1(n.y)} r="10" fill="var(--bd-ink)" stroke="var(--bd-paper)" stroke-width="2" />
        <text x={f1(n.x)} y={f1(n.y + 4.2)} text-anchor="middle" style={{ fill: "var(--bd-paper)", fontSize: "12px", fontWeight: "700" }}>
          {String(n.num)}
        </text>
      </g>,
    );
  if (n.badge) {
    const tone = n.badge === "★" ? "star" : n.badgeTone ?? "info";
    const [bg, fg] = BADGE[tone] ?? BADGE.info!;
    const bw = Math.max(20, textW(n.badge, 11, 700) + 14);
    const bx = n.x + n.w - 10 - bw;
    out.push(
      <g class="bd-badge">
        <rect x={f1(bx)} y={f1(n.y - 9)} width={f1(bw)} height="18" rx="9" fill={bg} stroke="var(--bd-paper)" stroke-width="1.5" />
        <text x={f1(bx + bw / 2)} y={f1(n.y + 3.8)} text-anchor="middle" style={{ fill: fg, fontSize: "11px", fontWeight: "700" }}>
          {n.badge}
        </text>
      </g>,
    );
  }
  if (n.change) {
    const [bg, fg] = CHG[n.change];
    const word = n.change === "added" ? L("new", "新增") : n.change === "changed" ? L("changed", "变更") : L("removed", "下线");
    const tw = textW(word, 11, 700) + 14;
    out.push(
      <g class="bd-chg">
        <rect x={f1(n.x + 10)} y={f1(n.y + n.h - 9)} width={f1(tw)} height="18" rx="9" fill={bg} stroke="var(--bd-paper)" stroke-width="1.5" />
        <text x={f1(n.x + 10 + tw / 2)} y={f1(n.y + n.h + 3.8)} text-anchor="middle" style={{ fill: fg, fontSize: "11px", fontWeight: "700" }}>
          {word}
        </text>
      </g>,
    );
  }
  if (n.drill || n.detail) {
    const x = n.shape === "diamond" ? n.x + n.w * 0.75 : n.x + n.w, y = n.shape === "diamond" ? n.y + n.h * 0.75 : n.y + n.h;
    out.push(
      <g class={n.drill ? "bd-drill" : "bd-more"}>
        <circle cx={f1(x)} cy={f1(y)} r="9.5" fill={n.drill ? "var(--bd-blue)" : "var(--bd-muted)"} stroke="var(--bd-paper)" stroke-width="2" />
        {n.drill ? <path d={`M${f1(x - 4.5)},${f1(y)} H${f1(x + 4.5)} M${f1(x)},${f1(y - 4.5)} V${f1(y + 4.5)}`} stroke="#fff" stroke-width="2" stroke-linecap="round" /> : <path d={`M${f1(x - 1.5)},${f1(y - 4)} L${f1(x + 2.5)},${f1(y)} L${f1(x - 1.5)},${f1(y + 4)}`} fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />}
      </g>,
    );
  }
  return out;
}

/** what a tap does: drill (deck), detail drawer, link, or a server action (Board onNode) */
function tapAttrs(x: { id: string; label: string; drill?: string; detail?: string; href?: string }, act: boolean, detailParam: string) {
  if (!x.drill && !x.detail && !x.href && !act) return {};
  const what = x.drill ? L("open", "展开") : x.detail ? L("details", "详情") : "";
  return {
    "data-tap": "",
    "data-drill": x.drill,
    "data-detail": x.detail ? `${detailParam}=${x.detail}` : undefined,
    "data-href": x.href,
    tabindex: "0",
    role: "button",
    "aria-label": what ? `${x.label} · ${what}` : x.label,
  };
}

function legendSwatch(it: LegendItem, x: number, y: number) {
  if (it.swatch === "box") return <rect x={f1(x)} y={f1(y - 6)} width="16" height="12" rx="3" fill={FILL[it.kind!]} stroke={STROKE[it.kind!]} stroke-width="1.4" />;
  if (it.swatch === "db") return <path d={`M${f1(x)},${f1(y - 4)} A8,3 0 0 1 ${f1(x + 16)},${f1(y - 4)} V${f1(y + 4)} A8,3 0 0 1 ${f1(x)},${f1(y + 4)} Z M${f1(x)},${f1(y - 4)} A8,3 0 0 0 ${f1(x + 16)},${f1(y - 4)}`} fill="var(--bd-plain-fill)" stroke="var(--bd-blue)" stroke-width="1.3" />;
  if (it.swatch === "diamond") return <path d={`M${f1(x + 8)},${f1(y - 7)} L${f1(x + 16)},${f1(y)} L${f1(x + 8)},${f1(y + 7)} L${f1(x)},${f1(y)} Z`} fill="var(--bd-plain-fill)" stroke="var(--bd-blue)" stroke-width="1.3" />;
  if (it.swatch === "line") return <path d={`M${f1(x)},${f1(y)} H${f1(x + 16)}`} stroke="var(--bd-green)" stroke-width="2" />;
  if (it.swatch === "dash") return <path d={`M${f1(x)},${f1(y)} H${f1(x + 16)}`} stroke="var(--bd-blue)" stroke-width="2" stroke-dasharray="4 3" />;
  if (it.swatch === "dot") return <circle cx={f1(x + 8)} cy={f1(y)} r="4.5" fill="var(--bd-blue)" />;
  const [bg] = CHG[it.change!];
  return <rect x={f1(x)} y={f1(y - 6)} width="16" height="12" rx="6" fill={bg} />;
}

export interface BoardSvgOptions {
  /** id prefix for the svg (unique per page) */
  id?: string;
  /** boxes send `onNode` actions (data-n on every box) */
  act?: boolean;
  /** hash key of detail drawers (default "detail") */
  detailParam?: string;
}

/** The board drawing (an <svg> in board px). Used by <Board> and <BoardDeck>; also handy for custom layouts. */
export function BoardSvg({ layout: Lb, id, act, detailParam = "detail" }: BoardSvgOptions & { layout: BoardLayout }) {
  const { width: W, height: H } = Lb;
  const nodes = Lb.nodes, zones = Lb.zones, edges = Lb.edges;
  const capFor = (e: PlacedEdge) => {
    const c = e.cap!;
    const col = e.green ? "var(--bd-green)" : "var(--bd-blue)";
    return (
      <g class="bd-cap" data-be={`${e.from} ${e.to}`} data-ly={lyAttr(e.layers)} data-chg={e.change}>
        <rect x={f1(c.x)} y={f1(c.y)} width={f1(c.w)} height={f1(c.h)} rx={f1(Math.min(16, c.h / 2))} fill={e.todo ? "var(--bd-todo-fill)" : "var(--bd-cap)"} stroke={col} stroke-width="1.2" />
        {c.lines.map((t, i) => (
          <text x={f1(c.x + c.w / 2)} y={f1(c.y + c.h / 2 - ((c.lines.length - 1) * 14) / 2 + i * 14 + CAP_FONT * 0.36)} text-anchor="middle" class="bd-ct">
            {t}
          </text>
        ))}
      </g>
    );
  };
  const title = Lb.title;
  return (
    <svg class="bd-svg" id={id} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={title?.text ?? L("Architecture board", "架构画板")} data-w={String(W)} data-h={String(H)}>
      <rect class="bd-paper" x="0" y="0" width={W} height={H} fill="var(--bd-paper)" />
      {title && (
        <g class="bd-title">
          <text x="24" y="40" class="bd-h">
            {title.text}
          </text>
          {title.sub && (
            <text x="24" y="62" class="bd-hs">
              {title.sub}
            </text>
          )}
        </g>
      )}
      <g class="bd-zones">
        {zones.map((z: PlacedZone) => (
          <g class="bd-z" data-bz={z.id} data-ly={lyAttr(z.layers)} data-chg={z.change} {...tapAttrs(z, false, detailParam)}>
            <rect class="bd-zb" x={f1(z.x)} y={f1(z.y)} width={f1(z.w)} height={f1(z.h)} rx="12" fill="var(--bd-zone-fill)" stroke="var(--bd-zone-stroke)" stroke-width="1.2" stroke-dasharray={z.change === "removed" ? "5 4" : undefined} />
            <text x={f1(z.tbox.x)} y={f1(z.tbox.y + 13)} class="bd-zt">
              {z.label}
            </text>
            {(z.drill || z.detail) && (
              <g class={z.drill ? "bd-drill" : "bd-more"}>
                <circle cx={f1(z.tbox.x + z.tbox.w + 14)} cy={f1(z.tbox.y + 8.5)} r="8" fill={z.drill ? "var(--bd-blue)" : "var(--bd-muted)"} />
                <path d={`M${f1(z.tbox.x + z.tbox.w + 10)},${f1(z.tbox.y + 8.5)} H${f1(z.tbox.x + z.tbox.w + 18)} M${f1(z.tbox.x + z.tbox.w + 14)},${f1(z.tbox.y + 4.5)} V${f1(z.tbox.y + 12.5)}`} stroke="#fff" stroke-width="1.8" stroke-linecap="round" />
              </g>
            )}
            <title>{z.label}</title>
          </g>
        ))}
      </g>
      <g class="bd-edges">
        {edges
          .filter((e) => e.ok)
          .map((e) => {
            const col = e.green ? "var(--bd-green)" : "var(--bd-blue)";
            const first = e.parts[0]!, last = e.parts[e.parts.length - 1]!;
            return (
              <g class="bd-e" data-be={`${e.from} ${e.to}`} data-ly={lyAttr(e.layers)} data-chg={e.change}>
                {e.parts.map((p) => (
                  <path d={pathD(p)} fill="none" stroke={e.change === "removed" ? "var(--bd-bad)" : col} stroke-width={e.green && !e.dash ? "1.8" : "1.6"} stroke-dasharray={e.dash ? "6 5" : undefined} stroke-linecap="round" />
                ))}
                {e.headEnd && last.length > 1 && head(last[last.length - 1]!, last[last.length - 2]!, col)}
                {e.headStart && first.length > 1 && head(first[0]!, first[1]!, col)}
                <title>{`${nodes.find((n) => n.id === e.from)?.label ?? e.from} → ${nodes.find((n) => n.id === e.to)?.label ?? e.to}${e.label ? `：${e.label}` : ""}`}</title>
              </g>
            );
          })}
      </g>
      <g class="bd-dots">
        {Lb.junctions.map((j) => (
          <circle cx={f1(j.x)} cy={f1(j.y)} r="4.5" fill={j.green ? "var(--bd-green)" : "var(--bd-blue)"} />
        ))}
      </g>
      <g class="bd-nodes">
        {nodes.map((n) => (
          <g class="bd-n" data-bn={n.id} data-k={n.kind} data-ly={lyAttr(n.layers)} data-chg={n.change} data-n={act ? n.id : undefined} {...tapAttrs(n, !!act, detailParam)}>
            {nodeShape(n)}
            {nodeText(n)}
            {nodeMarks(n)}
            <title>{[n.label, ...(n.lines ?? []), n.tip ?? ""].filter(Boolean).join("\n")}</title>
          </g>
        ))}
      </g>
      <g class="bd-caps">{edges.filter((e) => e.ok && e.cap).map(capFor)}</g>
      {(Lb.legend.rows.length > 0 || Lb.legend.conclusion.length > 0) && (
        <g class="bd-legend">
          {Lb.legend.rows.map((row, ri) =>
            row.map((it) => {
              const y = Lb.legend.y + 8 + ri * 22;
              return (
                <g>
                  {legendSwatch(it.item, it.x, y)}
                  <text x={f1(it.x + 22)} y={f1(y + 4.2)} class="bd-lg">
                    {it.item.label}
                  </text>
                </g>
              );
            }),
          )}
          {Lb.legend.conclusion.map((t, i) => (
            <text x="24" y={f1(Lb.legend.cy + 14 + i * 20)} class="bd-cc">
              {t}
            </text>
          ))}
        </g>
      )}
    </svg>
  );
}

/** layer switch CSS for one board / deck root: elements whose data-ly lacks the current layer are hidden */
function layerCss(scope: string, ids: string[]): string {
  return ids.map((id) => `[data-bd-scope=${scope}][data-layer=${safeId(id)}] [data-ly]:not([data-ly~=${safeId(id)}]){display:none}`).join("");
}
const lintAttr = (issues: BoardIssue[]) => (issues.length ? JSON.stringify(issues.map((i) => ({ l: i.level, c: i.code, m: i.msg }))) : undefined);

// ---------------------------------------------------------------- <Board>

export interface BoardLayerItem {
  id: string;
  label: string;
  /** "only changes": show every layer, dim boxes / lines / frames without `change` */
  changes?: boolean;
}

export type BoardProps = BoardSpec & {
  /** DOM id (also the PanZoom id: <ZoomButtons target>) */
  id?: string;
  /** panel height in px (default: fits the board, max 640) */
  height?: number;
  /** fill the parent (a <Stage>) */
  fill?: boolean;
  /** layer switch above the board (browser state): [{ id: "now", label: "现状" }, { id: "target", label: "目标" }, …] */
  layerItems?: BoardLayerItem[];
  /** initial layer (default the first) */
  layer?: string;
  /** false: no pan / zoom surface, the board at natural size in a horizontal scroller */
  zoom?: boolean;
  /** a box was tapped (server action, logged with the box id) */
  onNode?: (id: string, ev: ActionEvent) => unknown;
  /** hash key of detail drawers for boxes with `detail` (default "detail"; put <Push param="detail" id> on the page) */
  detailParam?: string;
  class?: string;
};

/**
 * One whiteboard-style architecture board: boxes on a grid (`rows`), frames (`zones`, nested), orthogonal lines with
 * label capsules, an automatic legend and conclusion. Lines touching the protagonist (kind "st") are green and solid,
 * the rest blue and dashed. Sizes, gaps and line routes are computed; `lintBoard(spec)` (and `aui check`) report
 * overlaps, slanted lines, lines through boxes / titles and crowded text. Sits on a pan & zoom surface.
 */
export function Board(props: BoardProps) {
  const { id, height, fill, layerItems, layer, zoom = true, onNode, detailParam = "detail", class: c, ...spec } = props;
  const Lb = layoutBoard(spec as BoardSpec, zhOrEn());
  const scope = safeId(id ?? `b${Math.abs(hashStr(JSON.stringify(spec.rows))).toString(36)}`);
  const items = layerItems ?? [];
  const cur = layer ?? items.find((x) => !x.changes)?.id ?? "";
  const svg = BoardSvg({ layout: Lb, id: id ? `${id}-svg` : undefined, act: !!onNode, detailParam });
  const H = height ?? Math.min(640, Lb.height + 24);
  return (
    <div data-aui="board" class={cx("bd-root bd-board", fill && "h-full", c)} data-bd-scope={scope} data-layer={cur && !items.find((x) => x.id === cur)?.changes ? safeId(cur) : undefined} data-changes={items.find((x) => x.id === cur)?.changes ? "" : undefined} data-aui-own="data-layer data-changes" data-bd-lint={lintAttr(Lb.issues)} data-bd-name={spec.title ?? id ?? "board"} data-bd-n={String(Lb.nodes.length)} onPick={onNode ? (ev: ActionEvent) => onNode(String(ev.value), ev) : undefined} action={onNode ? "node" : undefined}>
      {items.length > 0 && raw(layerCss(scope, Lb.layers.concat(items.map((x) => x.id))), "style")}
      {items.length > 0 && (
        <div class="bd-layers" role="radiogroup" aria-label={L("Layer", "图层")}>
          {items.map((x) => (
            <button type="button" class="bd-chip" data-bd-layer={safeId(x.id)} data-changes={x.changes ? "" : undefined} aria-pressed={x.id === cur ? "true" : "false"} data-aui-own="aria-pressed">
              {x.label}
            </button>
          ))}
        </div>
      )}
      {zoom ? (
        <PanZoom id={id} width={Lb.width} contentHeight={Lb.height} height={H} fill={fill} kMin={0.15} class="bd-pz" top>
          {svg}
        </PanZoom>
      ) : (
        <div class="bd-scrollx">{svg}</div>
      )}
    </div>
  );
}
function hashStr(s: string): number {
  let x = 0;
  for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0;
  return x;
}

// ---------------------------------------------------------------- outline (phones: 大纲)

function Outline({ layout: Lb, detailParam, deck }: { layout: BoardLayout; detailParam: string; deck: string }) {
  const nodes = [...Lb.nodes].sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
  const zones = Lb.zones;
  const zoneOfNode = new Map<string, string>();
  for (const z of zones) for (const m of z.nodes) if (nodes.some((n) => n.id === m)) zoneOfNode.set(m, z.id);
  const row = (n: PlacedNode) => (
    <div class="bd-ol-row" data-ly={lyAttr(n.layers)} data-chg={n.change} data-k={n.kind}>
      <span class="bd-ol-sw" data-k={n.kind} data-shape={n.shape} />
      <div class="bd-ol-main">
        <div class="bd-ol-t">
          {n.num != null && <span class="bd-ol-num">{String(n.num)}</span>}
          <span>{n.label}</span>
          {n.badge && (
            <span class="bd-ol-badge" data-tone={n.badge === "★" ? "star" : n.badgeTone ?? "info"}>
              {n.badge}
            </span>
          )}
          {n.change && <span class="bd-ol-badge" data-tone={n.change === "added" ? "good" : n.change === "changed" ? "warn" : "bad"}>{n.change === "added" ? L("new", "新增") : n.change === "changed" ? L("changed", "变更") : L("removed", "下线")}</span>}
        </div>
        {(n.lines ?? []).length > 0 && (
          <ul class="bd-ol-lines">
            {(n.lines ?? []).map((l) => (
              <li>{l}</li>
            ))}
          </ul>
        )}
      </div>
      {n.drill ? (
        <button type="button" class="bd-ol-go" data-bd-go={n.drill} data-bd-deck={deck}>
          {L("Open", "展开")}
          <Icon name="chevron-right" size={16} />
        </button>
      ) : n.detail ? (
        <a class="bd-ol-go" href={`#${detailParam}=${encodeURIComponent(n.detail)}`} data-aui-push={`${detailParam}=${n.detail}`}>
          {L("Details", "详情")}
          <Icon name="chevron-right" size={16} />
        </a>
      ) : n.href ? (
        <a class="bd-ol-go" href={n.href} target="_blank" rel="noopener">
          {L("Link", "链接")}
          <Icon name="arrow-up-right" size={15} />
        </a>
      ) : null}
    </div>
  );
  const zoneSec = (z: PlacedZone): any => (
    <section class="bd-ol-sec" data-ly={lyAttr(z.layers)} data-chg={z.change} data-depth={String(z.depth)}>
      <h3 class="bd-ol-h">
        <span>{z.label}</span>
        {z.drill && (
          <button type="button" class="bd-ol-go" data-bd-go={z.drill} data-bd-deck={deck}>
            {L("Open", "展开")}
            <Icon name="chevron-right" size={16} />
          </button>
        )}
      </h3>
      {nodes.filter((n) => zoneOfNode.get(n.id) === z.id).map(row)}
      {zones.filter((y) => y.parent === z.id).map(zoneSec)}
    </section>
  );
  // top-level frames and loose boxes in reading order (by their first row, then column); loose neighbours share a card
  const loose = nodes.filter((n) => !zoneOfNode.has(n.id));
  const items: { r: number; c: number; z?: PlacedZone; n?: PlacedNode }[] = [...zones.filter((z) => !z.parent).map((z) => ({ r: z.r0, c: z.c0, z })), ...loose.map((n) => ({ r: n.r0, c: n.c0, n }))].sort((a, b) => a.r - b.r || a.c - b.c);
  const blocks: (PlacedZone | PlacedNode[])[] = [];
  for (const it of items) {
    const last = blocks[blocks.length - 1];
    if (it.z) blocks.push(it.z);
    else if (Array.isArray(last)) last.push(it.n!);
    else blocks.push([it.n!]);
  }
  const byId = new Map(Lb.nodes.map((n) => [n.id, n.label]));
  const links = Lb.edges.filter((e) => e.ok);
  return (
    <div class="bd-outline" data-aui="board-outline">
      {Lb.title && <h2 class="bd-ol-title">{Lb.title.text}</h2>}
      {Lb.spec.conclusion && <p class="bd-ol-concl">{Lb.spec.conclusion}</p>}
      {blocks.map((bl) => (Array.isArray(bl) ? <section class="bd-ol-sec">{bl.map(row)}</section> : zoneSec(bl)))}
      {links.length > 0 && (
        <details class="bd-ol-links">
          <summary>
            {L(`${links.length} links`, `连线 ${links.length} 条`)}
            <Icon name="chevron-down" size={16} />
          </summary>
          <ul>
            {links.map((e) => (
              <li data-ly={lyAttr(e.layers)} data-chg={e.change}>
                <span class={e.green ? "bd-ol-lg" : "bd-ol-lb"}>{e.both ? "⇄" : "→"}</span>
                <span>
                  {byId.get(e.from)} {e.both ? "⇄" : "→"} {byId.get(e.to)}
                  {e.label ? <span class="text-fg3">{` · ${e.label}`}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- <BoardDeck>

export interface BoardPane {
  id: string;
  /** breadcrumb / heading of this pane */
  title: string;
  /** Seg label (top-level views; default `title`) */
  label?: string;
  /** one line next to the breadcrumbs */
  sub?: string;
  /** a board … */
  board?: BoardSpec;
  /** … or any content (e.g. a <FlowSheet>), scrolls inside the deck */
  content?: any;
  /** parent pane (default: the pane with a box / frame that drills here) */
  parent?: string;
}
export interface BoardDetail {
  id: string;
  title: string;
  /** back button label on phones (default "返回") */
  back?: string;
  /** right side of the drawer bar */
  aside?: any;
  body: any;
}
export interface BoardDeckProps {
  /** hash key of the current pane (default "board": /p/page#board=arch); the layer goes in `<id>-layer` */
  id?: string;
  /** top-level views (the Seg at the top) */
  views: BoardPane[];
  /** sub-boards / sub-pages reached by boxes with `drill` */
  panes?: BoardPane[];
  /** drawers opened by boxes with `detail` (and outline rows) */
  details?: BoardDetail[];
  /** layer filter, e.g. 现状 / 目标 / 仅本周变更 (`changes: true`) */
  layers?: BoardLayerItem[];
  /** first view (default views[0]) */
  initial?: string;
  /** phones: start in the drawing, the outline, or "auto" (outline when the first board would shrink below half size) */
  phone?: "auto" | "board" | "outline";
  /** take the screen under the top bar (default true); false: an inline block (72vh) */
  fill?: boolean;
  /** file name for SVG export / print heading (default the page title) */
  title?: string;
  class?: string;
}

/** Report shell: views + drill-down sub-boards + detail drawers. See BoardDeckProps. */
export function BoardDeck({ id = "board", views, panes = [], details = [], layers = [], initial, phone = "auto", fill = true, title, class: c }: BoardDeckProps) {
  const all = [...views, ...panes];
  const byId = new Map(all.map((p) => [p.id, p]));
  const detailParam = id === "board" ? "detail" : `${id}-detail`;
  const layouts = new Map<string, BoardLayout>();
  for (const p of all) if (p.board) layouts.set(p.id, layoutBoard(p.board, zhOrEn()));
  // parents: explicit, else the first pane with a box / frame drilling here
  const parent = new Map<string, string | undefined>();
  const viewIds = new Set(views.map((v) => v.id));
  for (const p of all) {
    if (viewIds.has(p.id)) continue;
    let par = p.parent;
    if (!par)
      for (const q of all) {
        const Lq = layouts.get(q.id);
        if (Lq && (Lq.nodes.some((n) => n.drill === p.id) || Lq.zones.some((z) => z.drill === p.id))) {
          par = q.id;
          break;
        }
      }
    parent.set(p.id, par);
  }
  const chain = (pid: string): string[] => {
    const out = [pid];
    let p = parent.get(pid), g = 0;
    while (p && g++ < 20 && !out.includes(p)) out.unshift(p), (p = parent.get(p));
    return out;
  };
  // deck-level lint: drill / detail targets that don't exist
  const deckIssues: BoardIssue[] = [];
  const detailIds = new Set(details.map((d) => d.id));
  for (const [pid, Lp] of layouts) {
    for (const x of [...Lp.nodes, ...Lp.zones]) {
      if (x.drill && !byId.has(x.drill)) deckIssues.push({ level: "error", code: "drill-target", msg: `${pid}: "${x.id}" drills into unknown pane "${x.drill}"`, ids: [x.id] });
      if (x.detail && !detailIds.has(x.detail)) deckIssues.push({ level: "error", code: "detail-target", msg: `${pid}: "${x.id}" opens unknown detail "${x.detail}"`, ids: [x.id] });
    }
  }
  for (const p of panes) if (!parent.get(p.id)) deckIssues.push({ level: "warn", code: "orphan-pane", msg: `pane "${p.id}" has no parent (nothing drills into it): only the jump list reaches it`, ids: [p.id] });
  const first = initial && byId.has(initial) ? initial : views[0]?.id ?? "";
  const scope = safeId(id);
  const layerIds = [...new Set([...layers.map((x) => x.id), ...[...layouts.values()].flatMap((Lx) => Lx.layers)])];
  const curLayer = layers.find((x) => !x.changes)?.id;
  const rootOf = (pid: string) => chain(pid)[0]!;
  const pzId = (pid: string) => `bd-${scope}-${safeId(pid)}`;
  const crumbs = (pid: string) => {
    const ch = chain(pid);
    const p = byId.get(pid)!;
    return (
      <div class="bd-crumbs" data-for={pid} data-on={pid === first ? "" : undefined} data-aui-own="data-on">
        {ch.length > 1 && (
          <button type="button" class="bd-up" data-bd-up="" aria-label={L("Up one level", "返回上层")}>
            <Icon name="chevron-left" size={20} />
            <span class="bd-up-t">{L("Up", "返回上层")}</span>
            <span class="bd-up-s">{L("Back", "返回")}</span>
          </button>
        )}
        <nav class="bd-path" aria-label={L("Where you are", "当前位置")}>
          {ch.map((x, i) =>
            i < ch.length - 1
              ? [
                  <button type="button" class="bd-path-a" data-bd-go={x}>
                    {byId.get(x)?.title ?? x}
                  </button>,
                  <span class="bd-path-sep">›</span>,
                ]
              : <span class="bd-path-cur" aria-current="page">{byId.get(x)?.title ?? x}</span>,
          )}
        </nav>
        {p.sub && <span class="bd-sub">{p.sub}</span>}
        {ch.length > 1 && <kbd class="bd-esc">Esc</kbd>}
      </div>
    );
  };
  const tool = (attr: Record<string, string>, icon: string, label: string, text?: string) => (
    <button type="button" class="bd-tool" {...attr} aria-label={label} title={label}>
      <Icon name={icon} size={18} />
      {text && <span class="bd-tool-t">{text}</span>}
    </button>
  );
  // jump list: one group per view (the view itself is the group's first row), its sub-boards under it in tree order
  // (a child right after its parent, indented). The current pane is ticked; the trigger shows its title.
  const kids = new Map<string, string[]>();
  for (const p of panes) {
    const par = parent.get(p.id);
    if (par && byId.has(par) && par !== p.id) kids.set(par, [...(kids.get(par) ?? []), p.id]);
  }
  const listed = new Set<string>();
  const jumpItem = (pid: string, depth: number) => {
    const p = byId.get(pid)!;
    const head = viewIds.has(pid);
    return (
      <button type="button" role="menuitemradio" class={cx("bd-jm-i", head && "bd-jm-h")} data-bd-jump-go={pid} aria-checked={pid === first ? "true" : "false"} data-aui-own="aria-checked" style={depth > 1 ? `--bd-jm-d:${depth - 1}` : undefined}>
        {head ? <Icon name="layout-dashboard" size={15} class="bd-jm-k" /> : <Icon name="corner-down-right" size={14} class="bd-jm-k" />}
        <span class="bd-jm-t">{p.title}</span>
        <Icon name="check" size={16} class="bd-jm-c" />
      </button>
    );
  };
  const jumpTree = (pid: string, depth: number): any[] => {
    if (listed.has(pid)) return [];
    listed.add(pid);
    return [jumpItem(pid, depth), ...(kids.get(pid) ?? []).flatMap((k) => jumpTree(k, depth + 1))];
  };
  const jumpGroups = views.map((v) => <div class="bd-jm-g" role="group" aria-label={v.label ?? v.title}>{jumpTree(v.id, 0)}</div>);
  const others = panes.filter((p) => !listed.has(p.id)).flatMap((p) => jumpTree(p.id, 1));
  const jump = (
    <div class="bd-jump-l">
      <button type="button" class="bd-jump" data-bd-jump="" aria-haspopup="menu" aria-expanded="false" data-aui-own="aria-expanded" aria-label={L("Jump to a board", "跳转到子板")} title={L("Jump to a board", "跳转到子板")}>
        <Icon name="list-tree" size={15} class="bd-jump-k" />
        {all.map((p) => (
          <span class="bd-jump-t" data-for={p.id} data-on={p.id === first ? "" : undefined} data-aui-own="data-on">
            {p.title}
          </span>
        ))}
        <Icon name="chevron-down" size={15} class="bd-jump-i" />
      </button>
      <div class="bd-jm" role="menu" aria-label={L("Jump to a board", "跳转到子板")} data-aui-own="data-open data-align">
        {jumpGroups}
        {others.length > 0 && (
          <div class="bd-jm-g" role="group" aria-label={L("Other", "其他")}>
            <div class="bd-jm-l">{L("Other", "其他")}</div>
            {others}
          </div>
        )}
      </div>
    </div>
  );
  const issues = [...deckIssues, ...[...layouts.entries()].flatMap(([pid, Lx]) => Lx.issues.map((i) => ({ ...i, msg: `${pid}: ${i.msg}` })))];
  return [
    <div
      data-aui="boarddeck"
      class={cx("bd-root bd-deck", fill && "bd-fill", c)}
      data-bd-deck={id}
      data-bd-scope={scope}
      data-initial={first}
      data-phone={phone}
      data-detail-param={detailParam}
      data-title={title}
      data-layer={curLayer ? safeId(curLayer) : undefined}
      data-mode="board"
      data-cur={first}
      data-aui-own="data-layer data-changes data-mode data-cur data-curkind data-full"
      data-curkind={byId.get(first)?.board ? "board" : "content"}
      data-bd-lint={lintAttr(issues)}
      data-bd-n={String([...layouts.values()].reduce((s, Lx) => s + Lx.nodes.length, 0))}
      data-bd-boards={String(layouts.size)}
    >
      {layerIds.length > 0 && raw(layerCss(scope, layerIds), "style")}
      <div class="bd-top">
        <div class="bd-views aui-seg-row" role="tablist" aria-label={L("Views", "视角")}>
          {views.map((v) => (
            <button type="button" role="tab" class="aui-seg-item" data-bd-view={v.id} aria-selected={v.id === rootOf(first) ? "true" : "false"} data-aui-own="aria-selected">
              <span>
                <span class="truncate">{v.label ?? v.title}</span>
              </span>
            </button>
          ))}
        </div>
        <div class="bd-bar2">
          <div class="bd-modes" role="radiogroup" aria-label={L("Show as", "显示为")}>
            <button type="button" class="bd-chip" data-bd-mode="board" aria-pressed="true" data-aui-own="aria-pressed" aria-label={L("Board", "画板")}>
              <Icon name="layout-dashboard" size={15} />
              <span class="bd-chip-t">{L("Board", "画板")}</span>
            </button>
            <button type="button" class="bd-chip" data-bd-mode="outline" aria-pressed="false" data-aui-own="aria-pressed" aria-label={L("Outline", "大纲")}>
              <Icon name="list" size={15} />
              <span class="bd-chip-t">{L("Outline", "大纲")}</span>
            </button>
          </div>
          <button type="button" class="bd-tool bd-more-btn" data-bd-tools="" aria-label={L("More", "更多")} aria-expanded="false" data-aui-own="aria-expanded">
            <Icon name="sliders-horizontal" size={18} />
          </button>
          <div class="bd-tools" data-aui-own="data-open">
            {jump}
            {layers.length > 0 && (
              <div class="bd-layers" role="radiogroup" aria-label={L("Layer", "图层")}>
                {layers.map((x) => (
                  <button type="button" class="bd-chip" data-bd-layer={safeId(x.id)} data-changes={x.changes ? "" : undefined} aria-pressed={x.id === curLayer ? "true" : "false"} data-aui-own="aria-pressed">
                    {x.label}
                  </button>
                ))}
              </div>
            )}
            <div class="bd-zoombar aui-zoom" data-zoom-for={byId.get(first)?.board ? pzId(first) : undefined} data-aui-own="data-zoom-for">
              <button type="button" data-zoom="out" aria-label={L("Zoom out", "缩小")} title={L("Zoom out", "缩小")}>
                <Icon name="minus" size={18} />
              </button>
              <button type="button" data-zoom="fit" class="bd-fit" aria-label={L("Fit", "适应")} title={L("Fit", "适应")}>
                <span>{L("Fit", "适应")}</span>
              </button>
              <button type="button" data-zoom="in" aria-label={L("Zoom in", "放大")} title={L("Zoom in", "放大")}>
                <Icon name="plus" size={18} />
              </button>
            </div>
            {tool({ "data-bd-full": "" }, "maximize", L("Full screen", "全屏"))}
            {tool({ "data-bd-print": "" }, "printer", L("Print", "打印"))}
            {tool({ "data-bd-svg": "" }, "download", L("Export SVG", "导出 SVG"), "SVG")}
          </div>
        </div>
      </div>
      <div class="bd-crumbset">{all.map((p) => crumbs(p.id))}</div>
      <div class="bd-stage">
        {all.map((p) => {
          const Lp = layouts.get(p.id);
          return (
            <section class="bd-pane" data-pane={p.id} data-parent={parent.get(p.id)} data-kind={Lp ? "board" : "content"} data-on={p.id === first ? "" : undefined} data-aui-own="data-on data-anim style" aria-label={p.title} data-bd-w={Lp ? String(Lp.width) : undefined}>
              {Lp ? (
                [
                  <div class="bd-canvas">
                    <PanZoom id={pzId(p.id)} width={Lp.width} contentHeight={Lp.height} fill kMin={0.1} class="bd-pz" top>
                      {BoardSvg({ layout: Lp, id: `${pzId(p.id)}-svg`, detailParam })}
                    </PanZoom>
                  </div>,
                  <div class="bd-olwrap">{Outline({ layout: Lp, detailParam, deck: id })}</div>,
                ]
              ) : (
                <div class="bd-content">{p.content}</div>
              )}
            </section>
          );
        })}
      </div>
    </div>,
    ...details.map((d) => (
      <Push param={detailParam} id={d.id} title={d.title} back={d.back} aside={d.aside} class="bd-detail">
        {d.body}
      </Push>
    )),
  ];
}

// ---------------------------------------------------------------- <FlowSheet>

export interface FlowStep {
  title: string;
  sub?: string;
  icon?: string;
  /** person: initials avatar */
  avatar?: string;
  /** colour of the number / icon tile */
  tone?: Tone;
}
export interface FlowRow {
  /** first column (module / person / item) */
  label: any;
  /** second column (role, responsibility) */
  role?: any;
  /** third column (details, evidence) */
  detail?: any;
  /** small pill after the label */
  tag?: string;
  tagTone?: Tone;
  icon?: string;
  avatar?: string;
  /** opens a detail drawer: [param, id] */
  push?: [string, string];
  href?: string;
}

/**
 * A readable sub-page for a BoardDeck pane (or any page): category pill + question-style title + one line → 3–4 step
 * cards joined by arrows → a structured table (label / role / detail) → a conclusion bar with a colour strip.
 * Desktop: steps in a row, table as columns; 390 px: steps stack with down arrows, table rows become blocks.
 */
export function FlowSheet({ tag, tagTone = "info", title, desc, steps = [], rows = [], columns, conclusion, conclusionTone = "good", children, class: c }: { tag?: string; tagTone?: Tone; title: any; desc?: any; steps?: FlowStep[]; rows?: FlowRow[]; /** table headers (default 模块 / 职责 / 明细) */ columns?: [string, string, string?]; conclusion?: any; conclusionTone?: Tone; children?: any; class?: string }) {
  const cols = columns ?? [L("Part", "模块"), L("Role", "职责"), L("Details", "明细")];
  const three = rows.some((r) => r.detail != null) && cols.length > 2 && cols[2];
  return (
    <article data-aui="flowsheet" class={cx("bd-fs", c)}>
      <header class="bd-fs-head">
        {tag && (
          <span class="bd-fs-tag" data-tone={tagTone}>
            {tag}
          </span>
        )}
        <h2 class="bd-fs-title">{title}</h2>
        {desc && <p class="bd-fs-desc">{desc}</p>}
      </header>
      {steps.length > 0 && (
        <ol class="bd-fs-steps" style={`--n:${steps.length}`}>
          {steps.map((s, i) => (
            <li class="bd-fs-step">
              <div class="bd-fs-step-top">
                <span class="bd-fs-n" data-tone={s.tone ?? "info"}>
                  {String(i + 1)}
                </span>
                {s.avatar ? (
                  <span class="bd-fs-av" style={`background:var(--aui-s${nameSlot(s.avatar)})`}>
                    {avatarText(s.avatar)}
                  </span>
                ) : s.icon ? (
                  <span class="bd-fs-ic" data-tone={s.tone ?? "info"}>
                    <Icon name={s.icon} size={18} />
                  </span>
                ) : null}
              </div>
              <div class="bd-fs-st">{s.title}</div>
              {s.sub && <div class="bd-fs-ss">{s.sub}</div>}
            </li>
          ))}
        </ol>
      )}
      {children}
      {rows.length > 0 && (
        <div class={cx("bd-fs-table", three && "bd-fs-3")} role="table">
          <div class="bd-fs-tr bd-fs-th" role="row">
            <span role="columnheader">{cols[0]}</span>
            <span role="columnheader">{cols[1]}</span>
            {three && <span role="columnheader">{cols[2]}</span>}
          </div>
          {rows.map((r) => {
            const label = [
              r.avatar ? (
                <span class="bd-fs-av sm" style={`background:var(--aui-s${nameSlot(r.avatar)})`}>
                  {avatarText(r.avatar)}
                </span>
              ) : r.icon ? (
                <Icon name={r.icon} size={16} class="text-fg2" />
              ) : null,
              <span class="bd-fs-lt">{r.label}</span>,
              r.tag ? (
                <span class="bd-fs-pill" data-tone={r.tagTone ?? "neutral"}>
                  {r.tag}
                </span>
              ) : null,
            ];
            const cells = [
              <span class="bd-fs-l" role="cell">
                {r.push ? (
                  <a href={`#${encodeURIComponent(r.push[0])}=${encodeURIComponent(r.push[1])}`} data-aui-push={`${r.push[0]}=${r.push[1]}`} class="bd-fs-link">
                    {label}
                    <Icon name="chevron-right" size={15} class="text-fg3" />
                  </a>
                ) : r.href ? (
                  <a href={r.href} target="_blank" rel="noopener" class="bd-fs-link">
                    {label}
                    <Icon name="arrow-up-right" size={14} class="text-fg3" />
                  </a>
                ) : (
                  label
                )}
              </span>,
              <span class="bd-fs-r" role="cell" data-label={cols[1]}>
                {r.role}
              </span>,
              three ? (
                <span class="bd-fs-d" role="cell" data-label={cols[2]}>
                  {r.detail}
                </span>
              ) : null,
            ];
            return (
              <div class="bd-fs-tr" role="row">
                {cells}
              </div>
            );
          })}
        </div>
      )}
      {conclusion && (
        <footer class="bd-fs-concl" data-tone={conclusionTone}>
          {conclusion}
        </footer>
      )}
    </article>
  );
}

/** count of boxes / issues of a board (handy for page headings and tests) */
export function boardStats(spec: BoardSpec) {
  const Lb = layoutBoard(spec, zhOrEn());
  return { nodes: Lb.nodes.length, edges: Lb.edges.length, width: Lb.width, height: Lb.height, issues: Lb.issues };
}
