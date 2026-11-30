// aui browser module: charts. Appended after client.js; uses window.__aui (see client.js).
// - Tips: any element with data-tip="first line\nmore lines" shows a floating bubble. Phones / pens: tap to show,
//   tap it again or anywhere else to hide. Mouse: hover. The tapped mark gets .aui-tip-on and its chart
//   ([data-aui-chart]) .aui-tipping, so CSS fades the other marks.
// - Tweens: SVG paths marked data-tw morph their numbers from the old to the new `d` (400 ms) after a re-render;
//   numbers marked data-tw-num count to the new value (600 ms, gauges). CSS transitions do the rest.
(function () {
  var A = window.__aui;
  if (!A) return;
  var reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var box = null, cur = null, lastType = "mouse", px = null, py = null;

  function bubble() {
    if (!box) {
      box = document.createElement("div");
      box.className = "aui-tip";
      box.setAttribute("role", "tooltip");
      box.hidden = true;
      document.body.appendChild(box);
    }
    return box;
  }
  function flag(el, on) {
    if (!el || !el.classList) return;
    el.classList.toggle("aui-tip-on", on);
    var c = el.closest && el.closest("[data-aui-chart]");
    if (c) c.classList.toggle("aui-tipping", on);
  }
  function fill(el) {
    var b = bubble(), lines = (el.getAttribute("data-tip") || "").split("\n");
    b.textContent = "";
    for (var i = 0; i < lines.length; i++) {
      if (!lines[i]) continue;
      var d = document.createElement("div");
      if (i === 0 && lines.length > 1) d.className = "t";
      d.textContent = lines[i];
      b.appendChild(d);
    }
  }
  // SVG shapes (donut segments, sankey bands) anchor at the pointer; everything else above its own box
  function atPointer(el) {
    return px != null && el instanceof SVGElement && !/^(svg|g)$/i.test(el.tagName);
  }
  function place(el) {
    var b = bubble(), r = el.getBoundingClientRect();
    b.hidden = false;
    var bw = b.offsetWidth, bh = b.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    var p = atPointer(el);
    var x = p ? px : r.left + r.width / 2;
    var top = (p ? py - 14 : r.top - 8) - bh;
    if (top < 8) top = p ? py + 18 : Math.min(r.bottom + 8, vh - bh - 8);
    var left = Math.max(8, Math.min(vw - bw - 8, x - bw / 2));
    b.style.transform = "translate(" + Math.round(left) + "px," + Math.round(Math.max(8, top)) + "px)";
  }
  function show(el) {
    if (cur && cur !== el) flag(cur, false);
    cur = el;
    flag(el, true);
    fill(el);
    if (!bubble().textContent) return hide();
    place(el);
  }
  function hide() {
    if (cur) flag(cur, false);
    cur = null;
    if (box) box.hidden = true;
  }
  function tipOf(t) {
    return t && t.closest ? t.closest("[data-tip]") : null;
  }

  document.addEventListener("pointerdown", function (e) {
    lastType = e.pointerType || "touch";
  }, true);
  document.addEventListener("click", function (e) {
    var el = tipOf(e.target);
    if (lastType === "mouse") {
      if (!el) hide();
      return; // mouse: hover shows it
    }
    px = e.clientX;
    py = e.clientY;
    if (!el || el === cur) return hide();
    show(el);
  }, true);
  document.addEventListener("pointerover", function (e) {
    if (e.pointerType !== "mouse") return;
    var el = tipOf(e.target);
    px = e.clientX;
    py = e.clientY;
    if (el === cur) return;
    if (el) show(el);
    else hide();
  });
  document.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse" || !cur || !atPointer(cur)) return;
    px = e.clientX;
    py = e.clientY;
    place(cur);
  });
  document.documentElement.addEventListener("pointerleave", function (e) {
    if (e.pointerType === "mouse") hide();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && cur) hide();
  });
  window.addEventListener("scroll", function () {
    if (cur) hide();
  }, true);
  window.addEventListener("resize", function () {
    if (cur) hide();
  });

  // ---- tweens ----
  var NUM = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
  function ease(t) {
    return 1 - Math.pow(1 - t, 3);
  }
  function animate(ms, step, done) {
    var t0 = performance.now();
    function f(now) {
      var t = Math.min(1, (now - t0) / ms);
      step(ease(t));
      if (t < 1) requestAnimationFrame(f);
      else if (done) done();
    }
    requestAnimationFrame(f);
  }
  function tweenPath(p) {
    var d = p.getAttribute("d") || "";
    if (p.__twTo == null) return void (p.__twTo = d);
    if (d === p.__twTo || d === p.__twNow) return; // same target, or a frame we wrote ourselves
    var from = p.__twNow || p.__twTo, to = d;
    p.__twTo = to;
    var a = from.match(NUM) || [], b = to.match(NUM) || [];
    if (reduce.matches || a.length !== b.length || from.replace(NUM, "#") !== to.replace(NUM, "#")) return void (p.__twNow = null);
    var parts = to.split(NUM), id = (p.__twId = (p.__twId || 0) + 1);
    animate(400, function (k) {
      if (p.__twId !== id) return;
      var s = parts[0];
      for (var i = 0; i < b.length; i++) s += (+a[i] + (+b[i] - +a[i]) * k).toFixed(1) + parts[i + 1];
      p.__twNow = s;
      p.setAttribute("d", s);
    }, function () {
      if (p.__twId !== id) return;
      p.__twNow = null;
      p.setAttribute("d", to);
    });
  }
  // gauge colour of a value while it moves: same rule as gaugeZone() in charts.tsx
  function zoneOf(g, v) {
    var w = g.getAttribute("data-warn"), b = g.getAttribute("data-bad"), inv = g.hasAttribute("data-inv");
    if (w == null && b == null) return "";
    if (inv ? b != null && v <= +b : b != null && v >= +b) return "bad";
    if (inv ? w != null && v <= +w : w != null && v >= +w) return "warn";
    return "good";
  }
  function paint(g, num, z, end) {
    var arc = g.querySelector(".arc"), dot = g.querySelector(".dot circle");
    var stroke = z ? "var(--aui-" + z + ")" : "var(--aui-s1)";
    if (arc) arc.style.stroke = stroke;
    if (dot) dot.style.stroke = stroke;
    num.style.color = end ? "" : z === "bad" || z === "warn" ? "var(--aui-" + z + "-ink)" : "var(--aui-fg)";
  }
  function tweenNum(el) {
    var to = +el.getAttribute("data-tw-num"), text = el.textContent;
    var prev = el.__twNum;
    el.__twNum = to;
    if (prev == null || prev === to || !isFinite(to) || !isFinite(prev) || reduce.matches || !/^-?\d+(\.\d+)?$/.test(text)) return;
    var dec = (text.split(".")[1] || "").length, id = (el.__twId = (el.__twId || 0) + 1);
    var g = el.closest(".aui-gauge"), num = el.parentElement;
    if (g && g.getAttribute("data-zone") === "muted") g = null;
    var last = g ? zoneOf(g, prev) : null;
    if (g) paint(g, num, last, false);
    animate(600, function (k) {
      if (el.__twId !== id) return;
      var v = prev + (to - prev) * k;
      el.textContent = v.toFixed(dec);
      if (g) {
        var z = zoneOf(g, v);
        if (z !== last) paint(g, num, (last = z), false);
      }
    }, function () {
      if (el.__twId !== id) return;
      el.textContent = text;
      if (g) paint(g, num, zoneOf(g, to), true);
    });
  }

  A.after.push(function () {
    var i, ps = A.root.querySelectorAll("path[data-tw]");
    for (i = 0; i < ps.length; i++) tweenPath(ps[i]);
    var ns = A.root.querySelectorAll("[data-tw-num]");
    for (i = 0; i < ns.length; i++) tweenNum(ns[i]);
    if (cur) {
      if (!document.contains(cur) || !cur.hasAttribute("data-tip")) hide();
      else show(cur); // the re-render may have reset its class and changed its text
    }
  });
})();
