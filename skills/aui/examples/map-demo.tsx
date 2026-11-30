// F3 demo: full-screen tile map (Stage-like container, panel covering the bottom), routes, numbered markers,
// route selection (dim the others), a server tick every 2 s (the camera must not jump back).
// Example trip (Paris, public landmarks): hotel → airport by train (A), by car (B) or via Châtelet (C).
import { MapView, ZoomButtons, Button, state, every, type MapMarker, type MapRoute, type LatLon } from "aui";

export const title = "F3 地图";
export const lang = "zh";

const P: Record<string, LatLon> = {
  hotel: [48.8675, 2.3637], nord: [48.8809, 2.3553], cdg: [49.0035, 2.57],
  chatelet: [48.8585, 2.347], stdenis: [48.9245, 2.3602], villepinte: [48.9715, 2.5167],
};
// a short walk and a drive, drawn as polylines (in a real page these come from a routing service)
const WALK: LatLon[] = [P.hotel, [48.8702, 2.3611], [48.8741, 2.3589], [48.8776, 2.3571], P.nord];
const DRIVE: LatLon[] = [P.hotel, [48.8786, 2.3702], [48.8931, 2.3755], [48.9115, 2.3801], [48.9301, 2.4012], [48.9488, 2.4395], [48.9632, 2.4876], [48.9781, 2.5254], [48.9921, 2.5522], P.cdg];
const sel = state("plan", "A");
const fit = state("fit", "all");
const tick = every("2s", () => Date.now(), { initial: 0 });

export default function Page() {
  const s = sel.value;
  const routes: MapRoute[] = [
    { points: WALK, color: "var(--aui-fg2)", dashed: true, dim: s !== "A", width: s === "A" ? 4 : undefined },
    { points: [P.nord, P.stdenis, P.villepinte, P.cdg], color: "var(--aui-s1)", dashed: true, dim: s !== "A", width: s === "A" ? 5 : undefined },
    { points: DRIVE, color: "var(--aui-s2)", dim: s !== "B", width: s === "B" ? 5 : undefined },
    { points: [P.hotel, P.chatelet, P.nord, P.cdg], color: "var(--aui-s3)", dashed: true, dim: s !== "C", width: s === "C" ? 5 : undefined },
  ];
  const markers: MapMarker[] = [
    { at: P.hotel, n: "起", tone: "accent", label: "酒店", id: "hotel" },
    { at: P.cdg, n: "终", tone: "good", label: "T2 航站楼", id: "t2" },
    ...(s === "A" ? [{ at: P.nord, n: "", color: "var(--aui-s1)", label: "北站", id: "nord" }, { at: P.stdenis, n: "", color: "var(--aui-s1)", label: "圣但尼", id: "stdenis" }, { at: P.villepinte, n: "", color: "var(--aui-s1)", label: "维勒潘特", id: "villepinte" }] : []),
    ...(s === "C" ? [{ at: P.chatelet, n: "", color: "var(--aui-s3)", label: "夏特雷", id: "chatelet" }] : []),
  ];
  const fitPts = fit.value === "walk" ? WALK : undefined;
  return (
    <div style="position:fixed;left:0;right:0;top:52px;bottom:0;--aui-cover-bottom:150px" id="stage">
      <MapView fill id="trip" markers={markers} routes={routes} controls={false} fit={fitPts} onPick={(id) => sel.set(id === "t2" ? "B" : sel.value)} name="trip-marker" />
      <div style="position:absolute;right:12px;bottom:162px;z-index:5">
        <ZoomButtons target="trip" fit="locate-fixed" />
      </div>
      <div class="bg-card" style="position:absolute;left:0;right:0;bottom:0;height:150px;z-index:5;border-radius:16px 16px 0 0;padding:12px 16px;box-shadow:0 -2px 12px rgba(0,0,0,.15)">
        <div class="text-body font-strong" id="tick">方案 {s} · tick {String(Math.round((tick.value || 0) / 2000) % 1000)}</div>
        <div class="mt-3 flex gap-2">
          {["A", "B", "C"].map((p) => (
            <Button tone={p === s ? "primary" : "secondary"} onPress={() => sel.set(p)} name={`plan-${p}`}>
              {p}
            </Button>
          ))}
          <Button onPress={() => fit.set(fit.value === "walk" ? "all" : "walk")} name="fit-toggle">
            {fit.value === "walk" ? "看全程" : "看步行段"}
          </Button>
        </div>
      </div>
    </div>
  );
}
