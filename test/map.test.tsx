import { test, expect, describe } from "bun:test";
import { normalize, innerHtml } from "../src/render";
import { MapView, lon2x, lat2y, x2lon, y2lat, fitView, centerView, project, tileLevel, tileRange, scaleBar, metersPerPx, type LatLon } from "../src/map";
import { Graph, Sequence, ClassDiagram, layout, graphBox, edgePath } from "../src/diagram";
import { PanZoom } from "../src/components";
import clientMap from "../src/client-map.js" with { type: "text" };

// the browser module's math (client-map.js exposes it on window.__auiMapMath when loaded without a page)
const win: any = {};
new Function("window", clientMap)(win);
const M = win.__auiMapMath;

const GZS: LatLon = [22.9917961, 113.2644624], PANYU: LatLon = [22.9929632, 113.2708657], T3: LatLon = [23.3703475, 113.3158309], SZN: LatLon = [22.6097, 114.0291];
const html = (n: any) => innerHtml(normalize(n).root);

describe("tile coordinates", () => {
  test("lon/lat ↔ world px round-trip, and known OSM tile numbers", () => {
    for (const [lat, lon] of [GZS, T3, [0, 0], [-33.86, 151.21], [64.1, -21.9]] as LatLon[]) {
      expect(y2lat(lat2y(lat))).toBeCloseTo(lat, 9);
      expect(x2lon(lon2x(lon))).toBeCloseTo(lon, 9);
      expect(M.lon2x(lon)).toBeCloseTo(lon2x(lon), 9);
      expect(M.lat2y(lat)).toBeCloseTo(lat2y(lat), 9);
    }
    // 广州南站 is in OSM tile z14/13346/7116 (slippy-map formula: x = (lon+180)/360·2^z, y = (1 − ln(tan φ + sec φ)/π)/2·2^z)
    expect(Math.floor(lon2x(GZS[1], 14) / 256)).toBe(13346);
    expect(Math.floor(lat2y(GZS[0], 14) / 256)).toBe(7116);
    expect(Math.floor(lat2y(0, 1) / 256)).toBe(1); // equator = top of the lower half
    // latitude is clamped to the mercator limit instead of returning Infinity
    expect(Number.isFinite(lat2y(89.9))).toBe(true);
  });

  test("tile level: 1x screens use z (rounding up from .3), 2x screens one level sharper, capped at 19", () => {
    for (const f of [tileLevel, M.tileLevel]) {
      expect(f(10, 1)).toBe(10);
      expect(f(10.29, 1)).toBe(10);
      expect(f(10.31, 1)).toBe(11);
      expect(f(10, 2)).toBe(11);
      expect(f(10, 3)).toBe(11); // 3x screens still z+1 (not 4x the tiles)
      expect(f(18.9, 2)).toBe(19);
      expect(f(1, 1)).toBe(1);
    }
    // the shown tile is never blown up more than 2^0.3 ≈ 1.23x or shrunk below 2^-0.7 ≈ 0.62x (in device px)
    for (let z = 3; z < 18; z += 0.05)
      for (const dpr of [1, 2]) {
        const s = (256 * 2 ** (z - tileLevel(z, dpr)) * dpr) / 256;
        expect(s).toBeLessThanOrEqual(2 ** 0.3 + 1e-9);
        expect(s).toBeGreaterThanOrEqual(2 ** -0.7 - 1e-9);
      }
  });

  test("tile range covers the screen and nothing more", () => {
    const cam = centerView(GZS, 14, 390, 600);
    const r = tileRange(cam, 390, 600, 15);
    expect(M.tileRange(cam, 390, 600, 15)).toEqual(r);
    // corners of the screen fall inside the range
    for (const [sx, sy] of [[0, 0], [389, 0], [0, 599], [389, 599]]) {
      const wx = (sx - cam.x) / cam.k, wy = (sy - cam.y) / cam.k;
      const tx = Math.floor((wx * 2 ** 15) / 256), ty = Math.floor((wy * 2 ** 15) / 256);
      expect(tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1).toBe(true);
    }
    // 390×600 at z14 drawn with z15 tiles (128 css px each): about 4×6 tiles
    expect((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)).toBeLessThanOrEqual(5 * 6);
    // the world edge clamps
    const edge = tileRange({ k: 1, x: 100, y: 100 }, 1000, 1000, 2);
    expect([edge.x0, edge.x1, edge.y0, edge.y1]).toEqual([0, 3, 0, 3]);
  });
});

