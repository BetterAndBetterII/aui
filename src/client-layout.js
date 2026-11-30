// aui browser module: layout. Appended after client.js; uses window.__aui (see client.js).
// View state only: which tab / segment / sub-page / panel detent is showing, menus, swipe rows. Nothing here sends
// anything to the server except the actions of menu items and swipe buttons (ordinary data-aui-click buttons).
(function () {
  var A = window.__aui;
  if (!A) return;
  var root = A.root;
  var KEY = "aui:" + A.base + ":";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var wideMq = window.matchMedia ? matchMedia("(min-width: 1024px)") : { matches: false };
  var popMq = window.matchMedia ? matchMedia("(min-width: 641px)") : { matches: false };
  function wide() {
    return wideMq.matches;
  }
  function ss(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(KEY + k);
      if (v === null) sessionStorage.removeItem(KEY + k);
      else sessionStorage.setItem(KEY + k, v);
    } catch (e) {}
    return null;
  }
  function q(sel, el) {
    return Array.prototype.slice.call((el || root).querySelectorAll(sel));
  }
  function touch(el, name) {
    (el.__auiTouched || (el.__auiTouched = {}))[name] = 1;
  }
  function esc(s) {
    return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&");
  }
  var kbd = false; // last input was the keyboard: move focus into opened views
  document.addEventListener("keydown", function () {
    kbd = true;
  }, true);
  document.addEventListener("pointerdown", function () {
    kbd = false;
  }, true);
  var suppressUntil = 0; // swallow the click that ends a long-press / drag
  window.addEventListener(
    "click",
    function (e) {
      if (Date.now() < suppressUntil) {
        e.preventDefault();
        e.stopPropagation();
        suppressUntil = 0;
      }
    },
    true,
  );

  // ---------------------------------------------------------------- hash: #tab=machines&machine=edge-2
  function parseHash() {
    var o = {}, s = location.hash.replace(/^#/, "");
    if (!s) return o;
    s.split("&").forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf("=");
      try {
        o[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1));
      } catch (e) {}
    });
    return o;
  }
  function fmtHash(o) {
    var p = [];
    for (var k in o) if (o[k] != null && o[k] !== "") p.push(encodeURIComponent(k) + "=" + encodeURIComponent(o[k]));
    return p.length ? "#" + p.join("&") : "";
  }
  var hashFns = [], lastHash = location.hash;
  function fire() {
    if (location.hash === lastHash) return;
    lastHash = location.hash;
    var h = parseHash();
    for (var i = 0; i < hashFns.length; i++) {
      try {
        hashFns[i](h);
      } catch (e) {
        console.error("aui hash hook", e);
      }
    }
  }
  /** set({k: v}) merges into the hash (null / "" deletes); push=true adds a history entry (Back undoes it) */
  function setHash(obj, push) {
    var h = parseHash();
    for (var k in obj) {
      if (obj[k] == null || obj[k] === "") delete h[k];
      else h[k] = String(obj[k]);
    }
    var nh = fmtHash(h);
    if (nh === location.hash || (!nh && !location.hash)) return;
    var url = location.pathname + location.search + nh;
    if (push) history.pushState({ aui: 1 }, "", url);
    else history.replaceState(history.state, "", url);
    fire();
  }
  window.addEventListener("hashchange", fire);
  window.addEventListener("popstate", fire);
  A.hash = {
    get: function (k) {
      return parseHash()[k];
    },
    all: parseHash,
    set: setHash,
    on: function (fn) {
      hashFns.push(fn);
    },
  };

  // ---------------------------------------------------------------- Tabs
  var scrollMem = {};
  function tabKey(box) {
    return box.getAttribute("data-aui-tabs") || "tab";
  }
  function tabBtns(box) {
    return q(":scope > .aui-tabbar > [data-tab-btn]", box);
  }
  function tabPanes(box) {
    return q(":scope > .aui-panes > [data-tab-id]", box);
  }
  function pickTab(box) {
    var k = tabKey(box), ids = tabBtns(box).map(function (b) {
      return b.getAttribute("data-tab-btn");
    });
    var cands = [A.hash.get(k), ss("tab:" + k), box.getAttribute("data-initial"), ids[0]];
    for (var i = 0; i < cands.length; i++) if (cands[i] && ids.indexOf(cands[i]) >= 0) return cands[i];
    return ids[0];
  }
  function showTab(box, id, keepScroll) {
    var prev = box.__cur, k = tabKey(box);
    if (prev && prev !== id && !keepScroll) scrollMem[k + "\u0001" + prev] = window.scrollY;
    box.__cur = id;
    tabBtns(box).forEach(function (b) {
      var on = b.getAttribute("data-tab-btn") === id ? "true" : "false";
      if (b.getAttribute("aria-selected") !== on || !b.__auiTouched) A.own(b, "aria-selected", on);
    });
    tabPanes(box).forEach(function (p) {
      var on = p.getAttribute("data-tab-id") === id;
      if (on !== p.hasAttribute("data-on") || !p.__auiTouched) A.own(p, "data-on", on ? "" : null);
    });
    ss("tab:" + k, id);
    if (prev && prev !== id && !keepScroll) window.scrollTo(0, scrollMem[k + "\u0001" + id] || 0);
    if (prev !== id) sync();
  }

  // ---------------------------------------------------------------- Seg (browser mode)
  // Seg keys / escTo: ← → step, Esc leaves — for the visible keyed Seg (the last one on screen wins)
  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    var tg = e.target;
    if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Escape") return;
    var boxes = q(".aui-segctl[data-seg-keys], .aui-segctl[data-seg-esc]").filter(function (b) {
      return b.offsetParent !== null || b.getClientRects().length > 0 || (b.closest(".aui-segpane[data-on], .aui-tabpane[data-on]") && b.closest("[data-on]"));
    });
    // a keyed Seg inside the visible tab: its own buttons may be hidden (the page drew its own ‹ ›), so check the pane
    boxes = boxes.filter(function (b) {
      var tab = b.closest(".aui-tabpane");
      return !tab || tab.hasAttribute("data-on");
    });
    var box = boxes[boxes.length - 1];
    if (!box) return;
    var ids = segBtns(box).map(function (b) {
      return b.getAttribute("data-seg-btn");
    });
    var cur = box.__cur || box.getAttribute("data-initial"), i = ids.indexOf(cur);
    if (e.key === "Escape") {
      var to = box.getAttribute("data-seg-esc");
      if (!to || to === cur || ids.indexOf(to) < 0) return;
      e.preventDefault();
      showSeg(box, to);
      return;
    }
    if (!box.hasAttribute("data-seg-keys") || i < 0) return;
    var esc = box.getAttribute("data-seg-esc");
    if (esc && cur === esc) return; // not in the tour: arrows don't start it
    var j = i + (e.key === "ArrowRight" ? 1 : -1);
    while (j >= 0 && j < ids.length && ids[j] === esc) j += e.key === "ArrowRight" ? 1 : -1;
    if (j < 0 || j >= ids.length) return;
    e.preventDefault();
    showSeg(box, ids[j]);
  });
  function segBtns(box) {
    return q(":scope > .aui-seg-row > [data-seg-btn]", box);
  }
  function segPanes(box) {
    return q(":scope > .aui-seg-panes > [data-seg-id]", box);
  }
  function showSeg(box, id) {
    box.__cur = id;
    segBtns(box).forEach(function (b) {
      A.own(b, "aria-selected", b.getAttribute("data-seg-btn") === id ? "true" : "false");
    });
    segPanes(box).forEach(function (p) {
      A.own(p, "data-on", p.getAttribute("data-seg-id") === id ? "" : null);
    });
    var nm = box.getAttribute("data-aui-seg");
    if (nm && !showSeg.__sync) document.dispatchEvent(new CustomEvent("aui:seg", { detail: { name: nm, id: id } }));
    if (nm) {
      ss("seg:" + nm, id);
      // segmented controls with the same name are one setting (e.g. the time window in every tab): keep them in step
      if (!showSeg.__sync)
        q('[data-aui-seg="' + nm.replace(/"/g, '\\"') + '"]').forEach(function (o) {
          if (o === box || o.__cur === id) return;
          var has = segBtns(o).some(function (b) {
            return b.getAttribute("data-seg-btn") === id;
          });
          if (!has) return;
          showSeg.__sync = true;
          try {
            showSeg(o, id);
          } finally {
            showSeg.__sync = false;
          }
        });
    }
  }

  // ---------------------------------------------------------------- Push (sub-page / drawer)
  var pushOpener = null;
  function syncPush(instant) {
    var h = parseHash();
    q(".aui-push[data-push-param]").forEach(function (p) {
      var want = h[p.getAttribute("data-push-param")] === p.getAttribute("data-push-id");
      var open = p.hasAttribute("data-open") && !p.hasAttribute("data-closing");
      if (want && !open) openPush(p, instant);
      else if (!want && open) closePush(p, instant);
    });
  }
  function openPush(p, instant) {
    clearTimeout(p.__closeT);
    A.own(p, "data-closing", null);
    A.own(p, "data-open", "");
    if (instant) p.style.animation = "none";
    p.scrollTop = 0;
    var panel = p.querySelector(".aui-push-panel");
    if (panel) panel.scrollTop = 0;
    if (instant)
      requestAnimationFrame(function () {
        p.style.animation = "";
      });
    if (!pushOpener) pushOpener = document.activeElement;
    var b = p.querySelector(wide() ? ".aui-push-x" : ".aui-push-back");
    if (kbd && !instant && b && b.focus) b.focus({ preventScroll: true }); // keyboard users land in the sub-page
    sync();
  }
  function closePush(p, instant) {
    var done = function () {
      A.own(p, "data-open", null);
      A.own(p, "data-closing", null);
      sync();
    };
    if (instant || reduce) return done();
    A.own(p, "data-closing", "");
    clearTimeout(p.__closeT);
    p.__closeT = setTimeout(done, 220);
    if (pushOpener && !root.querySelector(".aui-push[data-open]:not([data-closing])")) {
      try {
        if (kbd && pushOpener.focus && document.contains(pushOpener)) pushOpener.focus({ preventScroll: true });
      } catch (e) {}
      pushOpener = null;
    }
  }
  function pushBack(p) {
    // came here by a tap on this page: Back pops that entry; opened from a link / reload: just drop the key
    if (history.state && history.state.aui) history.back();
    else {
      var o = {};
      o[p.getAttribute("data-push-param")] = null;
      setHash(o, false);
    }
  }
  function openLink(el) {
    var v = el.getAttribute("data-aui-push"), i = v.indexOf("=");
    if (i < 0) return;
    var o = {};
    o[v.slice(0, i)] = v.slice(i + 1);
    setHash(o, true);
  }

  // ---------------------------------------------------------------- Stage + Panel
  var SPRING = { k: 1200, c: 80, m: 3 }; // stiffness / damping / mass: settles in ~0.3 s with a small overshoot
  function panelH(sheet) {
    return sheet.parentElement.clientHeight;
  }
  function peekOf(sheet) {
    return parseFloat(getComputedStyle(sheet.parentElement).getPropertyValue("--aui-peek")) || 148;
  }
  function detentY(sheet, d) {
    var H = panelH(sheet);
    return d === "full" ? 0 : d === "peek" ? Math.max(0, H - peekOf(sheet)) : Math.round(H * 0.5);
  }
  function curY(sheet) {
    var m = /translateY\((-?[\d.]+)px\)/.exec(sheet.style.transform || "");
    return m ? +m[1] : detentY(sheet, sheet.getAttribute("data-detent") || "half");
  }
  function setY(sheet, y) {
    touch(sheet, "style");
    sheet.style.transform = "translateY(" + y.toFixed(1) + "px)";
    cover(sheet.closest(".aui-stage"), y);
  }
  /** --aui-cover-top|bottom|left on a Stage: px of the main view hidden by the panel (maps / diagrams fit around it) */
  function cover(stage, y) {
    if (!stage) return;
    var sheet = stage.querySelector(":scope > .aui-panel > .aui-panel-sheet"), b = 0, l = 0;
    if (sheet && stage.clientHeight) {
      if (wide()) l = sheet.offsetWidth;
      else b = Math.max(0, Math.round(stage.clientHeight - (y == null ? curY(sheet) : y)));
    }
    // the floating buttons (zoom / locate) sit just above the panel at the right: fit and focus keep the band they
    // occupy clear (height is cheaper than width on a phone), so they never cover node names or route ends
    var fl = stage.querySelector(":scope > .aui-float"), r = 0;
    if (fl && fl.offsetHeight && fl.getClientRects().length) {
      var sr = stage.getBoundingClientRect(), fr = fl.getBoundingClientRect();
      if (y == null) b = Math.max(b, Math.round(sr.bottom - fr.top) + 4);
      else b += Math.round(fr.height) + 20; // while dragging: the buttons ride on the panel's edge
    }
    var key = b + "," + l + "," + r;
    if (stage.__cover === key) return;
    stage.__cover = key;
    touch(stage, "style");
    stage.style.setProperty("--aui-cover-top", "0px");
    stage.style.setProperty("--aui-cover-bottom", b + "px");
    stage.style.setProperty("--aui-cover-left", l + "px");
    stage.style.setProperty("--aui-cover-right", r + "px");
  }
  function setDetent(sheet, d, fromY, v0) {
    cancelAnimationFrame(sheet.__raf);
    var finish = function () {
      A.own(sheet, "data-detent", d);
      touch(sheet, "style");
      sheet.style.transform = "";
      var stg = sheet.closest(".aui-stage");
      cover(stg);
      if (stg) stg.dispatchEvent(new CustomEvent("aui:cover", { bubbles: true }));
      var id = sheet.parentElement.getAttribute("data-aui-panel");
      if (id) {
        var o = {};
        o[id] = d;
        setHash(o, false);
      }
    };
    if (reduce || wide()) return finish();
    var to = detentY(sheet, d), x = fromY == null ? curY(sheet) : fromY, v = v0 || 0, last = performance.now();
    A.own(sheet, "data-detent", d);
    (function step(now) {
      var dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      for (var i = 0; i < 4; i++) {
        var a = (-SPRING.k * (x - to) - SPRING.c * v) / SPRING.m;
        v += a * (dt / 4);
        x += v * (dt / 4);
      }
      if (Math.abs(x - to) < 0.5 && Math.abs(v) < 20) return finish();
      setY(sheet, x);
      sheet.__raf = requestAnimationFrame(step);
    })(last);
  }
  function nextDetent(d) {
    return d === "peek" ? "half" : d === "half" ? "full" : "peek";
  }
  var pd = null; // panel drag
  function panelDown(e) {
    var sheet = e.target.closest && e.target.closest(".aui-panel-sheet");
    if (!sheet || wide() || e.button > 0) return;
    var head = e.target.closest(".aui-panel-head");
    if (!head && sheet.getAttribute("data-detent") === "full") return; // the body scrolls at full
    pd = { sheet: sheet, id: e.pointerId, x0: e.clientX, y0: e.clientY, base: curY(sheet), drag: false, s: [] };
  }
  function panelMove(e) {
    if (!pd || e.pointerId !== pd.id) return;
    var dy = e.clientY - pd.y0, dx = e.clientX - pd.x0;
    if (!pd.drag) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(dx)) {
        if (Math.abs(dx) > 12) pd = null;
        return;
      }
      pd.drag = true;
      cancelAnimationFrame(pd.sheet.__raf);
      try {
        pd.sheet.setPointerCapture(e.pointerId);
      } catch (err) {}
    }
    var maxY = detentY(pd.sheet, "peek"), y = pd.base + dy;
    if (y < 0) y = -Math.sqrt(-y) * 3; // rubber band past the ends
    if (y > maxY) y = maxY + Math.sqrt(y - maxY) * 3;
    setY(pd.sheet, y);
    pd.s.push({ t: performance.now(), y: y });
    if (pd.s.length > 6) pd.s.shift();
    e.preventDefault();
  }
  function panelUp(e) {
    if (!pd || e.pointerId !== pd.id) return;
    var p = pd;
    pd = null;
    if (!p.drag) return;
    suppressUntil = Date.now() + 350;
    var y = curY(p.sheet), v = 0, s = p.s;
    if (s.length > 1 && performance.now() - s[s.length - 1].t < 100) {
      // the finger was still moving when lifted (a rest before lifting = no throw)
      var a = s[0], b = s[s.length - 1];
      if (b.t - a.t > 0) v = ((b.y - a.y) / (b.t - a.t)) * 1000; // px/s
    }
    // nearest detent to where the throw would carry it, but at most one step past the detent nearest the finger
    var order = ["full", "half", "peek"];
    var near = function (at) {
      var best = 1, bd = Infinity;
      order.forEach(function (d, i) {
        var dd = Math.abs(detentY(p.sheet, d) - at);
        if (dd < bd) (bd = dd), (best = i);
      });
      return best;
    };
    var here = near(y), there = near(y + v * 0.18);
    there = Math.max(here - 1, Math.min(here + 1, there));
    setDetent(p.sheet, order[there], y, v);
  }
  document.addEventListener("pointerdown", panelDown);
  document.addEventListener("pointermove", panelMove, { passive: false });
  document.addEventListener("pointerup", panelUp);
  document.addEventListener("pointercancel", panelUp);

  // ---------------------------------------------------------------- overlay layer (menus, info sheets)
  var layer = null, layerFocus = null;
  function closeLayer(instant) {
    if (!layer) return;
    var l = layer;
    layer = null;
    document.documentElement.classList.remove("aui-layer-open");
    document.removeEventListener("keydown", layerKey, true);
    if (instant || reduce) l.remove();
    else {
      l.setAttribute("data-closing", "");
      setTimeout(function () {
        l.remove();
      }, 160);
    }
    if (kbd && layerFocus && layerFocus.focus && document.contains(layerFocus)) {
      try {
        layerFocus.focus({ preventScroll: true });
      } catch (e) {}
    }
    layerFocus = null;
  }
  function layerKey(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      closeLayer();
    }
  }
  function openLayer() {
    closeLayer(true);
    layerFocus = document.activeElement;
    layer = document.createElement("div");
    layer.className = "aui-layer";
    var scrim = document.createElement("div");
    scrim.className = "aui-layer-scrim";
    scrim.addEventListener("click", function () {
      closeLayer();
    });
    layer.appendChild(scrim);
    document.body.appendChild(layer);
    document.documentElement.classList.add("aui-layer-open");
    document.addEventListener("keydown", layerKey, true);
    return layer;
  }
  function lift(el) {
    var r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    var c = el.cloneNode(true);
    c.removeAttribute("id");
    Array.prototype.forEach.call(c.querySelectorAll(".aui-menu, [id]"), function (x) {
      if (x.classList.contains("aui-menu")) x.remove();
      else x.removeAttribute("id");
    });
    c.classList.add("aui-lifted");
    c.setAttribute("aria-hidden", "true");
    c.style.left = r.left + "px";
    c.style.top = r.top + "px";
    c.style.width = r.width + "px";
    c.style.height = r.height + "px";
    layer.appendChild(c);
  }
  /** open the <Menu id>: anchor = element (the "…" button) or {x, y} point; lifted = element to show above the scrim */
  function openMenu(id, anchor, lifted) {
    var src = root.querySelector('.aui-menu[data-aui-menu-id="' + esc(id) + '"]') || document.querySelector('.aui-menu[data-aui-menu-id="' + esc(id) + '"]');
    if (!src) return false;
    openLayer();
    if (lifted) lift(lifted);
    var m = src.cloneNode(true);
    m.removeAttribute("hidden");
    m.removeAttribute("data-aui-menu-id");
    m.setAttribute("data-menu-of", id);
    var pop = popMq.matches;
    m.setAttribute("data-as", pop ? "pop" : "sheet");
    layer.appendChild(m);
    if (pop) {
      var mw = m.offsetWidth, mh = m.offsetHeight, x, y;
      if (anchor && anchor.getBoundingClientRect) {
        var r = anchor.getBoundingClientRect();
        x = r.right - mw;
        y = r.bottom + 6;
        if (y + mh > innerHeight - 8) y = r.top - mh - 6;
      } else if (anchor) {
        x = anchor.x;
        y = anchor.y;
        if (y + mh > innerHeight - 8) y = anchor.y - mh;
      } else {
        x = (innerWidth - mw) / 2;
        y = (innerHeight - mh) / 2;
      }
      m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, x)) + "px";
      m.style.top = Math.max(8, Math.min(innerHeight - mh - 8, y)) + "px";
    }
    var first = m.querySelector(".aui-menu-item");
    if (first && kbd) first.focus({ preventScroll: true });
    return true;
  }
  function openInfo(btn) {
    var box = btn.closest(".aui-info"), body = box && box.querySelector(".aui-info-body");
    if (!body) return;
    openLayer();
    var s = document.createElement("div");
    s.className = "aui-lsheet";
    s.setAttribute("role", "dialog");
    s.setAttribute("aria-modal", "true");
    s.innerHTML = body.innerHTML;
    var x = document.createElement("button");
    x.type = "button";
    x.className = "aui-lsheet-x";
    x.setAttribute("aria-label", A.T("Close", "关闭"));
    x.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    x.onclick = function () {
      closeLayer();
    };
    s.appendChild(x);
    layer.appendChild(s);
    if (kbd) x.focus({ preventScroll: true });
  }

  // long-press (touch / pen, 500 ms) and right-click on [data-aui-menu] / [menu]
  var lp = null;
  function menuTarget(t) {
    var el = t.closest && t.closest("[data-aui-menu],[menu]");
    if (!el || (layer && layer.contains(el))) return null;
    return el;
  }
  function menuIdOf(el) {
    return el.getAttribute("data-aui-menu") || el.getAttribute("menu");
  }
  document.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse") return;
    var el = menuTarget(e.target);
    if (!el) return;
    clearTimeout(lp && lp.t);
    lp = {
      el: el,
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      t: setTimeout(function () {
        var p = lp;
        lp = null;
        if (!p || swipe) return;
        if (openMenu(menuIdOf(p.el), { x: p.x, y: p.y }, p.el)) {
          lpHeld = p.id; // the click that follows lifting this finger must not hit the scrim / the card
          if (navigator.vibrate) navigator.vibrate(8);
        }
      }, 500),
    };
  });
  var lpHeld = null;
  function lpCancel(e) {
    if (lpHeld != null && e.type !== "pointermove" && e.pointerId === lpHeld) {
      lpHeld = null;
      suppressUntil = Date.now() + 400;
    }
    if (!lp || (e.pointerId != null && e.pointerId !== lp.id)) return;
    if (e.type === "pointermove" && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) < 8) return;
    clearTimeout(lp.t);
    lp = null;
  }
  document.addEventListener("pointermove", lpCancel);
  document.addEventListener("pointerup", lpCancel);
  document.addEventListener("pointercancel", lpCancel);
  window.addEventListener("scroll", function () {
    if (lp) clearTimeout(lp.t), (lp = null);
  }, true);
  document.addEventListener("contextmenu", function (e) {
    var el = menuTarget(e.target);
    if (!el) return;
    e.preventDefault();
    var held = lp; // a finger is down: this is the touch long-press flavour of contextmenu
    if (lp) clearTimeout(lp.t), (lp = null);
    if (layer) return; // already opened by the long-press timer
    if (openMenu(menuIdOf(el), { x: e.clientX, y: e.clientY }, held ? el : null) && held) lpHeld = held.id;
  });

  // ---------------------------------------------------------------- Swipe rows
  var swipe = null, openRow = null;
  function swW(row) {
    return parseFloat(getComputedStyle(row).getPropertyValue("--aui-swipe-w")) || 76;
  }
  function setRow(row, open) {
    var front = row.querySelector(":scope > .aui-swipe-front");
    if (front) {
      touch(front, "style");
      front.style.transition = "";
      front.style.transform = "";
    }
    A.own(row, "data-open", open ? "" : null);
    if (open) {
      if (openRow && openRow !== row) setRow(openRow, false);
      openRow = row;
    } else if (openRow === row) openRow = null;
  }
  function hoverDevice() {
    return window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  }
  document.addEventListener("pointerdown", function (e) {
    if (openRow && !openRow.contains(e.target)) setRow(openRow, false);
    if (e.pointerType === "mouse" && hoverDevice()) return;
    var front = e.target.closest && e.target.closest(".aui-swipe-front");
    if (!front) return;
    var row = front.parentElement;
    swipe = { row: row, front: front, id: e.pointerId, x0: e.clientX, y0: e.clientY, W: swW(row), base: row.hasAttribute("data-open") ? -swW(row) : 0, drag: false, x: 0 };
  });
  document.addEventListener(
    "pointermove",
    function (e) {
      if (!swipe || e.pointerId !== swipe.id) return;
      var dx = e.clientX - swipe.x0, dy = e.clientY - swipe.y0;
      if (!swipe.drag) {
        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) return void (swipe = null);
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
        swipe.drag = true;
        if (lp) clearTimeout(lp.t), (lp = null);
        try {
          swipe.front.setPointerCapture(e.pointerId);
        } catch (err) {}
      }
      var x = swipe.base + dx, W = swipe.W;
      if (x > 0) x = Math.sqrt(x) * 2;
      if (x < -W) x = -W - Math.sqrt(-W - x) * 3;
      swipe.x = x;
      touch(swipe.front, "style");
      swipe.front.style.transition = "none";
      swipe.front.style.transform = "translateX(" + x.toFixed(1) + "px)";
      e.preventDefault();
    },
    { passive: false },
  );
  function swipeEnd(e) {
    if (!swipe || e.pointerId !== swipe.id) return;
    var s = swipe;
    swipe = null;
    if (!s.drag) {
      if (s.row.hasAttribute("data-open") && e.type === "pointerup") {
        setRow(s.row, false); // a tap on an open row closes it
        suppressUntil = Date.now() + 350;
      }
      return;
    }
    suppressUntil = Date.now() + 350;
    var wasOpen = s.base < 0;
    setRow(s.row, wasOpen ? s.x < -s.W * 0.7 : s.x < -s.W * 0.3);
  }
  document.addEventListener("pointerup", swipeEnd);
  document.addEventListener("pointercancel", swipeEnd);

  // server-mode Seg radios have no shared `name` (see layout.tsx): keep one checked per control
  document.addEventListener(
    "change",
    function (e) {
      var r = e.target;
      if (!r || !r.hasAttribute || !r.hasAttribute("data-seg-radio") || !r.checked) return;
      var box = r.closest("fieldset");
      if (box)
        box.querySelectorAll("input[data-seg-radio]").forEach(function (o) {
          if (o !== r) o.checked = false;
        });
    },
    true,
  );

  // ---------------------------------------------------------------- clicks
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;
    // menu items / cancel inside the overlay
    if (layer && layer.contains(t)) {
      // a push link in a menu / info layer merges into the current hash like anywhere else
      var pl = t.closest("[data-aui-push]");
      if (pl) {
        e.preventDefault();
        closeLayer();
        openLink(pl);
        return;
      }
      if (t.closest("[data-aui-menu-close]") || t.closest("[data-aui-click]")) closeLayer();
      return;
    }
    var b = t.closest("[data-aui-menu-open]");
    if (b) {
      e.preventDefault();
      openMenu(b.getAttribute("data-aui-menu-open"), b, null);
      return;
    }
    b = t.closest("[data-aui-info]");
    if (b) return openInfo(b);
    b = t.closest("[data-tab-btn]");
    if (b) {
      var box = b.closest(".aui-tabs"), id = b.getAttribute("data-tab-btn");
      if (!box) return;
      if (box.__cur === id) window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      else {
        showTab(box, id);
        var o = {};
        o[tabKey(box)] = id;
        setHash(o, false);
      }
      return;
    }
    b = t.closest("[data-seg-btn]");
    if (b) {
      var sb = b.closest(".aui-segctl");
      if (sb) showSeg(sb, b.getAttribute("data-seg-btn"));
      return;
    }
    b = t.closest("[data-aui-push-back]");
    if (b) {
      var p = b.closest(".aui-push");
      if (p) pushBack(p);
      return;
    }
    if (t.classList && t.classList.contains("aui-push") && t.hasAttribute("data-open")) return pushBack(t); // drawer backdrop
    var link = t.closest("[data-aui-push]");
    if (link) {
      var inner = t.closest("a,button,input,select,textarea,label,summary,[data-aui-click],[data-aui-change]");
      if (inner && inner !== link && link.contains(inner)) return; // a control inside a tappable card handles itself
      e.preventDefault();
      openLink(link);
      return;
    }
    // a swipe action ran: close its row
    var act = t.closest(".aui-swipe-act");
    if (act) {
      var row = act.closest(".aui-swipe");
      setTimeout(function () {
        if (row) setRow(row, false);
      }, 200);
    }
  });
  document.addEventListener("keydown", function (e) {
    // Esc closes only the top layer: an open popover / <dialog> / details sheet / deck sheet above the sub-page wins
    // (the browser closes a native popover itself on this same key — the drawer under it must stay)
    var above = false;
    try {
      above = !!document.querySelector(":popover-open, dialog[open], .aui-qsheet[open], .aui-lb");
    } catch (err) {
      above = !!document.querySelector("dialog[open], .aui-qsheet[open], .aui-lb");
    }
    if (e.key === "Escape" && !above && !e.defaultPrevented && !layer && !document.querySelector(".aui-scrim, [data-aui=sheet]")) {
      var ps = q(".aui-push[data-open]:not([data-closing])");
      if (ps.length) pushBack(ps[ps.length - 1]);
    }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-aui-push][role=link]")) {
      e.preventDefault();
      openLink(e.target);
    }
  });

  // ---------------------------------------------------------------- after every render / hash change / resize
  function sync() {
    // full-screen Stage showing: the page itself stops scrolling
    var staged = q(".aui-stage").some(function (s) {
      return s.getClientRects().length > 0;
    });
    document.documentElement.classList.toggle("aui-staged", staged);
    q(".aui-stage").forEach(function (s) {
      cover(s);
    });
    // Dock: reserve its height in the page flow
    q(".aui-dock-slot").forEach(function (slot) {
      var d = slot.firstElementChild;
      if (!d || slot.closest(".aui-push") || wide()) return;
      var hgt = d.offsetHeight;
      if (hgt) {
        touch(slot, "style");
        slot.style.height = hgt + "px";
      }
    });
  }
  function applyAll(initial) {
    q(".aui-tabs").forEach(function (box) {
      if (!box.__cur) showTab(box, pickTab(box), true);
      else showTab(box, box.__cur, true); // re-assert on new buttons / panes
    });
    q(".aui-segctl[data-initial]").forEach(function (box) {
      if (!segBtns(box).length) return;
      var ids = segBtns(box).map(function (b) {
        return b.getAttribute("data-seg-btn");
      });
      // a link can pick the segment: #<seg name>=<id> (e.g. #tab=mine&mine-seg=stuck) — wins once, when the hash changes
      var nm = box.getAttribute("data-aui-seg"), hv = nm ? A.hash.get(nm) : null, want;
      if (hv && hv !== box.__hashSeen && ids.indexOf(hv) >= 0) (want = hv), (box.__hashSeen = hv);
      else want = box.__cur || (nm && ss("seg:" + nm)) || box.getAttribute("data-initial");
      if (ids.indexOf(want) < 0) want = ids[0];
      showSeg(box, want);
    });
    var h = parseHash();
    q(".aui-panel[data-aui-panel]").forEach(function (pn) {
      var id = pn.getAttribute("data-aui-panel"), sheet = pn.firstElementChild;
      if (!id || !sheet) return;
      var d = h[id];
      if ((d === "peek" || d === "half" || d === "full") && d !== sheet.getAttribute("data-detent") && !sheet.__raf) A.own(sheet, "data-detent", d);
    });
    syncPush(initial);
    sync();
  }
  A.after.push(applyAll);
  A.hash.on(function (h) {
    // #<seg name>=<id> picks a browser-mode segment (see the init pass)
    q(".aui-segctl[data-aui-seg]").forEach(function (box) {
      var nm = box.getAttribute("data-aui-seg"), want = nm && h[nm];
      if (want && want !== box.__cur && segBtns(box).some(function (b) {
        return b.getAttribute("data-seg-btn") === want;
      }))
        (box.__hashSeen = want), showSeg(box, want);
    });
    q(".aui-tabs").forEach(function (box) {
      var want = h[tabKey(box)];
      if (want && want !== box.__cur && tabBtns(box).some(function (b) {
        return b.getAttribute("data-tab-btn") === want;
      }))
        showTab(box, want);
    });
    q(".aui-panel[data-aui-panel]").forEach(function (pn) {
      var id = pn.getAttribute("data-aui-panel"), sheet = pn.firstElementChild, d = h[id];
      if (id && sheet && (d === "peek" || d === "half" || d === "full") && d !== sheet.getAttribute("data-detent")) setDetent(sheet, d);
    });
    syncPush(false);
  });
  window.addEventListener("resize", sync);
  if (wideMq.addEventListener) wideMq.addEventListener("change", sync);

  // grip tap: step through the detents
  document.addEventListener("click", function (e) {
    var g = e.target.closest && e.target.closest("[data-aui-panel-grip]");
    if (!g || wide()) return;
    var sheet = g.closest(".aui-panel-sheet");
    if (sheet) setDetent(sheet, nextDetent(sheet.getAttribute("data-detent") || "half"));
  });

  A.layout = {
    showTab: showTab,
    openMenu: openMenu,
    closeMenu: closeLayer,
    setDetent: setDetent,
    /** current value of the browser-mode <Seg name> (what client-map.js reads for Graph `steps`) */
    segValue: function (name) {
      var b = q('[data-aui-seg="' + String(name).replace(/"/g, '\\"') + '"]')[0];
      return (b && b.__cur) || ss("seg:" + name) || (b && b.getAttribute("data-initial")) || null;
    },
  };
})();
