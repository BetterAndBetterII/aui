/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Map: a real tile map. The server renders only the data (markers, routes, initial view) as JSON in data attributes;
// the browser (client-map.js) draws OpenStreetMap tiles for the current zoom (proxied + cached by the aui server at
// /_tiles/z/x/y.png — phones never talk to OSM), and an overlay of routes / markers / labels whose pixel size never
// changes with zoom. Coordinates are WGS-84 (what OSM uses). For Chinese GCJ-02 inputs (Amap/Tencent) use gcjToWgs().
// The camera (pan / zoom) is browser state: server re-renders don't move it; a changed `fit` / `center` / `zoom` does.
import { h, Fragment, type ActionEvent } from "./jsx";
import { cx, toneVar, ZoomButtons, type Tone } from "./components";
import { t as tr } from "./i18n";

void Fragment;

export type LatLon = [number, number];
export interface MapMarker {
  at: LatLon;
  label?: string;
  /** numbered round marker: short text inside the 28 px circle ("1", "起"); "" = plain circle */
  n?: string;
  tone?: Tone;
  color?: string;
  /** kept for compatibility (not drawn) */
  icon?: string;
  /** faded (45 %) */
  dim?: boolean;
  /** value sent to the map's `onPick` when tapped (default: the marker's index) */
  id?: string;
}
export interface MapRoute {
  points: LatLon[];
  color?: string;
  dashed?: boolean;
  /** line width in screen px (default 4; dimmed routes 3) — never scales with zoom */
  width?: number;
  label?: string;
  /** faded (35 %) and thinner: "only this one is lit" */
  dim?: boolean;
}

// ---------------------------------------------------------------- web-mercator math (same formulas as client-map.js)

const TILE = 256;
const MAX_LAT = 85.05112878;
/** World x in px at zoom z (z = 0: the whole world is 256 px wide). */
export const lon2x = (lon: number, z = 0) => ((lon + 180) / 360) * TILE * 2 ** z;
/** World y in px at zoom z. */
export const lat2y = (lat: number, z = 0) => {
  const r = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z;
};
export const x2lon = (x: number, z = 0) => (x / (TILE * 2 ** z)) * 360 - 180;
export const y2lat = (y: number, z = 0) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (TILE * 2 ** z)))) * 180) / Math.PI;

/** Camera: screen = (x + k·wx, y + k·wy) where (wx, wy) are world px at zoom 0, k = 2^zoom. */
export interface MapCam {
  k: number;
  x: number;
  y: number;
}
export type Pad = number | [number, number, number, number];
const pad4 = (p: Pad | undefined, d = 40): [number, number, number, number] => (p == null ? [d, d, d, d] : typeof p === "number" ? [p, p, p, p] : p);

