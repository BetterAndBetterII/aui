// aui browser module: controls (NumberInput / Stepper stepping, PullRefresh gesture, InfiniteList "near the end").
// Appended after client.js; uses window.__aui. Sends only through the page's own handlers (client.js send) and the page
// refresh API; numbers being stepped are browser state until they settle.
(function () {
  // pure helpers — tests load this file without a page (window.__auiControlsMath)
  function decimals(n) {
    var s = String(n), i = s.indexOf(".");
    return i < 0 ? 0 : s.length - i - 1;
  }
  function snap(v, step, min, max) {
    step = step || 1;
    if (!isFinite(v)) v = min != null ? min : 0;
    var base = min != null ? min : 0, d = Math.max(decimals(step), decimals(base));
    var x = base + Math.round((v - base) / step) * step;
    if (min != null && x < min) x = min;
    if (max != null && x > max) x = max;
    return +x.toFixed(d);
  }
  /** pull distance → shown offset (resistance) */
  function damp(dy) {
    return dy <= 0 ? 0 : Math.min(140, dy * 0.5 + Math.max(0, dy - 160) * -0.25);
  }
  window.__auiControlsMath = { snap: snap, damp: damp };

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root, T = A.T;
  var num = function (el, k) {
    var v = el.getAttribute(k);
    return v == null || v === "" ? null : +v;
  };

  // ---------------------------------------------------------------- number input / stepper
  function boxOf(el) {
    return el.closest && el.closest(".aui-num");
  }
  function inputOf(box) {
    return box.querySelector(".aui-num-in");
  }
  function sync(box, v) {
    var mn = num(box, "data-min"), mx = num(box, "data-max");
    var bs = box.querySelectorAll(".aui-num-b");
    if (box.hasAttribute("data-disabled")) return;
    if (bs[0]) bs[0].disabled = v != null && mn != null && v <= mn;
    if (bs[1]) bs[1].disabled = v != null && mx != null && v >= mx;
    var inp = inputOf(box);
    if (inp && v != null) inp.setAttribute("aria-valuenow", String(v));
  }
  function setLocal(box, v) {
    var inp = inputOf(box);
    inp.__auiLocal = { v: String(v), base: inp.getAttribute("value") };
    inp.value = String(v);
    sync(box, v);
  }
  function commit(box) {
    clearTimeout(box.__numT);
    box.__numT = 0;
    if (!box.hasAttribute("data-aui-change")) return; // a plain form field: nothing to send
    var inp = inputOf(box);
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function step(box, dir) {
    var inp = inputOf(box), st = num(box, "data-step") || 1, mn = num(box, "data-min"), mx = num(box, "data-max");
    var cur = inp.value.trim() === "" ? (dir > 0 ? (mn != null ? mn - st : 0) : mn != null ? mn + st : 0) : +inp.value.replace(",", ".");
    var v = snap(cur + dir * st, st, mn, mx);
    setLocal(box, v);
    clearTimeout(box.__numT);
    box.__numT = setTimeout(function () {
      commit(box);
    }, 500);
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-aui-num]");
    if (!b || b.disabled) return;
    var box = boxOf(b);
    if (!box || box.hasAttribute("data-disabled")) return;
    e.preventDefault();
    step(box, +b.getAttribute("data-aui-num"));
  });
  // hold − / + to keep stepping
  var hold = null;
  document.addEventListener("pointerdown", function (e) {
    var b = e.target.closest && e.target.closest("[data-aui-num]");
    if (!b || b.disabled) return;
    var box = boxOf(b), dir = +b.getAttribute("data-aui-num");
    hold = { t: setTimeout(function rep() {
      if (b.disabled) return;
      step(box, dir);
      hold.held = true;
      hold.t = setTimeout(rep, 90);
    }, 450) };
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (hold) clearTimeout(hold.t);
      hold = null;
    }, true);
  });
  document.addEventListener("keydown", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("aui-num-in")) return;
    var box = boxOf(t);
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      step(box, e.key === "ArrowUp" ? 1 : -1);
    } else if (e.key === "Enter" && box.hasAttribute("data-aui-change")) {
      e.preventDefault();
      t.blur(); // native change → sent by client.js
    }
  });
  // typed numbers snap when the field is left; the change event that follows carries the snapped value
  document.addEventListener(
    "change",
    function (e) {
      var t = e.target;
      if (!t.classList || !t.classList.contains("aui-num-in")) return;
      var box = boxOf(t);
      if (t.value.trim() === "") return;
      var v = snap(+t.value.replace(",", "."), num(box, "data-step") || 1, num(box, "data-min"), num(box, "data-max"));
      if (String(v) !== t.value) setLocal(box, v);
      else t.__auiLocal = { v: t.value, base: t.getAttribute("value") };
      sync(box, v);
    },
    true,
  );

  // ---------------------------------------------------------------- pull to refresh
  var pull = null;
  function ptrBusy(box, on) {
    if (on) box.setAttribute("data-state", "busy");
    else box.removeAttribute("data-state");
    var txt = box.querySelector(".aui-ptr-txt");
    if (txt) txt.textContent = txt.getAttribute(on ? "data-busy" : "data-pull");
  }
  function offset(box, px) {
    var body = box.querySelector(".aui-ptr-body"), ind = box.querySelector(".aui-ptr-ind");
    body.style.transform = px ? "translateY(" + px + "px)" : "";
    ind.style.height = px + "px";
  }
  function refresh(box) {
    if (box.getAttribute("data-state") === "busy") return;
    ptrBusy(box, true);
    offset(box, 64);
    var t0 = Date.now();
    var go = box.querySelector("[data-aui-ptr-go]");
    var p = go && go.getAttribute("data-aui-click")
      ? A.send(go, go.getAttribute("data-aui-click"), {})
      : fetch(A.base.replace("/p/", "/api/pages/") + "/refresh", { method: "POST", credentials: "same-origin" }).then(function (r) {
          return r.json().then(function (j) {
            if (!j.ok) A.toast(j.error || T("Refresh failed", "刷新失败"), true);
            return j.ok;
          });
        });
    Promise.resolve(p)
      .catch(function () {
        A.toast(T("Refresh failed: offline", "刷新失败：网络断开"), true);
      })
      .then(function () {
        setTimeout(function () {
          ptrBusy(box, false);
          offset(box, 0);
        }, Math.max(0, 600 - (Date.now() - t0)));
      });
  }
  A.pullRefresh = refresh;
  document.addEventListener(
    "touchstart",
    function (e) {
      var box = e.target.closest && e.target.closest(".aui-ptr");
      if (!box || e.touches.length !== 1 || (document.scrollingElement || document.documentElement).scrollTop > 0) return;
      if (box.getAttribute("data-state") === "busy" || e.target.closest(".aui-inf-box, .aui-pz, .aui-cmp, input, textarea, [data-aui-swipe]")) return;
      pull = { box: box, y0: e.touches[0].clientY, x0: e.touches[0].clientX, dy: 0, on: false };
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    function (e) {
      if (!pull) return;
      var dy = e.touches[0].clientY - pull.y0, dx = e.touches[0].clientX - pull.x0;
      if (!pull.on) {
        if (dy < 8 || Math.abs(dx) > dy) {
          if (dy < -4 || Math.abs(dx) > 10) pull = null;
          return;
        }
        if ((document.scrollingElement || document.documentElement).scrollTop > 0) return void (pull = null);
        pull.on = true;
        pull.box.setAttribute("data-pulling", "");
      }
      if (e.cancelable) e.preventDefault();
      pull.dy = dy;
      var px = damp(dy);
      offset(pull.box, px);
      var ready = px >= 64;
      pull.box.setAttribute("data-state", ready ? "release" : "pull");
      var txt = pull.box.querySelector(".aui-ptr-txt");
      if (txt) txt.textContent = txt.getAttribute(ready ? "data-release" : "data-pull");
    },
    { passive: false },
  );
  function pullEnd() {
    if (!pull) return;
    var p = pull;
    pull = null;
    p.box.removeAttribute("data-pulling");
    if (!p.on) return;
    if (damp(p.dy) >= 64) refresh(p.box);
    else {
      p.box.removeAttribute("data-state");
      offset(p.box, 0);
    }
  }
  document.addEventListener("touchend", pullEnd);
  document.addEventListener("touchcancel", pullEnd);
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-aui-ptr-btn]");
    if (!b) return;
    var box = b.closest(".aui-ptr");
    if (box.getAttribute("data-state") === "busy") return;
    box.setAttribute("data-state", "busy");
    var go = box.querySelector("[data-aui-ptr-go]");
    var p = go && go.getAttribute("data-aui-click") ? A.send(go, go.getAttribute("data-aui-click"), {}) : fetch(A.base.replace("/p/", "/api/pages/") + "/refresh", { method: "POST", credentials: "same-origin" });
    Promise.resolve(p).catch(function () {}).then(function () {
      setTimeout(function () {
        box.removeAttribute("data-state");
      }, 400);
    });
  });

  // ---------------------------------------------------------------- infinite list
  var io = window.IntersectionObserver
    ? new IntersectionObserver(
        function (es) {
          es.forEach(function (en) {
            if (en.isIntersecting) maybeLoad(en.target);
          });
        },
        { rootMargin: "0px 0px 320px 0px" },
      )
    : null;
  var ioBox = {}; // scroll boxes get their own observer (root = the box)
  function countOf(btn) {
    var c = btn.getAttribute("data-count");
    if (c != null) return c;
    var items = btn.parentElement && btn.parentElement.querySelector(".aui-inf-items");
    return items ? String(items.childElementCount) : "";
  }
  function maybeLoad(btn) {
    if (!document.contains(btn) || btn.hasAttribute("data-aui-busy") || !btn.getAttribute("data-aui-click")) return;
    var c = countOf(btn);
    if (btn.__auiFired === c) return; // this batch already asked; wait for the page to grow
    btn.__auiFired = c;
    A.send(btn, btn.getAttribute("data-aui-click"), {}).then(function (ok) {
      if (!ok) btn.__auiFired = null; // failed: a later scroll / tap may try again
    });
  }
  function near(btn) {
    var r = btn.getBoundingClientRect();
    var box = btn.closest(".aui-inf-box");
    var bottom = box ? box.getBoundingClientRect().bottom : innerHeight;
    return r.top < bottom + 320 && r.bottom > 0;
  }
  A.after.push(function () {
    var bs = root.querySelectorAll(".aui-inf-more");
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (!b.__auiObs) {
        b.__auiObs = 1;
        var box = b.closest(".aui-inf-box");
        if (box && window.IntersectionObserver) {
          var k = Math.random().toString(36).slice(2);
          box.__ioK = box.__ioK || k;
          var o = ioBox[box.__ioK] || (ioBox[box.__ioK] = new IntersectionObserver(function (es) {
            es.forEach(function (en) {
              if (en.isIntersecting) maybeLoad(en.target);
            });
          }, { root: box, rootMargin: "0px 0px 240px 0px" }));
          o.observe(b);
        } else if (io) io.observe(b);
      }
      // still at the end after a batch arrived (short pages): ask for the next one
      if (b.__auiFired != null && b.__auiFired !== countOf(b) && near(b)) maybeLoad(b);
    }
    // numbers stepped in the browser survive unrelated re-renders until the server's value changes
    var ins = root.querySelectorAll(".aui-num-in");
    for (i = 0; i < ins.length; i++) {
      var inp = ins[i], loc = inp.__auiLocal;
      if (!loc) continue;
      if (inp.getAttribute("value") === loc.base && inp !== document.activeElement) inp.value = loc.v;
      else if (inp.getAttribute("value") !== loc.base) inp.__auiLocal = null;
      var bx = boxOf(inp);
      if (bx) sync(bx, inp.value === "" ? null : +inp.value);
    }
  });
})();