describe("fit", () => {
  test("all points inside the padded band, zoom as large as possible (browser and server agree)", () => {
    const pts = [SZN, GZS, T3];
    for (const [W, H, pad] of [[390, 700, [40, 40, 190, 40]], [1100, 800, [40, 40, 40, 40]]] as [number, number, [number, number, number, number]][]) {
      const { cam, zoom } = fitView(pts, W, H, pad);
      const c2 = M.fitPoints(pts, W, H, pad, 3, 18);
      expect(c2.k).toBeCloseTo(cam.k, 9);
      expect(c2.x).toBeCloseTo(cam.x, 6);
      for (const p of pts) {
        const [x, y] = project(cam, p);
        expect(x).toBeGreaterThanOrEqual(pad[3] - 0.5);
        expect(x).toBeLessThanOrEqual(W - pad[1] + 0.5);
        expect(y).toBeGreaterThanOrEqual(pad[0] - 0.5);
        expect(y).toBeLessThanOrEqual(H - pad[2] + 0.5);
      }
      // one more 0.05 zoom would push a point out
      const tighter = { ...cam, k: cam.k * 2 ** 0.05 };
      const cx = (pad[3] + W - pad[1]) / 2, cy = (pad[0] + H - pad[2]) / 2;
      tighter.x = cx - (cx - cam.x) * 2 ** 0.05;
      tighter.y = cy - (cy - cam.y) * 2 ** 0.05;
      expect(pts.some((p) => { const [x, y] = project(tighter, p); return x < pad[3] - 0.5 || x > W - pad[1] + 0.5 || y < pad[0] - 0.5 || y > H - pad[2] + 0.5; })).toBe(true);
      expect(zoom).toBeGreaterThan(7);
    }
  });

  test("a single point fits at z15; zoom is clamped to [minZoom, 17]", () => {
    expect(fitView([GZS], 390, 600).zoom).toBe(15);
    expect(fitView([GZS, PANYU], 390, 600).zoom).toBe(16.05); // 600 m apart
    expect(fitView([GZS, [GZS[0] + 0.0001, GZS[1]]], 390, 600).zoom).toBe(17); // 10 m apart: capped
    expect(fitView([[60, -170], [-50, 170]], 390, 600, 40, 3).zoom).toBe(3);
  });
});