/** Zoom so that `points` fill a W×H screen minus padding [top, right, bottom, left]; zoom clamped to [minZoom, min(maxZoom, 17)]. */
export function fitView(points: LatLon[], W: number, H: number, padding?: Pad, minZoom = 3, maxZoom = 18): { cam: MapCam; zoom: number; center: LatLon } {
  const [t, r, b, l] = pad4(padding);
  const xs = points.map((p) => lon2x(p[1])), ys = points.map((p) => lat2y(p[0]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const aw = Math.max(40, W - l - r), ah = Math.max(40, H - t - b);
  let z = x1 - x0 < 1e-9 && y1 - y0 < 1e-9 ? 15 : Math.log2(Math.min(aw / Math.max(1e-9, x1 - x0), ah / Math.max(1e-9, y1 - y0)));
  z = Math.max(minZoom, Math.min(maxZoom, 17, z));
  z = Math.floor(z * 100) / 100;
  const k = 2 ** z, cxw = (x0 + x1) / 2, cyw = (y0 + y1) / 2;
  const cam = { k, x: l + aw / 2 - k * cxw, y: t + ah / 2 - k * cyw };
  return { cam, zoom: z, center: [y2lat(cyw), x2lon(cxw)] };
}

/** Camera centred on `center` at `zoom` in a W×H screen. */
export function centerView(center: LatLon, zoom: number, W: number, H: number): MapCam {
  const k = 2 ** zoom;
  return { k, x: W / 2 - k * lon2x(center[1]), y: H / 2 - k * lat2y(center[0]) };
}

/** Screen px of a point under a camera (where its marker is drawn: the marker keeps its pixel size). */
export const project = (cam: MapCam, p: LatLon): [number, number] => [cam.x + cam.k * lon2x(p[1]), cam.y + cam.k * lat2y(p[0])];

/** Tile level for a (fractional) zoom on a screen with this device pixel ratio: 2x screens use z+1. */
export const tileLevel = (zoom: number, dpr = 1) => Math.max(0, Math.min(19, Math.floor(zoom + Math.min(1, Math.log2(Math.max(1, dpr))) + 0.7)));

/** Tiles (inclusive x / y ranges at level tz) that cover a W×H screen under `cam`. */
export function tileRange(cam: MapCam, W: number, H: number, tz: number) {
  const n = 2 ** tz, f = n / TILE;
  const c = (v: number) => Math.max(0, Math.min(n - 1, Math.floor(v)));
  return { z: tz, x0: c((-cam.x / cam.k) * f), x1: c(((W - cam.x) / cam.k) * f), y0: c((-cam.y / cam.k) * f), y1: c(((H - cam.y) / cam.k) * f) };
}

/** Ground metres per screen px at latitude `lat` and zoom k = 2^z. */
export const metersPerPx = (lat: number, k: number) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (TILE * k);

/** Scale bar: the shortest round length that is at least `minPx` wide. */
export function scaleBar(lat: number, k: number, minPx = 56) {
  const mpp = metersPerPx(lat, k);
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000];
  const m = nice.find((x) => x / mpp >= minPx) ?? nice[nice.length - 1]!;
  return { m, px: Math.round(m / mpp), label: m >= 1000 ? `${m / 1000} km` : `${m} m` };
}

/** Distance in km (haversine). */
export function distanceKm(a: LatLon, b: LatLon) {
  const R = 6371, dLat = ((b[0] - a[0]) * Math.PI) / 180, dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** GCJ-02 (China "Mars" coordinates) → WGS-84, approximate inverse (error < 1 m in China). */
export function gcjToWgs([lat, lon]: LatLon): LatLon {
  const out = (la: number, lo: number) => lo < 72.004 || lo > 137.8347 || la < 0.8293 || la > 55.8271;
  if (out(lat, lon)) return [lat, lon];
  const a = 6378245, ee = 0.00669342162296594323;
  const tLat = (x: number, y: number) => -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x)) + ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3 + ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3 + ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3;
  const tLon = (x: number, y: number) => 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x)) + ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3 + ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3 + ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3;
  let dLat = tLat(lon - 105, lat - 35), dLon = tLon(lon - 105, lat - 35);
  const rad = (lat / 180) * Math.PI;
  let m = Math.sin(rad);
  m = 1 - ee * m * m;
  const sm = Math.sqrt(m);
  dLat = (dLat * 180) / (((a * (1 - ee)) / (m * sm)) * Math.PI);
  dLon = (dLon * 180) / ((a / sm) * Math.cos(rad) * Math.PI);
  return [lat - dLat, lon - dLon];
}

// ---------------------------------------------------------------- components

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const ll = (p: LatLon): LatLon => [r6(p[0]), r6(p[1])];

/** Tiles the first view will most likely need (phone 390 px and desktop 1100 px, 2x screens), as compact ranges
 *  "/_tiles/z/x0-x1/y0-y1" that the server prefetches into its cache when the page renders. */
function warmRanges(fit: LatLon[], center: LatLon | undefined, zoom: number | undefined, H: number, pad: Pad | undefined, minZ: number, maxZ: number) {
  const out: string[] = [];
  for (const W of [390, 1100]) {
    const cam = center && zoom != null ? centerView(center, zoom, W, H) : zoom != null && fit.length ? centerView(fitView(fit, W, H, pad, minZ, maxZ).center, zoom, W, H) : fit.length ? fitView(fit, W, H, pad, minZ, maxZ).cam : null;
    if (!cam) continue;
    const r = tileRange(cam, W, H, tileLevel(Math.log2(cam.k), 2));
    if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) <= 160) out.push(`/_tiles/${r.z}/${r.x0}-${r.x1}/${r.y0}-${r.y1}`);
  }
  return [...new Set(out)].join(" ");
}

