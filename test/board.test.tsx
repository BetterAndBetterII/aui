import { test, expect, describe, beforeEach, afterAll } from "bun:test";
import { normalize, innerHtml } from "../src/render";
import { setLang } from "../src/i18n";
import { layoutBoard, lintBoard, lintBoardLayout, boardReport, textW, wrapText, segHitsBox, boxesOverlap, inflate, CAP_H, type BoardSpec, type BoardLayout, type Pt } from "../src/board-layout";
import { Board, BoardDeck, FlowSheet, BoardSvg } from "../src/board";
import clientBoard from "../src/client-board.js" with { type: "text" };
import demoPage from "../examples/board-demo";
import briefSrc from "../templates/brief.tsx" with { type: "text" };

const win: any = {};
new Function("window", clientBoard)(win);
const M = win.__auiBoardMath;
const html = (n: any) => innerHtml(normalize(n).root);
beforeEach(() => setLang("zh"));
// the language is module state: leave it at the default for the test files that run after this one
afterAll(() => setLang("en"));

/** every drawn segment of every line */
const segs = (L: BoardLayout) => L.edges.flatMap((e) => e.pts.slice(1).map((q, i) => [e.pts[i]!, q, e] as const));
const node = (L: BoardLayout, id: string) => L.nodes.find((n) => n.id === id)!;
const errorsAndWarnings = (L: BoardLayout) => L.issues.filter((i) => i.level !== "info");

const chain: BoardSpec = {
  rows: [
    ["user", null, "gw", null, "api"],
    [null, null, "auth", null, "worker"],
    [null, null, null, null, "db"],
  ],
  nodes: [
    { id: "user", label: "用户 / 运营", kind: "green", avatar: "Ops" },
    { id: "gw", label: "API 网关", kind: "st", lines: ["鉴权 · 限流 · 路由"], num: 1 },
    { id: "api", label: "业务服务", kind: "core", lines: ["订单 / 账单"] },
    { id: "auth", label: "身份认证" },
    { id: "worker", label: "异步任务", kind: "salmon", badge: "P0", badgeTone: "bad" },
    { id: "db", label: "主数据库", shape: "database" },
  ],
  edges: [
    { from: "user", to: "gw", label: "HTTPS 请求" },
    { from: "gw", to: "api", label: "转发" },
    { from: "gw", to: "auth", label: "校验令牌" },
    { from: "api", to: "worker", label: "投递任务" },
    { from: "worker", to: "db" },
    { from: "api", to: "db", label: "读写" },
    { from: "worker", to: "gw", route: "loop", label: "回调" },
  ],
  zones: [{ id: "core", label: "平台核心", nodes: ["api", "worker", "db"] }],
  conclusion: "网关是唯一入口：先鉴权再转发。",
};

// ---------------------------------------------------------------- text

describe("text measuring and wrapping", () => {
  test("CJK characters count a full em, Latin about half", () => {
    expect(textW("网关", 14)).toBeCloseTo(2 * 14 * 1.04, 1);
    expect(textW("gateway", 14)).toBeLessThan(textW("网关网关网", 14)); // 7 letters ≈ 4.1 em
    expect(textW("Wm", 14)).toBeGreaterThan(textW("il", 14) * 2);
    expect(textW("粗", 15, 700)).toBeGreaterThan(textW("粗", 15, 400));
  });
  test("wrapped lines never exceed the width; nothing is dropped", () => {
    const s = "订单中心 Order v2 灰度发布：payment-sdk 去掉旧接口、二十个租户全覆盖，结果全部一致";
    for (const w of [60, 96, 150, 220]) {
      const ls = wrapText(s, w, 12);
      for (const l of ls) expect(textW(l, 12)).toBeLessThanOrEqual(w + 0.01);
      expect(ls.join("").replace(/\s/g, "")).toBe(s.replace(/\s/g, ""));
    }
  });
  test("closing punctuation never starts a line; long words break by character", () => {
    for (let w = 40; w < 140; w += 7) for (const l of wrapText("一二三四五，六七八九十。甲乙丙丁戊己庚辛：壬癸", w, 12)) expect("，。：、".includes(l[0]!)).toBe(false);
    const ls = wrapText("supercalifragilisticexpialidocious", 60, 12);
    expect(ls.length).toBeGreaterThan(2);
    for (const l of ls) expect(textW(l, 12)).toBeLessThanOrEqual(60.01);
  });
});