describe("markers keep their pixel size; their position scales with zoom", () => {
  test("zooming in 2x around a point doubles distances from it, nothing else changes", () => {
    const cam = M.centerCam(GZS[0], GZS[1], 10, 390, 600);
    const a = M.project(cam, PANYU[0], PANYU[1]), g = M.project(cam, GZS[0], GZS[1]);
    expect(g[0]).toBeCloseTo(195, 6);
    expect(g[1]).toBeCloseTo(300, 6);
    const cam2 = M.centerCam(GZS[0], GZS[1], 11, 390, 600);
    const a2 = M.project(cam2, PANYU[0], PANYU[1]);
    expect(a2[0] - 195).toBeCloseTo(2 * (a[0] - 195), 6);
    expect(a2[1] - 300).toBeCloseTo(2 * (a[1] - 300), 6);
    // server and browser projections agree
    expect(project(cam2, PANYU)[0]).toBeCloseTo(a2[0], 6);
  });

  test("MapView sends data, not pixels: the overlay is drawn by the browser at fixed sizes", () => {
    const s = html(<MapView markers={[{ at: GZS, n: "1", label: "广州南站" }, { at: T3, tone: "good", label: "T3", id: "t3" }]} routes={[{ points: [GZS, T3], dim: true }]} height={400} onPick={() => {}} />);
    const data = JSON.parse(s.match(/data-map="([^"]*)"/)![1]!.replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
    expect(data.m).toHaveLength(2);
    expect(data.m[1]).toMatchObject({ id: "t3", color: "var(--aui-good)" });
    expect(data.r[0].dim).toBe(true);
    expect(s).toContain('data-aui-change="'); // marker taps
    expect(s).not.toContain("<img"); // no fixed-zoom tile picture any more
    expect(s).toMatch(/data-warm="\/_tiles\/\d+\/\d+-\d+\/\d+-\d+/); // first-view tiles for the server to prefetch
    expect(s).toContain('data-zoom="in"');
    // camera key only changes when the page changes fit / center / zoom
    const again = html(<MapView markers={[{ at: GZS, n: "1", dim: true }]} routes={[]} />);
    const d2 = JSON.parse(again.match(/data-map="([^"]*)"/)![1]!.replace(/&quot;/g, '"'));
    expect(d2.view).toBe(data.view);
    const fitted = html(<MapView markers={[{ at: GZS }]} fit={[GZS, PANYU]} />);
    expect(JSON.parse(fitted.match(/data-map="([^"]*)"/)![1]!.replace(/&quot;/g, '"')).view).not.toBe(data.view);
  });

  test("scale bar picks a round length ≥ 56 px", () => {
    for (const z of [5, 9, 12.4, 14, 17]) {
      const b = scaleBar(23, 2 ** z), c = M.scaleBar(23, 2 ** z, 56);
      expect(c).toEqual(b);
      expect(b.px).toBeGreaterThanOrEqual(56);
      expect(b.px).toBeLessThan(56 * 2.5 + 1);
      expect(b.m / metersPerPx(23, 2 ** z)).toBeCloseTo(b.px, -1);
    }
    expect(scaleBar(23, 2 ** 14).label).toBe("500 m");
    expect(scaleBar(23, 2 ** 9).label).toBe("20 km");
  });
});

describe("pan & zoom camera", () => {
  test("focus box: centred in the band above the panel, zoom clamped", () => {
    const b = [100, 50, 200, 100];
    const c = M.fitBox(b, 390, 700, [24, 24, 144, 24], 0.5, 2.2, false);
    expect(c.k).toBeCloseTo(Math.min(342 / 200, 532 / 100), 9);
    expect(c.x + c.k * (b[0] + b[2] / 2)).toBeCloseTo(24 + 342 / 2, 6);
    expect(c.y + c.k * (b[1] + b[3] / 2)).toBeCloseTo(24 + 532 / 2, 6);
    // tiny box: capped at kHi; huge box: floored at kLo and (start) aligned top-left
    expect(M.fitBox([0, 0, 10, 10], 390, 700, 0, 0.5, 2.2, false).k).toBe(2.2);
    const big = M.fitBox([0, 0, 2000, 300], 390, 700, 16, 0.9, 1.25, true);
    expect(big.k).toBe(0.9);
    expect(big.x).toBe(16);
  });

  test("fly path: ends exact, zoom dips in the middle, pure zooms keep their fixed point", () => {
    const a = { k: 1, x: 0, y: 0 }, b = { k: 2, x: -300, y: -100 };
    expect(M.flyCam(a, b, 0, 390, 700, true)).toEqual({ k: 1, x: 0, y: 0 });
    const end = M.flyCam(a, b, 1, 390, 700, true);
    expect(end.k).toBeCloseTo(2, 9);
    expect(end.x).toBeCloseTo(-300, 6);
    expect(M.flyCam(a, b, 0.5, 390, 700, true).k).toBeCloseTo(0.82, 2);
    // zoom ×2 around screen point (100, 200): that point stays put all the way
    const z0 = { k: 1, x: 10, y: 20 }, z1 = { k: 2, x: 100 - 2 * 90, y: 200 - 2 * 180 };
    for (const t of [0.2, 0.5, 0.8]) {
      const c = M.flyCam(z0, z1, t, 390, 700, false);
      expect(c.x + c.k * 90).toBeCloseTo(100, 6);
      expect(c.y + c.k * 180).toBeCloseTo(200, 6);
    }
  });

  test("semantic zoom: pinned groups keep 1:1 screen size from kMin up, shrink below it; boxes grow slower than spacing", () => {
    for (const k of [1, 1.4, 2, 4]) expect(k * M.pinScale(k, 0.9)).toBeCloseTo(1, 9);
    expect(0.45 * M.pinScale(0.45, 0.9)).toBeCloseTo(0.5, 9);
    expect(M.nodeGrow(1)).toEqual([1, 1]);
    expect(M.nodeGrow(2)[0]).toBeCloseTo(1.3, 9);
    expect(M.nodeGrow(0.5)).toEqual([1, 1]);
  });

  test("client edge curve = server edge curve", () => {
    const a = { x: 10, y: 20, w: 100, h: 40 }, b = { x: 200, y: 140, w: 120, h: 52 };
    for (const dir of ["LR", "TB"] as const) {
      const s = edgePath(a, b, dir), c = M.edgePath(a, b, dir);
      expect(c.x2).toBe(s.x2);
      expect(c.mx).toBeCloseTo(s.mx, 9);
      expect(c.angle).toBeCloseTo(s.angle, 9);
    }
  });
});

describe("diagrams", () => {
  const nodes = [{ id: "web", label: "web", sub: "312 文件" }, { id: "api", label: "api", sub: "457 文件" }, { id: "db", label: "db" }, { id: "wn", label: "worker-node" }];
  const edges = [{ from: "web", to: "api", label: "tRPC" }, { from: "api", to: "db" }, { from: "api", to: "wn" }, { from: "wn", to: "db" }];

  test("graphBox = outer box of the nodes in content px (layout + 16 px padding)", () => {
    const L = layout(nodes, edges, "TB");
    const api = L.placed.get("api")!, db = L.placed.get("db")!;
    expect(graphBox(L, ["api"])).toEqual([api.x + 16, api.y + 16, api.w, api.h]);
    const both = graphBox(L, ["api", "db"]);
    expect(both[1]).toBe(api.y + 16);
    expect(both[1] + both[3]).toBe(db.y + db.h + 16);
    expect(graphBox(L)[2]).toBeCloseTo(L.width, 6);
    expect(L.kMin).toBeGreaterThan(0.3);
    expect(L.kMin).toBeLessThanOrEqual(1);
  });

  test("Graph renders a semantic svg: pinned nodes, recomputable edges, focus box, text ≥ 12 px", () => {
    const s = html(<Graph nodes={nodes} edges={edges} dir="TB" focus={["api", "db"]} highlight={["api"]} subZoom={1.4} onNode={() => {}} fill />);
    expect(s).toContain('data-aui-pz="fill"');
    expect(s).toContain("data-sem");
    expect(s).toMatch(/data-focus="[\d.]+,[\d.]+,[\d.]+,[\d.]+"/);
    expect(s).toMatch(/<g class="aui-n" data-n="api" data-wh="\d+ \d+" data-h0="40" data-zk="1.4" data-grow="" data-at="[\d.]+ [\d.]+"/);
    expect(s).toContain('data-edge="web api"');
    expect(s).toContain('data-zoom-min="1.4"');
    expect(s).toContain('data-aui-change="'); // node taps
    expect(s).not.toMatch(/<svg class="aui-sem[^>]*viewBox/); // svg is 1:1 with the screen; the camera lives on <g data-cam>
    const sizes = [...s.matchAll(/font-size:([\d.]+)px/g)].map((m) => +m[1]!);
    expect(sizes.length).toBeGreaterThan(4);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });

  test("ClassDiagram and Sequence: no text under 12 px, semantic pan & zoom", () => {
    const c = html(<ClassDiagram classes={[{ name: "Storage", kind: "interface", methods: ["get(key)"] }, { name: "S3", fields: ["bucket"] }]} relations={[{ from: "S3", to: "Storage", kind: "implements" }]} />);
    const q = html(<Sequence participants={[{ id: "a", sub: "浏览器" }, { id: "b" }]} messages={[{ from: "a", to: "b", label: "go", note: "why" }, { from: "b", to: "b", label: "self" }]} focus={[1]} />);
    for (const s of [c, q]) {
      expect(Math.min(...[...s.matchAll(/font-size:([\d.]+)px/g)].map((m) => +m[1]!))).toBeGreaterThanOrEqual(12);
      expect(s).toContain("data-sem");
    }
    expect(q).toContain("data-stick"); // lane headers stay in view
    expect(q).toContain("data-focus=");
  });

  test("PanZoom keeps the old props and adds fill / focus / buttons", () => {
    const s = html(<PanZoom width={800} contentHeight={400} height={300}><div>x</div></PanZoom>);
    expect(s).toContain('data-aui-pz="auto"');
    expect(s).toContain('data-w="800"');
    expect(s).toContain('class="aui-zoom aui-zoom-in-view"');
    const f = html(<PanZoom width={800} contentHeight={400} fill focus={[1, 2, 3, 4]} controls={false} id="arch"><div>x</div></PanZoom>);
    expect(f).toContain('data-aui-pz="fill"');
    expect(f).toContain('data-focus="1,2,3,4"');
    expect(f).toContain('id="arch"');
    expect(f).not.toContain("aui-zoom");
  });
});

test("Graph steps + stepSeg: per-step focus boxes and highlights go to the browser (data-steps)", () => {
  const nodes = [{ id: "web", label: "web" }, { id: "api", label: "api" }, { id: "db", label: "db" }];
  const edges = [{ from: "web", to: "api" }, { from: "api", to: "db" }];
  const html = innerHtml(normalize(<Graph nodes={nodes} edges={edges} fill stepSeg="tour" steps={[{ focus: ["web"] }, { focus: ["api", "db"], highlight: ["api"] }, {}]} />).root);
  expect(html).toContain('data-step-seg="tour"');
  const raw = /data-steps="([^"]+)"/.exec(html)![1]!.replace(/&quot;/g, '"');
  const steps = JSON.parse(raw);
  expect(steps).toHaveLength(3);
  expect(steps[0].f).toHaveLength(4);
  expect(steps[0].h).toEqual(["web"]);
  expect(steps[1].h).toEqual(["api"]);
  expect(steps[2].f).toBeNull();
  expect(clientMap).toContain("aui:seg");
});
