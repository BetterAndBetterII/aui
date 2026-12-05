// aui browser module: inputs (Combobox / TagInput, DatePicker / DateRangePicker / TimePicker, SearchBar).
// Appended after client.js; uses window.__aui. Pickers open a bottom sheet on phones and a popover from 641 px; the
// pick goes into the control's hidden inputs (Forms read them) and, when the page gave `onPick`, to the server as an
// ordinary action. A pick the server has not answered yet survives re-renders; once the server renders a different
// value, the server wins. SearchBar filters in the browser only.
(function () {
  // ---------------------------------------------------------------- pure helpers (tests: window.__auiInputsMath)
  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }
  function addDays(k, n) {
    var t = Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) + n * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  }
  function addMonths(m, n) {
    var i = +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) + n;
    return Math.floor(i / 12) + "-" + pad((i % 12) + 1);
  }
  function dow(k) {
    return new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10))).getUTCDay();
  }
  function lastOfMonth(m) {
    return addDays(addMonths(m, 1) + "-01", -1);
  }
  function todayIn(tz) {
    try {
      return new Date().toLocaleDateString("sv-SE", tz ? { timeZone: tz } : {});
    } catch (e) {
      return new Date().toLocaleDateString("sv-SE");
    }
  }
  function weekStartOf(k, ws) {
    return addDays(k, -((dow(k) - ws + 7) % 7));
  }
  /** the 42 days (6 weeks) shown for month "YYYY-MM" */
  function monthGrid(m, ws) {
    var s = weekStartOf(m + "-01", ws), out = [];
    for (var i = 0; i < 42; i++) out.push(addDays(s, i));
    return out;
  }
  var WD_ZH = "日一二三四五六", WD_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /** same text as formatDay() in inputs.tsx */
  function fmtDay(k, today, zh, weekday) {
    var y = +k.slice(0, 4), m = +k.slice(5, 7), d = +k.slice(8, 10), wd = dow(k), other = y !== +String(today || "").slice(0, 4);
    if (zh) return (other ? y + "年" : "") + m + "月" + d + "日" + (weekday !== false ? " 周" + WD_ZH.charAt(wd) : "");
    return (weekday !== false ? WD_EN[wd] + " " : "") + d + " " + MON[m - 1] + (other ? " " + y : "");
  }
  function fmtRange(a, b, today, zh) {
    if (!b || a === b) return fmtDay(a, today, zh);
    return fmtDay(a, today, zh, false) + " – " + fmtDay(b, today, zh, false);
  }
  /** a quick pick → { label, value } (value: "YYYY-MM-DD" or [from, to]); null if it doesn't fit this picker */
  function preset(p, today, ws, range, zh) {
    var L = function (en, z) {
      return zh ? z : en;
    };
    if (p && typeof p === "object") return { label: String(p.label), value: p.value };
    var m;
    if (p === "today") return { label: L("Today", "今天"), value: range ? [today, today] : today };
    if (range) {
      if (p === "thisWeek") {
        var s = weekStartOf(today, ws);
        return { label: L("This week", "本周"), value: [s, addDays(s, 6)] };
      }
      if (p === "last7") return { label: L("Last 7 days", "近 7 天"), value: [addDays(today, -6), today] };
      if (p === "thisMonth") return { label: L("This month", "本月"), value: [today.slice(0, 7) + "-01", lastOfMonth(today.slice(0, 7))] };
      if (p === "last30") return { label: L("Last 30 days", "近 30 天"), value: [addDays(today, -29), today] };
      return null;
    }
    if (p === "tomorrow") return { label: L("Tomorrow", "明天"), value: addDays(today, 1) };
    if (p === "nextMonday") return { label: L("Next Mon", "下周一"), value: addDays(today, (8 - dow(today)) % 7 || 7) };
    if ((m = /^\+(\d+)$/.exec(String(p)))) return { label: L("In " + m[1] + " days", m[1] + " 天后"), value: addDays(today, +m[1]) };
    return null;
  }
  function terms(qs) {
    return String(qs || "").toLowerCase().split(/\s+/).filter(Boolean);
  }
  function hit(text, ts) {
    var s = String(text).toLowerCase();
    for (var i = 0; i < ts.length; i++) if (s.indexOf(ts[i]) < 0) return false;
    return true;
  }
  /** options [{v, l, h, g, d}] matching query: { list, total } (list at most `limit`) */
  function filterOpts(opts, qs, limit) {
    var ts = terms(qs), list = [], total = 0;
    for (var i = 0; i < opts.length; i++) {
      var o = opts[i];
      if (ts.length && !hit(o.l + " " + o.v + " " + (o.h || ""), ts)) continue;
      total++;
      if (list.length < limit) list.push(o);
    }
    return { list: list, total: total };
  }
  function toMin(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(s || "");
    return m ? +m[1] * 60 + +m[2] : null;
  }
  function timeList(step, min, max) {
    var a = toMin(min), b = toMin(max), out = [];
    if (a == null) a = 0;
    if (b == null) b = 1439;
    step = Math.max(1, +step || 30);
    for (var t = a; t <= b && out.length < 1440; t += step) out.push(pad(Math.floor(t / 60)) + ":" + pad(t % 60));
    return out;
  }
  window.__auiInputsMath = { addDays: addDays, addMonths: addMonths, dow: dow, weekStartOf: weekStartOf, monthGrid: monthGrid, fmtDay: fmtDay, fmtRange: fmtRange, preset: preset, filterOpts: filterOpts, timeList: timeList, terms: terms, hit: hit, todayIn: todayIn };

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root, T = A.T, ZH = A.ZH;
  var popMq = window.matchMedia ? matchMedia("(min-width: 641px)") : { matches: false };
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var kbd = false;
  document.addEventListener("keydown", function () {
    kbd = true;
  }, true);
  document.addEventListener("pointerdown", function () {
    kbd = false;
  }, true);
  var SVG = function (d, s) {
    return '<svg class="icon" width="' + (s || 16) + '" height="' + (s || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>";
  };
  var I = {
    check: SVG('<path d="M20 6 9 17l-5-5"/>', 17),
    x: SVG('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 13).replace('stroke-width="2"', 'stroke-width="2.5"'),
    close: SVG('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 18),
    left: SVG('<path d="m15 18-6-6 6-6"/>', 20),
    right: SVG('<path d="m9 18 6-6-6-6"/>', 20),
    search: SVG('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>', 17),
    plus: SVG('<path d="M5 12h14"/><path d="M12 5v14"/>', 17),
  };
  function q(sel, el) {
    return Array.prototype.slice.call((el || root).querySelectorAll(sel));
  }
  function div(cls, html) {
    var d = document.createElement("div");
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function J(s, d) {
    try {
      return s ? JSON.parse(s) : d;
    } catch (e) {
      return d;
    }
  }

  // ---------------------------------------------------------------- picker value & display
  function kindOf(el) {
    return el.getAttribute("data-aui-pk");
  }
  function serverVal(el) {
    return J(el.getAttribute("data-value"), []);
  }
  function val(el) {
    return el.__sel !== undefined ? el.__sel : serverVal(el);
  }
  function optsOf(el) {
    var sc = el.querySelector(":scope > script.aui-pk-data");
    var src = (sc && sc.textContent) || el.getAttribute("data-opts") || "[]";
    if (el.__optsSrc !== src) {
      el.__optsSrc = src;
      el.__opts = J(src, []).map(function (r) {
        return { v: String(r[0]), l: r[1] ? String(r[1]) : String(r[0]), h: r[2] ? String(r[2]) : "", g: r[3] ? String(r[3]) : "", d: !!r[4] };
      });
      el.__byV = {};
      el.__opts.forEach(function (o) {
        el.__byV[o.v] = o;
      });
    }
    return el.__opts;
  }
  function labelOf(el, v) {
    optsOf(el);
    var o = el.__byV[v];
    return o ? o.l : v;
  }
  function todayOf(el) {
    return todayIn(el.getAttribute("data-tz") || "") || el.getAttribute("data-today");
  }
  function textOf(el, vals) {
    var k = kindOf(el);
    if (!vals.length) return "";
    if (k === "date") return fmtDay(vals[0], todayOf(el), ZH);
    if (k === "range") return fmtRange(vals[0], vals[1], todayOf(el), ZH);
    if (k === "time") return vals[0];
    return vals
      .map(function (v) {
        return labelOf(el, v);
      })
      .join(", ");
  }
  /** draw `vals` into the control (hidden inputs + what the field shows); keeps the server's markup for `before` */
  function draw(el, vals) {
    var show = el.querySelector(".aui-pk-show"), box = el.querySelector(".aui-pk-vals"), name = el.getAttribute("data-name");
    if (!show || !box) return;
    if (!el.__srv) el.__srv = { show: show.innerHTML, vals: box.innerHTML };
    box.innerHTML = "";
    vals.forEach(function (v) {
      var i = document.createElement("input");
      i.type = "hidden";
      i.name = name;
      i.value = v;
      box.appendChild(i);
    });
    if (!vals.length) show.innerHTML = '<span class="aui-pk-ph">' + escHtml(el.getAttribute("data-ph") || "") + "</span>";
    else if (el.hasAttribute("data-multi"))
      show.innerHTML =
        '<span class="aui-pk-chips">' +
        vals
          .map(function (v) {
            var l = escHtml(labelOf(el, v));
            return '<span class="aui-pk-chip"><span class="aui-pk-chip-t">' + l + '</span><button type="button" class="aui-pk-x" data-pk-x="' + escHtml(v) + '" aria-label="' + T("Remove", "移除") + " " + l + '">' + I.x + "</button></span>";
          })
          .join("") +
        "</span>";
    else if (kindOf(el) === "date") {
      // same parts as dayShow() in inputs.tsx: the weekday gives way first in a narrow field
      var t0 = todayOf(el), wd = dow(vals[0]);
      show.innerHTML = '<span class="aui-pk-text aui-pk-dt' + (ZH ? "" : " aui-pk-dt-rev") + '"><span class="aui-pk-dm">' + escHtml(fmtDay(vals[0], t0, ZH, false)) + '</span><span class="aui-pk-wd">' + (ZH ? "周" + WD_ZH.charAt(wd) : WD_EN[wd]) + "</span></span>";
    } else show.innerHTML = '<span class="aui-pk-text' + (kindOf(el) === "time" ? " tabular-nums" : "") + '">' + escHtml(textOf(el, vals)) + "</span>";
    var clr = el.querySelector(".aui-pk-clear");
    if (clr) clr.hidden = !vals.length;
    el.removeAttribute("data-pk-bad");
  }
  /** what the server callback gets: a string for single pickers, string[] for multiple / range */
  function wire(el, vals) {
    var k = kindOf(el);
    return k === "range" || el.hasAttribute("data-multi") ? vals : vals[0] || "";
  }
  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  /** the human picked `vals`: show it, and send it when the page has onPick (send=false: only show, e.g. while a
   *  multiple pick is still open) */
  function commit(el, vals, send) {
    if (el.__sel === undefined) {
      el.__base = el.getAttribute("data-value");
      el.__selName = el.getAttribute("data-name");
    }
    var mine = (el.__sel = vals.slice());
    draw(el, vals);
    var h = el.getAttribute("data-aui-change");
    if (!h || send === false) return;
    // compare with what we last sent (pick B, then the original A again before B lands: A must still go)
    if (same(vals, el.__sent !== undefined ? el.__sent : serverVal(el))) return;
    el.__sent = vals.slice();
    A.send(el, h, { value: wire(el, vals), valueLabel: textOf(el, vals).slice(0, 200) || undefined }).then(function (ok) {
      if (el.__sel !== mine) return; // picked again meanwhile
      if (!ok) return drop(el); // refused / cancelled: back to what the server has
      // the callback ran, but if the server never renders this value it didn't keep it (validation, "no past dates"):
      // stop showing a pick the server refused
      setTimeout(function () {
        if (el.__sel === mine && el.getAttribute("data-value") === el.__base) drop(el);
      }, 2500);
    });
  }
  function drop(el) {
    delete el.__sel;
    delete el.__sent;
    restore(el);
  }
  function restore(el) {
    var show = el.querySelector(".aui-pk-show"), box = el.querySelector(".aui-pk-vals");
    if (el.__srv && show && box) {
      show.innerHTML = el.__srv.show;
      box.innerHTML = el.__srv.vals;
      var clr = el.querySelector(".aui-pk-clear");
      if (clr) clr.hidden = !serverVal(el).length;
    }
    el.__srv = null;
  }
  // a patch must land on the server's markup: put it back first, re-apply browser picks after
  A.before.push(function () {
    q("[data-aui-pk]").forEach(function (el) {
      if (el.__srv) restore(el);
    });
  });
  A.after.push(function () {
    q("[data-aui-pk]").forEach(function (el) {
      if (el.__sel === undefined) return;
      // the server moved on (its value wins), or morph reused this element for another control
      if (el.getAttribute("data-value") !== el.__base || el.getAttribute("data-name") !== el.__selName) {
        delete el.__sel;
        delete el.__sent;
      } else draw(el, el.__sel);
    });
    if (open && !document.contains(open.el)) close(true);
  });

  // ---------------------------------------------------------------- the panel (sheet / popover)
  var open = null;
  function close(instant) {
    if (!open) return;
    var o = open;
    open = null;
    window.removeEventListener("keydown", onKey, true);
    if (window.visualViewport) {
      visualViewport.removeEventListener("resize", fitVV);
      visualViewport.removeEventListener("scroll", fitVV);
    }
    var btn = o.el.querySelector(".aui-pk-btn");
    if (btn) btn.setAttribute("aria-expanded", "false");
    // a multiple pick is sent once, when the panel closes
    if (o.multi && !same(o.vals, o.start)) commit(o.el, o.vals);
    if (instant || reduce) o.layer.remove();
    else {
      o.layer.setAttribute("data-closing", "");
      setTimeout(function () {
        o.layer.remove();
      }, 160);
    }
    if (kbd && btn && document.contains(btn))
      try {
        btn.focus({ preventScroll: true });
      } catch (e) {}
  }
  function fitVV() {
    // keep a phone sheet above the on-screen keyboard
    if (!open || open.pop || !window.visualViewport) return;
    open.layer.style.top = visualViewport.offsetTop + "px";
    open.layer.style.height = visualViewport.height + "px";
    open.layer.style.bottom = "auto";
  }
  function place() {
    if (!open || !open.pop) return;
    var p = open.panel, btn = open.el.querySelector(".aui-pk-btn") || open.el, r = btn.getBoundingClientRect();
    var w = open.kind === "combo" ? Math.min(440, Math.max(r.width, 300)) : open.kind === "time" ? Math.max(Math.min(r.width, 260), 200) : 360;
    p.style.width = w + "px";
    p.style.maxHeight = "";
    var cap = open.kind === "combo" ? 420 : open.kind === "time" ? 360 : 640;
    var natural = Math.min(p.scrollHeight, cap), below = innerHeight - r.bottom - 14, above = r.top - 14, top;
    if (natural <= below) top = r.bottom + 6; // under the field
    else if (natural <= above) top = r.top - 6 - natural; // over it
    else if (open.kind === "combo" || open.kind === "time") {
      // lists can shrink: take the bigger side
      natural = Math.max(160, Math.max(below, above));
      top = below >= above ? r.bottom + 6 : r.top - 6 - natural;
    } else top = Math.max(8, innerHeight - natural - 8); // a calendar keeps its size: slide it into view
    p.style.maxHeight = Math.min(natural, innerHeight - 16) + "px";
    p.style.top = Math.max(8, top) + "px";
    p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + "px";
  }
  function head(title, closeLabel) {
    var hd = div("aui-pk-head");
    hd.innerHTML = '<span class="aui-pk-title"></span><button type="button" class="aui-pk-done" data-pk-close=""></button>';
    hd.querySelector(".aui-pk-title").textContent = title || "";
    var b = hd.querySelector(".aui-pk-done");
    if (closeLabel) b.textContent = closeLabel;
    else {
      b.innerHTML = I.close;
      b.classList.add("aui-pk-x2");
      b.setAttribute("aria-label", T("Close", "关闭"));
    }
    return hd;
  }
  function openPicker(el) {
    if (el.hasAttribute("data-disabled")) return;
    close(true);
    var kind = kindOf(el), pop = popMq.matches;
    var layer = div("aui-pk-layer"), scrim = div("aui-pk-scrim"), panel = div("aui-pk-panel");
    layer.setAttribute("data-as", pop ? "pop" : "sheet");
    panel.setAttribute("data-kind", kind);
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", el.getAttribute("data-label") || el.getAttribute("data-ph") || "");
    scrim.addEventListener("click", function () {
      close();
    });
    layer.appendChild(scrim);
    layer.appendChild(panel);
    var vals = val(el).slice();
    open = { el: el, kind: kind, pop: pop, layer: layer, panel: panel, vals: vals, start: vals.slice(), multi: el.hasAttribute("data-multi"), active: -1 };
    var title = el.getAttribute("data-label") || el.getAttribute("data-ph") || "";
    if (kind === "combo") buildCombo(title);
    else if (kind === "time") buildTime(title);
    else buildDate(title);
    document.body.appendChild(layer);
    var btn = el.querySelector(".aui-pk-btn");
    if (btn) btn.setAttribute("aria-expanded", "true");
    window.addEventListener("keydown", onKey, true);
    if (window.visualViewport && !pop) {
      visualViewport.addEventListener("resize", fitVV);
      visualViewport.addEventListener("scroll", fitVV);
    }
    place();
    if (open.after) open.after();
  }
  function onKey(e) {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === "Tab" && open.pop) {
      // move between the panel's controls; leaving the panel closes it
      var o = open;
      setTimeout(function () {
        if (open === o && !o.panel.contains(document.activeElement)) close(true);
      }, 0);
    }
  }
  window.addEventListener("resize", function () {
    if (open && open.pop !== popMq.matches) close(true);
    else place();
  });
  // the page scrolls under a popover: it follows its field, and closes once the field is off screen
  // (scrolls inside the panel are fine)
  window.addEventListener(
    "scroll",
    function (e) {
      if (!open || !open.pop || (e.target && e.target.nodeType === 1 && open.panel.contains(e.target))) return;
      var btn = open.el.querySelector(".aui-pk-btn") || open.el, r = btn.getBoundingClientRect();
      if (r.bottom < 52 || r.top > innerHeight) close(true);
      else place();
    },
    true,
  );

  // ---------------------------------------------------------------- list (Combobox, TimePicker)
  var LIMIT = 150;
  function buildCombo(title) {
    var el = open.el, p = open.panel, opts = optsOf(el), create = el.hasAttribute("data-create");
    if (!open.pop) p.appendChild(head(title, open.multi ? T("Done", "完成") : null));
    var sb = div("aui-pk-search", I.search + '<input type="search" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done">');
    var inp = sb.querySelector("input");
    inp.placeholder = el.getAttribute("data-search-ph") || T("Search…", "搜索…");
    inp.setAttribute("role", "searchbox");
    inp.setAttribute("aria-label", inp.placeholder);
    // short lists don't need the search box
    if (opts.length > 7 || create) p.appendChild(sb);
    var list = div("aui-pk-list");
    list.setAttribute("role", "listbox");
    if (open.multi) list.setAttribute("aria-multiselectable", "true");
    p.appendChild(list);
    if (opts.length > 8) p.setAttribute("data-tall", "");
    var foot = null;
    if (open.multi && open.pop) {
      foot = div("aui-pk-foot", '<span class="aui-pk-count"></span><button type="button" class="aui-pk-ok" data-pk-close=""></button>');
      foot.querySelector(".aui-pk-ok").textContent = T("Done", "完成");
      p.appendChild(foot);
    }
    open.inp = inp;
    open.list = list;
    // options with a `group` are listed group by group (in order of first appearance) while not searching
    var grouped = opts;
    if (opts.some(function (o) {
      return o.g;
    })) {
      var order = [], by = {};
      opts.forEach(function (o) {
        if (!by[o.g]) (by[o.g] = []), order.push(o.g);
        by[o.g].push(o);
      });
      grouped = [].concat.apply([], order.map(function (g) {
        return by[g];
      }));
    }
    open.draw = function () {
      var qs = inp.value.trim(), r = filterOpts(qs ? opts : grouped, qs, LIMIT), ts = terms(qs), html = [], rows = [];
      var exact = false;
      if (qs) {
        var lq = qs.toLowerCase();
        for (var i = 0; i < opts.length; i++)
          if (opts[i].l.toLowerCase() === lq || opts[i].v.toLowerCase() === lq) {
            exact = true;
            break;
          }
        if (!exact) for (var j = 0; j < open.vals.length; j++) if (open.vals[j].toLowerCase() === lq) exact = true;
      }
      if (create && qs && !exact) rows.push({ v: qs, l: qs, isNew: true });
      // created values (not in the options) stay pickable (and findable)
      if (create)
        open.vals.forEach(function (v) {
          if (!el.__byV[v] && (!ts.length || hit(v, ts))) rows.push({ v: v, l: v });
        });
      var lastG = null;
      r.list.forEach(function (o) {
        if (!qs && o.g && o.g !== lastG) rows.push({ group: o.g });
        lastG = o.g;
        rows.push(o);
      });
      open.rows = rows.filter(function (x) {
        return !x.group;
      });
      var n = 0;
      rows.forEach(function (o) {
        if (o.group) return html.push('<div class="aui-pk-group" role="presentation">' + escHtml(o.group) + "</div>");
        var sel = open.vals.indexOf(o.v) >= 0, idx = n++;
        var label = o.isNew ? T("Add “", "新建「") + escHtml(o.l) + T("”", "」") : mark(o.l, ts);
        html.push(
          '<div class="aui-pk-opt" role="option" id="aui-pk-o' + idx + '" data-i="' + idx + '" aria-selected="' + sel + '"' + (o.d ? ' aria-disabled="true"' : "") + (o.isNew ? ' data-new=""' : "") + ">" +
            (o.isNew ? '<span class="aui-pk-opt-ic">' + I.plus + "</span>" : "") +
            '<span class="aui-pk-opt-t"><span class="aui-pk-opt-l">' + label + "</span>" + (o.h ? '<span class="aui-pk-opt-h">' + mark(o.h, ts) + "</span>" : "") + "</span>" +
            '<span class="aui-pk-ck">' + I.check + "</span></div>",
        );
      });
      if (!n) html.push('<div class="aui-pk-empty">' + T("No matches", "没有匹配的结果") + "</div>");
      if (r.total > r.list.length) html.push('<div class="aui-pk-more">' + T(r.total - r.list.length + " more — type to narrow down", "还有 " + (r.total - r.list.length) + " 项，输入关键词缩小范围") + "</div>");
      list.innerHTML = html.join("");
      open.active = qs && n ? 0 : -1;
      activate(open.active, true);
      if (foot) foot.querySelector(".aui-pk-count").textContent = open.vals.length ? T(open.vals.length + " picked", "已选 " + open.vals.length + " 项") : "";
    };
    inp.addEventListener("input", function () {
      open && open.draw();
      place();
    });
    inp.addEventListener("keydown", listKeys);
    // no search box (short lists): the list itself takes ↑ ↓ Enter
    var hasSearch = !!sb.parentNode;
    if (!hasSearch) {
      list.tabIndex = 0;
      list.addEventListener("keydown", listKeys);
    }
    list.addEventListener("click", function (e) {
      var o = e.target.closest(".aui-pk-opt");
      if (o) choose(+o.getAttribute("data-i"));
    });
    p.addEventListener("click", function (e) {
      if (e.target.closest("[data-pk-close]")) close();
    });
    open.draw();
    open.after = function () {
      // phones: the keyboard covers half the screen, so only jump into the box for long lists / new tags
      if (hasSearch && (open.pop || create || opts.length > 30))
        try {
          inp.focus({ preventScroll: true });
        } catch (e) {}
      var s = list.querySelector('[aria-selected="true"]');
      if (s && !open.multi) s.scrollIntoView({ block: "center" });
      if (!hasSearch && (open.pop || kbd)) {
        if (s) activate(+s.getAttribute("data-i"), true);
        else activate(0, true);
        try {
          list.focus({ preventScroll: true });
        } catch (e) {}
      }
    };
  }
  function mark(text, ts) {
    var s = escHtml(text);
    if (!ts.length) return s;
    var low = String(text).toLowerCase(), t = ts[0], i = low.indexOf(t);
    if (i < 0) return s;
    return escHtml(text.slice(0, i)) + "<mark>" + escHtml(text.slice(i, i + t.length)) + "</mark>" + escHtml(text.slice(i + t.length));
  }
  function activate(i, quiet) {
    if (!open || !open.list) return;
    var els = open.list.querySelectorAll(".aui-pk-opt");
    for (var k = 0; k < els.length; k++) els[k].toggleAttribute("data-active", k === i);
    open.active = i;
    var ad = open.inp && open.inp.parentNode ? open.inp : open.list;
    if (i >= 0) ad.setAttribute("aria-activedescendant", "aui-pk-o" + i);
    else ad.removeAttribute("aria-activedescendant");
    if (i >= 0 && els[i] && !quiet) els[i].scrollIntoView({ block: "nearest" });
  }
  function listKeys(e) {
    if (!open || !open.rows) return;
    var n = open.rows.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!n) return;
      var i = open.active + (e.key === "ArrowDown" ? 1 : -1);
      activate(i < 0 ? n - 1 : i >= n ? 0 : i);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open.active >= 0) choose(open.active);
      else if (open.multi && open.inp && !open.inp.value.trim()) close();
    } else if (e.key === "Backspace" && open.multi && open.inp && !open.inp.value && open.vals.length) {
      open.vals.pop();
      commit(open.el, open.vals, false);
      open.draw();
    }
  }
  function choose(i) {
    var o = open && open.rows && open.rows[i];
    if (!o || o.d) return;
    var el = open.el;
    if (open.kind === "time" || !open.multi) {
      commit(el, [o.v]);
      close();
      return;
    }
    var at = open.vals.indexOf(o.v), max = +el.getAttribute("data-max") || 0;
    if (at >= 0) open.vals.splice(at, 1);
    else {
      if (max && open.vals.length >= max) return A.toast(T("At most " + max, "最多选 " + max + " 项"), true);
      open.vals.push(o.v);
    }
    commit(el, open.vals, false);
    if (o.isNew && open.inp) open.inp.value = "";
    open.draw();
    activate(Math.min(i, open.rows.length - 1), true);
    if (open.inp && (o.isNew || kbd))
      try {
        open.inp.focus({ preventScroll: true });
      } catch (e) {}
  }
  function buildTime(title) {
    var el = open.el, p = open.panel;
    if (!open.pop) p.appendChild(head(title, null));
    var times = timeList(el.getAttribute("data-step"), el.getAttribute("data-min"), el.getAttribute("data-max"));
    var list = div("aui-pk-list aui-pk-times");
    list.setAttribute("role", "listbox");
    p.appendChild(list);
    p.setAttribute("data-tall", "");
    open.list = list;
    open.rows = times.map(function (t) {
      return { v: t, l: t };
    });
    list.innerHTML = open.rows
      .map(function (o, i) {
        return '<div class="aui-pk-opt tabular-nums" role="option" id="aui-pk-o' + i + '" data-i="' + i + '" aria-selected="' + (open.vals[0] === o.v) + '"><span class="aui-pk-opt-t">' + o.v + '</span><span class="aui-pk-ck">' + I.check + "</span></div>";
      })
      .join("");
    list.addEventListener("click", function (e) {
      var o = e.target.closest(".aui-pk-opt");
      if (o) choose(+o.getAttribute("data-i"));
    });
    p.addEventListener("click", function (e) {
      if (e.target.closest("[data-pk-close]")) close();
    });
    list.tabIndex = 0;
    list.addEventListener("keydown", listKeys);
    open.after = function () {
      var cur = open.vals[0], idx = -1;
      if (cur) idx = times.indexOf(cur);
      if (idx < 0) {
        // nearest to now
        var d = new Date(), now = d.getHours() * 60 + d.getMinutes(), best = 1e9;
        times.forEach(function (t, i) {
          var x = Math.abs(toMin(t) - now);
          if (x < best) (best = x), (idx = i);
        });
      }
      var row = list.children[idx];
      if (row) list.scrollTop = row.offsetTop - list.clientHeight / 2 + row.offsetHeight / 2;
      open.active = idx;
      activate(idx, true);
      if (open.pop || kbd)
        try {
          list.focus({ preventScroll: true });
        } catch (e) {}
    };
  }

  // ---------------------------------------------------------------- calendar (DatePicker, DateRangePicker)
  function buildDate(title) {
    var el = open.el, p = open.panel, range = open.kind === "range";
    var today = todayOf(el), ws = +(el.getAttribute("data-ws") || 1), min = el.getAttribute("data-min") || "", max = el.getAttribute("data-max") || "";
    var ok = function (d) {
      return (!min || d >= min) && (!max || d <= max);
    };
    if (!open.pop) p.appendChild(head(title, null));
    var ps = J(el.getAttribute("data-presets"), [])
      .map(function (x) {
        return preset(x, today, ws, range, ZH);
      })
      .filter(Boolean);
    if (ps.length) {
      var pr = div("aui-pk-presets");
      ps.forEach(function (x, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "aui-pk-preset";
        b.textContent = x.label;
        b.setAttribute("data-p", i);
        var v = range ? x.value : [x.value];
        if (!ok(v[0]) || !ok(v[v.length - 1])) b.disabled = true;
        if (same(v, open.vals)) b.setAttribute("aria-pressed", "true");
        pr.appendChild(b);
      });
      p.appendChild(pr);
    }
    var cal = div("aui-pk-cal");
    cal.innerHTML =
      '<div class="aui-pk-mhead"><button type="button" class="aui-pk-nav" data-nav="-1" aria-label="' + T("Previous month", "上个月") + '">' + I.left + '</button><span class="aui-pk-mtitle" aria-live="polite"></span><button type="button" class="aui-pk-nav" data-nav="1" aria-label="' + T("Next month", "下个月") + '">' + I.right + "</button></div>" +
      '<div class="aui-pk-dow" aria-hidden="true"></div><div class="aui-pk-grid" role="grid"></div>';
    var dw = [];
    for (var i = 0; i < 7; i++) dw.push("<span>" + (ZH ? WD_ZH.charAt((ws + i) % 7) : WD_EN[(ws + i) % 7].slice(0, 2)) + "</span>");
    cal.querySelector(".aui-pk-dow").innerHTML = dw.join("");
    p.appendChild(cal);
    var foot = div("aui-pk-foot", '<span class="aui-pk-hint"></span>' + (el.hasAttribute("data-clear") || range ? '<button type="button" class="aui-pk-clr2" data-pk-clear2=""></button>' : ""));
    var c2 = foot.querySelector("[data-pk-clear2]");
    if (c2) c2.textContent = T("Clear", "清除");
    p.appendChild(foot);
    open.month = (open.vals[0] || today).slice(0, 7);
    open.anchor = null;
    open.hover = null;
    var grid = cal.querySelector(".aui-pk-grid"), mt = cal.querySelector(".aui-pk-mtitle"), hint = foot.querySelector(".aui-pk-hint");
    function paint() {
      var m = open.month, days = monthGrid(m, ws), a = open.vals[0], b = open.vals[1];
      if (range && open.anchor) {
        a = open.anchor;
        b = open.hover && open.hover >= open.anchor ? open.hover : null;
      }
      mt.textContent = ZH ? +m.slice(0, 4) + "年" + +m.slice(5, 7) + "月" : MON[+m.slice(5, 7) - 1] + " " + m.slice(0, 4);
      grid.innerHTML = days
        .map(function (d) {
          var at = [];
          if (d.slice(0, 7) !== m) at.push('data-out=""');
          if (d === today) at.push('data-today=""');
          if (!range && d === a) at.push('aria-pressed="true"');
          if (range && a && (d === a || d === b)) at.push('data-edge="' + (d === a && (!b || b === a) ? "one" : d === a ? "start" : "end") + '"');
          if (range && a && b && d > a && d < b) at.push('data-in=""');
          return '<button type="button" class="aui-pk-day" data-d="' + d + '" ' + at.join(" ") + (ok(d) ? "" : " disabled") + ' aria-label="' + fmtDay(d, today, ZH) + '">' + +d.slice(8, 10) + "</button>";
        })
        .join("");
      var prev = cal.querySelector('[data-nav="-1"]'), next = cal.querySelector('[data-nav="1"]');
      prev.disabled = !!min && lastOfMonth(addMonths(m, -1)) < min;
      next.disabled = !!max && addMonths(m, 1) + "-01" > max;
      if (range) hint.textContent = open.anchor ? T("Now tap the last day", "再点结束日期") : open.vals.length ? fmtRange(open.vals[0], open.vals[1], today, ZH) : T("Tap the first day", "点开始日期");
      else hint.textContent = open.vals[0] ? fmtDay(open.vals[0], today, ZH) : "";
      if (c2) c2.hidden = !open.vals.length && !open.anchor;
    }
    open.draw = paint;
    paint();
    p.addEventListener("click", function (e) {
      var t = e.target;
      if (t.closest("[data-pk-close]")) return close();
      var nav = t.closest("[data-nav]");
      if (nav && !nav.disabled) {
        open.month = addMonths(open.month, +nav.getAttribute("data-nav"));
        return paint();
      }
      var pb = t.closest("[data-p]");
      if (pb && !pb.disabled) {
        var x = ps[+pb.getAttribute("data-p")];
        commit(el, range ? x.value.slice() : [x.value]);
        return close();
      }
      if (t.closest("[data-pk-clear2]")) {
        open.anchor = null;
        open.vals = [];
        commit(el, []);
        return close();
      }
      var day = t.closest("[data-d]");
      if (!day || day.disabled) return;
      var d = day.getAttribute("data-d");
      if (!range) {
        commit(el, [d]);
        return close();
      }
      if (!open.anchor) {
        open.anchor = d;
        open.hover = null;
        if (d.slice(0, 7) !== open.month) open.month = d.slice(0, 7);
        return paint();
      }
      var s = open.anchor < d ? open.anchor : d, en = open.anchor < d ? d : open.anchor;
      open.anchor = null;
      open.vals = [s, en];
      commit(el, [s, en]);
      close();
    });
    // desktop: show the range under the mouse before the second click
    p.addEventListener("mouseover", function (e) {
      if (!range || !open || !open.anchor) return;
      var day = e.target.closest && e.target.closest("[data-d]");
      var d = day ? day.getAttribute("data-d") : null;
      if (d !== open.hover) {
        open.hover = d;
        paint();
      }
    });
    // keyboard: arrows move a day / a week (the month follows), Enter / Space pick (buttons)
    grid.addEventListener("keydown", function (e) {
      var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      var cur = e.target.getAttribute && e.target.getAttribute("data-d");
      if (!step || !cur) return;
      e.preventDefault();
      var d = addDays(cur, step);
      if (d.slice(0, 7) !== open.month) {
        open.month = d.slice(0, 7);
        paint();
      }
      var b = grid.querySelector('[data-d="' + d + '"]');
      if (b)
        try {
          b.focus({ preventScroll: true });
        } catch (er) {}
    });
    // phones: swipe the grid sideways to change month
    var sx = null;
    grid.addEventListener("touchstart", function (e) {
      sx = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
    }, { passive: true });
    grid.addEventListener("touchend", function (e) {
      if (!sx) return;
      var t = e.changedTouches[0], dx = t.clientX - sx[0], dy = t.clientY - sx[1];
      sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        open.month = addMonths(open.month, dx < 0 ? 1 : -1);
        paint();
      }
    }, { passive: true });
    open.after = function () {
      if (kbd) {
        var f = grid.querySelector('[aria-pressed="true"]:not([data-out]),[data-edge]:not([data-out]),[data-today]:not([data-out])') || grid.querySelector(".aui-pk-day:not([data-out])");
        if (f)
          try {
            f.focus({ preventScroll: true });
          } catch (e) {}
      }
    };
  }

  // ---------------------------------------------------------------- triggers
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;
    var x = t.closest("[data-pk-x]");
    if (x) {
      var el = x.closest("[data-aui-pk]");
      if (!el || el.hasAttribute("data-disabled")) return;
      e.preventDefault();
      e.stopPropagation();
      var v = x.getAttribute("data-pk-x");
      commit(
        el,
        val(el).filter(function (y) {
          return y !== v;
        }),
      );
      return;
    }
    var clr = t.closest("[data-pk-clear]");
    if (clr) {
      var el2 = clr.closest("[data-aui-pk]");
      if (!el2 || el2.hasAttribute("data-disabled")) return;
      e.preventDefault();
      e.stopPropagation();
      commit(el2, []);
      return;
    }
    var btn = t.closest(".aui-pk-btn");
    if (btn && root.contains(btn)) {
      var pk = btn.closest("[data-aui-pk]");
      if (pk) {
        e.preventDefault();
        openPicker(pk);
      }
    }
  });
  document.addEventListener("keydown", function (e) {
    var btn = e.target.closest && e.target.closest(".aui-pk-btn");
    if (!btn || open) return;
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
      var pk = btn.closest("[data-aui-pk]");
      if (pk) {
        e.preventDefault();
        openPicker(pk);
      }
    }
  });
  // Forms: required pickers must have a value; reset() puts back what the server rendered
  window.addEventListener(
    "submit",
    function (e) {
      var f = e.target;
      if (!f || !f.querySelectorAll) return;
      var bad = null;
      q("[data-aui-pk][data-required]", f).forEach(function (el) {
        if (!val(el).length) {
          el.setAttribute("data-pk-bad", "");
          bad = bad || el;
        }
      });
      if (!bad) return;
      e.preventDefault();
      e.stopPropagation();
      A.toast(T("Please fill in: ", "请填写：") + (bad.getAttribute("data-label") || bad.getAttribute("data-ph") || ""), true);
      var b = bad.querySelector(".aui-pk-btn");
      if (b) b.focus();
    },
    true,
  );
  window.addEventListener(
    "reset",
    function (e) {
      var f = e.target;
      if (!f || !f.querySelectorAll) return;
      q("[data-aui-pk]", f).forEach(function (el) {
        delete el.__sel;
        delete el.__sent;
        if (el.__srv) restore(el);
      });
    },
    true,
  );

  // ---------------------------------------------------------------- SearchBar
  var SKEY = "aui:" + A.base + ":search:";
  function sbParts(sb) {
    // its own parts only (a DataTable inside has a search box with the same classes)
    var box = sb.querySelector(":scope > .aui-search-box"), none = sb.querySelector(":scope > .aui-search-none");
    return { inp: box && box.querySelector(".aui-search-in"), x: box && box.querySelector(".aui-search-x"), n: box && box.querySelector(".aui-search-n"), none: none, noneT: none && none.querySelector(".aui-search-none-t") };
  }
  function scopes(sb) {
    var t = sb.getAttribute("data-target");
    if (t)
      try {
        return Array.prototype.slice.call(document.querySelectorAll(t));
      } catch (e) {
        return [];
      }
    var b = sb.querySelector(":scope > .aui-search-body");
    return b ? [b] : [];
  }
  /** the things a search hides / shows inside one scope: [{ el, text }]; DataTables are told the query instead */
  function units(scope, dts) {
    var out = [];
    var add = function (el, textEl) {
      out.push({ el: el, text: (el.getAttribute("data-q") || "") + " " + ((textEl || el).textContent || "") });
    };
    var isK = function (el, k) {
      return el.getAttribute && el.getAttribute("data-aui") === k;
    };
    var cands = [scope].concat(q("[data-aui=items],[data-aui=table],[data-aui=kanban],[data-aui=datatable],[data-q]", scope));
    var found = false;
    cands.forEach(function (c) {
      if (c !== scope && c.parentElement && c.parentElement.closest("[data-aui=datatable]")) return;
      if (isK(c, "datatable")) return dts.push(c), (found = true);
      if (isK(c, "items")) {
        found = true;
        Array.prototype.forEach.call(c.children, function (r) {
          add(r, r.querySelector(":scope > .aui-swipe-front"));
        });
      } else if (isK(c, "table")) {
        found = true;
        q("tbody > tr", c).forEach(function (r) {
          add(r);
        });
      } else if (isK(c, "kanban")) {
        found = true;
        Array.prototype.forEach.call(c.children, function (col) {
          Array.prototype.forEach.call(col.children, function (card) {
            if (card.classList.contains("bg-card")) add(card);
          });
        });
      } else if (c !== scope && c.hasAttribute("data-q") && !c.closest("[data-aui=items],[data-aui=table],[data-aui=kanban]")) {
        found = true;
        add(c);
      }
    });
    if (!found) {
      var kids = scope.children;
      if (kids.length === 1 && kids[0].children.length) kids = kids[0].children;
      Array.prototype.forEach.call(kids, function (k) {
        add(k);
      });
    }
    return out;
  }
  function sbApply(sb) {
    var P = sbParts(sb);
    if (!P.inp) return;
    var qs = P.inp.value, ts = terms(qs), total = 0, shownN = 0, dts = [];
    scopes(sb).forEach(function (sc) {
      var us = units(sc, dts), lead = {};
      us.forEach(function (u) {
        total++;
        var on = !ts.length || hit(u.text, ts);
        if (on) shownN++;
        u.el.classList.toggle("aui-sx", !on);
        u.el.classList.remove("aui-sx-lead");
        // Items draw a hairline above every row but the first: the first row still showing has none
        var par = u.el.parentElement;
        if (on && par && par.classList.contains("aui-items") && !lead[par.__sxid || (par.__sxid = Math.random())]) {
          lead[par.__sxid] = 1;
          if (u.el !== par.firstElementChild) u.el.classList.add("aui-sx-lead");
        }
      });
    });
    dts.forEach(function (d) {
      if (A.dt) A.dt.search(d, qs);
    });
    if (P.x) P.x.hidden = !qs;
    if (P.n) P.n.textContent = ts.length && total ? shownN + " / " + total : "";
    if (P.none) {
      P.none.hidden = !(ts.length && total && !shownN);
      if (P.noneT) P.noneT.textContent = T("Nothing matches “" + qs.trim() + "”", "没有匹配「" + qs.trim() + "」的结果");
    }
    highlight();
  }
  function highlight() {
    if (!window.CSS || !CSS.highlights || typeof Highlight === "undefined") return;
    var ranges = [];
    q(".aui-search").forEach(function (sb) {
      var P = sbParts(sb), ts = P.inp ? terms(P.inp.value) : [];
      if (!ts.length) return;
      scopes(sb).forEach(function (sc) {
        var w = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT), n;
        while ((n = w.nextNode()) && ranges.length < 400) {
          var pe = n.parentElement;
          if (!pe || pe.closest(".aui-sx, [hidden], .aui-dt-hide, script, style, svg")) continue;
          var low = n.nodeValue.toLowerCase();
          ts.forEach(function (t) {
            var i = low.indexOf(t);
            while (i >= 0 && ranges.length < 400) {
              var r = document.createRange();
              r.setStart(n, i);
              r.setEnd(n, i + t.length);
              ranges.push(r);
              i = low.indexOf(t, i + t.length);
            }
          });
        }
      });
    });
    try {
      if (ranges.length) CSS.highlights.set("aui-search", new Highlight(...ranges));
      else CSS.highlights.delete("aui-search");
    } catch (e) {}
  }
  var sbTimer = 0;
  document.addEventListener("input", function (e) {
    var inp = e.target;
    if (!inp.classList || !inp.classList.contains("aui-search-in") || inp.hasAttribute("data-dt-q")) return; // a DataTable's own box: client-table.js
    var sb = inp.closest(".aui-search");
    if (!sb) return;
    var nm = sb.getAttribute("data-aui-search");
    if (nm)
      try {
        sessionStorage.setItem(SKEY + nm, inp.value);
      } catch (e2) {}
    cancelAnimationFrame(sbTimer);
    sbTimer = requestAnimationFrame(function () {
      sbApply(sb);
    });
  });
  document.addEventListener("click", function (e) {
    var x = e.target.closest && e.target.closest(".aui-search-x");
    if (!x || x.hasAttribute("data-dt-qx")) return;
    var sb = x.closest(".aui-search");
    if (!sb) return;
    var P = sbParts(sb);
    P.inp.value = "";
    P.inp.dispatchEvent(new Event("input", { bubbles: true }));
    P.inp.focus();
  });
  document.addEventListener("keydown", function (e) {
    var tg = e.target;
    if (tg.classList && tg.classList.contains("aui-search-in") && e.key === "Escape" && tg.value) {
      e.preventDefault();
      tg.value = "";
      tg.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    // "/" jumps to the page's search box (desktop habit), unless typing somewhere
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !open && !(tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) {
      var s = q(".aui-search-in").filter(function (i) {
        return i.offsetParent !== null;
      })[0];
      if (s) {
        e.preventDefault();
        s.focus();
        s.select();
      }
    }
  });
  A.after.push(function (initial) {
    q(".aui-search").forEach(function (sb) {
      var P = sbParts(sb), nm = sb.getAttribute("data-aui-search");
      if (P.inp && P.inp.hasAttribute("data-dt-q")) return;
      if (initial && nm && P.inp && !P.inp.value)
        try {
          P.inp.value = sessionStorage.getItem(SKEY + nm) || "";
        } catch (e) {}
      if (P.inp && (P.inp.value || sb.__had)) sbApply(sb);
      sb.__had = !!(P.inp && P.inp.value);
    });
  });
  A.picker = { open: openPicker, close: close, commit: commit, value: val };
})();