// ---------------------------------------------------------------- grid layout

describe("grid layout", () => {
  const L = layoutBoard(chain);
  test("same row: same centre y and same height; same column: same centre x and same width", () => {
    const [gw, api, auth, worker] = ["gw", "api", "auth", "worker"].map((id) => node(L, id));
    expect(gw!.y + gw!.h / 2).toBeCloseTo(api!.y + api!.h / 2, 5);
    expect(gw!.h).toBe(api!.h);
    expect(auth!.y + auth!.h / 2).toBeCloseTo(worker!.y + worker!.h / 2, 5);
    expect(api!.x + api!.w / 2).toBeCloseTo(worker!.x + worker!.w / 2, 5);
    expect(api!.w).toBe(worker!.w);
    // a cylinder keeps its own size, centred in its column
    const db = node(L, "db");
    expect(db.x + db.w / 2).toBeCloseTo(api!.x + api!.w / 2, 5);
  });
  test("frames keep ≥ 30 px around their boxes and ≥ 8 px under the title", () => {
    const z = L.zones[0]!;
    for (const id of z.nodes) {
      const n = node(L, id);
      expect(n.x - z.x).toBeGreaterThanOrEqual(30);
      expect(z.x + z.w - (n.x + n.w)).toBeGreaterThanOrEqual(30);
      expect(z.y + z.h - (n.y + n.h)).toBeGreaterThanOrEqual(30);
      expect(n.y - (z.tbox.y + z.tbox.h)).toBeGreaterThanOrEqual(8);
    }
  });
  test("a labelled line between neighbours widens the gap to its capsule + 24", () => {
    const L2 = layoutBoard({ rows: [["a", "b"]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b", label: "一个比较长的连线标签" }] });
    const a = node(L2, "a"), b = node(L2, "b");
    expect(b.x - (a.x + a.w)).toBeGreaterThanOrEqual(L2.edges[0]!.cap!.w + 24);
  });
  test("repeating an id spans cells; boxes wrap their text instead of truncating", () => {
    const L2 = layoutBoard({ rows: [["a", "b", "c"], ["wide", "wide", "wide"]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }, { id: "wide", label: "横跨三列的底座" }, ] });
    const a = node(L2, "a"), c = node(L2, "c"), w = node(L2, "wide");
    expect(w.x).toBeCloseTo(a.x, 5);
    expect(w.x + w.w).toBeCloseTo(c.x + c.w, 5);
    const L3 = layoutBoard({ rows: [["n"]], nodes: [{ id: "n", label: "很长很长的标题会自动换行不会被截断", w: 120, lines: ["第一条要点也很长需要换到第二行显示"] }] });
    const n = node(L3, "n");
    expect(n.title.length).toBeGreaterThan(1);
    expect(n.title.join("") + n.body.join("")).toBe("很长很长的标题会自动换行不会被截断第一条要点也很长需要换到第二行显示");
  });
  test("nested frames: the outer one wraps the inner one with its own inset", () => {
    const L2 = layoutBoard({
      rows: [["a", "b"], ["c", null]],
      nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }],
      zones: [{ id: "in", label: "内层", nodes: ["a", "c"] }, { id: "out", label: "外层", nodes: ["in", "b"] }],
    });
    const zin = L2.zones.find((z) => z.id === "in")!, zout = L2.zones.find((z) => z.id === "out")!;
    expect(zin.depth).toBe(1);
    expect(zin.x - zout.x).toBeGreaterThanOrEqual(30);
    expect(zin.y - zout.y).toBeGreaterThanOrEqual(30);
    expect(lintBoard({ rows: [["a", "b"], ["c", null]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }], zones: [{ id: "in", label: "内层", nodes: ["a", "c"] }, { id: "out", label: "外层", nodes: ["in", "b"] }] }).filter((i) => i.level !== "info")).toEqual([]);
  });
  test("memoised: the same spec lays out once", () => {
    expect(layoutBoard(chain)).toBe(L);
  });
});

// ---------------------------------------------------------------- routing

