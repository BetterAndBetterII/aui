// aui browser module: boards (<Board>, <BoardDeck>). Appended after client.js; uses window.__aui (see client.js).
// View state only: which pane of a deck is showing (and the drill / back animation from the tapped box), the drawing /
// outline mode, the layer filter, the tools panel, full screen, print and SVG export. Taps on boxes come from
// client-map.js as "aui:tap" events (it owns the pan & zoom gestures); detail drawers are <Push> (client-layout.js).
(function () {
  // ---------------------------------------------------------------- pure helpers (tests load them via window.__auiBoardMath)
  var M = {
    /** root → … → id, following parents (stops at loops) */
    chain: function (parents, id) {
      var out = [id], p = parents[id], guard = 0;
      while (p && guard++ < 32 && out.indexOf(p) < 0) out.unshift(p), (p = parents[p]);
      return out;
    },
    /** how `to` relates to `from`: "down" (to is inside from), "up" (to contains from), "side" (anything else) */
    relation: function (parents, from, to) {
      if (!from || from === to) return "side";
      if (M.chain(parents, to).indexOf(from) >= 0) return "down";
      if (M.chain(parents, from).indexOf(to) >= 0) return "up";
      return "side";
    },
    /** phones start in the outline when the drawing would shrink below `min` (default half) of its size ("auto") */
    pickMode: function (pref, boardW, viewW, min) {
      if (pref === "board" || pref === "outline") return pref;
      if (!boardW || !viewW || viewW >= 1024) return "board";
      return (viewW - 24) / boardW < (min || 0.5) ? "outline" : "board";
    },
    /** replace var(--x) / var(--x, fallback) with get("--x") (for a standalone SVG file) */
    resolveVars: function (s, get) {
      for (var k = 0; k < 4 && s.indexOf("var(--") >= 0; k++)
        s = s.replace(/var\((--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, function (_, name, fb) {
          var v = get(name);
          return v ? v : fb != null ? fb.trim() : "currentColor";
        });
      return s;
    },
    /** "detail=gw" → ["detail", "gw"] */
    kv: function (s) {
      var i = String(s || "").indexOf("=");
      return i < 0 ? null : [s.slice(0, i), s.slice(i + 1)];
    },
    /** transform-origin (px, inside the stage) for a point in client coordinates */
    origin: function (rect, x, y) {
      if (!rect || x == null) return null;
      return [Math.round(Math.max(0, Math.min(rect.width, x - rect.left))), Math.round(Math.max(0, Math.min(rect.height, y - rect.top)))];
    },
  };
  window.__auiBoardMath = M;

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var KEY = "aui:" + A.base + ":bd:";
  function ss(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(KEY + k);
      if (v === null) sessionStorage.removeItem(KEY + k);
      else sessionStorage.setItem(KEY + k, v);
    } catch (e) {}
    return null;
  }
  function q(sel, el) {
    return Array.prototype.slice.call((el || A.root).querySelectorAll(sel));
  }
  function esc(s) {
    return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&");
  }
  function hashSet(o, push) {
    if (A.hash) A.hash.set(o, push);
  }
  function hashGet(k) {
    return A.hash ? A.hash.get(k) : null;
  }

  // ---------------------------------------------------------------- decks
  function keyOf(deck) {
    return deck.getAttribute("data-bd-deck") || "board";
  }
  function panes(deck) {
    return q(":scope > .bd-stage > .bd-pane", deck);
  }
  function pane(deck, id) {
    return id ? deck.querySelector(':scope > .bd-stage > .bd-pane[data-pane="' + esc(id) + '"]') : null;
  }
  function parents(deck) {
    if (deck.__par) return deck.__par;
    var o = {};
    panes(deck).forEach(function (p) {
      var par = p.getAttribute("data-parent");
      if (par) o[p.getAttribute("data-pane")] = par;
    });
    return (deck.__par = o);
  }
  function show(deck, id) {
    var el = pane(deck, id);
    if (!el) return false;
    deck.__cur = id;
    A.own(deck, "data-cur", id);
    A.own(deck, "data-curkind", el.getAttribute("data-kind"));
    panes(deck).forEach(function (p) {
      A.own(p, "data-on", p === el ? "" : null);
    });
    q(":scope > .bd-crumbset > .bd-crumbs", deck).forEach(function (c) {
      A.own(c, "data-on", c.getAttribute("data-for") === id ? "" : null);
    });
    var root = M.chain(parents(deck), id)[0];
    q("[data-bd-view]", deck).forEach(function (b) {
      A.own(b, "aria-selected", b.getAttribute("data-bd-view") === root ? "true" : "false");
    });
    q(".bd-jump-t", deck).forEach(function (t) {
      A.own(t, "data-on", t.getAttribute("data-for") === id ? "" : null);
    });
    q("[data-bd-jump-go]", deck).forEach(function (b) {
      A.own(b, "aria-checked", b.getAttribute("data-bd-jump-go") === id ? "true" : "false");
    });
    var pz = el.querySelector(".aui-pz"), zb = deck.querySelector(".bd-zoombar");
    if (zb) A.own(zb, "data-zoom-for", pz && pz.id ? pz.id : null);
    return true;
  }
  function animate(deck, fromEl, toEl, dir, org) {
    if (!fromEl || fromEl === toEl || reduce) return;
    var o = org ? org[0] + "px " + org[1] + "px" : "50% 50%";
    clearTimeout(deck.__animT);
    panes(deck).forEach(function (p) {
      if (p.hasAttribute("data-anim")) A.own(p, "data-anim", null), (p.style.transformOrigin = "");
    });
    fromEl.style.transformOrigin = o;
    toEl.style.transformOrigin = o;
    A.own(fromEl, "data-anim", "out-" + dir);
    A.own(toEl, "data-anim", "in-" + dir);
    deck.__animT = setTimeout(function () {
      [fromEl, toEl].forEach(function (p) {
        A.own(p, "data-anim", null);
        p.style.transformOrigin = "";
      });
    }, 500);
  }
  /** show pane `to`: o.origin = [clientX, clientY] of the tap (drill zooms from there), o.dir, o.push (history entry),
   *  o.hash === false (the hash already says so) */
  function go(deck, to, o) {
    o = o || {};
    var from = deck.__cur;
    if (!to || to === from || !pane(deck, to)) return false;
    var par = parents(deck), dir = o.dir || M.relation(par, from, to);
    var stage = deck.querySelector(".bd-stage"), rect = stage && stage.getBoundingClientRect();
    var org = o.origin ? M.origin(rect, o.origin[0], o.origin[1]) : null;
    deck.__org = deck.__org || {};
    if (dir === "down") {
      if (org) deck.__org[to] = org;
    } else if (dir === "up") org = deck.__org[from] || org;
    var fromEl = pane(deck, from);
    show(deck, to);
    animate(deck, fromEl, pane(deck, to), dir, org);
    closeTools(deck);
    ss("cur:" + keyOf(deck), to);
    if (o.hash !== false) {
      var h = {};
      h[keyOf(deck)] = to === deck.getAttribute("data-initial") && !o.keep ? null : to;
      // history entries this deck pushed, newest last: Back / 返回上层 can pop the drill it undoes
      if (o.push) (deck.__hist = deck.__hist || []).push(from + ">" + to);
      hashSet(h, !!o.push);
    }
    return true;
  }
  /** 返回上层 / Esc: the parent pane. When the newest history entry is the drill from that parent, pop it (so
   *  browser Back stays in step); otherwise replace the entry (e.g. after a jump-list hop). */
  function up(deck) {
    var cur = deck.__cur, p = cur && parents(deck)[cur], hist = deck.__hist || [];
    if (!p) return false;
    if (hist.length && hist[hist.length - 1] === p + ">" + cur && history.state && history.state.aui) {
      history.back();
      return true;
    }
    return go(deck, p, { dir: "up", push: false });
  }
  function setMode(deck, mode, remember) {
    A.own(deck, "data-mode", mode);
    q("[data-bd-mode]", deck).forEach(function (b) {
      A.own(b, "aria-pressed", b.getAttribute("data-bd-mode") === mode ? "true" : "false");
    });
    if (remember) ss("mode:" + keyOf(deck), mode);
  }
  function setLayer(root, id, push) {
    var b = root.querySelector('[data-bd-layer="' + esc(id) + '"]');
    if (!b) return;
    var ch = b.hasAttribute("data-changes");
    A.own(root, "data-layer", ch ? null : id);
    A.own(root, "data-changes", ch ? "" : null);
    q("[data-bd-layer]", root).forEach(function (x) {
      if (x.closest(".bd-root") === root) A.own(x, "aria-pressed", x === b ? "true" : "false");
    });
    root.__layer = id;
    var k = root.getAttribute("data-bd-deck");
    if (k) {
      ss("layer:" + k, id);
      if (push !== undefined) {
        var h = {};
        h[k + "-layer"] = id === firstLayer(root) ? null : id;
        hashSet(h, false);
      }
    }
  }
  function firstLayer(root) {
    var b = root.querySelector("[data-bd-layer]:not([data-changes])") || root.querySelector("[data-bd-layer]");
    return b ? b.getAttribute("data-bd-layer") : null;
  }
  function closeTools(deck) {
    closeJump(deck);
    var t = deck.querySelector(".bd-tools"), b = deck.querySelector("[data-bd-tools]");
    if (t && t.hasAttribute("data-open")) A.own(t, "data-open", null);
    if (b) A.own(b, "aria-expanded", "false");
  }
  /** the jump menu: open it (focus = put the keyboard on the current row), close it (focus = back to the trigger) */
  function openJump(deck, focus) {
    var m = deck.querySelector(".bd-jm"), b = deck.querySelector("[data-bd-jump]");
    if (!m) return;
    A.own(m, "data-align", null);
    A.own(m, "data-open", "");
    if (b) A.own(b, "aria-expanded", "true");
    // a trigger near the right edge (e.g. on a content pane): hang the menu from its right edge instead
    var r = m.getBoundingClientRect();
    if (r.right > (window.innerWidth || document.documentElement.clientWidth) - 8 && getComputedStyle(m).position === "absolute") A.own(m, "data-align", "end");
    var cur = m.querySelector('[aria-checked="true"]') || m.querySelector("[data-bd-jump-go]");
    if (cur) {
      if (cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
      if (focus) cur.focus();
    }
  }
  function closeJump(deck, focus) {
    var m = deck && deck.querySelector(".bd-jm[data-open]"), b = deck && deck.querySelector("[data-bd-jump]");
    if (!m) return false;
    A.own(m, "data-open", null);
    if (b) {
      A.own(b, "aria-expanded", "false");
      if (focus) b.focus();
    }
    return true;
  }

  function initDeck(deck) {
    var k = keyOf(deck), ids = panes(deck).map(function (p) {
      return p.getAttribute("data-pane");
    });
    deck.__par = null;
    if (!deck.__init) {
      deck.__init = true;
      var want = hashGet(k) || ss("cur:" + k) || deck.getAttribute("data-initial");
      if (ids.indexOf(want) < 0) want = deck.getAttribute("data-initial") || ids[0];
      deck.__cur = null;
      show(deck, want);
      // restored from this tab's memory: put it in the URL too, so later hash changes (a drawer) don't jump away
      if (want !== deck.getAttribute("data-initial") && hashGet(k) !== want) {
        var hh = {};
        hh[k] = want;
        hashSet(hh, false);
      }
      // layer: link > remembered > first
      var lw = hashGet(k + "-layer") || ss("layer:" + k);
      if (lw && deck.querySelector('[data-bd-layer="' + esc(lw) + '"]')) setLayer(deck, lw);
      // mode: remembered > phone rule
      var mode = ss("mode:" + k);
      if (mode !== "board" && mode !== "outline") {
        // decided once, by the board on screen first: would it shrink below half size?
        var stage = deck.querySelector(".bd-stage"), first = pane(deck, deck.__cur);
        mode = M.pickMode(deck.getAttribute("data-phone"), first ? +first.getAttribute("data-bd-w") || 0 : 0, stage ? stage.clientWidth : innerWidth);
      }
      setMode(deck, mode, false);
    } else {
      // a re-render: keep showing what this browser shows
      if (deck.__cur && ids.indexOf(deck.__cur) >= 0) show(deck, deck.__cur);
      else show(deck, deck.getAttribute("data-initial") || ids[0]);
      setMode(deck, deck.getAttribute("data-mode") || "board", false);
      if (deck.__layer) setLayer(deck, deck.__layer);
    }
  }
  function initBoard(b) {
    if (b.__init) {
      if (b.__layer) setLayer(b, b.__layer);
      return;
    }
    b.__init = true;
  }
  A.after.push(function () {
    q(".bd-deck").forEach(initDeck);
    q(".bd-board").forEach(initBoard);
  });
  if (A.hash)
    A.hash.on(function (h) {
      q(".bd-deck").forEach(function (deck) {
        var k = keyOf(deck), want = h[k] || deck.getAttribute("data-initial");
        if (want && want !== deck.__cur && pane(deck, want)) {
          var dir = M.relation(parents(deck), deck.__cur, want), hist = deck.__hist || [];
          // browser Back over one of our pushed entries
          if (hist.length && hist[hist.length - 1] === want + ">" + deck.__cur) hist.pop();
          go(deck, want, { dir: dir, hash: false });
        }
        var lw = h[k + "-layer"];
        if (lw && lw !== deck.__layer && deck.querySelector('[data-bd-layer="' + esc(lw) + '"]')) setLayer(deck, lw);
      });
    });

  // ---------------------------------------------------------------- taps on boxes (from client-map.js) and keys
  function activate(el, pt) {
    var deck = el.closest(".bd-deck");
    var drill = el.getAttribute("data-drill");
    if (drill && deck && pane(deck, drill)) {
      if (!pt) {
        var r = el.getBoundingClientRect();
        pt = [r.left + r.width / 2, r.top + r.height / 2];
      }
      go(deck, drill, { origin: pt, dir: "down", push: true });
      return true;
    }
    var d = M.kv(el.getAttribute("data-detail"));
    if (d) {
      var o = {};
      o[d[0]] = d[1];
      hashSet(o, true);
      return true;
    }
    var href = el.getAttribute("data-href");
    if (href) {
      window.open(href, "_blank", "noopener");
      return true;
    }
    return false;
  }
  document.addEventListener("aui:tap", function (e) {
    var el = e.target && e.target.closest && e.target.closest("[data-tap]");
    if (el && el.closest(".bd-root")) activate(el, e.detail ? [e.detail.x, e.detail.y] : null);
  });
  // pan & zoom surfaces swallow clicks only when they move; a plain click (mouse / pen without client-map) still works
  document.addEventListener("keydown", function (e) {
    var t = e.target;
    if ((e.key === "Enter" || e.key === " ") && t && t.matches && t.matches(".bd-svg [data-tap]")) {
      e.preventDefault();
      activate(t, null);
      return;
    }
    if (e.key !== "Escape" || e.defaultPrevented) return;
    // Esc closes the top layer only: drawers, dialogs, menus first (client-layout.js handles those)
    if (document.querySelector(".aui-push[data-open]:not([data-closing]), .aui-layer, dialog[open], .aui-scrim, [data-aui=sheet]")) return;
    var decks = q(".bd-deck").filter(function (d) {
      return d.getClientRects().length > 0;
    });
    for (var i = 0; i < decks.length; i++) {
      if (closeJump(decks[i], true)) {
        e.preventDefault();
        return;
      }
      var t2 = decks[i].querySelector(".bd-tools[data-open]");
      if (t2) {
        closeTools(decks[i]);
        return;
      }
      if (up(decks[i])) {
        e.preventDefault();
        return;
      }
      if (document.fullscreenElement === decks[i]) return;
      if (decks[i].hasAttribute("data-full")) {
        A.own(decks[i], "data-full", null);
        return;
      }
    }
  });

  document.addEventListener("keydown", function (e) {
    var t = e.target, l = t && t.closest && t.closest(".bd-jump-l");
    if (!l) return;
    var deck = l.closest(".bd-deck");
    if (t.matches("[data-bd-jump]") && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      return openJump(deck, true);
    }
    if (!t.matches("[data-bd-jump-go]")) return;
    if (e.key === "Tab") return closeJump(deck, false);
    var items = q("[data-bd-jump-go]", l), i = items.indexOf(t), j = -1;
    if (e.key === "ArrowDown") j = (i + 1) % items.length;
    else if (e.key === "ArrowUp") j = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = items.length - 1;
    if (j < 0) return;
    e.preventDefault();
    items[j].focus();
  });

  // ---------------------------------------------------------------- buttons
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var deck = t.closest(".bd-deck"), root = t.closest(".bd-root");
    // a click outside a jump menu closes it
    q(".bd-jm[data-open]").forEach(function (m) {
      if (!m.closest(".bd-jump-l").contains(t)) closeJump(m.closest(".bd-deck"), false);
    });
    if (!root) {
      // a click outside closes an open tools panel
      q(".bd-tools[data-open]").forEach(function (x) {
        closeTools(x.closest(".bd-deck"));
      });
      return;
    }
    var b = t.closest("[data-bd-layer]");
    if (b) return setLayer(root, b.getAttribute("data-bd-layer"), true);
    if (!deck) return;
    if (!t.closest(".bd-tools") && !t.closest("[data-bd-tools]")) closeTools(deck);
    b = t.closest("[data-bd-jump]");
    if (b) {
      if (deck.querySelector(".bd-jm[data-open]")) closeJump(deck, false);
      else openJump(deck, e.detail === 0);
      return;
    }
    b = t.closest("[data-bd-jump-go]");
    if (b) {
      var to = b.getAttribute("data-bd-jump-go");
      closeJump(deck, false);
      if (to !== deck.__cur) go(deck, to, { push: true });
      else closeTools(deck);
      return;
    }
    b = t.closest("[data-bd-view]");
    if (b) {
      var v = b.getAttribute("data-bd-view");
      if (v === deck.__cur) return;
      var rel = M.relation(parents(deck), deck.__cur, v);
      go(deck, v, { dir: rel === "up" ? "up" : "side", push: false });
      return;
    }
    b = t.closest("[data-bd-go]");
    if (b) {
      var r = b.getBoundingClientRect();
      e.preventDefault();
      go(deck, b.getAttribute("data-bd-go"), { origin: [r.left + r.width / 2, r.top + r.height / 2], push: true });
      return;
    }
    if (t.closest("[data-bd-up]")) return up(deck);
    b = t.closest("[data-bd-mode]");
    if (b) return setMode(deck, b.getAttribute("data-bd-mode"), true);
    b = t.closest("[data-bd-tools]");
    if (b) {
      var tl = deck.querySelector(".bd-tools"), open = !tl.hasAttribute("data-open");
      A.own(tl, "data-open", open ? "" : null);
      A.own(b, "aria-expanded", open ? "true" : "false");
      return;
    }
    if (t.closest("[data-bd-full]")) return toggleFull(deck);
    if (t.closest("[data-bd-print]")) {
      closeTools(deck);
      if (deck.getAttribute("data-mode") === "outline") setMode(deck, "board", false);
      setTimeout(function () {
        window.print();
      }, 50);
      return;
    }
    if (t.closest("[data-bd-svg]")) {
      closeTools(deck);
      download(deck);
      return;
    }
  });

  function toggleFull(deck) {
    closeTools(deck);
    if (document.fullscreenElement) return document.exitFullscreen && document.exitFullscreen();
    if (deck.hasAttribute("data-full")) return A.own(deck, "data-full", null);
    var p = deck.requestFullscreen ? deck.requestFullscreen() : null;
    if (p && p.catch)
      p.catch(function () {
        A.own(deck, "data-full", "");
      });
    else if (!p) A.own(deck, "data-full", "");
  }

  // ---------------------------------------------------------------- SVG export (what is on screen: current layer)
  var TEXT_CSS = ".bd-l{font-size:12px}.bd-zt{fill:var(--bd-zone-ink);font-size:12px;font-weight:500}.bd-ct{fill:var(--bd-ink);font-size:11px;font-weight:500}.bd-lg{fill:var(--bd-muted);font-size:12px}.bd-cc{fill:var(--bd-green);font-size:13px;font-weight:600}.bd-h{fill:var(--bd-ink);font-size:18px;font-weight:700}.bd-hs{fill:var(--bd-muted);font-size:13px}.bd-av{fill:#fff;font-size:9.5px;font-weight:700}";
  function svgString(deckOrRoot) {
    var p = deckOrRoot.classList.contains("bd-deck") ? pane(deckOrRoot, deckOrRoot.__cur) : deckOrRoot;
    var svg = p && p.querySelector("svg.bd-svg");
    if (!svg) return null;
    var clone = svg.cloneNode(true);
    var a = svg.querySelectorAll("*"), b = clone.querySelectorAll("*"), drop = [];
    for (var i = 0; i < a.length; i++) {
      var el = a[i];
      if (!el.matches(".bd-n, .bd-e, .bd-z, .bd-cap, g.bd-legend")) continue;
      var cs = getComputedStyle(el);
      if (cs.display === "none") drop.push(b[i]);
      else if (+cs.opacity < 1) b[i].setAttribute("opacity", cs.opacity);
    }
    drop.forEach(function (x) {
      x.remove();
    });
    q("[data-tap]", clone).forEach(function (x) {
      ["data-tap", "tabindex", "role", "data-drill", "data-detail", "data-href"].forEach(function (n) {
        x.removeAttribute(n);
      });
    });
    var st = document.createElementNS("http://www.w3.org/2000/svg", "style");
    st.textContent = TEXT_CSS;
    clone.insertBefore(st, clone.firstChild);
    clone.setAttribute("font-family", getComputedStyle(svg).fontFamily);
    clone.removeAttribute("id");
    var rcs = getComputedStyle(document.documentElement);
    var s = new XMLSerializer().serializeToString(clone);
    s = M.resolveVars(s, function (n) {
      return rcs.getPropertyValue(n).trim();
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + s;
  }
  function download(deck) {
    var s = svgString(deck);
    if (!s) return;
    var cur = pane(deck, deck.__cur);
    var name = ((deck.getAttribute("data-title") || document.title || "board") + (cur ? " · " + cur.getAttribute("aria-label") : "")).replace(/[\\/:*?"<>|]+/g, " ").trim();
    var url = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = name + ".svg";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  }

  A.board = { go: go, up: up, setMode: setMode, setLayer: setLayer, svg: svgString, current: function (deck) {
    return (deck || A.root.querySelector(".bd-deck") || {}).__cur;
  } };
})();
