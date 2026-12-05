// aui browser client: no framework state. Applies server patches, forwards events to the server.
// View-only helpers (pan/zoom position, drag highlight, countdown text) live here and never decide anything.
(function () {
  var root = document.getElementById("aui-root");
  if (!root) return;
  var base = document.body.getAttribute("data-aui-base") || location.pathname.replace(/\/$/, "");
  var v = +root.getAttribute("data-v") || 0;
  var epoch = root.getAttribute("data-e") || ""; // page process start: with v, tells the server what we already show
  var bar = document.querySelector(".aui-bar");
  var styleEl = document.getElementById("aui-css");
  var errEl = document.getElementById("aui-error");
  var ZH = /^zh/.test(document.documentElement.lang || "");
  var T = function (en, zh) {
    return ZH ? zh : en;
  };
  // Shared with the feature modules appended after this file (client-layout.js, client-charts.js, client-map.js,
  // client-deck.js): they register hooks here instead of patching this file.
  var A = (window.__aui = {
    root: root,
    base: base,
    T: T,
    ZH: ZH,
    v: function () {
      return v;
    },
    after: [], // fn(initial) after every full / patch render (re-apply view state, init widgets)
    before: [], // fn(msg) right before a full / patch render touches the DOM (msg.ops: the patch; undo browser-side reordering: client-table.js)
    tid: Math.random().toString(36).slice(2, 10), // this browser tab: server toasts with to "me" come back only here
    beforeSend: [], // fn(el, payload) before an action is posted; return false to swallow it
    afterSend: [], // fn(el, payload, res) after the server answered (res.ok, res.seq)
  });

  // Attributes listed in data-aui-own="a b c" belong to the browser (view state: selected tab, sheet detent, deck
  // position). The server may render initial values; once the browser changed them, a re-render leaves them alone.
  function owned(a) {
    var o = a.getAttribute && a.getAttribute("data-aui-own");
    return o ? o.split(/\s+/) : null;
  }

  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) {
      a.replaceWith(b);
      return;
    }
    if (a.nodeType === 3 || a.nodeType === 8) {
      if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
      return;
    }
    var i, at;
    var keepOpen = a.nodeName === "DETAILS" && a.open; // user-opened details stay open
    var keepPz = a.classList && a.classList.contains("aui-pz-in") ? a.style.transform : null;
    var own = owned(a), mine = {};
    if (own) for (i = 0; i < own.length; i++) if (a.__auiTouched && a.__auiTouched[own[i]]) mine[own[i]] = 1;
    for (i = a.attributes.length - 1; i >= 0; i--) {
      at = a.attributes[i];
      if (!b.hasAttribute(at.name) && !mine[at.name]) a.removeAttribute(at.name);
    }
    for (i = 0; i < b.attributes.length; i++) {
      at = b.attributes[i];
      if (mine[at.name]) continue;
      if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    }
    if (keepOpen) a.open = true;
    if (keepPz) a.style.transform = keepPz;
    var tag = a.nodeName;
    // checkboxes / radios always follow the server (a list that re-orders would otherwise carry the tick of the box
    // you just tapped — it still has focus — onto whatever item now sits in its place); only text fields keep what
    // the person is typing
    if (tag === "INPUT" && (a.type === "checkbox" || a.type === "radio")) a.checked = b.hasAttribute("checked");
    else if (a !== document.activeElement) {
      if (tag === "INPUT") {
        if (b.hasAttribute("value")) a.value = b.getAttribute("value");
      } else if (tag === "SELECT") {
        var s = b.querySelector("option[selected]");
        if (s) a.value = s.value;
      }
    }
    if (tag === "TEXTAREA") {
      if (a !== document.activeElement && a.defaultValue !== b.defaultValue) a.value = a.defaultValue = b.defaultValue;
      return;
    }
    var ac = Array.prototype.slice.call(a.childNodes), bc = Array.prototype.slice.call(b.childNodes);
    for (i = 0; i < bc.length; i++) {
      if (i < ac.length) morph(ac[i], bc[i]);
      else a.appendChild(bc[i]);
    }
    for (i = bc.length; i < ac.length; i++) a.removeChild(ac[i]);
  }

  function parse(html) {
    var t = document.createElement("template");
    t.innerHTML = html;
    return t.content.firstChild;
  }

  var seenScroll = {};
  // scroll to a [data-aui-scroll] element whose key was not on screen before (e.g. a newly selected item's detail)
  function scrollTargets(initial) {
    var els = root.querySelectorAll("[data-aui-scroll]"), now = {}, target = null;
    for (var i = 0; i < els.length; i++) {
      var k = els[i].getAttribute("data-aui-scroll");
      if (!k) continue;
      now[k] = 1;
      if (!initial && !seenScroll[k] && !target) target = els[i];
    }
    seenScroll = now;
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  var firstPaint = true;
  function after() {
    var initial = firstPaint;
    scrollTargets(firstPaint);
    firstPaint = false;
    scrollLogs();
    tick();
    for (var i = 0; i < A.after.length; i++) {
      try {
        A.after[i](initial);
      } catch (e) {
        console.error("aui after hook", e);
      }
    }
  }
  /** Browser-side view state: set an owned attribute (see data-aui-own) so re-renders keep it. */
  A.own = function (el, name, value) {
    (el.__auiTouched || (el.__auiTouched = {}))[name] = 1;
    if (value == null) el.removeAttribute(name);
    else el.setAttribute(name, value);
  };
  function scrollLogs() {
    var logs = root.querySelectorAll("[data-aui-autoscroll]");
    for (var i = 0; i < logs.length; i++) if (!logs[i].__auiUp) logs[i].scrollTop = logs[i].scrollHeight;
  }
  document.addEventListener(
    "scroll",
    function (e) {
      var el = e.target;
      if (el && el.hasAttribute && el.hasAttribute("data-aui-autoscroll")) el.__auiUp = el.scrollHeight - el.scrollTop - el.clientHeight > 24;
    },
    true,
  );

  var myBuild = document.body.getAttribute("data-aui-build") || "";
  var reloadAsked = false;
  function busyNow() {
    var a = document.activeElement;
    return (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) || document.querySelector("[data-aui-busy], .aui-sheet, .aui-scrim, .aui-utoast:not([hidden]), :popover-open");
  }
  function newFramework() {
    if (reloadAsked) return;
    var go = function () {
      if (busyNow()) return setTimeout(go, 3000); // wait until the person isn't typing / picking / in a dialog
      try {
        sessionStorage.setItem("aui:scroll:" + location.pathname, String(window.scrollY));
      } catch (e) {}
      location.reload();
    };
    reloadAsked = true;
    toast(T("aui was updated — reloading this page", "页面框架已更新，马上刷新"), false);
    setTimeout(go, 1500);
  }
  try {
    var sy = sessionStorage.getItem("aui:scroll:" + location.pathname);
    if (sy != null) sessionStorage.removeItem("aui:scroll:" + location.pathname), setTimeout(function () {
      window.scrollTo(0, +sy);
    }, 50);
  } catch (e) {}
  function before(m) {
    for (var i = 0; i < A.before.length; i++) {
      try {
        A.before[i](m);
      } catch (e) {
        console.error("aui before hook", e);
      }
    }
  }
  function full(m) {
    if (m.b && myBuild && m.b !== myBuild) return newFramework();
    before(m);
    var b = root.cloneNode(false);
    b.innerHTML = m.html;
    b.setAttribute("data-v", m.v);
    morph(root, b);
    v = m.v;
    if (m.e) epoch = m.e;
    if (m.css != null && styleEl) styleEl.textContent = m.css;
    after();
  }
  function resync() {
    fetch(base + "/html", { credentials: "same-origin" })
      .then(function (r) {
        return r.json();
      })
      .then(full)
      .catch(function () {});
  }
  function patch(m) {
    if (m.css != null && styleEl) styleEl.textContent = m.css;
    if (m.base !== v) return resync();
    before(m);
    for (var i = 0; i < m.ops.length; i++) {
      var op = m.ops[i], n = root;
      for (var j = 0; j < op.p.length && n; j++) n = n.childNodes[op.p[j]];
      // SVG elements report lowercase nodeName and must be parsed inside an <svg> to get the SVG namespace
      if (!n || n.nodeName.toUpperCase() !== op.t) return resync();
      var svg = n.namespaceURI === "http://www.w3.org/2000/svg" && n.nodeName.toLowerCase() !== "svg";
      var nn = svg ? parse("<svg>" + op.h + "</svg>") : parse(op.h);
      if (nn && svg) nn = nn.firstChild;
      if (nn) morph(n, nn);
    }
    v = m.v;
    root.setAttribute("data-v", v);
    after();
  }

  // ---- top bar: live / reconnecting ----
  function setLive(on) {
    if (!bar) return;
    bar.classList.toggle("off", !on);
    bar.classList.toggle("aui-live", on); // screenshots (src/shot.ts) wait for this
  }
  function status(m) {
    if (errEl) {
      var msg = m.error || "";
      errEl.hidden = !msg;
      // the page still shows a good version (the server keeps it when new code fails): a floating, dismissible notice
      // instead of a banner pushing the content down — reading and using the old version stays possible
      var hasContent = !!root.querySelector("[data-aui]") && !root.querySelector("[data-aui-render-error]");
      errEl.classList.toggle("aui-err-float", !!msg && hasContent);
      var ttl = errEl.querySelector(".text-body");
      if (ttl) ttl.textContent = msg && hasContent ? T("New version failed — still showing the last good one", "新版本出错，仍显示上一个正常版本") : T("Page failed", "页面出错");
      if (msg && errEl.__dismissed && errEl.__dismissed === msg.split("\n")[0]) errEl.hidden = true;
      var first = errEl.querySelector("[data-err-msg]"), rest = errEl.querySelector("[data-err-detail]");
      if (first) first.textContent = msg.split("\n")[0];
      if (rest) rest.textContent = msg.split("\n").slice(1).join("\n") || msg;
    }
    var u = document.getElementById("aui-updated");
    if (u && m.updatedAt) {
      u.setAttribute("data-aui-ago", m.updatedAt);
      tick();
    }
  }
  if (errEl) {
    // floating notice can be dismissed (it comes back only for a different error)
    var xb = document.createElement("button");
    xb.type = "button";
    xb.className = "aui-err-x";
    xb.setAttribute("aria-label", T("Dismiss", "关闭"));
    xb.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    xb.onclick = function () {
      var m0 = errEl.querySelector("[data-err-msg]");
      errEl.__dismissed = (m0 && m0.textContent) || "";
      errEl.hidden = true;
    };
    var box0 = errEl.firstElementChild;
    if (box0) box0.appendChild(xb);
    var rb = errEl.querySelector("[data-err-retry]");
    if (rb)
      rb.addEventListener("click", function () {
        rb.setAttribute("data-aui-busy", "");
        fetch(base.replace("/p/", "/api/pages/") + "/restart", { method: "POST", credentials: "same-origin" }).finally(function () {
          setTimeout(function () {
            rb.removeAttribute("data-aui-busy");
          }, 1500);
        });
      });
  }

  var poll = root.getAttribute("data-aui-poll");
  if (poll) {
    setLive(true);
    if (+poll) setInterval(resync, +poll * 1000);
  } else if (window.EventSource) {
    var es,
      retry = 1000;
    (function connect() {
      es = new EventSource(base + "/events?v=" + v + "&e=" + epoch + "&tid=" + A.tid);
      es.onopen = function () {
        retry = 1000;
        setLive(true);
      };
      es.addEventListener("full", function (e) {
        full(JSON.parse(e.data));
      });
      es.addEventListener("patch", function (e) {
        patch(JSON.parse(e.data));
      });
      es.addEventListener("status", function (e) {
        status(JSON.parse(e.data));
      });
      // toast("…") from the page process (client-feedback.js draws it)
      es.addEventListener("toast", function (e) {
        if (A.showToast) A.showToast(JSON.parse(e.data));
      });
      es.onerror = function () {
        setLive(false);
        es.close();
        setTimeout(connect, retry);
        retry = Math.min(retry * 2, 15000);
      };
    })();
  }

  // ---- relative times & countdowns ----
  function ago(t) {
    var s = Math.round((Date.now() - t) / 1000), f = s < 0;
    s = Math.abs(s);
    if (ZH) {
      var z = s < 45 ? s + " 秒" : s < 3600 ? Math.round(s / 60) + " 分钟" : s < 86400 ? Math.round(s / 3600) + " 小时" : Math.round(s / 86400) + " 天";
      return f ? z + "后" : z + "前";
    }
    var x = s < 45 ? s + "s" : s < 3600 ? Math.round(s / 60) + "m" : s < 86400 ? Math.round(s / 3600) + "h" : Math.round(s / 86400) + "d";
    return f ? "in " + x : x + " ago";
  }
  function cd(ms) {
    var late = ms < 0, m = Math.round(Math.abs(ms) / 60000), hh = Math.floor(m / 60);
    m %= 60;
    if (hh >= 48) {
      var dd = Math.floor(hh / 24);
      hh %= 24;
      if (ZH) return (late ? "已晚 " : "还剩 ") + dd + " 天 " + hh + " 小时";
      return dd + "d " + hh + "h " + (late ? "late" : "left");
    }
    if (ZH) {
      var z = hh ? hh + " 小时 " + m + " 分" : m + " 分钟";
      return late ? "已晚 " + z : "还剩 " + z;
    }
    var s = hh ? hh + "h " + m + "m" : m + "m";
    return late ? s + " late" : s + " left";
  }
  function tick() {
    var els = document.querySelectorAll("[data-aui-ago]"), i;
    for (i = 0; i < els.length; i++) {
      var t = +els[i].getAttribute("data-aui-ago");
      if (t) els[i].textContent = ago(t); // the top-bar indicator reads "3 秒前" / "3s ago" like everything else
    }
    // texts true only until a moment (e.g.「已选 · 5 秒内可撤销」): swap to data-aui-after once it has passed
    var us = document.querySelectorAll("[data-aui-until]");
    for (i = 0; i < us.length; i++) if (+us[i].getAttribute("data-aui-until") <= Date.now()) (us[i].textContent = us[i].getAttribute("data-aui-after") || ""), us[i].removeAttribute("data-aui-until");
    var cds = document.querySelectorAll("[data-aui-countdown]");
    for (i = 0; i < cds.length; i++) {
      var left = +cds[i].getAttribute("data-aui-countdown") - Date.now();
      cds[i].textContent = cd(left);
    }
  }
  setInterval(tick, 1000);

  // ---- toast (top, one at a time, failures offer Retry) ----
  var toastTimer;
  function toast(msg, bad, retryFn) {
    var t = document.querySelector(".aui-toast");
    if (!t) {
      t = document.createElement("div");
      t.setAttribute("role", "status");
      document.body.appendChild(t);
    }
    t.className = "aui-toast";
    t.innerHTML = '<span class="ic"></span><span class="msg"></span>';
    t.querySelector(".ic").innerHTML = bad ? ICON_X : ICON_OK;
    t.querySelector(".ic").style.color = bad ? "var(--aui-bad-ink)" : "var(--aui-good-ink)";
    t.querySelector(".msg").textContent = msg;
    t.querySelector(".msg").style.flex = "1";
    if (retryFn) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = T("Retry", "重试");
      b.className = "aui-toast-btn";
      b.onclick = function () {
        t.hidden = true;
        retryFn();
      };
      t.appendChild(b);
    }
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.hidden = true;
    }, bad ? 8000 : 2200);
  }
  var ICON_CLOCK = '<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>';
  var ICON_X = '<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>';
  var ICON_OK = '<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>';
  var ICON_SHIELD = '<svg class="icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>';
  var ICON_LOCK = '<svg class="icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  var ICON_UNDO = '<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/></svg>';
  var ICON_DOT = '<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1"/></svg>';

  // ---- undo toast: "已选「…」" + 撤销 + a bar shrinking over the window (one at a time, under the top bar) ----
  var utoastTimer;
  function utoast(msg, ms, onUndo, icon) {
    var t = document.querySelector(".aui-utoast");
    if (!t) {
      t = document.createElement("div");
      t.className = "aui-utoast";
      t.setAttribute("role", "status");
      t.innerHTML = '<div class="row"><span class="ic"></span><span class="msg"></span><button type="button" class="undo"></button></div><div class="bar"><i></i></div>';
      document.body.appendChild(t);
    }
    var old = document.querySelector(".aui-toast");
    if (old) old.hidden = true;
    t.classList.toggle("undone", !onUndo);
    t.querySelector(".ic").innerHTML = icon || (onUndo ? ICON_OK : ICON_UNDO);
    t.querySelector(".msg").textContent = msg;
    var b = t.querySelector(".undo");
    b.textContent = T("Undo", "撤销");
    b.hidden = !onUndo;
    b.onclick = onUndo
      ? function () {
          b.onclick = null;
          onUndo();
        }
      : null;
    var bar = t.querySelector(".bar > i");
    bar.style.transition = "none";
    bar.style.transform = "scaleX(1)";
    t.querySelector(".bar").style.visibility = onUndo ? "" : "hidden";
    t.hidden = false;
    document.documentElement.classList.add("aui-utoast-on"); // decks lift their bottom row above it (deck.css)
    void bar.offsetWidth; // restart the countdown
    if (onUndo) {
      bar.style.transition = "transform " + ms + "ms linear";
      bar.style.transform = "scaleX(0)";
    }
    clearTimeout(utoastTimer);
    utoastTimer = setTimeout(function () {
      t.hidden = true;
      document.documentElement.classList.remove("aui-utoast-on");
      document.dispatchEvent(new CustomEvent("aui:utoast-off")); // decks guard the card while its options move back
      b.onclick = null;
    }, onUndo ? ms : ms || 2200);
  }

  // ---- confirm: bottom sheet on phones, modal on wide screens; the action button names the action ----
  // o: { title: bold one-liner, picked: "你选的：…", undoMs: undo window after confirming, lock: irreversible (lock icon) }
  function confirmBox(msg, okLabel, danger, o) {
    o = o || {};
    return new Promise(function (res) {
      var scrim = document.createElement("div");
      scrim.className = "aui-scrim";
      var d = document.createElement("div");
      d.className = "aui-sheet";
      d.setAttribute("role", "dialog");
      d.setAttribute("aria-modal", "true");
      d.innerHTML =
        '<div class="handle"></div><div class="aui-sheet-head"><span class="ic"></span><div class="aui-sheet-text"><p class="tt"></p><p class="t"></p></div><button type="button" class="x" aria-label="Cancel"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>' +
        '<div class="aui-sheet-pick" hidden>' + ICON_DOT + '<span class="k">' + T("You picked: ", "你选的：") + '</span><span class="v"></span></div>' +
        '<div class="aui-sheet-undo" hidden>' + ICON_UNDO + "<span></span></div>" +
        '<div class="aui-sheet-actions"><button type="button" class="no">' + T("Cancel", "取消") + '</button><button type="button" class="ok"></button></div>';
      var ic = d.querySelector(".ic");
      ic.innerHTML = o.lock ? ICON_LOCK : ICON_SHIELD;
      if (o.title || o.picked) ic.className = "ic round " + (danger ? "bad" : "warn");
      else ic.style.color = danger ? "var(--aui-bad-ink)" : "var(--aui-warn-ink)";
      var tt = d.querySelector(".tt");
      if (o.title) tt.textContent = o.title;
      else tt.remove();
      if (msg && msg.trim()) d.querySelector(".t").textContent = msg;
      else d.querySelector(".t").remove();
      if (o.picked) {
        d.querySelector(".aui-sheet-pick .v").textContent = o.picked;
        d.querySelector(".aui-sheet-pick").hidden = false;
      }
      if (o.undoMs) {
        var secs = Math.round(o.undoMs / 1000);
        d.querySelector(".aui-sheet-undo span").textContent = T("You can still undo for " + secs + " s after confirming; the agent gets nothing before that", "确认后 " + secs + " 秒内还能撤销，Agent 那时还没收到");
        d.querySelector(".aui-sheet-undo").hidden = false;
      }
      var ok = d.querySelector(".ok");
      ok.textContent = okLabel || T("Confirm", "确认");
      if (danger) ok.classList.add("danger");
      document.body.appendChild(scrim);
      document.body.appendChild(d);
      function done(x) {
        scrim.remove();
        d.remove();
        document.removeEventListener("keydown", esc);
        res(x);
      }
      function esc(e) {
        if (e.key === "Escape") done(false);
      }
      document.addEventListener("keydown", esc);
      scrim.onclick = d.querySelector(".x").onclick = d.querySelector(".no").onclick = function () {
        done(false);
      };
      ok.onclick = function () {
        done(true);
      };
      var t = document.querySelector(".aui-toast");
      if (t) t.hidden = true;
      ok.focus();
    });
  }
  function labelOf(el) {
    var dl = el.getAttribute && el.getAttribute("data-label");
    if (dl) return dl.length > 40 ? dl.slice(0, 40) + "…" : dl;
    var t = (el.innerText || el.value || "").trim().split("\n")[0];
    return t.length > 40 ? t.slice(0, 40) + "…" : t;
  }

  var SECRET = /pass(word)?|secret|token|api[-_]?key|credential/i;
  function rid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }
  /** POST one action. Every action carries a client key (cid): the server answers a resend of the same key with the
   *  first result instead of running / logging it twice. Rejects on network failure (or `ms` timeout). */
  function post(payload, ms) {
    payload.tid = payload.tid || A.tid;
    var ctl = window.AbortController && ms ? new AbortController() : null;
    var to = ctl ? setTimeout(function () { ctl.abort(); }, ms) : 0;
    return fetch(base + "/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), credentials: "same-origin", signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        clearTimeout(to);
        return r.json().then(function (res) {
          // toasts the callback raised for this browser (the same ones may also arrive over SSE: shown once)
          if (res && res.toasts && A.showToast) for (var i = 0; i < res.toasts.length; i++) A.showToast(res.toasts[i]);
          return res;
        }, function () {
          return { ok: false, error: "HTTP " + r.status };
        });
      }, function (e) {
        clearTimeout(to);
        throw e;
      });
  }
  /** The element whose data-aui-<kind> is handler h (the button, the form, the fieldset). */
  function holderOf(el, h) {
    for (var n = el; n && n.getAttribute; n = n.parentElement)
      if (n.getAttribute("data-aui-click") === h || n.getAttribute("data-aui-submit") === h || n.getAttribute("data-aui-change") === h || n.getAttribute("data-aui-drop") === h) return n;
    return el;
  }

  // ---- outbox: actions inside [data-aui-queue] (Deck) are kept in localStorage until the server has them ----
  var OB_KEY = "aui-outbox:" + base, inflight = {}, failed = {};
  function obRead() {
    try {
      return JSON.parse(localStorage.getItem(OB_KEY) || "[]");
    } catch (e) {
      return [];
    }
  }
  function obWrite(list) {
    try {
      if (list.length) localStorage.setItem(OB_KEY, JSON.stringify(list));
      else localStorage.removeItem(OB_KEY);
    } catch (e) {}
  }
  function obAdd(p) {
    var l = obRead();
    l.push(p);
    obWrite(l);
  }
  function obDel(cid) {
    var l = obRead(), n = l.length;
    l = l.filter(function (p) {
      return p.cid !== cid;
    });
    obWrite(l);
    delete failed[cid];
    return l.length !== n;
  }
  /** sync state for the page (Deck shows「同步中」/「N 件没送到」): fn({ inflight, failed: [payload…] }) */
  A.onSync = [];
  function syncChanged() {
    var l = obRead(), f = [], n = 0;
    for (var i = 0; i < l.length; i++) {
      if (failed[l[i].cid]) f.push(l[i]);
      else if (inflight[l[i].cid]) n++;
    }
    for (var k = 0; k < A.onSync.length; k++)
      try {
        A.onSync[k]({ inflight: n, failed: f });
      } catch (e) {
        console.error("aui sync hook", e);
      }
  }
  /** Send one queued payload; resolves with the server's answer, or null when the network failed (kept for later). */
  function obSend(p) {
    if (inflight[p.cid]) return inflight[p.cid];
    var pr = post(p, 12000)
      .then(function (res) {
        obDel(p.cid);
        return res;
      })
      .catch(function () {
        failed[p.cid] = 1;
        return null;
      })
      .then(function (res) {
        delete inflight[p.cid];
        syncChanged();
        return res;
      });
    inflight[p.cid] = pr;
    delete failed[p.cid];
    syncChanged();
    return pr;
  }
  /** Resend everything still queued (on reconnect, on「重试」, every 15 s while something is stuck, on load). */
  function flush() {
    var l = obRead();
    for (var i = 0; i < l.length; i++) if (!inflight[l[i].cid]) obSend(l[i]).then(landedLater(l[i]));
  }
  // a queued tap from before a reload has no send() waiting for it: report it to the undo machinery / hooks
  function landedLater(p) {
    return function (res) {
      if (!res) return;
      var u = undos[p.cid];
      if (u) u.landed(res);
      if (!res.ok) toast(res.error || T("Action failed", "操作失败"), true);
      for (var ai = 0; ai < A.afterSend.length; ai++) A.afterSend[ai](null, p, res);
    };
  }
  window.addEventListener("online", flush);
  setInterval(function () {
    for (var k in failed) return flush();
  }, 15000);
  setTimeout(flush, 600);
  A.flush = flush;

  // ---- undo windows (onUndo): toast with 撤销 for data-aui-undo-ms; undo = post the undo handler with undoes=<seq> ----
  var undos = {}, lastUndo = null;
  A.onUndo = []; // fn(el, payload) right after the human tapped 撤销 (Deck slides the card back)
  function startUndo(holder, el, payload) {
    var ms = +holder.getAttribute("data-aui-undo-ms") || 5000;
    var u = { cid: payload.cid, payload: payload, el: el, h: holder.getAttribute("data-aui-undo"), name: holder.getAttribute("data-aui-undo-name"), v: v, until: Date.now() + ms, res: null, undone: false };
    var label = payload.valueLabel || labelOf(el);
    var text = holder.getAttribute("data-aui-undo-text") || (payload.valueLabel || el.tagName === "FORM" ? T("Picked “" + label + "”", "已选「" + label + "」") : T("Done: “" + label + "”", "已执行「" + label + "」"));
    // a decision card on a wide screen: say which question (the next card is already showing) and the key that undoes
    var qt = payload.qtitle;
    if (qt && window.matchMedia && matchMedia("(min-width: 1024px)").matches) text = T("“" + qt + "”: " + text + " · Z to undo", "「" + qt + "」" + text + " · Z 撤销");
    u.landed = function (res) {
      u.res = res;
      // the server refused the action (the page's callback said no): there is nothing to undo — drop the「已选」toast,
      // the red error toast says what went wrong
      if (res && !res.ok && !u.undone) {
        var t = document.querySelector(".aui-utoast");
        if (t && lastUndo === u) t.hidden = true;
        if (lastUndo === u) lastUndo = null;
        return;
      }
      if (u.undone) fire();
    };
    function fire() {
      if (!u.res || !u.res.ok || u.res.seq == null) return; // the action itself failed / was dropped: nothing to take back
      var p = { h: u.h, v: u.v, value: payload.value, valueLabel: payload.valueLabel, undoes: u.res.seq, cid: rid(), expect: u.name || undefined };
      var go = function () {
        post(p, 15000)
          .then(function (res) {
            if (!res.ok) return toast(res.error || T("Undo failed", "撤销失败"), true, go);
            if (res.late) toast(T("Undone, but the agent may already have it", "已撤销，但 Agent 可能已经收到"), true);
          })
          .catch(function () {
            toast(T("Undo not sent: offline", "撤销没送到：网络断开"), true, go);
          });
      };
      go();
    }
    u.undo = function () {
      if (u.undone) return;
      u.undone = true;
      if (lastUndo === u) lastUndo = null;
      // never reached the server (still queued / offline): just drop it, nothing to tell the server
      var dropped = obDel(payload.cid);
      if (dropped) syncChanged();
      if (u.res) fire();
      // decisions go to an Agent: say it never saw this one; other undos (mute, schedule) just say undone
      var forAgent = el && el.closest && el.closest("[data-aui=decision], .aui-deck");
      utoast(forAgent ? T("Undone — the agent never got it", "已撤销，Agent 没收到") : T("Undone", "已撤销"), 2200, null);
      for (var k = 0; k < A.onUndo.length; k++)
        try {
          A.onUndo[k](el, payload);
        } catch (e) {
          console.error("aui undo hook", e);
        }
    };
    undos[payload.cid] = u;
    lastUndo = u;
    setTimeout(function () {
      if (lastUndo === u) lastUndo = null;
      delete undos[payload.cid];
    }, ms + 60000);
    // "later" actions (snooze:<id>) aren't answers: a clock, not a check
    var nm = el.getAttribute && (el.getAttribute("data-aui-name") || el.getAttribute("name") || "");
    utoast(text, ms, u.undo, /^snooze:/.test(nm || "") ? ICON_CLOCK : null);
    return u;
  }
  /** Undo the latest action whose window is still open (Deck: Z key). Returns false when there is none. */
  A.undo = function () {
    if (!lastUndo || Date.now() > lastUndo.until) return false;
    lastUndo.undo();
    return true;
  };

  function send(el, h, payload, ask, okLabel, danger) {
    var holder = holderOf(el, h);
    var title = el.getAttribute && el.getAttribute("data-aui-confirm-title");
    var undoable = holder.hasAttribute("data-aui-undo");
    var form = holder.tagName === "FORM" ? holder : null;
    var picked = form && payload.valueLabel ? payload.valueLabel + (form.getAttribute("data-aui-ctx") ? " · " + form.getAttribute("data-aui-ctx") : "") : null;
    var go =
      ask || title
        ? confirmBox(ask || "", (el.getAttribute && el.getAttribute("data-aui-confirm-ok")) || okLabel, danger, { title: title, picked: title ? picked : null, undoMs: undoable ? +holder.getAttribute("data-aui-undo-ms") || 5000 : 0, lock: el.hasAttribute && el.hasAttribute("data-aui-lock") })
        : Promise.resolve(true);
    return go.then(function (ok) {
      if (!ok) return false;
      payload.h = h;
      payload.v = v;
      payload.cid = payload.cid || rid();
      var name = holder.getAttribute("data-aui-name");
      if (name) payload.expect = name;
      for (var hi = 0; hi < A.beforeSend.length; hi++) if (A.beforeSend[hi](el, payload) === false) return false;
      var queued = !!holder.closest("[data-aui-queue]");
      var u = undoable ? startUndo(holder, el, payload) : null;
      var done = function (res) {
        if (u) u.landed(res);
        if (!res.ok) toast(res.error || T("Action failed", "操作失败"), true, /stale/.test(res.error || "") || queued || res.seq != null ? null : run);
        for (var ai = 0; ai < A.afterSend.length; ai++) A.afterSend[ai](el, payload, res);
        return res.ok;
      };
      if (queued) {
        // optimistic: the page moves on at once; the tap waits in localStorage until the server has it
        obAdd(payload);
        obSend(payload).then(function (res) {
          if (res) done(res);
          else for (var ai = 0; ai < A.afterSend.length; ai++) A.afterSend[ai](el, payload, { ok: false, queued: true, error: "offline" });
        });
        return Promise.resolve(true);
      }
      el.setAttribute("data-aui-busy", "");
      var run = function () {
        return post(payload)
          .then(function (res) {
            el.removeAttribute("data-aui-busy");
            return done(res);
          })
          .catch(function (e) {
            el.removeAttribute("data-aui-busy");
            toast(T("Offline: ", "网络断开：") + e.message, true, run);
            return false;
          });
      };
      return run();
    });
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("[data-aui-click]");
    if (!el || el.disabled) return;
    if (el.type === "submit" && el.form && el.form.hasAttribute("data-aui-submit")) return; // handled by submit
    e.preventDefault();
    send(el, el.getAttribute("data-aui-click"), { value: el.value || el.getAttribute("data-value") || undefined, valueLabel: el.value ? labelOf(el) : undefined }, el.getAttribute("data-aui-confirm"), labelOf(el), el.hasAttribute("data-aui-danger"));
  });

  function controlValue(box, target) {
    if (box.matches("input,select,textarea")) {
      if (box.type === "checkbox") return box.checked;
      return box.value;
    }
    var inputs = box.querySelectorAll("input,select,textarea");
    if (box.hasAttribute("data-aui-multi")) {
      var out = [];
      for (var i = 0; i < inputs.length; i++) if (inputs[i].checked) out.push(inputs[i].value);
      return out;
    }
    if (target && target.type === "radio") return target.value;
    if (target) return target.type === "checkbox" ? target.checked : target.value;
    return undefined;
  }
  document.addEventListener("change", function (e) {
    var el = e.target.closest && e.target.closest("[data-aui-change]");
    if (!el) return;
    send(el, el.getAttribute("data-aui-change"), { value: controlValue(el, e.target) }, el.getAttribute("data-aui-confirm"), null, el.hasAttribute("data-aui-danger"));
  });
  // slider labels follow the thumb while dragging (the server gets the value on release)
  document.addEventListener("input", function (e) {
    if (e.target.type !== "range") return;
    var box = e.target.closest("[data-aui=slider]"), out = box && box.querySelector("output");
    if (!out) return;
    var labels = box.__labels || (box.__labels = JSON.parse(box.getAttribute("data-labels") || "null"));
    out.textContent = labels && labels[String(+e.target.value)] != null ? labels[String(+e.target.value)] : e.target.value;
  });

  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!form.hasAttribute || !form.hasAttribute("data-aui-submit")) return;
    e.preventDefault();
    var fd = new FormData(form, e.submitter || undefined);
    var values = {}, secret = [];
    var multi = {};
    var ms = form.querySelectorAll("[data-aui-multi] input");
    for (var i = 0; i < ms.length; i++) multi[ms[i].name] = true;
    fd.forEach(function (val, k) {
      if (typeof val !== "string") val = val.name;
      if (k in values) {
        if (!Array.isArray(values[k])) values[k] = [values[k]];
        values[k].push(val);
      } else values[k] = multi[k] ? [val] : val;
    });
    for (var k in multi) if (!(k in values)) values[k] = [];
    var pw = form.querySelectorAll("input[type=password]");
    for (i = 0; i < pw.length; i++) secret.push(pw[i].name);
    var sub = e.submitter;
    var ask = (sub && sub.getAttribute("data-aui-confirm")) || form.getAttribute("data-aui-confirm");
    var danger = (sub && sub.hasAttribute("data-aui-danger")) || form.hasAttribute("data-aui-danger");
    var value = sub && sub.name ? sub.value : undefined;
    var busyEl = sub && sub.name === "choice" ? sub : form;
    send(busyEl, form.getAttribute("data-aui-submit"), { values: values, value: value, valueLabel: sub && sub.name ? labelOf(sub) : undefined, secret: secret }, ask, sub ? labelOf(sub) : null, danger).then(function (ok) {
      if (ok && !form.hasAttribute("data-aui-keep")) form.reset();
    });
  });

  // ---- drag & drop (mouse: native DnD; touch: tap an item, then tap a target) ----
  var picked = null;
  function dropTo(zone, value) {
    zone.classList.remove("aui-over");
    send(zone, zone.getAttribute("data-aui-drop"), { value: value }, zone.getAttribute("data-aui-confirm"));
  }
  document.addEventListener("dragstart", function (e) {
    var d = e.target.closest && e.target.closest("[data-aui-drag]");
    if (!d) return;
    e.dataTransfer.setData("text/plain", d.getAttribute("data-aui-drag"));
    e.dataTransfer.effectAllowed = "move";
    document.body.classList.add("aui-moving");
  });
  document.addEventListener("dragend", function () {
    document.body.classList.remove("aui-moving");
  });
  document.addEventListener("dragover", function (e) {
    var z = e.target.closest && e.target.closest("[data-aui-drop]");
    if (!z) return;
    e.preventDefault();
    z.classList.add("aui-over");
  });
  document.addEventListener("dragleave", function (e) {
    var z = e.target.closest && e.target.closest("[data-aui-drop]");
    if (z) z.classList.remove("aui-over");
  });
  document.addEventListener("drop", function (e) {
    var z = e.target.closest && e.target.closest("[data-aui-drop]");
    if (!z) return;
    e.preventDefault();
    document.body.classList.remove("aui-moving");
    dropTo(z, e.dataTransfer.getData("text/plain"));
  });
  document.addEventListener(
    "click",
    function (e) {
      var d = e.target.closest && e.target.closest("[data-aui-drag]");
      if (d) {
        if (picked) picked.classList.remove("aui-picked");
        picked = picked === d ? null : d;
        if (picked) picked.classList.add("aui-picked");
        document.body.classList.toggle("aui-moving", !!picked);
        if (picked) toast(T("Now tap where it should go", "再点一下要放的位置"), false);
        e.preventDefault();
        return;
      }
      var z = picked && e.target.closest && e.target.closest("[data-aui-drop]");
      if (z) {
        e.preventDefault();
        e.stopPropagation();
        var val = picked.getAttribute("data-aui-drag");
        picked.classList.remove("aui-picked");
        picked = null;
        document.body.classList.remove("aui-moving");
        dropTo(z, val);
      }
    },
    true,
  );

  // ---- pan & zoom (maps, diagrams): client-map.js (camera, gestures, tiles, semantic zoom) ----

  A.send = send; // send(el, handlerId, payload, confirmText?, okLabel?, danger?) → Promise<ok>
  A.toast = toast; // toast(msg, bad?, retryFn?)
  A.confirmBox = confirmBox; // confirmBox(msg, okLabel?, danger?, { title, picked, undoMs, lock }?) → Promise<boolean>
  A.utoast = utoast; // utoast(msg, ms, onUndo?, iconHtml?): the undo toast (no onUndo: a plain note for ms)
  A.post = post; // post(payload, timeoutMs?) → Promise<res>: raw POST /act
  A.labelOf = labelOf;
  A.resync = resync;
  A.runAfter = after;
  // feature modules (appended after this file) run their setup, then the first after() pass
  window.__auiReady = function () {
    after();
  };
})();
