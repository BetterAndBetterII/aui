// aui browser module: deck. Appended after client.js; uses window.__aui (see client.js).
// Decision cards (layout="card") and the Deck card flow. Everything here is view state of this browser:
// which card is on screen (#q=<id> + localStorage), optimistic "已选" / slide / next card, swipe to skip, keyboard,
// preview lightbox, the「其他意见」mode. Answers, skips and snoozes still go to the server as normal actions
// (client.js queues them with a client key, so a resend is never logged twice).
(function () {
  var A = window.__aui;
  if (!A) return;
  var T = A.T;
  var WIDE = function () {
    return window.innerWidth >= 1024;
  };
  var KEY = function (d) {
    return "aui-deck:" + A.base + ":" + d.getAttribute("data-aui-deck");
  };
  var S = {}; // deck id → { local: {cardId: state}, mine: {cardId: 1}, handled, cur, lastSt: {}, elseTimer }
  var byCid = {}; // client key → { d: deckId, id: cardId, kind }
  var entered = false; // the deck was opened by a hash change in this page (close = history.back)

  // ---------------------------------------------------------------- hash (keeps other keys, e.g. #tab=…)
  function hashGet() {
    var o = {};
    (location.hash || "").replace(/^#/, "").split("&").forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf("=");
      o[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1));
    });
    return o;
  }
  function hashSet(o, push) {
    var parts = [];
    for (var k in o) if (o[k] != null) parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(o[k]));
    var url = location.pathname + location.search + (parts.length ? "#" + parts.join("&") : "");
    if (push) history.pushState(history.state, "", url);
    else history.replaceState(history.state, "", url);
  }

  // ---------------------------------------------------------------- model
  function decks() {
    return A.root.querySelectorAll("[data-aui-deck]");
  }
  function deckOf(el) {
    return el && el.closest ? el.closest("[data-aui-deck]") : null;
  }
  /** a full re-render may morph the deck into another element (index-based morph): timers look it up again */
  function fresh(d) {
    if (d && d.isConnected) return d;
    var id = d && d.getAttribute("data-aui-deck");
    return id ? A.root.querySelector('[data-aui-deck="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]') : null;
  }
  function st(d) {
    var id = d.getAttribute("data-aui-deck");
    return S[id] || (S[id] = { local: {}, mine: {}, handled: 0, cur: null, lastSt: {}, inited: false });
  }
  function cards(d) {
    return d.querySelectorAll(".aui-deck-card");
  }
  function card(d, id) {
    var cs = cards(d);
    for (var i = 0; i < cs.length; i++) if (cs[i].getAttribute("data-aui-card") === id) return cs[i];
    return null;
  }
  function qcards(d) {
    var out = [], cs = cards(d);
    for (var i = 0; i < cs.length; i++) if (cs[i].getAttribute("data-kind") === "q") out.push(cs[i]);
    return out;
  }
  /** effective state of a question card: this browser's pending state wins over the server's */
  function eff(d, c) {
    var l = st(d).local[c.getAttribute("data-aui-card")];
    if (l === "sync" || l === "held" || l === "fail" || l === "done") return "done";
    if (l) return l; // skipped | later
    return c.getAttribute("data-st") || "open";
  }
  function isOpen(d, c) {
    var s = eff(d, c);
    return s === "open" || s === "skipped";
  }
  function left(d) {
    var n = 0, qs = qcards(d);
    for (var i = 0; i < qs.length; i++) if (isOpen(d, qs[i])) n++;
    return n;
  }
  function groupDone(d, g) {
    var qs = qcards(d);
    for (var i = 0; i < qs.length; i++) if (qs[i].getAttribute("data-group") === g && isOpen(d, qs[i])) return false;
    return true;
  }
  /** the card after `from` in this browser's pass: open ones in queue order (wrapping), then skipped ones, then the
   *  group's summary card when a group was just finished, then done / empty */
  function nextId(d, from, noInterlude) {
    var qs = qcards(d), fc = card(d, from), fi = -1, i;
    var fromKind = fc ? fc.getAttribute("data-kind") : "";
    var g = fc ? fc.getAttribute("data-group") || "" : "";
    if (fromKind === "interlude") {
      for (i = 0; i < qs.length; i++) if (qs[i].getAttribute("data-group") === g) fi = i;
    } else for (i = 0; i < qs.length; i++) if (qs[i] === fc) fi = i;
    var cand = null, n = qs.length;
    for (i = 1; i <= n && !cand; i++) {
      var c = qs[(fi + i + n) % n];
      if (c !== fc && eff(d, c) === "open") cand = c;
    }
    for (i = 1; i <= n && !cand; i++) {
      var c2 = qs[(fi + i + n) % n];
      if (c2 !== fc && eff(d, c2) === "skipped") cand = c2;
    }
    if (!cand && fc && fromKind === "q" && isOpen(d, fc)) cand = fc; // the only one left: show it again
    var cid = cand ? cand.getAttribute("data-aui-card") : null;
    // a group's summary card only after a group of ≥ 2 cards (a one-question project needs no summary; stopping
    // there after every answer would make each answer cost two taps); the last group still ends on its summary
    var gSize = 0;
    for (i = 0; i < qs.length; i++) if (qs[i].getAttribute("data-group") === g) gSize++;
    var minG = +d.getAttribute("data-min-interlude") || 2;
    if (!noInterlude && fromKind === "q" && g && card(d, "~" + g) && (!cand || cand.getAttribute("data-group") !== g) && groupDone(d, g) && (gSize >= minG || !cand)) return "~" + g;
    if (cid) return cid;
    if (st(d).handled && card(d, "~done")) return "~done";
    if (card(d, "~empty")) return "~empty";
    return card(d, "~done") ? "~done" : null;
  }
  function firstOpen(d) {
    var qs = qcards(d), i;
    for (i = 0; i < qs.length; i++) if (eff(d, qs[i]) === "open") return qs[i].getAttribute("data-aui-card");
    for (i = 0; i < qs.length; i++) if (eff(d, qs[i]) === "skipped") return qs[i].getAttribute("data-aui-card");
    return card(d, "~empty") ? "~empty" : card(d, "~done") ? "~done" : null;
  }

  // ---------------------------------------------------------------- view
  function shown(d) {
    return d.getAttribute("data-open") !== "hash" || WIDE() || d.hasAttribute("data-shown");
  }
  function apply(d) {
    var s = st(d), cur = s.cur, cs = cards(d), i;
    if (!card(d, cur)) cur = s.cur = firstOpen(d);
    A.own(d, "data-cur", cur);
    // re-assert this browser's attributes (a full re-render can morph another element into the deck)
    if (d.getAttribute("data-open") === "hash" && !!s.shown !== d.hasAttribute("data-shown")) A.own(d, "data-shown", s.shown ? "" : null);
    if ((s.from || null) !== d.getAttribute("data-from")) A.own(d, "data-from", s.from || null);
    for (i = 0; i < cs.length; i++) {
      var on = cs[i].getAttribute("data-aui-card") === cur;
      if (on !== cs[i].hasAttribute("data-on") || !(cs[i].__auiTouched && cs[i].__auiTouched["data-on"])) A.own(cs[i], "data-on", on ? "" : null);
    }
    var lines = d.querySelectorAll(".aui-deck-line");
    for (i = 0; i < lines.length; i++) A.own(lines[i], "data-on", lines[i].getAttribute("data-for") === cur ? "" : null);
    var segs = d.querySelectorAll(".aui-seg");
    for (i = 0; i < segs.length; i++) {
      var id = segs[i].getAttribute("data-seg"), l = s.local[id];
      A.own(segs[i], "data-cs", id === cur ? "cur" : l === "skipped" ? "todo" : l || null);
    }
    var rows = d.querySelectorAll("[data-aui-deck-go]");
    for (i = 0; i < rows.length; i++) {
      var rid = rows[i].getAttribute("data-aui-deck-go"), rl = s.local[rid];
      A.own(rows[i], "data-on", rid === cur ? "" : null);
      A.own(rows[i], "data-cs", rl === "sync" || rl === "held" || rl === "fail" || rl === "done" ? "done" : rl === "later" ? "later" : null);
    }
    var n = String(left(d)), ls = d.querySelectorAll("[data-aui-deck-left]");
    for (i = 0; i < ls.length; i++) if (ls[i].textContent !== n) ls[i].textContent = n;
    // nothing left: a default「继续（还剩 0 件）」reads wrong — mark the buttons so CSS shows「完成这一轮」instead
    var nx = d.querySelectorAll("[data-aui-deck-next]");
    for (i = 0; i < nx.length; i++) A.own(nx[i], "data-none", n === "0" ? "" : null);
  }
  function persist(d) {
    var cur = st(d).cur;
    try {
      if (cur && cur.charAt(0) !== "~") localStorage.setItem(KEY(d), cur);
    } catch (e) {}
    if (shown(d) && cur && cur.charAt(0) !== "~") {
      var h = hashGet();
      var visible = d.getClientRects().length > 0;
      if (h.q !== cur && visible && (d.getAttribute("data-open") !== "hash" || h.q != null || (WIDE() && st(d).moved))) {
        h.q = cur;
        hashSet(h);
      }
    }
  }
  function anim(c, kind) {
    if (!c) return;
    A.own(c, "data-cs", kind);
    clearTimeout(c.__auiAnim);
    c.__auiAnim = setTimeout(function () {
      A.own(c, "data-cs", null);
    }, 360);
  }
  /** show card `id` of deck d; how: "in" (next one floats up), "back" (undo: slides back), or nothing */
  function show(d, id, how) {
    var s = st(d);
    if (!id) return;
    if (how) s.moved = true; // a real move (pick, ↑↓, row tap): from now on the URL may carry #q= (persist)
    s.cur = id;
    var c = card(d, id);
    if (c) A.own(c, "style", null);
    apply(d);
    persist(d);
    if (how) anim(c, how);
    var q = c && c.querySelector(".aui-qcard");
    // a card that just slid in ignores taps for a moment: a finger still on its way to the old card's option
    // must not answer the new card (its options sit in the same place)
    if (q && how) {
      A.own(q, "data-guard", "");
      clearTimeout(q.__guardT);
      q.__guardT = setTimeout(function () {
        A.own(q, "data-guard", null);
      }, 500);
    }
    if (q) {
      A.own(q, "data-busy", null);
      A.own(q, "data-noting", null);
      var p = q.querySelectorAll("[data-picked]");
      for (var i = 0; i < p.length; i++) p[i].removeAttribute("data-picked");
    }
    if (c && WIDE()) {
      var row = d.querySelector('[data-aui-deck-go="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (row && row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
    }
  }
  /** the current card leaves to the left (a clone outside #aui-root, so a re-render can't disturb it) */
  function flyOut(d, fromTransform) {
    var c = card(d, st(d).cur);
    if (!c || !c.hasAttribute("data-on") || WIDE()) return;
    var r = c.getBoundingClientRect();
    if (!r.width) return;
    var x = c.cloneNode(true);
    x.className = "aui-deck-fx";
    x.removeAttribute("data-aui-card");
    x.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px;" + (fromTransform ? "transform:" + fromTransform + ";" : "");
    document.body.appendChild(x);
    void x.offsetWidth;
    x.classList.add("out");
    setTimeout(function () {
      x.remove();
    }, 300);
  }
  function advance(d, from, fly, fromTransform) {
    var nid = nextId(d, from);
    if (fly) flyOut(d, fromTransform);
    show(d, nid, "in");
  }

  // ---------------------------------------------------------------- banner, sync
  function banner(d, kind, text) {
    var b = d.querySelector(".aui-deck-banner");
    if (!b) return;
    A.own(b, "data-kind", kind || null);
    A.own(b, "data-text", text || null);
  }
  var lastSync = { inflight: 0, failed: [] };
  A.onSync.push(function (s) {
    lastSync = s;
    var ds = decks();
    for (var i = 0; i < ds.length; i++) syncView(ds[i]);
  });
  function syncView(d) {
    var s = st(d), mineFail = [], inflight = 0, i;
    for (i = 0; i < lastSync.failed.length; i++) {
      var m = byCid[lastSync.failed[i].cid];
      if (m && m.d === d.getAttribute("data-aui-deck")) mineFail.push(lastSync.failed[i]);
    }
    for (var cid in byCid) if (byCid[cid].d === d.getAttribute("data-aui-deck") && s.local[byCid[cid].id] === "sync") inflight++;
    // pending cards: sync → fail when the network gave up
    for (i = 0; i < mineFail.length; i++) {
      var mm = byCid[mineFail[i].cid];
      if (mm && s.local[mm.id] === "sync") s.local[mm.id] = "fail";
    }
    var sy = d.querySelector(".aui-deck-sync");
    if (sy) {
      A.own(sy, "data-state", mineFail.length ? "fail" : inflight || lastSync.inflight ? "sync" : null);
      A.own(sy, "data-n", mineFail.length ? T(mineFail.length + " not sent", mineFail.length + " 件") : null);
    }
    var b = d.querySelector(".aui-deck-banner");
    if (mineFail.length) {
      var what = mineFail[0].qtitle || mineFail[0].valueLabel || "";
      banner(d, "fail", T(mineFail.length + " not sent" + (what ? ": " + what : ""), mineFail.length + " 件没送到" + (what ? "：" + what : "")));
    } else if (b && b.getAttribute("data-kind") === "fail") banner(d, null);
    apply(d);
  }

  // ---------------------------------------------------------------- answered elsewhere
  function watchElsewhere(d) {
    var s = st(d), qs = qcards(d), i;
    for (i = 0; i < qs.length; i++) {
      var id = qs[i].getAttribute("data-aui-card"), now = qs[i].getAttribute("data-st") || "open", was = s.lastSt[id];
      s.lastSt[id] = now;
      if (now === "done" && s.local[id] && s.local[id] !== "skipped" && s.local[id] !== "held") s.local[id] = "done"; // server has ours: synced (held stays neutral until its window ends)
      // the server reopened a card we had answered (改答案 / reopen): forget our local answer so the card shows its options again
      if (was === "done" && now !== "done" && (s.local[id] === "done" || s.local[id] === "held")) {
        delete s.local[id];
        delete s.mine[id];
      }
      if (id !== s.cur || !shown(d) || was === undefined || was === now || now !== "done" || s.mine[id] || s.local[id]) continue;
      // the card on screen was answered on another device: say so, then turn the page
      var ans = qs[i].getAttribute("data-answer");
      banner(d, "else", T("You answered this one elsewhere" + (ans ? ": " + ans : ""), "你在别处答了这一张" + (ans ? "：" + ans : "")));
      clearTimeout(s.elseTimer);
      s.elseTimer = setTimeout(
        (function (d0, cid) {
          return function () {
            var dd = fresh(d0);
            if (!dd) return;
            var cur = st(dd).cur;
            var b = dd.querySelector(".aui-deck-banner");
            if (b && b.getAttribute("data-kind") === "else") banner(dd, null);
            if (cur === cid) advance(dd, cid, true);
          };
        })(d, id),
        1500,
      );
    }
  }

  // ---------------------------------------------------------------- open / close (phone: full screen layer)
  function setShown(d, on) {
    if (d.getAttribute("data-open") !== "hash") return;
    // a deck inside a hidden <Tab> can't show its full-screen layer: switch to that tab first (#q= from anywhere)
    if (on && A.layout && A.layout.showTab && !WIDE() && st(d).qChanged) {
      var pane = d.closest("[data-tab-id]"), box = pane && pane.closest(".aui-tabs");
      if (pane && box && !pane.hasAttribute("data-on")) A.layout.showTab(box, pane.getAttribute("data-tab-id"));
    }
    st(d).shown = !!on;
    A.own(d, "data-shown", on ? "" : null);
    document.documentElement.classList.toggle("aui-deck-lock", !!on && !WIDE());
  }
  function fromHash(initial) {
    var h = hashGet(), ds = decks();
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i], s = st(d);
      var target = h.q != null ? card(d, h.q) : null;
      s.qChanged = h.q != null && h.q !== s.lastQ; // first load counts: a link straight to a card (notification) opens it
      s.lastQ = h.q;
      s.from = h.from || null;
      A.own(d, "data-from", s.from);
      if (target) {
        setShown(d, true);
        var tid = h.q;
        if (target.getAttribute("data-kind") === "q" && target.getAttribute("data-st") === "done" && !s.local[tid]) {
          // a link to a card that was answered meanwhile: say so and move on
          s.cur = tid;
          s.lastSt[tid] = "open";
          apply(d);
          watchElsewhere(d);
        } else if (s.cur !== tid) show(d, tid, initial ? null : "in");
      } else if (h.q == null) setShown(d, false);
    }
  }
  function close(d) {
    if (d.getAttribute("data-open") !== "hash" || WIDE()) return;
    if (entered) {
      entered = false;
      history.back();
      return;
    }
    var h = hashGet();
    delete h.q;
    delete h.from;
    hashSet(h);
    setShown(d, false);
  }
  window.addEventListener("hashchange", function () {
    var h = hashGet();
    if (h.q != null) entered = true;
    fromHash(false);
  });

  // ---------------------------------------------------------------- render hook
  A.after.push(function (initial) {
    var ds = decks();
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i], s = st(d);
      if (!s.inited) {
        s.inited = true;
        var saved = null;
        try {
          saved = localStorage.getItem(KEY(d));
        } catch (e) {}
        var qs = qcards(d);
        for (var k = 0; k < qs.length; k++) s.lastSt[qs[k].getAttribute("data-aui-card")] = qs[k].getAttribute("data-st") || "open";
        var sc = saved && card(d, saved);
        s.cur = sc && isOpen(d, sc) ? saved : sc ? nextId(d, saved, true) : firstOpen(d);
        apply(d);
        fromHash(true);
        persist(d);
      } else {
        apply(d);
        watchElsewhere(d);
      }
      syncView(d);
    }
    void initial;
  });

  // ---------------------------------------------------------------- picks (optimistic), skip, snooze, undo
  function cardOfEl(el) {
    return el && el.closest ? el.closest(".aui-deck-card") : null;
  }
  // the undo toast went away: the card's bottom row moves back down (deck.css), so its options shift — ignore taps
  // on the shown card for a moment, a finger aimed at the old position must not hit the option that slid under it
  document.addEventListener("aui:utoast-off", function () {
    var qs = document.querySelectorAll(".aui-deck[data-shown] .aui-deck-card[data-on] .aui-qcard");
    for (var i = 0; i < qs.length; i++)
      (function (q) {
        A.own(q, "data-guard", "");
        clearTimeout(q.__guardT);
        q.__guardT = setTimeout(function () {
          A.own(q, "data-guard", null);
        }, 450);
      })(qs[i]);
  });
  A.beforeSend.push(function (el, payload) {
    var q = el.closest && el.closest(".aui-qcard");
    if (!q) return;
    var an = (el.getAttribute && (el.getAttribute("data-aui-name") || el.getAttribute("name"))) || "";
    if (/^reopen:|:reopen$/.test(an) || (el.hasAttribute && el.hasAttribute("data-aui-reopen"))) return; // stays on this card; the server re-opens it
    var form = q.querySelector(".aui-qform");
    if (payload.values) delete payload.values.attach; // only steers the send button (see the submit listener below)
    var dc = cardOfEl(el), d = deckOf(el);
    var isSkip = el.hasAttribute("data-aui-skip"), isLater = el.hasAttribute("data-aui-snooze");
    var sheet = el.closest(".aui-qsheet");
    if (sheet) sheet.removeAttribute("open");
    if (!dc || !d) {
      // a card on its own: show the pick at once; the server's re-render brings the decided state
      if (!isSkip && !isLater && form && el !== form) {
        el.setAttribute("data-picked", "");
        A.own(q, "data-busy", "");
      }
      return;
    }
    var s = st(d), id = dc.getAttribute("data-aui-card"), dkey = d.getAttribute("data-aui-deck");
    var t = q.querySelector("[data-part=title]");
    payload.qtitle = t ? t.textContent.trim().slice(0, 40) : id;
    byCid[payload.cid] = { d: dkey, id: id, kind: isSkip ? "skipped" : isLater ? "later" : "sync", until: Date.now() + (+(el.closest && el.closest("[data-aui-undo-ms]") || { getAttribute: function () { return 0; } }).getAttribute("data-aui-undo-ms") || 5000) };
    s.mine[id] = 1;
    s.handled++;
    A.own(q, "data-noting", null);
    if (isSkip || isLater) {
      s.local[id] = isSkip ? "skipped" : "later";
      if (s.cur === id) advance(d, id, true, el.__auiSwiped || null);
      el.__auiSwiped = null;
      return;
    }
    s.local[id] = "sync";
    if (el !== form) el.setAttribute("data-picked", "");
    A.own(q, "data-busy", "");
    apply(d);
    // 250 ms of「已选」, then the card slides out and the next one floats up (no project boundary: stop at the summary)
    setTimeout(function () {
      var dd = fresh(d);
      if (dd && st(dd).cur === id) advance(dd, id, true);
    }, 250);
  });
  A.afterSend.push(function (el, payload, res) {
    var m = byCid[payload.cid];
    if (!m) {
      var q = el && el.closest && el.closest(".aui-qcard");
      if (q && !res.ok) {
        A.own(q, "data-busy", null);
        var p = q.querySelector("[data-picked]");
        if (p) p.removeAttribute("data-picked");
      }
      return;
    }
    var d = A.root.querySelector('[data-aui-deck="' + m.d + '"]');
    if (!d) return;
    var s = st(d);
    if (res.ok) {
      // logged, but the Agent gets it only after the undo window: stay neutral ("held") until then, green = delivered
      if (s.local[m.id] === "sync" || s.local[m.id] === "fail") {
        var left = (m.until || 0) - Date.now();
        if (left > 0) {
          s.local[m.id] = "held";
          setTimeout(function () {
            if (s.local[m.id] === "held") (s.local[m.id] = "done"), syncView(d);
          }, left + 50);
        } else s.local[m.id] = "done";
      }
    } else if (res.queued) {
      // offline: stays in the outbox; the segment turns yellow via onSync
    } else if (s.local[m.id]) {
      // the server refused it (page changed, callback failed): the card is open again
      delete s.local[m.id];
      delete s.mine[m.id];
    }
    syncView(d);
  });
  A.onUndo.push(function (el, payload) {
    var m = byCid[payload.cid];
    if (!m) {
      var q = el && el.closest && el.closest(".aui-qcard");
      if (q) {
        A.own(q, "data-busy", null);
        var p = q.querySelector("[data-picked]");
        if (p) p.removeAttribute("data-picked");
      }
      return;
    }
    var d = A.root.querySelector('[data-aui-deck="' + m.d + '"]');
    if (!d) return;
    var s = st(d);
    delete s.local[m.id];
    delete s.mine[m.id];
    s.handled = Math.max(0, s.handled - 1);
    delete byCid[payload.cid];
    show(d, m.id, "back");
    syncView(d);
  });
  /** skip without a server action (no onSkip): this browser only */
  function localSkip(d, id, fromTransform) {
    var s = st(d);
    s.local[id] = "skipped";
    advance(d, id, true, fromTransform);
    A.utoast(T("Skipped: moved to the end", "跳过了，排到最后"), 5000, function () {
      delete s.local[id];
      show(d, id, "back");
      A.utoast(T("Back", "回来了"), 1500, null);
    });
  }
  function skipCurrent(d, fromTransform) {
    var id = st(d).cur, c = card(d, id);
    if (!c || c.getAttribute("data-kind") !== "q") return;
    var b = c.querySelector("[data-aui-skip]");
    if (b) {
      b.__auiSwiped = fromTransform || null;
      b.click();
    } else localSkip(d, id, fromTransform);
  }

  // ---------------------------------------------------------------- clicks
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;
    var b;
    if ((b = t.closest("[data-aui-deck-next]"))) {
      var d = deckOf(b);
      if (d) advance(d, st(d).cur, true);
      return;
    }
    if ((b = t.closest("[data-aui-deck-close]"))) {
      var d2 = deckOf(b);
      if (d2) close(d2);
      return;
    }
    if ((b = t.closest("[data-aui-deck-go]"))) {
      var d3 = deckOf(b);
      if (d3) show(d3, b.getAttribute("data-aui-deck-go"), "in");
      return;
    }
    if ((b = t.closest("[data-aui-deck-retry]"))) return A.flush();
    if ((b = t.closest("[data-aui-sheet-close]"))) {
      var sh = b.closest(".aui-qsheet");
      if (sh) sh.removeAttribute("open");
      return;
    }
    if ((b = t.closest("[data-aui-sheet-skip]"))) {
      var sh2 = b.closest(".aui-qsheet");
      if (sh2) sh2.removeAttribute("open");
      var d4 = deckOf(b), sk = b.closest(".aui-qcard") && b.closest(".aui-qcard").querySelector("[data-aui-skip]");
      if (sk) sk.click();
      else if (d4) localSkip(d4, st(d4).cur);
      return;
    }
    if ((b = t.closest("[data-aui-pv]"))) {
      e.preventDefault();
      return openLb(b.closest(".aui-qcard"), +b.getAttribute("data-aui-pv"));
    }
  });

  // ---------------------------------------------------------------- 其他意见 mode
  // the send button: note attached to an option = tapping that option (its confirm still asks); alone = value "other"
  document.addEventListener(
    "submit",
    function (e) {
      var f = e.target, sub = e.submitter;
      if (!f.classList || !f.classList.contains("aui-qform") || !sub || !sub.classList.contains("aui-qsend")) return;
      var ta = f.querySelector("textarea[name=note]"), att = f.querySelector("input[name=attach]:checked");
      var v = att ? att.value : "other";
      if (v !== "other") {
        e.preventDefault();
        e.stopImmediatePropagation();
        var ob = f.querySelector('.aui-qopt[value="' + (window.CSS && CSS.escape ? CSS.escape(v) : v) + '"]');
        if (ob)
          setTimeout(function () {
            ob.click();
          }, 0);
      } else if (!ta || !ta.value.trim()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (ta) ta.focus();
      }
    },
    true,
  );
  document.addEventListener("focusin", function (e) {
    var ta = e.target;
    if (!ta.matches || !ta.matches(".aui-qnote textarea")) return;
    var q = ta.closest(".aui-qcard");
    if (q && !q.hasAttribute("data-noting")) A.own(q, "data-noting", "");
    kb();
  });
  document.addEventListener("focusout", function (e) {
    var ta = e.target;
    if (!ta.matches || !ta.matches(".aui-qnote textarea")) return;
    setTimeout(function () {
      var q = ta.closest(".aui-qcard");
      if (!q) return;
      var a = document.activeElement;
      if (a && q.contains(a)) return;
      if (!ta.value.trim()) A.own(q, "data-noting", null);
      kb();
    }, 200);
  });
  // keep the note box above the on-screen keyboard (iOS does not shrink the layout viewport)
  function kb() {
    var vv = window.visualViewport;
    var h = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    var noting = !!document.querySelector(".aui-qcard[data-noting]");
    document.documentElement.style.setProperty("--aui-kb", noting && h > 80 ? h + "px" : "0px");
  }
  if (window.visualViewport) window.visualViewport.addEventListener("resize", kb);

  // ---------------------------------------------------------------- swipe left = skip (phone)
  var sw = null;
  document.addEventListener("pointerdown", function (e) {
    if (WIDE() || e.button > 0) return;
    var c = e.target.closest && e.target.closest(".aui-deck-card[data-on]");
    if (!c || c.getAttribute("data-kind") !== "q" || e.target.closest("textarea,input,select,summary,.aui-qthumbs,.aui-qsheet-body")) return;
    if (c.querySelector(".aui-qcard[data-busy], .aui-qcard[data-noting]")) return;
    sw = { c: c, d: deckOf(c), x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId };
  });
  document.addEventListener("pointermove", function (e) {
    if (!sw || e.pointerId !== sw.id) return;
    var dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (!sw.on) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) {
        if (Math.abs(dy) > 12) sw = null;
        return;
      }
      sw.on = true;
      sw.stamp = document.createElement("div");
      sw.stamp.className = "aui-deck-stamp";
      sw.stamp.textContent = T("Skip", "跳过");
    }
    sw.dx = dx < 0 ? dx : dx * 0.2;
    A.own(sw.c, "style", "transform:translateX(" + sw.dx + "px) rotate(" + sw.dx / 24 + "deg);transition:none");
    var q = sw.c.firstElementChild;
    if (q && sw.stamp.parentNode !== q) q.appendChild(sw.stamp);
    sw.stamp.style.opacity = String(Math.min(1, -sw.dx / (sw.c.clientWidth * 0.3)));
  });
  function swEnd(e) {
    if (!sw || (e && e.pointerId !== sw.id)) return;
    var s = sw;
    sw = null;
    if (!s.on) return;
    s.c.__auiNoClick = Date.now();
    if (s.stamp) s.stamp.remove();
    if (s.dx < -0.3 * s.c.clientWidth) {
      var tr = "translateX(" + s.dx + "px) rotate(" + s.dx / 24 + "deg)";
      A.own(s.c, "style", null);
      skipCurrent(s.d, tr);
    } else {
      A.own(s.c, "style", "transform:none;transition:transform 260ms cubic-bezier(.2,.9,.3,1.2)");
      setTimeout(function () {
        A.own(s.c, "style", null);
      }, 300);
    }
  }
  document.addEventListener("pointerup", swEnd);
  document.addEventListener("pointercancel", swEnd);
  // a swipe that started on a button must not also tap it
  document.addEventListener(
    "click",
    function (e) {
      var c = e.target.closest && e.target.closest(".aui-deck-card");
      if (e.isTrusted && c && c.__auiNoClick && Date.now() - c.__auiNoClick < 400) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );

  // ---------------------------------------------------------------- keyboard: 1/2/3 pick, S skip, L later, Z undo, ↑↓ move
  function activeDeck() {
    var ds = decks();
    for (var i = 0; i < ds.length; i++) if (shown(ds[i]) && ds[i].getClientRects().length) return ds[i];
    return null;
  }
  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    var qs0 = document.querySelector(".aui-qsheet[open]");
    if (qs0 && e.key === "Escape") {
      qs0.removeAttribute("open");
      e.preventDefault();
      return;
    }
    if (document.querySelector(".aui-lb, .aui-sheet, .aui-qsheet[open]")) return;
    var tg = e.target;
    if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) {
      if (e.key === "Escape" && tg.closest && tg.closest(".aui-qcard")) {
        tg.blur();
        A.own(tg.closest(".aui-qcard"), "data-noting", null);
      }
      return;
    }
    var d = activeDeck(), q, c;
    if (d) {
      c = card(d, st(d).cur);
      q = c && c.querySelector(".aui-qcard");
    } else {
      var all = A.root.querySelectorAll(".aui-qcard:not([data-chosen])");
      if (all.length === 1) q = all[0];
    }
    var k = e.key;
    if (/^[1-9]$/.test(k) && q && !q.hasAttribute("data-busy")) {
      var o = q.querySelector('.aui-qopt[data-i="' + (+k - 1) + '"]:not([disabled])');
      if (o) {
        e.preventDefault();
        o.click();
      }
    } else if ((k === "s" || k === "S") && d) {
      e.preventDefault();
      skipCurrent(d);
    } else if ((k === "l" || k === "L") && q) {
      var later = q.querySelector(".aui-qlater");
      if (later) {
        e.preventDefault();
        later.setAttribute("open", "");
      }
    } else if (k === "z" || k === "Z") {
      if (A.undo()) e.preventDefault();
    } else if ((k === "ArrowDown" || k === "ArrowUp" || k === "j" || k === "k") && d) {
      var qs = qcards(d), i = qs.indexOf(card(d, st(d).cur));
      var j = k === "ArrowDown" || k === "j" ? i + 1 : i - 1;
      if (i < 0) j = 0;
      if (qs[j]) {
        e.preventDefault();
        show(d, qs[j].getAttribute("data-aui-card"), "in");
      }
    }
  });

  // ---------------------------------------------------------------- preview lightbox
  function openLb(q, start) {
    if (!q) return;
    var thumbs = q.querySelectorAll("[data-aui-pv]");
    if (!thumbs.length) return;
    var box = q.querySelector(".aui-qthumbs");
    var pw = +box.getAttribute("data-pw") || 240, ph = +box.getAttribute("data-ph") || 260;
    var list = [];
    for (var i = 0; i < thumbs.length; i++) list.push(+thumbs[i].getAttribute("data-aui-pv"));
    var at = Math.max(0, list.indexOf(start));
    var lb = document.createElement("div");
    lb.className = "aui-lb";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");
    var X = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    var CL = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';
    var CR = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';
    var OK = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
    lb.innerHTML = '<div class="top"><button type="button" class="x" aria-label="' + T("Close", "关闭") + '">' + X + '</button><span class="ttl"></span><span class="rec"></span></div><div class="stage"><button type="button" class="nav l" aria-label="' + T("Previous", "上一个") + '">' + CL + '</button><div class="frame"></div><button type="button" class="nav r" aria-label="' + T("Next", "下一个") + '">' + CR + '</button></div><div class="dots"></div><div class="foot"><div class="sub"></div><button type="button" class="pick">' + OK + "<span></span></button></div>";
    document.body.appendChild(lb);
    document.documentElement.classList.add("aui-deck-lock");
    var frame = lb.querySelector(".frame"), stage = lb.querySelector(".stage");
    function opt(ix) {
      return q.querySelector('.aui-qopt[data-i="' + ix + '"]');
    }
    function render() {
      var ix = list[at], o = opt(ix), th = thumbs[at];
      var label = o ? A.labelOf(o) : String(ix + 1);
      lb.querySelector(".ttl").textContent = at + 1 + " / " + list.length + " · " + label;
      lb.querySelector(".rec").innerHTML = o && o.hasAttribute("data-rec") ? "<span>" + T("Suggested", "推荐") + "</span>" : "";
      var sub = o && o.querySelector(".aui-qsub");
      lb.querySelector(".sub").textContent = sub ? sub.textContent : "";
      lb.querySelector(".pick > span").textContent = T("Pick this: ", "选这个：") + label;
      lb.querySelector(".pick").disabled = !o || o.disabled;
      var dots = "";
      for (var k = 0; k < list.length; k++) dots += '<i class="' + (k === at ? "on" : "") + '"></i>';
      lb.querySelector(".dots").innerHTML = dots;
      lb.querySelector(".nav.l").disabled = at === 0;
      lb.querySelector(".nav.r").disabled = at === list.length - 1;
      frame.innerHTML = "";
      var img = th.querySelector(".aui-pv-img"), inn = th.querySelector(".aui-pv-in");
      var sw2 = stage.clientWidth - 96, sh = stage.clientHeight - 8;
      if (img) {
        var im = document.createElement("img");
        im.src = img.getAttribute("src");
        im.alt = "";
        im.style.maxHeight = sh + "px";
        frame.style.width = frame.style.height = "";
        frame.appendChild(im);
      } else if (inn) {
        var s = Math.max(0.5, Math.min(sw2 / pw, sh / ph, 1.6));
        var cl = inn.cloneNode(true);
        cl.className = "in";
        cl.style.cssText = "width:" + pw + "px;height:" + ph + "px;transform:scale(" + s + ")";
        frame.style.width = Math.round(pw * s) + "px";
        frame.style.height = Math.round(ph * s) + "px";
        frame.appendChild(cl);
      }
    }
    function go(k) {
      at = Math.max(0, Math.min(list.length - 1, at + k));
      render();
    }
    function shut() {
      lb.remove();
      document.removeEventListener("keydown", key, true);
      if (!document.querySelector(".aui-deck[data-shown]") || WIDE()) document.documentElement.classList.remove("aui-deck-lock");
    }
    function key(e) {
      if (e.key === "Escape") shut();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    }
    document.addEventListener("keydown", key, true);
    lb.querySelector(".x").onclick = shut;
    lb.querySelector(".nav.l").onclick = function () {
      go(-1);
    };
    lb.querySelector(".nav.r").onclick = function () {
      go(1);
    };
    lb.querySelector(".pick").onclick = function () {
      var o = opt(list[at]);
      shut();
      if (o) o.click(); // same submit as tapping the option (confirm sheets still ask)
    };
    var sx = null;
    stage.addEventListener("pointerdown", function (e) {
      sx = e.clientX;
    });
    stage.addEventListener("pointerup", function (e) {
      if (sx == null) return;
      var dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    });
    render();
  }
  A.openPreview = openLb;
})();
