// aui browser module: calendar (MonthView). Appended after client-layout.js; uses window.__aui (see client.js).
// View state only: which month is showing and which day is picked, per view `name` — kept in memory, sessionStorage
// and the URL hash (`#day=2026-12-04`, replaceState: no history entries). Nothing here talks to the server; a page's
// `onPick` makes each day an ordinary data-aui-click button that client.js sends as usual.
(function () {
  // pure helpers — tests load this file without a page and check them (window.__auiCalMath)
  function addMonths(m, n) {
    var i = +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) + n;
    var mm = (i % 12) + 1;
    return Math.floor(i / 12) + "-" + (mm < 10 ? "0" : "") + mm;
  }
  function addDays(k, n) {
    var t = Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) + n * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  }
  /** hash / stored value → { m: "YYYY-MM", s: "YYYY-MM-DD" | null }, or null */
  function parseVal(v) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v || "")) return { m: v.slice(0, 7), s: v };
    if (/^\d{4}-\d{2}$/.test(v || "")) return { m: v, s: null };
    return null;
  }
  window.__auiCalMath = { addMonths: addMonths, addDays: addDays, parseVal: parseVal };

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root;
  var KEY = "aui:" + A.base + ":mv:";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var mem = {}; // view name → { m, s, seen } (seen = the hash value already applied)
  var swallowUntil = 0; // the click that ends a swipe must not pick the day under the finger

  function ss(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(KEY + k);
      sessionStorage.setItem(KEY + k, v);
    } catch (e) {}
    return null;
  }
  function q(sel, el) {
    return Array.prototype.slice.call((el || root).querySelectorAll(sel));
  }
  function nameOf(box) {
    return box.getAttribute("data-aui-mv") || "day";
  }
  function monthIds(box) {
    return q(".aui-mv-month", box).map(function (p) {
      return p.getAttribute("data-mv-month");
    });
  }
  function pane(box, m) {
    return box.querySelector('.aui-mv-month[data-mv-month="' + m + '"]');
  }
  /** a browser-owned attribute: only touch the DOM when it differs or the server may still own it */
  function set(el, name, val) {
    if (el.getAttribute(name) !== val || !(el.__auiTouched && el.__auiTouched[name])) A.own(el, name, val);
  }
  /** the day picked when a month is opened without a day: today if it is in that month, else its first day with events */
  function firstDay(box, m) {
    var t = box.getAttribute("data-today") || "";
    if (t.slice(0, 7) === m) return t;
    var p = pane(box, m);
    return (p && p.getAttribute("data-first")) || null;
  }

  function stateOf(box) {
    var nm = nameOf(box), ids = monthIds(box), st = mem[nm];
    var hv = A.hash ? A.hash.get(nm) : null, p = parseVal(hv);
    // a link / Back put a new value in the hash: it wins once
    if (p && ids.indexOf(p.m) >= 0 && (!st || hv !== st.seen)) st = mem[nm] = { m: p.m, s: p.s, seen: hv };
    if (!st) {
      var saved = null;
      try {
        saved = JSON.parse(ss(nm) || "null");
      } catch (e) {}
      if (saved && ids.indexOf(saved.m) >= 0) st = { m: saved.m, s: saved.s || null, seen: hv };
      else st = { m: box.getAttribute("data-initial"), s: box.getAttribute("data-sel") || null, seen: hv };
      mem[nm] = st;
    }
    if (ids.indexOf(st.m) < 0) {
      st.m = box.getAttribute("data-initial");
      st.s = box.getAttribute("data-sel") || null;
    }
    if (st.s && st.s.slice(0, 7) !== st.m) st.s = null;
    return st;
  }

  function apply(box, st, anim) {
    var ids = monthIds(box), today = box.getAttribute("data-today") || "";
    var cur = pane(box, st.m);
    q(".aui-mv-month", box).forEach(function (p) {
      var on = p === cur;
      set(p, "data-on", on ? "" : null);
      if (on && anim && !reduce) {
        A.own(p, "data-anim", null);
        void p.offsetWidth; // restart the animation
        A.own(p, "data-anim", anim);
      }
    });
    q(".aui-mv-title", box).forEach(function (t) {
      set(t, "data-on", t.getAttribute("data-mv-title") === st.m ? "" : null);
    });
    var want = st.s && cur ? cur.querySelector('.aui-mv-c[data-mv-date="' + st.s + '"]:not([data-out])') : null;
    q('.aui-mv-c[aria-pressed="true"]', box).forEach(function (c) {
      if (c !== want) set(c, "aria-pressed", "false");
    });
    if (want) set(want, "aria-pressed", "true");
    // the day's rows (or the empty-day / nothing-picked placeholder)
    var days = q(".aui-mv-day", box), hit = false;
    days.forEach(function (d) {
      if (st.s && d.getAttribute("data-mv-day") === st.s) hit = true;
    });
    days.forEach(function (d) {
      var k = d.getAttribute("data-mv-day");
      set(d, "data-on", (st.s ? (hit ? k === st.s : k === "") : k === "-") ? "" : null);
    });
    if (st.s && !hit && want) {
      var lab = box.querySelector(".aui-mv-label");
      if (lab) set(lab, "data-label", want.getAttribute("aria-label") || st.s);
    }
    var i = ids.indexOf(st.m);
    q("[data-mv-step]", box).forEach(function (b) {
      var dis = +b.getAttribute("data-mv-step") < 0 ? i <= 0 : i >= ids.length - 1;
      set(b, "disabled", dis ? "" : null);
    });
    q("[data-mv-today]", box).forEach(function (b) {
      set(b, "hidden", st.m === today.slice(0, 7) && st.s === today ? "" : null);
    });
  }

  function save(box, st) {
    var nm = nameOf(box), v = st.s || st.m;
    ss(nm, JSON.stringify({ m: st.m, s: st.s }));
    st.seen = v;
    if (A.hash) {
      var o = {};
      o[nm] = v;
      A.hash.set(o, false);
    }
  }

  function scroller(el) {
    for (var n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var oy = getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  }
  /** bring the picked day's rows into view after a tap: phones scroll until they end above the tab bar / Dock, but
   *  never past the point where the (sticky) month would start to cover them */
  function reveal(box) {
    var d = box.querySelector(".aui-mv-detail"), cal = box.querySelector(".aui-mv-cal");
    if (!d || !cal) return;
    var r = d.getBoundingClientRect(), sc = scroller(box);
    var bottom = sc ? sc.getBoundingClientRect().bottom : window.innerHeight;
    q(".aui-tabbar, .aui-dock").forEach(function (b) {
      var br = b.getBoundingClientRect();
      if (getComputedStyle(b).position === "fixed" && br.top > window.innerHeight / 2 && br.top < bottom) bottom = br.top;
    });
    var over = r.bottom - (bottom - 8);
    if (over <= 4) return;
    var cs = getComputedStyle(cal), cr = cal.getBoundingClientRect();
    var topLimit = cs.position === "sticky" ? (parseFloat(cs.top) || 0) + (sc ? sc.getBoundingClientRect().top : 0) + cr.height + 12 : (sc ? sc.getBoundingClientRect().top : 0) + 64;
    var by = Math.min(over, Math.max(0, r.top - topLimit));
    if (by > 4) (sc || window).scrollBy({ top: by, behavior: reduce ? "auto" : "smooth" });
  }

  function select(box, k) {
    var st = stateOf(box), m = k.slice(0, 7);
    if (monthIds(box).indexOf(m) < 0) return false;
    var anim = m === st.m ? null : m > st.m ? "next" : "prev";
    st.m = m;
    st.s = k;
    apply(box, st, anim);
    save(box, st);
    return true;
  }
  function step(box, d) {
    var st = stateOf(box), ids = monthIds(box), i = ids.indexOf(st.m) + d;
    if (i < 0 || i >= ids.length) return;
    st.m = ids[i];
    st.s = firstDay(box, st.m);
    apply(box, st, d > 0 ? "next" : "prev");
    save(box, st);
  }

  window.addEventListener(
    "click",
    function (e) {
      if (Date.now() < swallowUntil && e.target.closest && e.target.closest(".aui-mv-months")) {
        e.preventDefault();
        e.stopPropagation();
        swallowUntil = 0;
      }
    },
    true,
  );
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest || !t.closest(".aui-mv")) return;
    var b = t.closest("[data-mv-step]");
    if (b) return step(b.closest(".aui-mv"), +b.getAttribute("data-mv-step"));
    b = t.closest("[data-mv-today]");
    if (b) {
      var bx = b.closest(".aui-mv");
      return void select(bx, bx.getAttribute("data-today"));
    }
    b = t.closest(".aui-mv-c");
    if (b) {
      var box = b.closest(".aui-mv");
      if (select(box, b.getAttribute("data-mv-date"))) reveal(box);
    }
  });

  // sideways swipe on the grid: next / previous month (vertical drags still scroll the page: touch-action pan-y)
  var sw = null;
  document.addEventListener("pointerdown", function (e) {
    var m = e.target.closest && e.target.closest(".aui-mv-months");
    if (!m || e.button > 0) return;
    sw = { box: m.closest(".aui-mv"), id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() };
  });
  document.addEventListener("pointerup", function (e) {
    if (!sw || e.pointerId !== sw.id) return;
    var s = sw, dx = e.clientX - s.x, dy = e.clientY - s.y;
    sw = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - s.t > 900) return;
    swallowUntil = Date.now() + 400;
    step(s.box, dx < 0 ? 1 : -1);
  });
  document.addEventListener("pointercancel", function () {
    sw = null;
  });

  // keyboard: arrows move the picked day (across months), focus follows
  document.addEventListener("keydown", function (e) {
    var c = e.target && e.target.closest && e.target.closest(".aui-mv-c");
    if (!c || e.metaKey || e.ctrlKey || e.altKey) return;
    var d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!d) return;
    var box = c.closest(".aui-mv"), k = addDays(c.getAttribute("data-mv-date"), d);
    e.preventDefault();
    if (!select(box, k)) return;
    var n = box.querySelector('.aui-mv-month[data-on] .aui-mv-c[data-mv-date="' + k + '"]:not([data-out])');
    if (n) n.focus({ preventScroll: false });
  });

  document.addEventListener("animationend", function (e) {
    var p = e.target;
    if (p.classList && p.classList.contains("aui-mv-month") && p.hasAttribute("data-anim")) A.own(p, "data-anim", null);
  });

  if (A.hash)
    A.hash.on(function (h) {
      q(".aui-mv").forEach(function (box) {
        var nm = nameOf(box), v = h[nm], st = mem[nm], p = parseVal(v);
        if (!p || (st && v === st.seen) || monthIds(box).indexOf(p.m) < 0) return;
        var anim = st && st.m !== p.m ? (p.m > st.m ? "next" : "prev") : null;
        st = mem[nm] = { m: p.m, s: p.s, seen: v };
        apply(box, st, anim);
        ss(nm, JSON.stringify({ m: st.m, s: st.s }));
      });
    });

  // after every render: re-assert the browser's month / day on whatever the server sent
  A.after.push(function () {
    q(".aui-mv").forEach(function (box) {
      apply(box, stateOf(box), null);
    });
  });
})();
