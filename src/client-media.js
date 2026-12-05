// aui browser module: media (Avatar fallback, Image / Gallery lightbox, Compare slider, Upload). Appended after
// client.js; uses window.__aui. Lightbox position / zoom and the compare handle are view state (never sent). Uploads
// POST the files to /p/<page>/upload; the server checks the page's limits, saves them and runs the page's onUpload as an
// ordinary logged action.
(function () {
  // pure helpers — tests load this file without a page (window.__auiMediaMath)
  function sizeOk(max, n) {
    return !max || n <= max;
  }
  function acceptOk(accept, name, type) {
    var list = (accept || "").split(",").map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
    if (!list.length) return true;
    var n = (name || "").toLowerCase(), t = (type || "").split(";")[0].trim().toLowerCase();
    return list.some(function (a) {
      if (a.charAt(0) === ".") return n.slice(-a.length) === a;
      if (a.slice(-2) === "/*") return t.indexOf(a.slice(0, -1)) === 0;
      return t === a;
    });
  }
  /** pan limits for a zoomed picture: img box w×h scaled by s inside a W×H stage, its unzoomed top-left at (ox, oy) */
  function clampPan(tx, ty, s, w, h, W, H, ox, oy) {
    var sw = w * s, sh = h * s;
    tx = sw <= W ? (W - sw) / 2 - ox : Math.min(-ox, Math.max(W - ox - sw, tx));
    ty = sh <= H ? (H - sh) / 2 - oy : Math.min(-oy, Math.max(H - oy - sh, ty));
    return [tx || 0, ty || 0];
  }
  function fmtBytes(n) {
    var u = ["B", "KB", "MB", "GB"], i = 0;
    while (n >= 1024 && i < u.length - 1) (n /= 1024), i++;
    return (n >= 100 || i === 0 ? n.toFixed(0) : n.toFixed(1)) + " " + u[i];
  }
  window.__auiMediaMath = { acceptOk: acceptOk, sizeOk: sizeOk, clampPan: clampPan, fmtBytes: fmtBytes };

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root, T = A.T;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SVG = function (d, s) {
    return '<svg width="' + (s || 20) + '" height="' + (s || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>";
  };
  var IC_X = SVG('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
  var IC_L = SVG('<path d="m15 18-6-6 6-6"/>', 24), IC_R = SVG('<path d="m9 18 6-6-6-6"/>', 24);

  // ---------------------------------------------------------------- avatar fallback
  function broken(img) {
    if (img && img.hasAttribute && img.hasAttribute("data-aui-avatar-img") && !img.hasAttribute("data-broken")) A.own(img, "data-broken", "");
  }
  function loaded(img) {
    if (img && img.hasAttribute && img.hasAttribute("data-aui-avatar-img") && !img.hasAttribute("data-loaded")) A.own(img, "data-loaded", "");
  }
  document.addEventListener(
    "error",
    function (e) {
      if (e.target && e.target.tagName === "IMG") broken(e.target);
    },
    true,
  );
  document.addEventListener(
    "load",
    function (e) {
      if (e.target && e.target.tagName === "IMG") loaded(e.target);
    },
    true,
  );

  // ---------------------------------------------------------------- lightbox
  var lb = null;
  function openLightbox(el) {
    var group = el.closest("[data-aui-lightbox-group]");
    var els = group ? Array.prototype.slice.call(group.querySelectorAll("[data-aui-lightbox]")) : [el];
    var items = els.map(function (x) {
      return { src: x.getAttribute("data-src"), cap: x.getAttribute("data-caption") || "" };
    });
    var i0 = Math.max(0, els.indexOf(el));
    var box = document.createElement("div");
    box.className = "aui-lbx";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", T("Picture viewer", "图片查看"));
    box.innerHTML =
      '<div class="aui-lbx-top"><span class="aui-lbx-n"></span><button type="button" class="aui-lbx-b x" aria-label="' + T("Close", "关闭") + '">' + IC_X + "</button></div>" +
      '<div class="aui-lbx-stage"><div class="aui-lbx-track"></div>' +
      '<button type="button" class="aui-lbx-b aui-lbx-nav l" aria-label="' + T("Previous", "上一张") + '">' + IC_L + '</button><button type="button" class="aui-lbx-b aui-lbx-nav r" aria-label="' + T("Next", "下一张") + '">' + IC_R + "</button></div>" +
      '<div class="aui-lbx-cap"></div>';
    var track = box.querySelector(".aui-lbx-track"), stage = box.querySelector(".aui-lbx-stage");
    var slides = items.map(function () {
      var s = document.createElement("div");
      s.className = "aui-lbx-slide";
      track.appendChild(s);
      return s;
    });
    document.body.appendChild(box);
    document.documentElement.style.overflow = "hidden";
    var st = { i: i0, s: 1, tx: 0, ty: 0, dx: 0 };
    lb = { box: box, st: st, focus: document.activeElement };
    function img(i) {
      var s = slides[i];
      if (!s) return null;
      var im = s.firstChild;
      if (!im) {
        im = document.createElement("img");
        im.alt = items[i].cap || "";
        im.decoding = "async";
        im.draggable = false;
        im.src = items[i].src;
        s.appendChild(im);
      }
      return im;
    }
    function base(im) {
      // the picture's unzoomed box inside the stage
      var W = stage.clientWidth, H = stage.clientHeight;
      var nw = im.naturalWidth || W, nh = im.naturalHeight || H;
      var k = Math.min(1, W / nw, H / nh);
      var w = nw * k, h = nh * k;
      return { w: w, h: h, W: W, H: H, ox: (W - w) / 2, oy: (H - h) / 2 };
    }
    function applyZoom(anim) {
      var im = img(st.i);
      if (!im) return;
      im.style.transition = anim && !reduce ? "transform 200ms ease-out" : "none";
      var b = base(im);
      // the img is centred by the grid: its own transform is relative to that spot
      im.style.transform = st.s === 1 ? "" : "translate(" + (st.tx + b.ox - b.ox) + "px," + (st.ty) + "px) scale(" + st.s + ")";
      if (st.s === 1) box.removeAttribute("data-zoomed");
      else box.setAttribute("data-zoomed", "");
    }
    function zoomAt(s2, px, py, anim) {
      var im = img(st.i);
      if (!im) return;
      var b = base(im), r = stage.getBoundingClientRect();
      s2 = Math.max(1, Math.min(5, s2));
      // stage coords of the point; picture-local coords under it before the zoom
      var x = px - r.left, y = py - r.top;
      var u = (x - b.ox - st.tx) / st.s, v = (y - b.oy - st.ty) / st.s;
      var tx = x - b.ox - s2 * u, ty = y - b.oy - s2 * v;
      if (s2 === 1) tx = ty = 0;
      var c = clampPan(tx, ty, s2, b.w, b.h, b.W, b.H, b.ox, b.oy);
      st.s = s2;
      st.tx = s2 === 1 ? 0 : c[0];
      st.ty = s2 === 1 ? 0 : c[1];
      applyZoom(anim);
    }
    function show(i, anim) {
      if (i < 0 || i >= items.length) {
        st.dx = 0;
        return slide(anim);
      }
      if (i !== st.i) {
        var old = img(st.i);
        if (old) old.style.transform = "";
        st.s = 1;
        st.tx = st.ty = 0;
        box.removeAttribute("data-zoomed");
      }
      st.i = i;
      st.dx = 0;
      img(i);
      img(i - 1);
      img(i + 1);
      box.querySelector(".aui-lbx-n").textContent = items.length > 1 ? i + 1 + " / " + items.length : "";
      box.querySelector(".aui-lbx-cap").textContent = items[i].cap;
      box.querySelector(".aui-lbx-nav.l").disabled = i === 0;
      box.querySelector(".aui-lbx-nav.r").disabled = i === items.length - 1;
      box.querySelector(".aui-lbx-nav.l").hidden = box.querySelector(".aui-lbx-nav.r").hidden = items.length < 2;
      slide(anim);
    }
    function slide(anim) {
      track.style.transition = anim && !reduce ? "transform 240ms cubic-bezier(.2,.8,.2,1)" : "none";
      track.style.transform = "translateX(" + (-st.i * stage.clientWidth + st.dx) + "px)";
    }
    lb.close = function () {
      box.remove();
      document.documentElement.style.overflow = "";
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", onResize);
      var f = lb && lb.focus;
      lb = null;
      if (f && f.focus && document.contains(f)) f.focus({ preventScroll: true });
    };
    function key(e) {
      if (e.key === "Escape") lb.close();
      else if (e.key === "ArrowLeft") show(st.i - 1, true);
      else if (e.key === "ArrowRight") show(st.i + 1, true);
      else if (e.key === "+" || e.key === "=") zoomAt(st.s * 1.5, innerWidth / 2, innerHeight / 2, true);
      else if (e.key === "-") zoomAt(st.s / 1.5, innerWidth / 2, innerHeight / 2, true);
      else return;
      e.preventDefault();
      e.stopPropagation();
    }
    function onResize() {
      show(st.i, false);
      applyZoom(false);
    }
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", onResize);
    box.querySelector(".x").onclick = function () {
      lb.close();
    };
    box.querySelector(".aui-lbx-nav.l").onclick = function () {
      show(st.i - 1, true);
    };
    box.querySelector(".aui-lbx-nav.r").onclick = function () {
      show(st.i + 1, true);
    };

    // gestures: swipe between pictures, swipe down to close, pinch / double-tap / wheel zoom, drag to pan
    var pts = {}, g = null, lastTap = 0, lastXY = null;
    function list() {
      return Object.keys(pts).map(function (k) { return pts[k]; });
    }
    stage.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".aui-lbx-b")) return;
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ps = list();
      if (ps.length === 2) {
        var d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1;
        g = { pinch: true, d0: d, s0: st.s, cx: (ps[0].x + ps[1].x) / 2, cy: (ps[0].y + ps[1].y) / 2 };
        st.dx = 0;
        slide(true);
      } else if (ps.length === 1) g = { x0: e.clientX, y0: e.clientY, tx0: st.tx, ty0: st.ty, t0: Date.now(), moved: false, axis: null };
    });
    stage.addEventListener("pointermove", function (e) {
      if (!pts[e.pointerId] || !g) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ps = list();
      if (g.pinch && ps.length >= 2) {
        var d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1;
        zoomAt(g.s0 * (d / g.d0), g.cx, g.cy, false);
        return;
      }
      if (g.pinch) return;
      var dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (!g.moved && Math.hypot(dx, dy) < 6) return;
      g.moved = true;
      if (st.s > 1) {
        var im = img(st.i), b = base(im);
        var c = clampPan(g.tx0 + dx, g.ty0 + dy, st.s, b.w, b.h, b.W, b.H, b.ox, b.oy);
        st.tx = c[0];
        st.ty = c[1];
        return applyZoom(false);
      }
      if (!g.axis) g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (g.axis === "x") {
        // rubber band at the ends
        st.dx = (st.i === 0 && dx > 0) || (st.i === items.length - 1 && dx < 0) ? dx / 3 : dx;
        slide(false);
      } else if (dy > 0) {
        box.style.background = "rgb(0 0 0 / " + Math.max(0.3, 1 - dy / 500) + ")";
        track.style.transform = "translate(" + -st.i * stage.clientWidth + "px," + dy + "px)";
      }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      if (!g) return;
      if (g.pinch) {
        if (!list().length) {
          g = null;
          if (st.s < 1.05) zoomAt(1, 0, 0, true);
        }
        return;
      }
      var dx = e.clientX - g.x0, dy = e.clientY - g.y0, dt = Date.now() - g.t0;
      var gg = g;
      g = null;
      if (!gg.moved) {
        // double tap / double click toggles 2.5× at that spot
        var now = Date.now();
        if (now - lastTap < 300 && lastXY && Math.hypot(e.clientX - lastXY.x, e.clientY - lastXY.y) < 30) {
          lastTap = 0;
          zoomAt(st.s > 1 ? 1 : 2.5, e.clientX, e.clientY, true);
        } else {
          lastTap = now;
          lastXY = { x: e.clientX, y: e.clientY };
        }
        return;
      }
      if (st.s > 1) return;
      if (gg.axis === "x") {
        var W = stage.clientWidth;
        if (dx < -W * 0.2 || (dx < -30 && dt < 250)) return show(st.i + 1, true);
        if (dx > W * 0.2 || (dx > 30 && dt < 250)) return show(st.i - 1, true);
        st.dx = 0;
        return slide(true);
      }
      box.style.background = "";
      if (dy > 120) return lb.close();
      slide(true);
    }
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener(
      "wheel",
      function (e) {
        e.preventDefault();
        zoomAt(st.s * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY, false);
      },
      { passive: false },
    );
    show(i0, false);
    box.querySelector(".x").focus({ preventScroll: true });
    var first = img(i0);
    if (first && !first.complete) first.addEventListener("load", function () { applyZoom(false); }, { once: true });
  }
  A.openLightbox = openLightbox;

  // ---------------------------------------------------------------- compare
  function setPos(box, p) {
    p = Math.max(0, Math.min(100, p));
    box.style.setProperty("--pos", p.toFixed(1) + "%");
    (box.__auiTouched || (box.__auiTouched = {})).style = 1;
    box.__pos = p;
  }
  var cmp = null;
  document.addEventListener("pointerdown", function (e) {
    var box = e.target.closest && e.target.closest(".aui-cmp");
    if (!box || e.button > 0) return;
    var r = box.getBoundingClientRect();
    cmp = { box: box, r: r, x0: e.clientX, y0: e.clientY, id: e.pointerId, live: e.pointerType === "mouse" };
    if (cmp.live) {
      e.preventDefault();
      box.setAttribute("data-dragging", "");
      setPos(box, ((e.clientX - r.left) / r.width) * 100);
    }
  });
  document.addEventListener("pointermove", function (e) {
    if (!cmp || e.pointerId !== cmp.id) return;
    if (!cmp.live) {
      // touch: start only on a mostly horizontal move (vertical scrolls the page)
      var dx = e.clientX - cmp.x0, dy = e.clientY - cmp.y0;
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) return void (cmp = null);
      cmp.live = true;
      cmp.box.setAttribute("data-dragging", "");
    }
    setPos(cmp.box, ((e.clientX - cmp.r.left) / cmp.r.width) * 100);
  });
  function cmpUp(e) {
    if (!cmp || e.pointerId !== cmp.id) return;
    // a tap jumps there
    if (!cmp.live && e.type === "pointerup") setPos(cmp.box, ((e.clientX - cmp.r.left) / cmp.r.width) * 100);
    cmp.box.removeAttribute("data-dragging");
    cmp = null;
  }
  document.addEventListener("pointerup", cmpUp);
  document.addEventListener("pointercancel", cmpUp);
  document.addEventListener("input", function (e) {
    if (e.target.classList && e.target.classList.contains("aui-cmp-range")) setPos(e.target.closest(".aui-cmp"), +e.target.value);
  });
  document.addEventListener("focusin", function (e) {
    if (e.target.classList && e.target.classList.contains("aui-cmp-range")) {
      var b = e.target.closest(".aui-cmp");
      e.target.value = String(Math.round(b.__pos != null ? b.__pos : +b.getAttribute("data-pos") || 50));
    }
  });

  // ---------------------------------------------------------------- upload
  var jobs = {}; // handler id → [job element]
  function rid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }
  function qOf(box) {
    return box.querySelector(".aui-up-q");
  }
  function job(box, title) {
    var j = document.createElement("div");
    j.className = "aui-up-job";
    j.innerHTML = '<div class="aui-up-job-row"><span class="n"></span><span class="p"></span></div><div class="aui-up-bar"><i></i></div>';
    j.querySelector(".n").textContent = title;
    var h = box.getAttribute("data-aui-change");
    (jobs[h] || (jobs[h] = [])).push(j);
    var q = qOf(box);
    if (q) q.appendChild(j);
    return j;
  }
  function dropJob(box, j, ms) {
    setTimeout(function () {
      var h = box.getAttribute("data-aui-change");
      jobs[h] = (jobs[h] || []).filter(function (x) {
        return x !== j;
      });
      j.remove();
    }, ms);
  }
  function fail(box, j, msg) {
    j.setAttribute("data-state", "error");
    j.querySelector(".p").textContent = "";
    var n = j.querySelector(".n");
    n.textContent = n.textContent + " — " + msg;
    n.style.whiteSpace = "normal";
    dropJob(box, j, 8000);
  }
  function upload(box, fileList) {
    if (box.hasAttribute("data-disabled")) return;
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var accept = box.getAttribute("data-accept") || "", maxB = +box.getAttribute("data-max-bytes") || 0, maxN = +box.getAttribute("data-max-files") || 1;
    var ok = [], bad = [];
    files.forEach(function (f) {
      if (!acceptOk(accept, f.name, f.type)) bad.push([f, T("this type is not accepted", "不支持这种文件")]);
      else if (!sizeOk(maxB, f.size)) bad.push([f, T("larger than " + fmtBytes(maxB), "超过 " + fmtBytes(maxB))]);
      else ok.push(f);
    });
    if (ok.length > maxN) {
      ok.slice(maxN).forEach(function (f) {
        bad.push([f, T("at most " + maxN + " files at a time", "一次最多 " + maxN + " 个")]);
      });
      ok = ok.slice(0, maxN);
    }
    bad.forEach(function (b) {
      fail(box, job(box, b[0].name), b[1]);
    });
    if (bad.length && !ok.length) A.toast(bad[0][0].name + ": " + bad[0][1], true);
    if (!ok.length) return;
    var total = ok.reduce(function (s, f) { return s + f.size; }, 0);
    var j = job(box, ok.length === 1 ? ok[0].name : T(ok.length + " files", ok.length + " 个文件"));
    j.querySelector(".p").textContent = fmtBytes(total);
    var fd = new FormData();
    fd.append("h", box.getAttribute("data-aui-change"));
    fd.append("v", String(A.v()));
    fd.append("cid", rid());
    if (A.tid) fd.append("tid", A.tid); // server toasts from onUpload come back to this tab
    if (box.getAttribute("data-aui-name")) fd.append("expect", box.getAttribute("data-aui-name"));
    ok.forEach(function (f) {
      fd.append("file", f, f.name);
    });
    var xhr = new XMLHttpRequest();
    xhr.open("POST", A.base + "/upload");
    xhr.withCredentials = true;
    xhr.upload.onprogress = function (e) {
      if (!e.lengthComputable) return;
      var p = Math.round((e.loaded / e.total) * 100);
      j.querySelector(".aui-up-bar > i").style.width = p + "%";
      j.querySelector(".p").textContent = p < 100 ? p + "%" : T("Saving…", "保存中…");
    };
    xhr.onload = function () {
      var res;
      try {
        res = JSON.parse(xhr.responseText);
      } catch (e) {
        res = { ok: false, error: "HTTP " + xhr.status };
      }
      if (!res.ok) {
        fail(box, j, res.error || T("upload failed", "上传失败"));
        A.toast(res.error || T("Upload failed", "上传失败"), true);
        return;
      }
      j.setAttribute("data-state", "done");
      j.querySelector(".aui-up-bar > i").style.width = "100%";
      j.querySelector(".p").textContent = T("Uploaded", "已上传");
      dropJob(box, j, 2500);
      for (var ai = 0; ai < A.afterSend.length; ai++) A.afterSend[ai](box, { h: box.getAttribute("data-aui-change"), value: res.files }, res);
    };
    xhr.onerror = function () {
      fail(box, j, T("network error", "网络错误"));
      A.toast(T("Upload failed: offline", "上传失败：网络断开"), true);
    };
    xhr.send(fd);
  }
  A.upload = upload;
  // the file input's change belongs to us, not client.js's generic change handler (it would send "C:\fakepath\…")
  document.addEventListener(
    "change",
    function (e) {
      var t = e.target;
      if (!t || !t.classList || !t.classList.contains("aui-up-in")) return;
      e.stopPropagation();
      var box = t.closest(".aui-up");
      if (box) upload(box, t.files);
      t.value = "";
    },
    true,
  );
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var l = e.target.closest && e.target.closest(".aui-up-zone, .aui-up-btn, .aui-up-cam");
    if (!l || l !== e.target) return;
    e.preventDefault();
    var inp = l.querySelector("input");
    if (inp) inp.click();
  });
  var hasFiles = function (e) {
    var t = e.dataTransfer && e.dataTransfer.types;
    return t && Array.prototype.indexOf.call(t, "Files") >= 0;
  };
  ["dragenter", "dragover"].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var box = e.target.closest && e.target.closest(".aui-up");
      if (!box || !hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      box.setAttribute("data-over", "");
    });
  });
  document.addEventListener("dragleave", function (e) {
    var box = e.target.closest && e.target.closest(".aui-up");
    if (box && !box.contains(e.relatedTarget)) box.removeAttribute("data-over");
  });
  document.addEventListener("drop", function (e) {
    var box = e.target.closest && e.target.closest(".aui-up");
    if (!box || !hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    box.removeAttribute("data-over");
    upload(box, e.dataTransfer.files);
  }, true);

  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("[data-aui-lightbox]");
    if (!el) return;
    e.preventDefault();
    openLightbox(el);
  });

  // after every render: re-attach upload progress rows (the server's markup has an empty queue), mark broken avatars
  A.after.push(function () {
    var ups = root.querySelectorAll(".aui-up");
    for (var i = 0; i < ups.length; i++) {
      var list = jobs[ups[i].getAttribute("data-aui-change")], q = qOf(ups[i]);
      if (list && q) list.forEach(function (j) { if (j.parentNode !== q) q.appendChild(j); });
    }
    var ims = root.querySelectorAll("img[data-aui-avatar-img]:not([data-broken])");
    for (i = 0; i < ims.length; i++) {
      if (!ims[i].complete || !ims[i].getAttribute("src")) continue;
      if (ims[i].naturalWidth === 0) broken(ims[i]);
      else loaded(ims[i]);
    }
  });
})();