export interface MapViewProps {
  markers?: MapMarker[];
  routes?: MapRoute[];
  /** panel height in px (default 420; ignored with `fill`) */
  height?: number;
  /** fill the parent (a <Stage>): width and height 100 % */
  fill?: boolean;
  /** first view fits these points (default: all markers and routes). Changing it moves the camera. */
  fit?: LatLon[];
  /** first view centred here (with `zoom`). Changing it moves the camera. */
  center?: LatLon;
  /** first zoom (fractional OK, 3–18). Without `center`: the fit's centre at this zoom. */
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  /** px kept clear around the fitted points: number or [top, right, bottom, left] (default 40). In a Stage the
   *  part covered by the panel (--aui-cover-bottom) is added automatically. */
  padding?: Pad;
  /** built-in + / − / fit buttons (default true; in a Stage put <ZoomButtons> in `float` instead) */
  controls?: boolean;
  /** scale bar bottom-left (default true) */
  scale?: boolean;
  /** a marker was tapped: its `id` (or index as a string) */
  onPick?: (id: string, ev: ActionEvent) => unknown;
  /** action-log name for onPick (default "map") */
  name?: string;
  /** DOM id: lets <ZoomButtons target=…> drive this map, keeps the camera if the page layout changes around it */
  id?: string;
  class?: string;
  /** @deprecated (old fixed-tile map) — ignored */
  width?: number;
  /** @deprecated use height */
  viewHeight?: number;
}

/**
 * A real tile map: drag / pinch / double-tap / ctrl+wheel (plain wheel inside `fill`) to move and zoom; tiles of the
 * matching zoom level are fetched as you go (2x screens: one level sharper), markers / labels / route widths stay the
 * same pixel size at every zoom. The camera is browser state.
 */
export function MapView(props: MapViewProps) {
  const { markers = [], routes = [], fill, controls = true, scale = true, onPick } = props;
  const minZ = props.minZoom ?? 3, maxZ = props.maxZoom ?? 18;
  const all = [...markers.map((m) => m.at), ...routes.flatMap((r) => r.points)];
  const fit = props.fit?.length ? props.fit : all;
  if (!fit.length && !props.center) return <div class={cx("rounded-ctl bg-fill p-6 text-center text-meta text-fg3", props.class)}>{tr("No places")}</div>;
  const height = props.viewHeight ?? props.height ?? 420;
  const data = {
    m: markers.map((m, i) => ({ at: ll(m.at), n: m.n, label: m.label, color: m.color ?? toneVar[m.tone ?? "accent"], dim: m.dim || undefined, id: m.id ?? String(i) })),
    r: routes.filter((r) => r.points.length > 1).map((r, i) => ({ p: r.points.map(ll), color: r.color ?? `var(--aui-s${(i % 4) + 1})`, dashed: r.dashed || undefined, width: r.width, dim: r.dim || undefined, label: r.label })),
    fit: fit.map(ll),
    c: props.center ? ll(props.center) : undefined,
    z: props.zoom,
    min: minZ,
    max: maxZ,
    pad: props.padding == null ? undefined : pad4(props.padding),
    sb: scale ? undefined : 0,
    // the camera only moves on its own when one of these changes
    view: JSON.stringify([props.fit ? props.fit.map(ll) : null, props.center ?? null, props.zoom ?? null]),
  };
  return (
    <div
      data-aui="map"
      id={props.id}
      class={cx("aui-map", fill && "aui-map-fill", props.class)}
      style={fill ? undefined : { height: `min(${height}px, 75vh)` }}
      data-map={JSON.stringify(data)}
      data-warm={warmRanges(fit, props.center, props.zoom, fill ? 700 : height, props.padding, minZ, maxZ) || undefined}
      data-fill={fill ? "" : undefined}
      onPick={onPick ? (ev: ActionEvent) => onPick(String(ev.value), ev) : undefined}
      action={props.name ?? "map"}
    >
      <div class="aui-map-canvas" />
      {controls && <ZoomButtons fit="locate-fixed" class="aui-zoom-in-view" />}
    </div>
  );
}