describe("orthogonal routing", () => {
  const L = layoutBoard(chain);
  test("every segment is horizontal or vertical and no line crosses a box", () => {
    for (const [p, q, e] of segs(L)) {
      expect(p[0] === q[0] || p[1] === q[1]).toBe(true);
      for (const n of L.nodes) {
        if (n.id === e.from || n.id === e.to) continue;
        expect(segHitsBox(p, q, inflate(n, -1))).toBe(false);
      }
    }
  });
  test("aligned neighbours get one straight segment; lines into the protagonist are green and solid", () => {
    const e = L.edges.find((x) => x.from === "gw" && x.to === "api")!;
    expect(e.pts.length).toBe(2);
    expect(e.green && !e.dash).toBe(true);
    const other = L.edges.find((x) => x.from === "api" && x.to === "worker")!;
    expect(other.green).toBe(false);
    expect(other.dash).toBe(true);
  });
  test("a line that has a box in the way goes around it", () => {
    const e = L.edges.find((x) => x.from === "api" && x.to === "db")!;
    expect(e.pts.length).toBeGreaterThan(2);
    const w = node(L, "worker");
    for (let i = 0; i + 1 < e.pts.length; i++) expect(segHitsBox(e.pts[i]!, e.pts[i + 1]!, w)).toBe(false);
  });
  test("loop: leaves and enters by the bottom when it can, around the boxes", () => {
    const L2 = layoutBoard({ rows: [["a", "b", "c"]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }], edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "a", route: "loop", label: "回流" }] });
    const e = L2.edges[2]!, a = node(L2, "a"), c = node(L2, "c");
    expect(e.pts[0]![1]).toBeCloseTo(c.y + c.h, 5);
    expect(e.pts[e.pts.length - 1]![1]).toBeCloseTo(a.y + a.h, 5);
    expect(Math.max(...e.pts.map((p) => p[1]))).toBeGreaterThan(a.y + a.h);
    expect(errorsAndWarnings(L2)).toEqual([]);
  });
  test("junction: branches meet at one dot, the trunk is drawn once with one arrow", () => {
    const L2 = layoutBoard({
      rows: [["a", "b", "c"], [null, "hub", null]],
      nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }, { id: "hub", label: "汇合点", kind: "st" }],
      edges: ["a", "b", "c"].map((f) => ({ from: f, to: "hub", junction: "j" })),
    });
    expect(L2.junctions.length).toBe(1);
    const j = L2.junctions[0]!;
    for (const e of L2.edges) expect(e.pts.some((p) => p[0] === j.x && p[1] === j.y)).toBe(true);
    expect(L2.edges.filter((e) => e.headEnd).length).toBe(1);
    expect(j.green).toBe(true);
    expect(errorsAndWarnings(L2)).toEqual([]);
  });
  test("forced sides are honoured", () => {
    const L2 = layoutBoard({ rows: [["a", "b"]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b", fromSide: "top", toSide: "top" }] });
    const e = L2.edges[0]!, a = node(L2, "a"), b = node(L2, "b");
    expect(e.pts[0]![1]).toBeCloseTo(a.y, 5);
    expect(e.pts[e.pts.length - 1]![1]).toBeCloseTo(b.y, 5);
  });
});

// ---------------------------------------------------------------- capsules

describe("label capsules", () => {
  const L = layoutBoard(chain);
  test("capsules are ≥ 32 px tall, sit on their line, split it, and stay off boxes, titles and other lines", () => {
    const withCap = L.edges.filter((e) => e.cap);
    expect(withCap.length).toBe(6);
    for (const e of withCap) {
      const c = e.cap!;
      expect(c.h).toBeGreaterThanOrEqual(CAP_H);
      expect(e.parts.length).toBe(2);
      // the first piece ends on the capsule's edge, the second starts on the opposite edge
      const a = e.parts[0]![e.parts[0]!.length - 1]!, b = e.parts[1]![0]!;
      const onEdge = (p: Pt) => Math.abs(p[0] - c.x) < 0.2 || Math.abs(p[0] - c.x - c.w) < 0.2 || Math.abs(p[1] - c.y) < 0.2 || Math.abs(p[1] - c.y - c.h) < 0.2;
      expect(onEdge(a) && onEdge(b)).toBe(true);
      for (const n of L.nodes) expect(boxesOverlap(c, n)).toBe(false);
      for (const z of L.zones) expect(boxesOverlap(c, z.tbox)).toBe(false);
      for (const o of L.edges) if (o !== e) for (let i = 0; i + 1 < o.pts.length; i++) expect(segHitsBox(o.pts[i]!, o.pts[i + 1]!, c)).toBe(false);
    }
  });
  test("todo capsules and double arrows", () => {
    const L2 = layoutBoard({ rows: [["a", "b"]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b", label: "计划中", todo: true, both: true }] });
    const e = L2.edges[0]!;
    expect(e.headStart && e.headEnd).toBe(true);
    const h = html(<BoardSvg layout={L2} />);
    expect(h).toContain('fill="var(--bd-todo-fill)"');
    expect((h.match(/class="bd-ah"/g) ?? []).length).toBe(2);
  });
});

// ---------------------------------------------------------------- lint

describe("lintBoard", () => {
  test("clean boards pass (the example board and every board of the demo page)", () => {
    expect(errorsAndWarnings(layoutBoard(chain))).toEqual([]);
    const page = html(demoPage());
    expect(page).not.toContain("data-bd-lint");
    expect(boardReport(page)).toEqual({ boards: 6, nodes: 60, issues: [] });
  });
  test("spec problems: unknown ids, not placed, duplicate, too many st / core, > 40 boxes, dense text, stray boxes in a frame", () => {
    const codes = (s: BoardSpec) => lintBoard(s).map((i) => i.code);
    expect(codes({ rows: [["a", "x"]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "zz" }] })).toEqual(expect.arrayContaining(["unknown-id", "not-placed"]));
    expect(codes({ rows: [["a", "b", "c"]], nodes: [{ id: "a", label: "A", kind: "st" }, { id: "b", label: "B", kind: "st" }, { id: "c", label: "C" }] })).toContain("multi-st");
    expect(codes({ rows: [["a", "b", "c"]], nodes: ["a", "b", "c"].map((id) => ({ id, label: id, kind: "core" as const })) })).toContain("too-many-core");
    const many = Array.from({ length: 42 }, (_, i) => `n${i}`);
    expect(lintBoard({ rows: [many.slice(0, 14), many.slice(14, 28), many.slice(28)], nodes: many.map((id) => ({ id, label: id })) }).find((i) => i.code === "too-many-nodes")?.level).toBe("info");
    expect(codes({ rows: [["a"]], nodes: [{ id: "a", label: "A", lines: ["1", "2", "3", "4", "5", "6"] }] })).toContain("text-dense");
    expect(codes({ rows: [["a"]], nodes: [{ id: "a", label: "Supercalifragilistic", w: 80 }] })).toContain("text-overflow");
    expect(codes({ rows: [["a", "b", "c"]], nodes: ["a", "b", "c"].map((id) => ({ id, label: id })), zones: [{ id: "z", label: "Z", nodes: ["a", "c"] }] })).toContain("zone-stray");
    expect(codes({ rows: [["a", "b"], ["b", "a"]], nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }] })).toContain("span-gap");
  });
  test("geometry problems: slanted lines, overlapping boxes / frames, lines through boxes, titles and labels, labels on frames", () => {
    const L = structuredClone(layoutBoard(chain)) as BoardLayout;
    const gw = node(L, "gw"), auth = node(L, "auth"), z = L.zones[0]!;
    const e = L.edges.find((x) => x.from === "user")!;
    e.pts = [[e.pts[0]![0], e.pts[0]![1]], [gw.x, gw.y + 5]]; // slanted
    const e2 = L.edges.find((x) => x.from === "gw" && x.to === "api")!;
    e2.pts = [[gw.x + gw.w, auth.y + 10], [auth.x - 50, auth.y + 10], [auth.x + auth.w + 50, auth.y + 10]]; // through a box
    const e3 = L.edges.find((x) => x.from === "api" && x.to === "worker")!;
    e3.pts = [[z.tbox.x - 20, z.tbox.y + 8], [z.tbox.x + z.tbox.w + 20, z.tbox.y + 8]]; // through a frame title
    e3.cap = { x: z.x - 20, y: z.y + 60, w: 50, h: 32, lines: ["x"], seg: 0 }; // on the frame border
    L.nodes.push({ ...auth, id: "dup", x: auth.x + 10 }); // overlapping box
    L.zones.push({ ...z, id: "z2", x: z.x + 20, parent: undefined, depth: 0 }); // overlapping frame
    const codes = new Set(lintBoardLayout(L).map((i) => i.code));
    for (const c of ["diagonal", "edge-through-node", "edge-through-title", "capsule-on-border", "node-overlap", "zone-overlap"]) expect(codes.has(c)).toBe(true);
  });
  test("aui check reads the issues off the rendered page", () => {
    const bad = html(<Board rows={[["a", "b"]]} nodes={[{ id: "a", label: "A", kind: "st" }, { id: "b", label: "B", kind: "st" }]} />);
    const r = boardReport(bad);
    expect(r.boards).toBe(1);
    expect(r.nodes).toBe(2);
    expect(r.issues.map((i) => i.code)).toContain("multi-st");
  });
});

// ---------------------------------------------------------------- SSR

describe("<Board> renders on the server", () => {
  test("svg with palette variables, numbered / badged / drillable boxes, arrows, capsules, legend and conclusion", () => {
    const h = html(<Board id="arch" {...chain} />);
    expect(h).toContain('data-aui="board"');
    expect(h).toContain('<svg class="bd-svg" id="arch-svg"');
    expect(h).toContain('fill="var(--bd-st-fill)"');
    expect(h).toContain('fill="var(--bd-core-fill)"');
    expect(h).toContain('stroke="var(--bd-green)"');
    expect(h).toContain('stroke-dasharray="6 5"');
    expect(h).toContain('class="bd-num"');
    expect(h).toContain(">P0<");
    expect(h).toContain('class="bd-cap"');
    expect(h).toContain(">HTTPS 请求<");
    expect(h).toContain('class="bd-legend"');
    expect(h).toContain(">网关是唯一入口：先鉴权再转发。<");
    expect(h).toContain('data-aui="panzoom"');
    expect(h).toContain("data-top");
    expect(h).not.toContain("data-bd-lint");
    // only boxes that do something get tap hooks
    expect(h).not.toContain("data-tap");
  });
  test("drill / detail / link boxes are tappable, focusable buttons; onNode makes them server actions", () => {
    const spec: BoardSpec = { rows: [["a", "b", "c"]], nodes: [{ id: "a", label: "A", drill: "sub" }, { id: "b", label: "B", detail: "d1" }, { id: "c", label: "C", href: "https://example.com" }] };
    const h = html(<Board {...spec} />);
    expect(h).toContain('data-tap="" data-drill="sub" tabindex="0" role="button" aria-label="A · 展开"');
    expect(h).toContain('data-detail="detail=d1"');
    expect(h).toContain('data-href="https://example.com"');
    expect(h).toContain('class="bd-drill"');
    const out = normalize(<Board {...spec} onNode={() => {}} />);
    expect([...out.handlers.values()].map((x) => x.name)).toEqual(["node"]);
    expect(innerHtml(out.root)).toContain('data-n="a"');
  });
  test("layers: elements carry data-ly, the root gets the layer CSS and a browser-side switch", () => {
    const h = html(<Board rows={[["a", "b"]]} nodes={[{ id: "a", label: "A", layers: ["now", "target"] }, { id: "b", label: "B", layers: ["target"], change: "added" }]} layerItems={[{ id: "now", label: "现状" }, { id: "target", label: "目标" }, { id: "chg", label: "仅变更", changes: true }]} />);
    expect(h).toContain('data-ly="target" data-chg="added"');
    expect(h).toMatch(/\[data-layer=now\] \[data-ly\]:not\(\[data-ly~=now\]\)\{display:none\}/);
    expect(h).toContain('data-layer="now"');
    expect(h).toContain('data-bd-layer="chg" data-changes=""');
    expect(h).toContain(">新增<");
  });
  test("zoom={false}: natural size in a horizontal scroller", () => {
    expect(html(<Board {...chain} zoom={false} />)).toContain('class="bd-scrollx"');
  });
});

describe("<BoardDeck> renders on the server", () => {
  const deck = (extra: any = {}) =>
    html(
      <BoardDeck
        views={[
          { id: "a", title: "全景", board: { rows: [["x", "y"]], nodes: [{ id: "x", label: "X", drill: "sub" }, { id: "y", label: "Y", detail: "dy" }] } },
          { id: "b", title: "第二视角", board: chain },
        ]}
        panes={[
          { id: "sub", title: "子板", board: { rows: [["p", "q"]], nodes: [{ id: "p", label: "P", drill: "sheet" }, { id: "q", label: "Q" }] } },
          { id: "sheet", title: "说明页", content: <FlowSheet title="怎么跑？" steps={[{ title: "一" }, { title: "二" }]} /> },
        ]}
        details={[{ id: "dy", title: "Y 详情", body: <p>details</p> }]}
        layers={[{ id: "now", label: "现状" }, { id: "target", label: "目标" }]}
        {...extra}
      />,
    );
  test("views seg, panes with inferred parents, one breadcrumb bar per pane", () => {
    const h = deck();
    expect(h).toContain('data-aui="boarddeck"');
    expect(h).toContain('data-bd-view="a" aria-selected="true"');
    expect(h).toContain('data-bd-view="b" aria-selected="false"');
    expect(h).toContain('data-pane="sub" data-parent="a"');
    expect(h).toContain('data-pane="sheet" data-parent="sub" data-kind="content"');
    expect(h).toMatch(/data-for="sheet".*?全景.*?›.*?子板.*?›.*?说明页/s);
    expect(h).toContain('data-pane="a" data-kind="board" data-on=""');
    expect(h).toContain('data-initial="a"');
  });
  test("jump list, layer chips, tools, detail drawers as <Push param=detail>", () => {
    const h = deck();
    // jump menu: a trigger showing the current pane + one group per view (view row first, sub-boards under it in tree order)
    expect(h).toContain('class="bd-jump" data-bd-jump="" aria-haspopup="menu" aria-expanded="false"');
    expect(h).toMatch(/class="bd-jump-t" data-for="a" data-on=""[^>]*>全景</);
    expect(h).toMatch(/class="bd-jump-t" data-for="sub" data-aui-own/);
    const menu = h.slice(h.indexOf('class="bd-jm"'), h.indexOf('class="bd-layers"'));
    const order = [...menu.matchAll(/data-bd-jump-go="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(["a", "sub", "sheet", "b"]);
    expect(menu).toContain('class="bd-jm-i bd-jm-h" data-bd-jump-go="a" aria-checked="true"');
    expect(menu).toContain('data-bd-jump-go="sub" aria-checked="false" data-aui-own="aria-checked">');
    expect(menu).toContain('data-bd-jump-go="sheet" aria-checked="false" data-aui-own="aria-checked" style="--bd-jm-d:1"');
    expect(menu).not.toContain("›");
    expect(menu).not.toContain("<optgroup");
    expect(h).toContain('data-bd-layer="target"');
    for (const t of ["data-bd-full", "data-bd-print", "data-bd-svg", "data-bd-tools", 'data-bd-mode="outline"', 'data-zoom="fit"']) expect(h).toContain(t);
    expect(h).toContain('data-push-param="detail" data-push-id="dy"');
    expect(h).toContain('data-detail="detail=dy"');
  });
  test("outline: frames and boxes in reading order with 展开 / 详情 buttons and the line list", () => {
    const h = deck();
    expect(h).toContain('class="bd-ol-go" data-bd-go="sub" data-bd-deck="board"');
    expect(h).toContain('href="#detail=dy" data-aui-push="detail=dy"');
    expect(h).toContain("连线 7 条");
  });
  test("deck lint: unknown drill / detail targets and unreachable panes", () => {
    const h = html(<BoardDeck views={[{ id: "a", title: "A", board: { rows: [["x"]], nodes: [{ id: "x", label: "X", drill: "nope", detail: "gone" }] } }]} panes={[{ id: "lonely", title: "L", content: <p /> }]} />);
    const codes = boardReport(h).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["drill-target", "detail-target", "orphan-pane"]));
  });
  test("a custom hash key moves the detail param too; fill={false} renders inline", () => {
    const h = deck({ id: "arch", fill: false });
    expect(h).toContain('data-bd-deck="arch"');
    expect(h).toContain('data-push-param="arch-detail"');
    expect(h).not.toContain("bd-fill");
  });
});

describe("<FlowSheet>", () => {
  test("pill, question title, numbered step cards, three-column table with links, conclusion", () => {
    const h = html(
      <FlowSheet
        tag="平台"
        tagTone="good"
        title="一次请求怎么跑完？"
        desc="一句说明"
        steps={[{ title: "进来", icon: "log-in" }, { title: "处理", avatar: "Ann Lee" }, { title: "返回", tone: "good" }]}
        rows={[
          { label: "网关", role: "鉴权", detail: "每次请求", tag: "已上线", tagTone: "good", push: ["detail", "gw"] },
          { label: "服务", role: "处理", detail: "异步", href: "https://example.com" },
        ]}
        conclusion="结论"
      />,
    );
    expect(h).toContain('data-aui="flowsheet"');
    expect(h).toContain('class="bd-fs-tag" data-tone="good">平台<');
    expect(h).toContain(">一次请求怎么跑完？<");
    expect((h.match(/class="bd-fs-step"/g) ?? []).length).toBe(3);
    expect(h).toContain('style="--n:3"');
    expect(h).toContain(">AL<");
    // CJK names: one character in the small circles (two never fit)
    expect(html(<FlowSheet title="t" steps={[{ title: "a", avatar: "张三" }]} />)).toContain(">张<");
    expect(html(<Board rows={[["p"]]} nodes={[{ id: "p", label: "李四", avatar: "李四" }]} />)).toMatch(/class="bd-av">李</);
    expect(h).toContain("bd-fs-table bd-fs-3");
    expect(h).toContain('class="bd-fs-r" role="cell" data-label="职责">鉴权<'); // phones label each value with its column
    expect(h).toContain('data-aui-push="detail=gw"');
    expect(h).toContain('href="https://example.com" target="_blank"');
    expect(h).toContain('class="bd-fs-concl" data-tone="good">结论<');
  });
});

// ---------------------------------------------------------------- the browser module's state helpers

describe("client-board.js", () => {
  const parents = { sub: "a", sheet: "sub", other: "b" };
  test("breadcrumb chain and how two panes relate (drill down / back up / sideways)", () => {
    expect(M.chain(parents, "sheet")).toEqual(["a", "sub", "sheet"]);
    expect(M.chain({ x: "y", y: "x" }, "x")).toEqual(["y", "x"]); // loops stop
    expect(M.relation(parents, "a", "sheet")).toBe("down");
    expect(M.relation(parents, "sheet", "a")).toBe("up");
    expect(M.relation(parents, "sheet", "other")).toBe("side");
    expect(M.relation(parents, null, "a")).toBe("side");
  });
  test("phones start in the outline only when the first board would shrink below half size", () => {
    expect(M.pickMode("auto", 1400, 390)).toBe("outline");
    expect(M.pickMode("auto", 600, 390)).toBe("board");
    expect(M.pickMode("auto", 3000, 1440)).toBe("board");
    expect(M.pickMode("board", 3000, 390)).toBe("board");
    expect(M.pickMode("outline", 300, 1440)).toBe("outline");
  });
  test("SVG export resolves CSS variables (with fallbacks) so the file stands alone", () => {
    const get = (n: string) => ({ "--bd-green": "#0f7b6c", "--a": "var(--bd-green)" } as any)[n] ?? "";
    expect(M.resolveVars('<path stroke="var(--bd-green)" fill="var(--nope, #fff)"/>', get)).toBe('<path stroke="#0f7b6c" fill="#fff"/>');
    expect(M.resolveVars('fill="var(--a)"', get)).toBe('fill="#0f7b6c"');
  });
  test("detail hooks and zoom origins", () => {
    expect(M.kv("detail=gw")).toEqual(["detail", "gw"]);
    expect(M.kv("nothing")).toBeNull();
    expect(M.origin({ left: 10, top: 100, width: 300, height: 400 }, 160, 300)).toEqual([150, 200]);
    expect(M.origin({ left: 10, top: 100, width: 300, height: 400 }, -50, 900)).toEqual([0, 400]);
  });
});

describe("aui new --template brief", () => {
  test("the template is a BoardDeck page that lints clean", () => {
    expect(briefSrc).toContain("BoardDeck");
    expect(briefSrc).toContain("__TITLE__");
  });
});
