// aui browser module: map. Appended after client.js; uses window.__aui (see client.js).
// Pan & zoom for tile maps (MapView) and diagrams (PanZoom / Graph / Sequence). The camera is browser state:
// screen = (cam.x + cam.k · wx, cam.y + cam.k · wy) for world point (wx, wy). Server re-renders never move it; a
// changed fit / center / zoom / focus attribute flies it (600 ms).
//   map:  world = web-mercator px at zoom 0 (the world is 256 px), k = 2^zoom. Tiles of the matching level are fetched
//         from /_tiles (2x screens one level up); routes / markers / labels are redrawn in screen px every frame.
//   pz:   world = content px. Plain content is CSS-scaled; semantic content (svg[data-sem]) keeps text at its pixel
//         size: <g data-at> groups are counter-scaled, graph nodes grow slowly, edges are recomputed from the boxes.
(function () {
  "use strict";
  var TILE = 256, MAX_LAT = 85.05112878, PI = Math.PI;
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function lon2x(lon) {
    return ((lon + 180) / 360) * TILE;
  }
  function lat2y(lat) {
    var r = (clamp(lat, -MAX_LAT, MAX_LAT) * PI) / 180;
    return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / PI) / 2) * TILE;
  }
  function x2lon(x) {
    return (x / TILE) * 360 - 180;
  }
  function y2lat(y) {
    return (Math.atan(Math.sinh(PI * (1 - (2 * y) / TILE))) * 180) / PI;
  }
  function pad4(p, d) {
    if (p == null) return [d, d, d, d];
    if (typeof p === "number") return [p, p, p, p];
    return p;
  }
  /** Camera that fits world points [[lat, lon]…] into W×H minus pad [t, r, b, l]; zoom in [minZ, min(maxZ, 17)]. */
  function fitPoints(pts, W, H, pad, minZ, maxZ) {
    var p = pad4(pad, 40), x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      var x = lon2x(pts[i][1]), y = lat2y(pts[i][0]);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    var aw = Math.max(40, W - p[1] - p[3]), ah = Math.max(40, H - p[0] - p[2]);
    var z = x1 - x0 < 1e-9 && y1 - y0 < 1e-9 ? 15 : Math.log2(Math.min(aw / Math.max(1e-9, x1 - x0), ah / Math.max(1e-9, y1 - y0)));
    z = clamp(z, minZ == null ? 3 : minZ, Math.min(maxZ == null ? 18 : maxZ, 17));
    z = Math.floor(z * 100) / 100;
    var k = Math.pow(2, z);
    return { k: k, x: p[3] + aw / 2 - (k * (x0 + x1)) / 2, y: p[0] + ah / 2 - (k * (y0 + y1)) / 2 };
  }
  function centerCam(lat, lon, z, W, H) {
    var k = Math.pow(2, z);
    return { k: k, x: W / 2 - k * lon2x(lon), y: H / 2 - k * lat2y(lat) };
  }
  /** Camera that shows box [x, y, w, h] (world px) in W×H minus pad, zoom clamped to [kLo, kHi]. When the box does
   *  not fit even at kLo: `start` aligns its top-left corner, otherwise its centre. */
  function fitBox(b, W, H, pad, kLo, kHi, start) {
    var p = pad4(pad, 16);
    var aw = Math.max(40, W - p[1] - p[3]), ah = Math.max(40, H - p[0] - p[2]);
    var k = clamp(Math.min(aw / Math.max(1e-9, b[2]), ah / Math.max(1e-9, b[3])), kLo, kHi);
    var x = p[3] + aw / 2 - k * (b[0] + b[2] / 2), y = p[0] + ah / 2 - k * (b[1] + b[3] / 2);
    if (start && b[2] * k > aw) x = p[3] - k * b[0];
    if (start && b[3] * k > ah) y = p[0] - k * b[1];
    return { k: k, x: x, y: y };
  }
  /** Tile level for zoom z on a screen with this pixel ratio: 2x screens one level sharper. */
  function tileLevel(z, dpr) {
    return clamp(Math.floor(z + Math.min(1, Math.log2(Math.max(1, dpr || 1))) + 0.7), 0, 19);
  }
  function tileRange(cam, W, H, tz) {
    var n = Math.pow(2, tz), f = n / TILE;
    function c(v) {
      return clamp(Math.floor(v), 0, n - 1);
    }
    return { z: tz, x0: c((-cam.x / cam.k) * f), x1: c(((W - cam.x) / cam.k) * f), y0: c((-cam.y / cam.k) * f), y1: c(((H - cam.y) / cam.k) * f) };
  }
  var NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000];
  function scaleBar(lat, k, minPx) {
    var mpp = (40075016.686 * Math.cos((lat * PI) / 180)) / (TILE * k), m = NICE[NICE.length - 1];
    for (var i = 0; i < NICE.length; i++)
      if (NICE[i] / mpp >= (minPx || 56)) {
        m = NICE[i];
        break;
      }
    return { m: m, px: Math.round(m / mpp), label: m >= 1000 ? m / 1000 + " km" : m + " m" };
  }
  function project(cam, lat, lon) {
    return [cam.x + cam.k * lon2x(lon), cam.y + cam.k * lat2y(lat)];
  }
  /** Camera at t ∈ [0, 1] between c0 and c1: ease-in-out; the screen point both cameras agree on stays put (pure
   *  zooms are exact); `dip`: zoom out a little on the way (min(k0, k1) × 0.82 at the middle), so long moves show
   *  where you go. */
  function flyCam(c0, c1, t, W, H, dip) {
    var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    var sx = W / 2, sy = H / 2;
    if (Math.abs(c1.k - c0.k) > 1e-9) {
      var wx = (c0.x - c1.x) / (c1.k - c0.k), wy = (c0.y - c1.y) / (c1.k - c0.k);
      var px = c0.x + c0.k * wx, py = c0.y + c0.k * wy;
      if (px > -W && px < 2 * W && py > -H && py < 2 * H) (sx = px), (sy = py);
    }
    var w0x = (sx - c0.x) / c0.k, w0y = (sy - c0.y) / c0.k, w1x = (sx - c1.x) / c1.k, w1y = (sy - c1.y) / c1.k;
    var L0 = Math.log(c0.k), L1 = Math.log(c1.k), Lm = (L0 + L1) / 2, Lc = Lm;
    if (dip) {
      var Ld = Math.log(Math.min(c0.k, c1.k) * 0.82);
      if (Ld < Lm) Lc = 2 * Ld - Lm;
    }
    var k = Math.exp((1 - e) * (1 - e) * L0 + 2 * e * (1 - e) * Lc + e * e * L1);
    var gx = w0x + (w1x - w0x) * e, gy = w0y + (w1y - w0y) * e;
    return { k: k, x: sx - k * gx, y: sy - k * gy };
  }
  /** Graph edge between boxes {x, y, w, h} (same curve as diagram.tsx edgePath). */
  function edgePath(a, b, dir) {
    var x1, y1, x2, y2, c1x, c1y, c2x, c2y, fwd;
    if (dir === "LR") {
      fwd = b.x + b.w / 2 > a.x + a.w / 2;
      x1 = fwd ? a.x + a.w : a.x;
      y1 = a.y + a.h / 2;
      x2 = fwd ? b.x : b.x + b.w;
      y2 = b.y + b.h / 2;
      var dx = Math.max(30, Math.abs(x2 - x1) / 2) * (fwd ? 1 : -1);
      c1x = x1 + dx;
      c1y = y1;
      c2x = x2 - dx;
      c2y = y2;
    } else {
      fwd = b.y + b.h / 2 > a.y + a.h / 2;
      x1 = a.x + a.w / 2;
      y1 = fwd ? a.y + a.h : a.y;
      x2 = b.x + b.w / 2;
      y2 = fwd ? b.y : b.y + b.h;
      var dy = Math.max(26, Math.abs(y2 - y1) / 2) * (fwd ? 1 : -1);
      c1x = x1;
      c1y = y1 + dy;
      c2x = x2;
      c2y = y2 - dy;
    }
    function f(n) {
      return Math.round(n * 100) / 100;
    }
    return { d: "M" + f(x1) + "," + f(y1) + " C" + f(c1x) + "," + f(c1y) + " " + f(c2x) + "," + f(c2y) + " " + f(x2) + "," + f(y2), x2: x2, y2: y2, mx: (x1 + 3 * c1x + 3 * c2x + x2) / 8, my: (y1 + 3 * c1y + 3 * c2y + y2) / 8, angle: Math.atan2(y2 - c2y, x2 - c2x) };
  }
  /** Semantic zoom: pinned groups are scaled by p (world units) so they show at s = k·p on screen: 1 from kMin up,
   *  shrinking below it. Graph boxes grow by g ≥ 1 (slower than the spacing). */
  function pinScale(k, kMin) {
    return Math.min(1 / k, kMin ? 1 / kMin : Infinity);
  }
  function nodeGrow(k) {
    return [Math.max(1, 0.7 + 0.3 * k), Math.max(1, 0.85 + 0.15 * k)];
  }
  var M = { lon2x: lon2x, lat2y: lat2y, x2lon: x2lon, y2lat: y2lat, fitPoints: fitPoints, centerCam: centerCam, fitBox: fitBox, tileLevel: tileLevel, tileRange: tileRange, scaleBar: scaleBar, project: project, flyCam: flyCam, edgePath: edgePath, pinScale: pinScale, nodeGrow: nodeGrow };
  window.__auiMapMath = M; // tests load this file and check the math

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  function now() {
    return performance.now();
  }
  function px(n) {
    return Math.round(n * 10) / 10;
  }

  // ---------------------------------------------------------------- views (one per .aui-map / .aui-pz element)
  var views = [], saved = {};
  var ro = window.ResizeObserver
    ? new ResizeObserver(function (es) {
        for (var i = 0; i < es.length; i++) if (es[i].target.__auiView) resized(es[i].target.__auiView);
      })
    : null;

  function scan() {
    var els = A.root.querySelectorAll(".aui-map, .aui-pz"), n = { map: 0, pz: 0 }, live = [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i], kind = el.classList.contains("aui-map") ? "map" : "pz";
      var key = el.id || kind + "#" + n[kind]++;
      var v = el.__auiView;
      if (!v) {
        v = el.__auiView = { el: el, kind: kind, key: key, cam: null, user: false, W: 0, H: 0 };
        var s = saved[key];
        if (s) (v.cam = s.cam), (v.user = s.user), (v.viewKey = s.viewKey), (v.focusKey = s.focusKey);
        if (ro) ro.observe(el);
      }
      v.key = key;
      saved[key] = v;
      live.push(v);
      refresh(v);
    }
    for (i = 0; i < views.length; i++) if (live.indexOf(views[i]) < 0 && ro) ro.unobserve(views[i].el);
    views = live;
  }
  A.after.push(scan);
  // a Stage's panel settled at another detent (client-layout.js dispatches "aui:cover"): views the user hasn't moved
  // re-fit into the area that is still visible, so the start / end of a route isn't left under the panel
  document.addEventListener("aui:cover", function (e) {
    for (var i = 0; i < views.length; i++) {
      var v = views[i];
      if (v.user || !v.cam || !(e.target && e.target.contains && e.target.contains(v.el))) continue;
      flyTo(v, initialCam(v), 400);
    }
  });

  function size(v) {
    v.W = v.el.clientWidth;
    v.H = v.el.clientHeight;
    return v.W > 0 && v.H > 0;
  }
  /** px of the view covered by other UI (a Stage's panel / bars): --aui-cover-top|right|bottom|left on an ancestor */
  function cover(v) {
    var cs = getComputedStyle(v.el);
    function g(n) {
      return parseFloat(cs.getPropertyValue("--aui-cover-" + n)) || 0;
    }
    return [g("top"), g("right"), g("bottom"), g("left")];
  }
  function addPad(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
  }

  function refresh(v) {
    if (v.kind === "map") mapRefresh(v);
    else pzRefresh(v);
  }
  function resized(v) {
    var W = v.W, H = v.H;
    if (!size(v)) return;
    if (!v.cam) return refresh(v);
    if (W === v.W && H === v.H) return;
    if (v.kind === "pz" && v.el.getAttribute("data-aui-pz") === "auto" && W === v.W) return; // our own height change
    if (!v.user) v.cam = initialCam(v);
    else {
      // keep the world point at the centre in the centre
      v.cam.x += (v.W - W) / 2;
      v.cam.y += (v.H - H) / 2;
    }
    if (v.kind === "pz" && v.el.getAttribute("data-aui-pz") === "auto" && W !== v.W) autoHeight(v);
    draw(v, true);
  }
  function initialCam(v) {
    return v.kind === "map" ? mapInitial(v) : pzInitial(v);
  }

  // ---------------------------------------------------------------- frame loop, animation, idle
  var rafId = 0;
  function schedule(v) {
    v.dirty = true;
    if (!rafId) rafId = requestAnimationFrame(frame);
  }
  function frame(t) {
    rafId = 0;
    var more = false;
    for (var i = 0; i < views.length; i++) {
      var v = views[i];
      if (v.anim) {
        var go = false;
        try {
          go = v.anim.step(t);
        } catch (e) {
          console.error("aui map anim", e);
        }
        v.dirty = true;
        if (!go) {
          var done = v.anim.done;
          v.anim = null;
          if (done) done();
          idleSoon(v, 0);
        } else more = true;
      }
      if (v.dirty) {
        v.dirty = false;
        draw(v, false);
      }
    }
    if (more) rafId = requestAnimationFrame(frame);
  }
  function idleSoon(v, ms) {
    clearTimeout(v.idleT);
    v.idleT = setTimeout(function () {
      if (!v.anim && !(gest && gest.v === v)) draw(v, true);
    }, ms == null ? 160 : ms);
  }
  function moved(v) {
    schedule(v);
    idleSoon(v);
  }
  function stopAnim(v) {
    v.anim = null;
  }
  function flyTo(v, cam, ms, dip, done) {
    if (!v.cam || !ms || (reduced && reduced.matches)) {
      v.cam = cam;
      schedule(v);
      idleSoon(v, 0);
      if (done) done();
      return;
    }
    var c0 = { k: v.cam.k, x: v.cam.x, y: v.cam.y }, t0 = null;
    v.anim = {
      step: function (t) {
        if (t0 == null) t0 = t;
        var p = Math.min(1, (t - t0) / ms);
        v.cam = flyCam(c0, cam, p, v.W, v.H, dip);
        return p < 1;
      },
      done: done,
    };
    schedule(v);
  }
  function limits(v) {
    if (v.kind === "map") return [Math.pow(2, v.data ? v.data.min : 3), Math.pow(2, v.data ? v.data.max : 18)];
    var f = v.fitK || 1;
    if (!v.sem && v.Wc && v.Hc && v.W && v.H) {
      var whole = Math.min(v.W / v.Wc, v.H / v.Hc);
      return [Math.min(whole, 1), 6];
    }
    return [Math.max(0.05, Math.min(f, v.k0 || f) * 0.5), v.sem ? 8 : 6];
  }
  function constrain(v) {
    var c = v.cam, W = v.W, H = v.H, lim = limits(v);
    if (c.k < lim[0] || c.k > lim[1]) {
      var nk = clamp(c.k, lim[0], lim[1]), f = nk / c.k;
      c.x = W / 2 - (W / 2 - c.x) * f;
      c.y = H / 2 - (H / 2 - c.y) * f;
      c.k = nk;
    }
    if (v.kind === "map") {
      // the centre stays on the world
      c.x = clamp(c.x, W / 2 - TILE * c.k, W / 2);
      c.y = clamp(c.y, H / 2 - TILE * c.k, H / 2);
    } else {
      if (!v.sem) {
        var cw = v.Wc * c.k, ch = v.Hc * c.k;
        c.x = cw <= W ? clamp(c.x, 0, W - cw) : clamp(c.x, W - cw, 0);
        c.y = ch <= H ? clamp(c.y, 0, H - ch) : clamp(c.y, H - ch, 0);
        return;
      }
      // keep at least 48 px of content on screen
      var m = 48;
      c.x = clamp(c.x, Math.min(m - v.Wc * c.k, W - m), Math.max(m - v.Wc * c.k, W - m));
      c.y = clamp(c.y, Math.min(m - v.Hc * c.k, H - m), Math.max(m - v.Hc * c.k, H - m));
    }
  }
  function zoomAt(v, f, sx, sy) {
    var c = v.cam, lim = limits(v);
    var nk = clamp(c.k * f, lim[0], lim[1]);
    f = nk / c.k;
    c.x = sx - (sx - c.x) * f;
    c.y = sy - (sy - c.y) * f;
    c.k = nk;
  }
  function draw(v, idle) {
    if (!v.cam || !v.W) return;
    constrain(v);
    if (v.kind === "map") mapDraw(v, idle);
    else pzDraw(v, idle);
  }

  // ---------------------------------------------------------------- gestures: drag (inertia), pinch, wheel, double-tap
  var gest = null, lastTap = null;
  function rel(v, x, y) {
    var r = v.el.getBoundingClientRect();
    return [x - r.left, y - r.top];
  }
  function base(g) {
    var ids = Object.keys(g.ptrs), v = g.v;
    g.cam = { k: v.cam.k, x: v.cam.x, y: v.cam.y };
    if (ids.length >= 2) {
      var a = g.ptrs[ids[0]], b = g.ptrs[ids[1]];
      g.mode = "pinch";
      g.d = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      g.m = rel(v, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (ids.length === 1) {
      var p = g.ptrs[ids[0]];
      g.mode = "drag";
      g.p = [p.x, p.y];
      g.hist = [];
    }
  }
  document.addEventListener("pointerdown", function (e) {
    var el = e.target.closest && e.target.closest(".aui-map, .aui-pz");
    if (!el || !el.__auiView || !el.__auiView.cam) return;
    if (e.target.closest(".aui-zoom, button, a, input, select, textarea, [data-aui-click]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    var v = el.__auiView;
    stopAnim(v);
    if (!gest || gest.v !== v) gest = { v: v, ptrs: {}, moved: false, t0: now(), path: e.composedPath ? e.composedPath() : [e.target], target: e.target };
    gest.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    base(gest);
    try {
      el.setPointerCapture(e.pointerId);
    } catch (_) {}
  });
  document.addEventListener("pointermove", function (e) {
    var g = gest;
    if (!g || !g.ptrs[e.pointerId]) return;
    g.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var v = g.v, c = v.cam;
    if (g.mode === "pinch") {
      var ids = Object.keys(g.ptrs), a = g.ptrs[ids[0]], b = g.ptrs[ids[1]];
      var m = rel(v, (a.x + b.x) / 2, (a.y + b.y) / 2), lim = limits(v);
      var k = clamp((g.cam.k * Math.hypot(a.x - b.x, a.y - b.y)) / g.d, lim[0], lim[1]);
      var wx = (g.m[0] - g.cam.x) / g.cam.k, wy = (g.m[1] - g.cam.y) / g.cam.k;
      c.k = k;
      c.x = m[0] - k * wx;
      c.y = m[1] - k * wy;
      g.moved = true;
    } else {
      var dx = e.clientX - g.p[0], dy = e.clientY - g.p[1];
      if (!g.moved && Math.hypot(dx, dy) < 5) return;
      g.moved = true;
      c.x = g.cam.x + dx;
      c.y = g.cam.y + dy;
      var t = now();
      g.hist.push([t, e.clientX, e.clientY]);
      while (g.hist.length > 2 && t - g.hist[0][0] > 100) g.hist.shift();
    }
    v.user = true;
    moved(v);
  });
  function pointerEnd(e) {
    var g = gest;
    if (!g || !g.ptrs[e.pointerId]) return;
    delete g.ptrs[e.pointerId];
    var v = g.v;
    if (Object.keys(g.ptrs).length) {
      base(g); // pinch → drag with the remaining finger
      g.hist = [];
      return;
    }
    gest = null;
    if (!g.moved && e.type === "pointerup" && now() - g.t0 < 500) return tap(v, e, g);
    if (g.mode === "drag" && g.hist && g.hist.length > 1) {
      var h0 = g.hist[0], h1 = g.hist[g.hist.length - 1], dt = h1[0] - h0[0];
      if (dt > 0 && now() - h1[0] < 60) {
        var vx = (h1[1] - h0[1]) / dt, vy = (h1[2] - h0[2]) / dt;
        if (Math.hypot(vx, vy) > 0.25 && !(reduced && reduced.matches)) return inertia(v, vx, vy);
      }
    }
    idleSoon(v);
  }
  document.addEventListener("pointerup", pointerEnd);
  document.addEventListener("pointercancel", pointerEnd);
  function inertia(v, vx, vy) {
    var last = null;
    v.anim = {
      step: function (t) {
        if (last == null) last = t - 16;
        var dt = Math.min(48, t - last), decay = Math.exp(-dt / 325);
        last = t;
        v.cam.x += vx * dt;
        v.cam.y += vy * dt;
        vx *= decay;
        vy *= decay;
        return Math.hypot(vx, vy) > 0.02;
      },
    };
    schedule(v);
  }
  function tap(v, e, g) {
    var p = rel(v, e.clientX, e.clientY);
    if (v.kind === "map") {
      for (var i = 0; i < g.path.length; i++) {
        var n = g.path[i];
        if (n && n.classList && n.classList.contains("mk")) return pickMarker(v, +n.getAttribute("data-i"));
      }
    } else {
      var node = g.target.closest && g.target.closest("[data-n]"), host = node && node.closest("[data-aui-change]");
      if (host) {
        var lb = node.querySelector(".aui-nl, .bd-t");
        A.send(host, host.getAttribute("data-aui-change"), { value: node.getAttribute("data-n"), valueLabel: lb ? lb.textContent : undefined });
        return;
      }
      // anything else marked data-tap (board boxes that drill / open a drawer): a tap event at the tap point
      var hit = g.target.closest && g.target.closest("[data-tap]");
      if (hit) {
        hit.dispatchEvent(new CustomEvent("aui:tap", { bubbles: true, detail: { x: e.clientX, y: e.clientY } }));
        return;
      }
    }
    var t = now();
    if (lastTap && lastTap.v === v && t - lastTap.t < 320 && Math.hypot(p[0] - lastTap.p[0], p[1] - lastTap.p[1]) < 30) {
      lastTap = null;
      var c = { k: v.cam.k, x: v.cam.x, y: v.cam.y }, save = v.cam;
      v.cam = c;
      zoomAt(v, 2, p[0], p[1]);
      v.cam = save;
      v.user = true;
      flyTo(v, c, 250, false);
    } else lastTap = { v: v, t: t, p: p };
  }
  document.addEventListener(
    "wheel",
    function (e) {
      var el = e.target.closest && e.target.closest(".aui-map, .aui-pz");
      if (!el || !el.__auiView || !el.__auiView.cam) return;
      var v = el.__auiView, fill = el.hasAttribute("data-fill") || el.getAttribute("data-aui-pz") === "fill";
      if (!(e.ctrlKey || e.metaKey || fill)) return; // plain wheel keeps scrolling the page
      e.preventDefault();
      var d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      var p = rel(v, e.clientX, e.clientY);
      stopAnim(v);
      zoomAt(v, clamp(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0025)), 0.5, 2), p[0], p[1]);
      v.user = true;
      moved(v);
    },
    { passive: false },
  );

  // ---------------------------------------------------------------- zoom buttons (+ / − / fit), inside or targeted
  function visible(el) {
    return !!(el && el.offsetParent !== null && el.clientWidth > 0 && el.__auiView);
  }
  function targetView(box) {
    var inside = box.closest(".aui-map, .aui-pz");
    if (inside) return inside.__auiView;
    var id = box.getAttribute("data-zoom-for");
    if (id) {
      var c = [document.getElementById(id), document.getElementById(id + "-wide")];
      for (var i = 0; i < c.length; i++) if (visible(c[i])) return c[i].__auiView;
      return null;
    }
    var scope = box.closest("[data-aui=stage]") || A.root, all = scope.querySelectorAll(".aui-map, .aui-pz");
    for (i = 0; i < all.length; i++) if (visible(all[i])) return all[i].__auiView;
    return null;
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-zoom]");
    if (!b) return;
    var box = b.closest(".aui-zoom"), v = box && targetView(box);
    if (!v || !v.cam) return;
    e.preventDefault();
    var k = b.getAttribute("data-zoom");
    if (k === "fit") {
      v.user = false;
      return flyTo(v, fitTarget(v), 450, true);
    }
    var cv = cover(v), c = { k: v.cam.k, x: v.cam.x, y: v.cam.y }, save = v.cam;
    v.cam = c;
    zoomAt(v, k === "in" ? 2 : 0.5, (cv[3] + v.W - cv[1]) / 2, (cv[0] + v.H - cv[2]) / 2);
    v.cam = save;
    v.user = true;
    flyTo(v, c, 250, false);
  });
  /** "fit" button: back to the focus box if there is one and we are not there; otherwise everything. */
  function fitTarget(v) {
    if (v.kind === "pz" && v.focus) {
      var f = pzFocusCam(v, v.focus);
      if (Math.abs(Math.log(f.k / v.cam.k)) > 0.05 || Math.abs(f.x - v.cam.x) > 8 || Math.abs(f.y - v.cam.y) > 8) return f;
      return pzFit(v);
    }
    return v.kind === "map" ? mapFit(v) : pzFit(v);
  }

  // ---------------------------------------------------------------- map
  var MAP_CSS =
    ":host{position:absolute;inset:0;overflow:hidden;display:block}" +
    ".tiles{position:absolute;inset:0;background-color:var(--aui-fill);background-image:linear-gradient(color-mix(in oklab,var(--aui-fg) 6%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in oklab,var(--aui-fg) 6%,transparent) 1px,transparent 1px);background-size:64px 64px}" +
    ".lv{position:absolute;left:0;top:0;transform-origin:0 0}" +
    ".t{position:absolute;width:256px;height:256px;max-width:none;opacity:0;transition:opacity .15s ease-out;pointer-events:none;user-select:none;-webkit-user-drag:none}" +
    ".t.on{opacity:1}" +
    "@media (prefers-color-scheme:dark){.tiles{filter:brightness(.62) contrast(1.1) saturate(.7)}}" +
    "svg.rt{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}" +
    "svg.rt g{transition:opacity .2s ease-out}svg.rt path{transition:stroke-width .2s ease-out}" +
    ".mks{position:absolute;inset:0;pointer-events:none}" +
    ".mk{position:absolute;left:0;top:0;will-change:transform}.mk.dim{opacity:.45}" +
    ".dot{position:absolute;left:-14px;top:-14px;width:28px;height:28px;box-sizing:border-box;border-radius:50%;border:2px solid #fff;display:grid;place-items:center;color:#fff;font-size:14px;line-height:1;font-weight:var(--aui-w-strong,700);box-shadow:0 1px 3px rgba(0,0,0,.35);pointer-events:auto;cursor:pointer}" +
    ".dot.sm{left:-8px;top:-8px;width:16px;height:16px}" +
    ".lb{position:absolute;white-space:nowrap;padding:2px 7px;border-radius:8px;background:color-mix(in oklab,var(--aui-card) 94%,transparent);color:var(--aui-fg);font-size:14px;line-height:20px;font-weight:var(--aui-w-med,500);box-shadow:0 1px 3px rgba(0,0,0,.2);pointer-events:auto;cursor:pointer}" +
    ".lb.up{left:0;bottom:19px;transform:translateX(-50%)}.lb.rt{left:19px;top:-12px}.lb.lf{right:19px;top:-12px}.lb.off{visibility:hidden}" +
    ".sm+.lb.up{bottom:12px}.sm+.lb.rt{left:12px}.sm+.lb.lf{right:12px}" +
    ".sc{position:absolute;left:12px;bottom:calc(var(--aui-cover-bottom,0px) + 30px);display:flex;flex-direction:column;align-items:flex-start;gap:2px;pointer-events:none}" +
    ".sc b{font-weight:var(--aui-w-med,500);font-size:14px;line-height:20px;padding:0 5px;border-radius:5px;background:color-mix(in oklab,var(--aui-card) 85%,transparent);color:var(--aui-fg)}" +
    ".sc i{display:block;height:6px;border:2px solid var(--aui-fg);border-top:0;box-sizing:border-box;transition:width .15s}" +
    ".cr{position:absolute;left:8px;bottom:calc(var(--aui-cover-bottom,0px) + 6px);font-size:12px;line-height:16px;padding:0 4px;border-radius:4px;background:color-mix(in oklab,var(--aui-card) 80%,transparent);color:var(--aui-fg2);pointer-events:none}" +
    "@media (prefers-reduced-motion:reduce){.t,svg.rt g,svg.rt path,.sc i{transition:none}}";
  var SVGNS = "http://www.w3.org/2000/svg";

  function mapRefresh(v) {
    if (!v.sr) {
      var host = v.el.querySelector(".aui-map-canvas");
      if (!host) return;
      var sr = host.shadowRoot || host.attachShadow({ mode: "open" });
      sr.innerHTML = '<style>' + MAP_CSS + '</style><div class="tiles"></div><svg class="rt" xmlns="' + SVGNS + '"></svg><div class="mks"></div><div class="sc"><b></b><i></i></div><span class="cr">© OpenStreetMap</span>';
      v.sr = sr;
      v.tilesEl = sr.querySelector(".tiles");
      v.rtEl = sr.querySelector(".rt");
      v.mkEl = sr.querySelector(".mks");
      v.scEl = sr.querySelector(".sc");
      v.levels = {};
      v.tz = null;
      v.routes = [];
      v.marks = [];
    }
    var s = v.el.getAttribute("data-map");
    if (s !== v.dataStr) {
      try {
        v.data = JSON.parse(s || "{}");
      } catch (_) {
        return;
      }
      v.dataStr = s;
      mapBuild(v);
    }
    if (!size(v)) return;
    if (!v.cam) {
      v.cam = mapInitial(v);
      v.viewKey = v.data.view;
    } else if (v.data.view !== v.viewKey) {
      v.viewKey = v.data.view;
      v.user = false;
      flyTo(v, mapInitial(v), 600, true);
    }
    v.labelsDirty = true;
    draw(v, !v.anim);
  }
  function mapPad(v) {
    return addPad(pad4(v.data.pad, 40), cover(v));
  }
  function mapFit(v) {
    var d = v.data;
    return fitPoints(d.fit && d.fit.length ? d.fit : [d.c || [0, 0]], v.W, v.H, mapPad(v), d.min, d.max);
  }
  function mapInitial(v) {
    var d = v.data;
    if (d.c && d.z != null) {
      var cv = cover(v), c = centerCam(d.c[0], d.c[1], d.z, v.W - cv[1] - cv[3], v.H - cv[0] - cv[2]);
      c.x += cv[3];
      c.y += cv[0];
      return c;
    }
    var f = mapFit(v);
    if (d.z != null) {
      var cx = (v.W / 2 - f.x) / f.k, cy = (v.H / 2 - f.y) / f.k, k = Math.pow(2, d.z);
      return { k: k, x: v.W / 2 - k * cx, y: v.H / 2 - k * cy };
    }
    return f;
  }
  function svgEl(tag, parent) {
    var e = document.createElementNS(SVGNS, tag);
    if (parent) parent.appendChild(e);
    return e;
  }
  function mapBuild(v) {
    var d = v.data, i, rs = d.r || [], ms = d.m || [];
    // routes: dimmed ones first (under), lit ones on top; elements reused so width / opacity changes animate
    var order = [];
    for (i = 0; i < rs.length; i++) if (rs[i].dim) order.push(i);
    for (i = 0; i < rs.length; i++) if (!rs[i].dim) order.push(i);
    while (v.routes.length > rs.length) v.routes.pop().g.remove();
    for (var o = 0; o < order.length; o++) {
      i = order[o];
      var r = rs[i], R = v.routes[i];
      if (!R) {
        R = v.routes[i] = { g: svgEl("g") };
        R.cs = svgEl("path", R.g);
        R.ln = svgEl("path", R.g);
        R.cs.setAttribute("fill", "none");
        R.ln.setAttribute("fill", "none");
        R.cs.setAttribute("stroke", "#fff");
        R.cs.setAttribute("stroke-opacity", "0.9");
        for (var e = 0, ps = [R.cs, R.ln]; e < 2; e++) (ps[e].setAttribute("stroke-linecap", "round"), ps[e].setAttribute("stroke-linejoin", "round"));
      }
      var w = r.width || (r.dim ? 3 : 4);
      R.g.setAttribute("opacity", r.dim ? "0.35" : "1");
      R.cs.setAttribute("stroke-width", String(w + 3));
      R.ln.setAttribute("stroke-width", String(w));
      R.ln.setAttribute("stroke", r.color || "var(--aui-accent)");
      if (r.dashed) R.ln.setAttribute("stroke-dasharray", "2 " + Math.max(6, w * 2));
      else R.ln.removeAttribute("stroke-dasharray");
      R.w = [];
      for (var j = 0; j < r.p.length; j++) R.w.push([lon2x(r.p[j][1]), lat2y(r.p[j][0])]);
      v.rtEl.appendChild(R.g);
    }
    // markers: same idea; dimmed first
    while (v.marks.length > ms.length) v.marks.pop().el.remove();
    order = [];
    for (i = 0; i < ms.length; i++) if (ms[i].dim) order.push(i);
    for (i = 0; i < ms.length; i++) if (!ms[i].dim) order.push(i);
    for (o = 0; o < order.length; o++) {
      i = order[o];
      var m = ms[i], K = v.marks[i];
      if (!K) {
        K = v.marks[i] = { el: document.createElement("div") };
        K.dot = document.createElement("span");
        K.lb = document.createElement("span");
        K.el.appendChild(K.dot);
        K.el.appendChild(K.lb);
      }
      K.el.className = "mk" + (m.dim ? " dim" : "");
      K.el.setAttribute("data-i", String(i));
      K.dot.className = "dot" + (m.n == null ? " sm" : "");
      K.dot.style.background = m.color || "var(--aui-accent)";
      K.dot.textContent = m.n || "";
      K.lb.textContent = m.label || "";
      K.lb.className = "lb up";
      K.lb.style.display = m.label ? "" : "none";
      K.w = [lon2x(m.at[1]), lat2y(m.at[0])];
      K.size = null;
      K.dim = !!m.dim;
      v.mkEl.appendChild(K.el);
    }
    v.scEl.style.display = d.sb === 0 ? "none" : "";
    v.labelsDirty = true;
  }
  function pickMarker(v, i) {
    var m = v.data.m && v.data.m[i], h = v.el.getAttribute("data-aui-change");
    if (!m || !h) return;
    A.send(v.el, h, { value: m.id, valueLabel: m.label || undefined });
  }
  function mapDraw(v, idle) {
    var c = v.cam, W = v.W, H = v.H, i, j;
    drawTiles(v, idle);
    v.rtEl.setAttribute("width", W);
    v.rtEl.setAttribute("height", H);
    for (i = 0; i < v.routes.length; i++) {
      var R = v.routes[i], d = "", lx = 1e9, ly = 1e9;
      if (!R) continue;
      for (j = 0; j < R.w.length; j++) {
        var x = c.x + c.k * R.w[j][0], y = c.y + c.k * R.w[j][1];
        if (j && j < R.w.length - 1 && Math.abs(x - lx) + Math.abs(y - ly) < 1.5) continue; // sub-pixel steps
        d += (d ? "L" : "M") + px(x) + "," + px(y);
        lx = x;
        ly = y;
      }
      R.cs.setAttribute("d", d);
      R.ln.setAttribute("d", d);
    }
    for (i = 0; i < v.marks.length; i++) {
      var K = v.marks[i];
      if (!K) continue;
      K.x = c.x + c.k * K.w[0];
      K.y = c.y + c.k * K.w[1];
      var out = K.x < -300 || K.y < -300 || K.x > W + 300 || K.y > H + 300;
      K.el.style.display = out ? "none" : "";
      if (!out) K.el.style.transform = "translate(" + px(K.x) + "px," + px(K.y) + "px)";
    }
    if (idle || v.labelsDirty) placeLabels(v);
    if (v.data.sb !== 0) {
      var sb = scaleBar(y2lat((H / 2 - c.y) / c.k), c.k, 56);
      v.scEl.firstChild.textContent = sb.label;
      v.scEl.lastChild.style.width = sb.px + "px";
    }
  }
  /** Labels go above the marker, else right, else left; hidden when they would cover another label or marker. */
  function placeLabels(v) {
    v.labelsDirty = false;
    var boxes = [], i, K, order = [];
    for (i = 0; i < v.marks.length; i++) {
      K = v.marks[i];
      if (!K || K.el.style.display === "none") continue;
      var rr = K.dot.classList.contains("sm") ? 8 : 14;
      boxes.push([K.x - rr, K.y - rr, K.x + rr, K.y + rr, i]);
      if (K.lb.style.display !== "none") order.push(i);
    }
    order.sort(function (a, b) {
      return (v.marks[a].dim ? 1 : 0) - (v.marks[b].dim ? 1 : 0) || a - b;
    });
    var W = v.W, H = v.H;
    function free(b, self) {
      if (b[0] < 2 || b[1] < 2 || b[2] > W - 2 || b[3] > H - 2) return false;
      for (var j = 0; j < boxes.length; j++) {
        var o = boxes[j];
        if (o[4] === self) continue;
        if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) return false;
      }
      return true;
    }
    for (var n = 0; n < order.length; n++) {
      i = order[n];
      K = v.marks[i];
      if (!K.size) {
        K.lb.className = "lb up";
        K.size = [K.lb.offsetWidth || 40, K.lb.offsetHeight || 24];
      }
      var w = K.size[0], h = K.size[1], g = K.dot.classList.contains("sm") ? 12 : 19;
      var cand = [["up", [K.x - w / 2, K.y - g - h, K.x + w / 2, K.y - g]], ["rt", [K.x + g, K.y - h / 2, K.x + g + w, K.y + h / 2]], ["lf", [K.x - g - w, K.y - h / 2, K.x - g, K.y + h / 2]]];
      var put = "off";
      for (var c = 0; c < cand.length; c++)
        if (free(cand[c][1], i)) {
          put = cand[c][0];
          boxes.push(cand[c][1].concat([i]));
          break;
        }
      K.lb.className = "lb " + put;
    }
  }
  function levelOf(v, tz) {
    var L = v.levels[tz];
    if (!L) {
      L = v.levels[tz] = { z: tz, el: document.createElement("div"), imgs: {}, ox: null, oy: null };
      L.el.className = "lv";
      v.tilesEl.appendChild(L.el);
    }
    return L;
  }
  function drawTiles(v, idle) {
    var c = v.cam, W = v.W, H = v.H, dpr = window.devicePixelRatio || 1;
    var ideal = tileLevel(Math.log2(c.k), dpr), tz = v.tz;
    if (tz == null || idle) tz = ideal;
    else if (ideal !== tz) {
      // while moving keep the current level (CSS-scaled) unless it would need too many tiles
      var rr = tileRange(c, W, H, tz);
      if ((rr.x1 - rr.x0 + 1) * (rr.y1 - rr.y0 + 1) > 48) tz = ideal;
    }
    if (tz !== v.tz) {
      // keep the previous level underneath until the new one has loaded
      var prev = v.tz;
      for (var z in v.levels) if (+z !== tz && +z !== prev) dropLevel(v, +z);
      v.tz = tz;
      v.tilesEl.appendChild(levelOf(v, tz).el);
    }
    var L = levelOf(v, tz), r = tileRange(c, W, H, tz), n = 0, ok = 0;
    if (L.ox == null) (L.ox = r.x0), (L.oy = r.y0);
    // request from the centre outwards (the server fetches upstream a few at a time): the middle of the view fills first
    var cells = [], mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2;
    for (var x = r.x0; x <= r.x1; x++) for (var y = r.y0; y <= r.y1; y++) cells.push([x, y, (x - mx) * (x - mx) + (y - my) * (y - my)]);
    cells.sort(function (p, q) {
      return p[2] - q[2];
    });
    for (var ci = 0; ci < cells.length; ci++) {
      var key = cells[ci][0] + "/" + cells[ci][1], img = L.imgs[key];
      n++;
      if (!img) img = L.imgs[key] = tileImg(v, L, cells[ci][0], cells[ci][1]);
      if (img.__done) ok++;
    }
    L.complete = ok === n;
    if (idle) {
      // forget tiles far outside the view
      for (key in L.imgs) {
        var p = key.split("/");
        if (+p[0] < r.x0 - 2 || +p[0] > r.x1 + 2 || +p[1] < r.y0 - 2 || +p[1] > r.y1 + 2) (L.imgs[key].remove(), delete L.imgs[key]);
      }
    }
    if (L.complete) for (z in v.levels) if (+z !== tz) dropLevel(v, +z, 200);
    for (z in v.levels) {
      var Q = v.levels[z], s = c.k / Math.pow(2, Q.z);
      Q.el.style.transform = "translate(" + (c.x + Q.ox * TILE * s) + "px," + (c.y + Q.oy * TILE * s) + "px) scale(" + s + ")";
    }
  }
  function dropLevel(v, z, ms) {
    var L = v.levels[z];
    if (!L) return;
    delete v.levels[z];
    if (ms) setTimeout(function () {
      L.el.remove();
    }, ms);
    else L.el.remove();
  }
  function tileImg(v, L, x, y) {
    var img = document.createElement("img");
    img.className = "t";
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.style.left = (x - L.ox) * TILE + "px";
    img.style.top = (y - L.oy) * TILE + "px";
    img.onload = img.onerror = function (e) {
      if (e.type === "error" && (img.__tries = (img.__tries || 0) + 1) <= 2) {
        setTimeout(function () {
          if (img.isConnected) img.src = "/_tiles/" + L.z + "/" + x + "/" + y + ".png?r=" + img.__tries;
        }, img.__tries === 1 ? 1000 : 4000);
        return;
      }
      img.__done = true;
      if (e.type === "load") img.classList.add("on");
      if (v.levels[L.z] === L && v.tz === L.z) idleSoon(v, 30); // re-check completeness, drop the old level
    };
    img.src = "/_tiles/" + L.z + "/" + x + "/" + y + ".png";
    L.el.appendChild(img);
    return img;
  }

  // ---------------------------------------------------------------- pan & zoom surfaces (diagrams)
  function pzCollect(v) {
    var el = v.el, i;
    v.inner = el.querySelector(".aui-pz-in");
    v.sem = el.hasAttribute("data-sem");
    v.svg = v.sem && v.inner ? v.inner.querySelector("svg[data-sem]") : null;
    v.camG = v.svg && v.svg.querySelector("[data-cam]");
    if (!v.camG) v.sem = false;
    v.Wc = +el.getAttribute("data-w") || (v.inner && v.inner.scrollWidth) || 1;
    v.Hc = +el.getAttribute("data-h") || (v.inner && v.inner.scrollHeight) || 1;
    v.k0 = +el.getAttribute("data-kmin") || (v.sem ? 0 : 0.62);
    v.dir = (v.svg && v.svg.getAttribute("data-dir")) || "LR";
    v.pins = [];
    v.nodes = {};
    v.edges = [];
    v.last = {};
    if (v.sem) {
      var ats = v.svg.querySelectorAll("[data-at]");
      for (i = 0; i < ats.length; i++) {
        var a = ats[i];
        if (a.parentNode.closest && a.parentNode.closest("[data-edge]")) continue; // edge heads / labels: placed with their edge
        var xy = a.getAttribute("data-at").split(" "), pin = { el: a, x: +xy[0], y: +xy[1], rot: a.getAttribute("data-rot") || "", stick: a.hasAttribute("data-stick") };
        if (pin.stick) pin.hh = (a.getBBox ? a.getBBox().height : 30) / 2;
        var id = a.getAttribute("data-n");
        if (id != null) {
          var wh = (a.getAttribute("data-wh") || "96 40").split(" ");
          pin.node = { id: id, w: +wh[0], h: +wh[1], h0: +a.getAttribute("data-h0") || +wh[1], zk: +a.getAttribute("data-zk") || 0, grow: a.hasAttribute("data-grow"), nb: a.querySelector(".aui-nb"), na: a.querySelector(".aui-na"), nc: a.querySelector(".aui-nc"), ys: [] };
          var ts = a.querySelectorAll("[data-y0]");
          for (var t = 0; t < ts.length; t++) pin.node.ys.push([ts[t], ts[t].getAttribute("y"), ts[t].getAttribute("data-y0")]);
          v.nodes[id] = pin;
        }
        v.pins.push(pin);
      }
      var es = v.svg.querySelectorAll("[data-edge]");
      for (i = 0; i < es.length; i++) {
        var ab = es[i].getAttribute("data-edge").split(" ");
        v.edges.push({ a: ab[0], b: ab[1], path: es[i].querySelector("path"), hd: es[i].querySelector(".aui-eh"), hdRot: 0, lb: es[i].querySelector(".aui-elb") || v.svg.querySelector('.aui-elb[data-elb="' + ab[0] + " " + ab[1] + '"]') });
      }
    }
    v.zooms = [];
    var zs = el.querySelectorAll("[data-zoom-min]");
    // a re-render may have reset their style: forget what we last set
    for (i = 0; i < zs.length; i++) (zs[i].__shown = undefined), v.zooms.push([zs[i], +zs[i].getAttribute("data-zoom-min") || 0]);
  }
  function pzPad(v) {
    return addPad(pad4(v.sem ? 12 : 16, 16), cover(v));
  }
  function pzFit(v) {
    var p = pzPad(v), aw = Math.max(40, v.W - p[1] - p[3]);
    if (!v.sem) {
      // plain content: never start below a readable 0.62 (top-left part, drag for the rest)
      var s = Math.min(aw / v.Wc, (v.H - p[0] - p[2]) / v.Hc, 1.25);
      if (v.W >= 900) {
        v.fitK = s;
        return { k: s, x: (v.W - v.Wc * s) / 2, y: Math.max(p[0], (v.H - v.Hc * s) / 2) };
      }
      if (s < v.k0) return { k: v.k0, x: 8, y: 8 };
    }
    var c = fitBox([0, 0, v.Wc, v.Hc], v.W, v.H, p, v.k0 || 0.05, 1.25, true);
    // data-top (PanZoom `top`): on phones a fitted picture starts under the top edge, the free space goes below it
    if (v.el.hasAttribute("data-top") && v.W < 1024) c.y = Math.min(c.y, p[0]);
    v.fitK = c.k;
    return c;
  }
  function pzFocusCam(v, b) {
    return fitBox(b, v.W, v.H, addPad([24, 24, 24, 24], cover(v)), v.k0 || 0.3, 2.2, false);
  }
  function pzInitial(v) {
    var f = pzFit(v);
    return v.focus ? pzFocusCam(v, v.focus) : f;
  }
  function autoHeight(v) {
    var max = +v.el.getAttribute("data-max") || v.H, pad = v.sem ? 12 : 16;
    var k = Math.min((v.W - pad * 2) / v.Wc, 1.25);
    if (v.sem) k = Math.max(k, v.k0);
    else if (k < v.k0) k = max / v.Hc; // unreadable at full width: take the max height
    var h = clamp(Math.ceil(v.Hc * k) + pad * 2, 160, max);
    if (Math.abs(h - v.H) > 1) {
      v.el.style.height = h + "px";
      v.H = h;
    }
  }
  function stepOf(v) {
    var seg = v.el.getAttribute("data-step-seg"), raw = v.el.getAttribute("data-steps");
    if (!seg || !raw) return null;
    if (v.stepsRaw !== raw) (v.stepsRaw = raw), (v.steps = JSON.parse(raw));
    var cur = A.layout && A.layout.segValue ? A.layout.segValue(seg) : null;
    if (cur == null || !/^\d+$/.test(String(cur))) return { f: null, h: [] }; // e.g. "home": whole graph, nothing highlighted
    return v.steps[Math.min(v.steps.length - 1, +cur)] || null;
  }
  /** cross-fade the highlight to this step's nodes (CSS transition on opacity) */
  function applyStepHl(v, st) {
    var svg = v.svg || v.el.querySelector("svg");
    if (!svg) return;
    var on = {}, any = st.h && st.h.length;
    for (var i = 0; any && i < st.h.length; i++) on[st.h[i]] = 1;
    svg.querySelectorAll("g.aui-n[data-n]").forEach(function (n) {
      var lit = !any || on[n.getAttribute("data-n")];
      n.setAttribute("opacity", lit ? "1" : "0.2");
      var b = n.querySelector(".aui-nb");
      if (b) b.setAttribute("stroke", any && lit ? "var(--aui-accent)" : "color-mix(in oklab, var(--aui-fg) 10%, transparent)"), b.setAttribute("stroke-width", any && lit ? "2" : "1");
    });
    svg.querySelectorAll("g.aui-e[data-edge], g.aui-elb[data-elb]").forEach(function (e) {
      var ab = (e.getAttribute("data-edge") || e.getAttribute("data-elb")).split(" ");
      e.setAttribute("opacity", !any || (on[ab[0]] && on[ab[1]]) ? "1" : "0.08");
    });
  }
  document.addEventListener("aui:seg", function (e) {
    for (var i = 0; i < views.length; i++) {
      var v = views[i];
      if (v.kind !== "pz" || v.el.getAttribute("data-step-seg") !== e.detail.name) continue;
      var st = stepOf(v);
      if (!st) continue;
      applyStepHl(v, st);
      var fs = st.f ? st.f.join(",") : "";
      v.focus = st.f;
      if (fs !== v.focusKey) {
        v.focusKey = fs;
        v.user = false;
        flyTo(v, st.f ? pzFocusCam(v, st.f) : pzFit(v), 600, true);
      }
    }
  });
  function pzRefresh(v) {
    var gkey = null, prevShots = v.shots;
    pzCollect(v);
    if (v.svg) gkey = v.svg.getAttribute("data-gkey");
    if (!size(v)) return;
    if (v.el.getAttribute("data-aui-pz") === "auto") autoHeight(v);
    var fs = v.el.getAttribute("data-focus") || "";
    // browser-side steps (Graph `steps` + `stepSeg`): the current step's box wins over the server focus
    var stp = stepOf(v);
    if (stp) fs = stp.f ? stp.f.join(",") : "";
    v.focus = fs ? fs.split(",").map(Number) : null;
    if (stp) applyStepHl(v, stp);
    v.fitK = pzFit(v).k;
    if (!v.cam) {
      v.cam = pzInitial(v);
      v.focusKey = fs;
      v.gkey = gkey;
      return draw(v, true);
    }
    var enter = v.svg && v.svg.getAttribute("data-enter"), leave = v.svg && v.svg.getAttribute("data-leave");
    if (gkey !== v.gkey && v.gkey != null && gkey != null && (enter || leave)) {
      v.gkey = gkey;
      v.focusKey = fs;
      v.user = false;
      return zoomThrough(v, enter, leave, prevShots);
    }
    v.gkey = gkey;
    if (fs !== v.focusKey) {
      v.focusKey = fs;
      if (v.focus) {
        v.user = false;
        flyTo(v, pzFocusCam(v, v.focus), 600, true);
      }
    }
    draw(v, true);
  }
  /** Entering a node (the new graph is its inside) or leaving one: the camera zooms through that node's box. */
  function zoomThrough(v, enter, leave, shots) {
    var target = pzInitial(v), start, from, to;
    if (enter && shots && shots[enter]) {
      from = shots[enter];
      var k = Math.min(from[2] / v.Wc, from[3] / v.Hc);
      start = { k: k, x: from[0] + (from[2] - v.Wc * k) / 2, y: from[1] + (from[3] - v.Hc * k) / 2 };
      to = [0, 0, v.W, v.H];
    } else if (leave && v.nodes[leave]) {
      var n = v.nodes[leave], s = Math.min(v.W / n.node.w, v.H / n.node.h);
      start = { k: s, x: v.W / 2 - s * n.x, y: v.H / 2 - s * n.y };
      from = [0, 0, v.W, v.H];
      to = [target.x + target.k * n.x - (n.node.w / 2) * Math.min(1, target.k / (v.k0 || target.k)), target.y + target.k * n.y - (n.node.h / 2) * Math.min(1, target.k / (v.k0 || target.k)), n.node.w * Math.min(1, target.k / (v.k0 || target.k)), n.node.h * Math.min(1, target.k / (v.k0 || target.k))];
    }
    if (!start || (reduced && reduced.matches)) {
      v.cam = target;
      return draw(v, true);
    }
    v.cam = start;
    var ghost = document.createElement("div");
    ghost.className = "aui-pz-ghost";
    function place(b) {
      ghost.style.left = b[0] + "px";
      ghost.style.top = b[1] + "px";
      ghost.style.width = b[2] + "px";
      ghost.style.height = b[3] + "px";
    }
    place(from);
    v.el.appendChild(ghost);
    v.svg.style.opacity = "0";
    draw(v, false);
    requestAnimationFrame(function () {
      v.svg.style.transition = "opacity .7s ease-in-out";
      v.svg.style.opacity = "";
      place(to);
      ghost.style.opacity = "0";
      flyTo(v, target, 700, false, function () {
        ghost.remove();
        v.svg.style.transition = "";
      });
    });
  }
  function pzDraw(v) {
    var c = v.cam, i;
    v.el.style.setProperty("--k", String(Math.round(c.k * 1000) / 1000));
    for (i = 0; i < v.zooms.length; i++) {
      var show = c.k >= v.zooms[i][1] - 1e-6;
      if (v.zooms[i][0].__shown !== show) (v.zooms[i][0].style.display = show ? "" : "none"), (v.zooms[i][0].__shown = show);
    }
    if (!v.sem) {
      if (v.inner) v.inner.style.transform = "translate(" + px(c.x) + "px," + px(c.y) + "px) scale(" + c.k + ")";
      return;
    }
    v.camG.setAttribute("transform", "translate(" + px(c.x) + "," + px(c.y) + ") scale(" + c.k + ")");
    var p = pinScale(c.k, v.k0), s = c.k * p, gr = nodeGrow(c.k), shots = {};
    for (i = 0; i < v.pins.length; i++) {
      var pin = v.pins[i], x = pin.x, y = pin.y, n = pin.node;
      if (pin.stick) y = Math.max(y, (6 + pin.hh * s - c.y) / c.k); // lane headers stay in view
      if (n) {
        var detail = !n.zk || c.k >= n.zk - 1e-6;
        var gw = n.grow ? gr[0] : 1, gh = n.grow ? gr[1] : 1, W = n.w * gw, H = (detail ? n.h : n.h0) * gh;
        if (n.nb) {
          n.nb.setAttribute("x", px(-W / 2));
          n.nb.setAttribute("y", px(-H / 2));
          n.nb.setAttribute("width", px(W));
          n.nb.setAttribute("height", px(H));
        }
        if (n.na) {
          n.na.setAttribute("x", px(-W / 2));
          n.na.setAttribute("y", px(-H / 2 + 8));
          n.na.setAttribute("height", px(Math.min(24, H - 16)));
        }
        if (n.nc) n.nc.setAttribute("transform", "translate(" + px(W / 2) + "," + px(-H / 2) + ")");
        if (n.zk) for (var t = 0; t < n.ys.length; t++) n.ys[t][0].setAttribute("y", detail ? n.ys[t][1] : n.ys[t][2]);
        n.box = { x: x - (W / 2) * p, y: y - (H / 2) * p, w: W * p, h: H * p };
        shots[n.id] = [c.x + c.k * n.box.x, c.y + c.k * n.box.y, n.box.w * c.k, n.box.h * c.k];
      }
      pin.el.setAttribute("transform", "translate(" + px(x) + "," + px(y) + ") scale(" + p + ")" + (pin.rot ? " rotate(" + pin.rot + ")" : ""));
    }
    v.shots = shots;
    for (i = 0; i < v.edges.length; i++) {
      var e = v.edges[i], a = v.nodes[e.a], b = v.nodes[e.b];
      if (!a || !b || !a.node.box || !b.node.box) continue;
      var ep = edgePath(a.node.box, b.node.box, v.dir);
      if (e.path) e.path.setAttribute("d", ep.d);
      if (e.hd) e.hd.setAttribute("transform", "translate(" + px(ep.x2) + "," + px(ep.y2) + ") scale(" + p + ") rotate(" + Math.round((ep.angle * 1800) / PI) / 10 + ")");
      if (e.lb) e.lb.setAttribute("transform", "translate(" + px(ep.mx) + "," + px(ep.my) + ") scale(" + p + ")");
    }
    // dot grid gets sparser as you zoom in (the text does not get bigger, so this shows the zoom)
    var g = 24 * c.k;
    while (g < 12) g *= 2;
    v.el.style.backgroundSize = px(g) + "px " + px(g) + "px";
    v.el.style.backgroundPosition = px(c.x % g) + "px " + px(c.y % g) + "px";
  }
})();
