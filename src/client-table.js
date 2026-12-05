// aui browser module: DataTable. Appended after client.js; uses window.__aui.
// View state per table (search, sort, filters, page, picked rows, open rows) lives here, in memory and — for search /
// sort / filters — in sessionStorage, so a server re-render never resets it. Sorting moves <tr> elements; before a
// patch touches the table they go back to the server's order (A.before), and are sorted again afterwards (A.after).
// Server mode (`onQuery`): the controls send the query to the server instead of sorting here.
// Bulk actions are ordinary data-aui-click buttons; beforeSend fills in the picked row keys.
(function () {
  // ---------------------------------------------------------------- pure helpers (tests: window.__auiTableMath)
  function isNum(x) {
    return x !== "" && x != null && isFinite(+x);
  }
  /** compare two sort values; empty values always last */
  function cmp(a, b, dir, coll) {
    var ea = a == null || a === "", eb = b == null || b === "";
    if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
    var r = isNum(a) && isNum(b) ? +a - +b : coll ? coll.compare(String(a), String(b)) : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
    return dir === "desc" ? -r : r;
  }
  /** items [{ v, i }] sorted by v (stable on i) */
  function sortItems(items, dir, coll) {
    return items.slice().sort(function (x, y) {
      return cmp(x.v, y.v, dir, coll) || x.i - y.i;
    });
  }
  function terms(qs) {
    return String(qs || "").toLowerCase().split(/\s+/).filter(Boolean);
  }
  function hit(text, ts) {
    var s = String(text).toLowerCase();
    for (var i = 0; i < ts.length; i++) if (s.indexOf(ts[i]) < 0) return false;
    return true;
  }
  /** next header sort: none → asc → desc → none */
  function nextSort(cur, key) {
    if (!cur || cur.key !== key) return { key: key, dir: "asc" };
    if (cur.dir === "asc") return { key: key, dir: "desc" };
    return null;
  }
  function parseSort(s) {
    var m = /^(.*):(asc|desc)$/.exec(s || "");
    return m ? { key: m[1], dir: m[2] } : null;
  }
  window.__auiTableMath = { cmp: cmp, sortItems: sortItems, nextSort: nextSort, parseSort: parseSort, terms: terms, hit: hit };

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root, T = A.T;
  var KEY = "aui:" + A.base + ":dt:";
  var coll = window.Intl && Intl.Collator ? new Intl.Collator(A.ZH ? "zh" : "en", { numeric: true, sensitivity: "base" }) : null;
  function q(sel, el) {
    return Array.prototype.slice.call((el || root).querySelectorAll(sel));
  }
  function ss(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(KEY + k);
      sessionStorage.setItem(KEY + k, v);
    } catch (e) {}
    return null;
  }
  function tbodyOf(el) {
    return el.querySelector(".aui-dt-table > tbody");
  }
  function rowsOf(tb) {
    return tb ? q(":scope > tr.aui-dt-row", tb) : [];
  }
  function server(el) {
    return el.hasAttribute("data-server");
  }
  function colIndex(el, key) {
    var ths = q(".aui-dt-table > thead > tr > th[data-k]", el);
    for (var i = 0; i < ths.length; i++) if (ths[i].getAttribute("data-k") === key) return i;
    return -1;
  }
  function state(el) {
    // the element may have been reused for another table (morph): its view state doesn't carry over
    if (el.__dt && el.__dtName === el.getAttribute("data-aui-dt")) return el.__dt;
    el.__dtName = el.getAttribute("data-aui-dt");
    el.__moved = false;
    var s = { sort: parseSort(el.getAttribute("data-sort")), filters: {}, q: "", ext: "", page: 1, shown: 0, sel: {}, open: {} };
    var nm = el.getAttribute("data-aui-dt");
    if (!server(el) && nm) {
      try {
        var saved = JSON.parse(ss(nm) || "null");
        if (saved) {
          if (saved.sort !== undefined) s.sort = saved.sort;
          s.filters = saved.filters || {};
          s.q = saved.q || "";
        }
      } catch (e) {}
    }
    el.__dt = s;
    return s;
  }
  function save(el) {
    var nm = el.getAttribute("data-aui-dt"), s = state(el);
    if (nm && !server(el)) ss(nm, JSON.stringify({ sort: s.sort, filters: s.filters, q: s.q }));
  }
  function rowText(r) {
    return (r.getAttribute("data-q") || "") + " " + (r.textContent || "");
  }

  // ---------------------------------------------------------------- draw the view state
  function apply(el) {
    var s = state(el), tb = tbodyOf(el);
    if (!tb) return;
    var rows = rowsOf(tb), details = {}, srv = server(el);
    q(":scope > tr.aui-dt-detail", tb).forEach(function (d) {
      details[d.getAttribute("data-detail-of")] = d;
    });
    var size = +el.getAttribute("data-page-size") || 0, paging = el.getAttribute("data-paging") || "more";
    var matched = rows, ts = terms(s.q + " " + s.ext), filtered = false;
    if (!srv) {
      var fk = Object.keys(s.filters).filter(function (k) {
        return s.filters[k] !== "" && s.filters[k] != null;
      });
      filtered = !!(fk.length || ts.length);
      if (filtered)
        matched = rows.filter(function (r) {
          for (var i = 0; i < fk.length; i++) if ((r.getAttribute("data-f" + fk[i]) || "") !== String(s.filters[fk[i]])) return false;
          return !ts.length || hit(rowText(r), ts);
        });
      var ci = s.sort ? colIndex(el, s.sort.key) : -1;
      if (ci >= 0) {
        var items = matched.map(function (r, i) {
          var td = r.children[ci];
          return { r: r, i: +r.getAttribute("data-i") || i, v: td ? td.getAttribute("data-sv") : null };
        });
        matched = sortItems(items, s.sort.dir, coll).map(function (x) {
          return x.r;
        });
      }
      // put the rows in display order (detail rows ride along; hidden rows go last); no sort = the server's order
      if (ci >= 0 || el.__moved) {
        var want = [], inM = new Set(matched);
        var put = function (r) {
          want.push(r);
          var d = details[r.getAttribute("data-key")];
          if (d) want.push(d);
        };
        if (ci >= 0) {
          matched.forEach(put);
          rows.forEach(function (r) {
            if (!inM.has(r)) put(r);
          });
        } else serverOrder(tb).forEach(put);
        reorder(tb, want);
        el.__moved = ci >= 0;
      }
    }
    var vis = matched, pages = 1;
    if (!srv && size) {
      if (paging === "pages") {
        pages = Math.max(1, Math.ceil(matched.length / size));
        s.page = Math.min(Math.max(1, s.page), pages);
        vis = matched.slice((s.page - 1) * size, s.page * size);
      } else vis = matched.slice(0, s.shown || size);
    }
    var on = new Set(vis), keys = {}, lead = true;
    rows.forEach(function (r) {
      var k = r.getAttribute("data-key"), show = on.has(r);
      keys[k] = 1;
      r.classList.toggle("aui-dt-hide", !show);
      r.classList.toggle("aui-dt-lead", show && lead);
      if (show) lead = false;
      var d = details[k], open = !!s.open[k];
      if (d) d.classList.toggle("aui-dt-hide", !(show && open));
      r.classList.toggle("aui-dt-open", open);
      var xb = r.querySelector("[data-dt-x]");
      if (xb) xb.setAttribute("aria-expanded", open ? "true" : "false");
    });
    // picks of rows that are gone are dropped
    for (var k in s.sel) if (!keys[k]) delete s.sel[k];
    el.__matched = matched;
    // controls
    if (!srv) {
      q(".aui-dt-table > thead th[aria-sort]", el).forEach(function (th) {
        var hit2 = s.sort && s.sort.key === th.getAttribute("data-k");
        th.setAttribute("aria-sort", hit2 ? (s.sort.dir === "asc" ? "ascending" : "descending") : "none");
      });
      var so = el.querySelector("[data-dt-sort]");
      if (so) so.value = s.sort ? s.sort.key + ":" + s.sort.dir : "";
      q("[data-dt-filter]", el).forEach(function (f) {
        var v = s.filters[f.getAttribute("data-dt-filter")] || "";
        if (f.value !== v) f.value = v;
        f.parentElement.toggleAttribute("data-on", !!v);
      });
      var inp = el.querySelector("[data-dt-q]");
      if (inp && inp !== document.activeElement && inp.value !== s.q) inp.value = s.q;
      var qx = el.querySelector("[data-dt-qx]");
      if (qx) qx.hidden = !s.q;
      var none = el.querySelector(".aui-dt-none");
      if (none) none.hidden = !(rows.length && !matched.length);
      var cnt = el.querySelector(".aui-dt-count");
      if (cnt) cnt.textContent = (filtered ? matched.length + " / " : "") + rows.length + " " + T("rows", "条");
      var more = el.querySelector("[data-dt-more]");
      if (more) {
        var left = matched.length - vis.length;
        more.hidden = !(size && left > 0);
        if (!more.hidden) more.firstChild.nodeValue = T("Load more (" + left + ")", "加载更多（还有 " + left + " 条）");
      }
      var pn = el.querySelector(".aui-dt-pn");
      if (pn) {
        pn.textContent = s.page + " / " + pages;
        var pg = q("[data-dt-pg]", el);
        pg.forEach(function (b) {
          b.disabled = b.getAttribute("data-dt-pg") === "-1" ? s.page <= 1 : s.page >= pages;
        });
        var pw = el.querySelector(".aui-dt-pages");
        if (pw) pw.hidden = pages <= 1;
      }
    } else {
      q("[data-dt-filter]", el).forEach(function (f) {
        f.parentElement.toggleAttribute("data-on", !!f.value);
      });
      var qx2 = el.querySelector("[data-dt-qx]"), in2 = el.querySelector("[data-dt-q]");
      if (qx2 && in2) qx2.hidden = !in2.value;
    }
    paintSel(el);
  }
  function paintSel(el) {
    var s = state(el), tb = tbodyOf(el), n = 0;
    rowsOf(tb).forEach(function (r) {
      var k = r.getAttribute("data-key"), on = !!s.sel[k], ck = r.querySelector("[data-dt-ck]");
      if (ck && ck.checked !== on) ck.checked = on;
      r.classList.toggle("aui-dt-on", on);
      if (on) n++;
    });
    var m = el.__matched || [], all = m.length > 0, some = false;
    m.forEach(function (r) {
      if (s.sel[r.getAttribute("data-key")]) some = true;
      else all = false;
    });
    q("[data-dt-all]", el).forEach(function (a) {
      a.checked = all && n > 0;
      a.indeterminate = some && !all;
    });
    var bar = el.querySelector(".aui-dt-selbar");
    if (bar) {
      bar.hidden = !n;
      var b = bar.querySelector(".aui-dt-seln b");
      if (b) b.textContent = String(n);
    }
    el.toggleAttribute("data-picking", n > 0);
    q("[data-dt-act]", el).forEach(function (btn) {
      var tpl = btn.getAttribute("data-confirm-tpl");
      if (tpl) btn.setAttribute("data-aui-confirm", tpl.replace(/\{n\}/g, String(n)));
    });
  }

  // ---------------------------------------------------------------- server mode
  function sendQuery(el, patch) {
    var h = el.querySelector(".aui-dt-qh"), id = h && h.getAttribute("data-aui-change");
    if (!id) return;
    var filters = {};
    q("[data-dt-filter]", el).forEach(function (f) {
      if (f.value) filters[f.getAttribute("data-k")] = f.value;
    });
    var inp = el.querySelector("[data-dt-q]");
    var cur = { search: inp ? inp.value : "", sort: parseSort(el.getAttribute("data-sort")), filters: filters, page: +el.getAttribute("data-page") || 1 };
    for (var k in patch) cur[k] = patch[k];
    if (!("page" in patch)) cur.page = 1;
    el.setAttribute("data-wait", "");
    A.send(h, id, { value: cur }).then(function () {
      el.removeAttribute("data-wait");
    });
  }

  // ---------------------------------------------------------------- events
  function dtOf(t) {
    return t && t.closest ? t.closest("[data-aui-dt]") : null;
  }
  function changed(el, resetPage) {
    var s = state(el);
    if (resetPage) {
      s.page = 1;
      s.shown = 0;
    }
    save(el);
    apply(el);
  }
  // a checkbox / chevron inside a tappable row must not tap the row (client.js would send the row action)
  window.addEventListener(
    "click",
    function (e) {
      var t = e.target;
      if (!t.closest) return;
      var x = t.closest("[data-dt-x]");
      if (x) {
        var el = dtOf(x), r = x.closest("tr.aui-dt-row");
        if (!el || !r) return;
        e.preventDefault();
        e.stopPropagation();
        var s = state(el), k = r.getAttribute("data-key");
        if (s.open[k]) delete s.open[k];
        else s.open[k] = 1;
        apply(el);
        return;
      }
      if (t.closest(".aui-dt-ckl") && t.closest("tr.aui-dt-row, thead")) e.stopPropagation();
    },
    true,
  );
  document.addEventListener("change", function (e) {
    var t = e.target, el = dtOf(t);
    if (!el) return;
    var s = state(el);
    if (t.hasAttribute("data-dt-ck")) {
      var k = t.value;
      if (t.checked) s.sel[k] = 1;
      else delete s.sel[k];
      paintSel(el);
    } else if (t.hasAttribute("data-dt-all")) {
      var m = el.__matched || [];
      if (t.checked)
        m.forEach(function (r) {
          s.sel[r.getAttribute("data-key")] = 1;
        });
      else s.sel = {};
      paintSel(el);
    } else if (t.hasAttribute("data-dt-sort")) {
      if (server(el)) return sendQuery(el, { sort: parseSort(t.value) });
      s.sort = parseSort(t.value);
      changed(el, true);
    } else if (t.hasAttribute("data-dt-filter")) {
      if (server(el)) return sendQuery(el, {});
      s.filters[t.getAttribute("data-dt-filter")] = t.value;
      changed(el, true);
    }
  });
  var qTimer = 0;
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (!t.hasAttribute || !t.hasAttribute("data-dt-q")) return;
    var el = dtOf(t);
    if (!el) return;
    if (server(el)) {
      clearTimeout(qTimer);
      var qx = el.querySelector("[data-dt-qx]");
      if (qx) qx.hidden = !t.value;
      qTimer = setTimeout(function () {
        sendQuery(el, { search: t.value });
      }, 400);
      return;
    }
    state(el).q = t.value;
    changed(el, true);
  });
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;
    var b = t.closest("[data-dt-sortk],[data-dt-more],[data-dt-pg],[data-dt-reset],[data-dt-clear],[data-dt-qx]");
    var el = b && dtOf(b);
    if (!el) return;
    var s = state(el), srv = server(el);
    if (b.hasAttribute("data-dt-sortk")) {
      var k = b.getAttribute("data-dt-sortk");
      var nx = nextSort(srv ? parseSort(el.getAttribute("data-sort")) : s.sort, k);
      if (srv) return sendQuery(el, { sort: nx });
      s.sort = nx;
      changed(el, true);
    } else if (b.hasAttribute("data-dt-more")) {
      if (srv) return sendQuery(el, { page: (+el.getAttribute("data-page") || 1) + 1 });
      s.shown = (s.shown || +el.getAttribute("data-page-size") || 20) + (+el.getAttribute("data-page-size") || 20);
      apply(el);
    } else if (b.hasAttribute("data-dt-pg")) {
      var d = +b.getAttribute("data-dt-pg");
      if (srv) return sendQuery(el, { page: Math.max(1, (+el.getAttribute("data-page") || 1) + d) });
      s.page += d;
      apply(el);
      var top = el.getBoundingClientRect().top;
      if (top < 60) window.scrollBy({ top: top - 64, behavior: "smooth" });
    } else if (b.hasAttribute("data-dt-reset")) {
      if (srv) {
        q("[data-dt-filter]", el).forEach(function (f) {
          f.value = "";
        });
        var i0 = el.querySelector("[data-dt-q]");
        if (i0) i0.value = "";
        return sendQuery(el, { search: "", filters: {} });
      }
      s.filters = {};
      s.q = "";
      s.ext = "";
      var i1 = el.querySelector("[data-dt-q]");
      if (i1) i1.value = "";
      changed(el, true);
    } else if (b.hasAttribute("data-dt-clear")) {
      s.sel = {};
      paintSel(el);
    } else if (b.hasAttribute("data-dt-qx")) {
      var inp = el.querySelector("[data-dt-q]");
      if (inp) {
        inp.value = "";
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.focus();
      }
    }
  });
  // bulk actions carry the picked keys (in display order)
  A.beforeSend.push(function (btn, payload) {
    if (!btn || !btn.hasAttribute || !btn.hasAttribute("data-dt-act")) return;
    var el = dtOf(btn);
    if (!el) return;
    var s = state(el), keys = [];
    rowsOf(tbodyOf(el)).forEach(function (r) {
      var k = r.getAttribute("data-key");
      if (s.sel[k]) keys.push(k);
    });
    if (!keys.length) return false;
    payload.value = keys;
    payload.valueLabel = T(keys.length + " rows", keys.length + " 条");
  });
  A.afterSend.push(function (btn, payload, res) {
    if (!btn || !btn.hasAttribute || !btn.hasAttribute("data-dt-act") || !res || !res.ok) return;
    var el = dtOf(btn);
    if (!el) return;
    state(el).sel = {};
    paintSel(el);
  });
  // first column shadow while scrolled sideways
  document.addEventListener(
    "scroll",
    function (e) {
      var w = e.target;
      if (w && w.classList && w.classList.contains("aui-dt-wrap")) w.toggleAttribute("data-scrolled", w.scrollLeft > 2);
    },
    true,
  );

  /** data rows in the server's order (by data-i) */
  function serverOrder(tb) {
    return rowsOf(tb).sort(function (a, b) {
      return (+a.getAttribute("data-i") || 0) - (+b.getAttribute("data-i") || 0);
    });
  }
  /** put tbody children in `want` order — only if they aren't already (moving nodes blurs a focused control) */
  function reorder(tb, want) {
    var kids = tb.children, same = kids.length === want.length;
    for (var i = 0; same && i < want.length; i++) if (kids[i] !== want[i]) same = false;
    if (same) return;
    var f = document.activeElement, keep = f && tb.contains(f) ? f : null;
    var frag = document.createDocumentFragment();
    want.forEach(function (n) {
      frag.appendChild(n);
    });
    // anything else in the tbody (nothing, normally) stays after
    tb.insertBefore(frag, tb.firstChild);
    if (keep && document.activeElement !== keep)
      try {
        keep.focus({ preventScroll: true });
      } catch (e) {}
  }
  /** does this patch reach into `node`? (a full render always does) */
  function touches(m, node) {
    if (!m || !m.ops) return true;
    for (var i = 0; i < m.ops.length; i++) {
      var n = root, p = m.ops[i].p, j = 0;
      for (; j < p.length; j++) {
        n = n.childNodes[p[j]];
        if (!n) break;
        if (n === node) return true;
        if (!n.contains(node)) break;
      }
      if (j === p.length && n && n.contains(node)) return true;
    }
    return false;
  }
  A.before.push(function (m) {
    q("[data-aui-dt]").forEach(function (el) {
      var tb = tbodyOf(el);
      if (!el.__moved || !tb || !touches(m, tb)) return;
      // back to the server's order so the patch paths land on the right rows
      var kids = Array.prototype.slice.call(tb.children);
      kids.sort(function (a, b) {
        var d = (+a.getAttribute("data-i") || 0) - (+b.getAttribute("data-i") || 0);
        return d || (a.classList.contains("aui-dt-detail") ? 1 : 0) - (b.classList.contains("aui-dt-detail") ? 1 : 0);
      });
      reorder(tb, kids);
      el.__moved = false;
    });
  });
  A.after.push(function () {
    q("[data-aui-dt]").forEach(apply);
  });
  /** SearchBar → DataTable: an extra search on top of the table's own box */
  A.dt = {
    search: function (el, qs) {
      var s = state(el);
      if (s.ext === qs) return;
      s.ext = qs || "";
      s.page = 1;
      s.shown = 0;
      apply(el);
    },
    apply: apply,
    state: state,
  };
})();
