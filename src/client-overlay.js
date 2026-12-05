// aui browser module: overlays (Dialog, AlertDialog, Popover, Tooltip, HoverCard). Appended after client.js; uses
// window.__aui. View state only: which dialog / popover is open lives here (re-renders keep it, nothing is logged).
// Server actions inside them are ordinary data-aui-click / data-aui-submit elements that client.js sends.
(function () {
  // pure helper — tests load this file without a page (window.__auiOverlayMath)
  /** where a floating box goes: r = trigger rect, w/h = box size, vw/vh = viewport → { x, y, side } */
  function placeBox(r, w, h, vw, vh, side, align) {
    var gap = 8, m = 8;
    var room = {
      bottom: vh - r.bottom - gap - m >= h,
      top: r.top - gap - m >= h,
      right: vw - r.right - gap - m >= w,
      left: r.left - gap - m >= w,
    };
    var order = { bottom: ["bottom", "top", "right", "left"], top: ["top", "bottom", "right", "left"], right: ["right", "left", "bottom", "top"], left: ["left", "right", "bottom", "top"] }[side] || ["bottom", "top"];
    var s = side;
    for (var i = 0; i < order.length; i++)
      if (room[order[i]]) {
        s = order[i];
        break;
      }
    if (!room[s]) s = r.top > vh - r.bottom ? "top" : "bottom"; // nothing fits: the bigger half, clamped below
    var x, y;
    if (s === "bottom" || s === "top") {
      x = align === "start" ? r.left : align === "end" ? r.right - w : r.left + r.width / 2 - w / 2;
      y = s === "bottom" ? r.bottom + gap : r.top - gap - h;
    } else {
      y = align === "start" ? r.top : align === "end" ? r.bottom - h : r.top + r.height / 2 - h / 2;
      x = s === "right" ? r.right + gap : r.left - gap - w;
    }
    x = Math.max(m, Math.min(vw - w - m, x));
    y = Math.max(m, Math.min(vh - h - m, y));
    return { x: Math.round(x), y: Math.round(y), side: s };
  }
  window.__auiOverlayMath = { placeBox: placeBox };

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root;
  var hoverMq = window.matchMedia ? matchMedia("(hover: hover) and (pointer: fine)") : { matches: false };
  var cssEsc = function (s) {
    return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&");
  };

  // ---------------------------------------------------------------- dialogs
  function dlgOf(id) {
    return root.querySelector('dialog[data-aui-dialog="' + cssEsc(id) + '"]') || document.querySelector('dialog[data-aui-dialog="' + cssEsc(id) + '"]');
  }
  function touch(d) {
    (d.__auiTouched || (d.__auiTouched = {})).open = 1;
  }
  function openDlg(d) {
    if (!d || d.open) return;
    touch(d);
    hideAll();
    try {
      d.showModal();
    } catch (e) {
      d.setAttribute("open", "");
    }
    // phones: the sheet's body starts at the top
    var b = d.querySelector(".aui-dlg-body");
    if (b) b.scrollTop = 0;
  }
  function closeDlg(d) {
    if (!d || !d.open) return;
    touch(d);
    if (d.close) d.close();
    else d.removeAttribute("open");
  }
  A.openDialog = function (id) {
    openDlg(dlgOf(id));
  };
  A.closeDialog = function (id) {
    closeDlg(dlgOf(id));
  };
  // closing by any route (×, Esc, backdrop, <DialogClose>, after an action): the page's onClose, when it has one
  document.addEventListener(
    "close",
    function (e) {
      var d = e.target;
      if (!d || !d.classList || !d.classList.contains("aui-dlg")) return;
      if (d.__auiQuiet) return void (d.__auiQuiet = false);
      var b = d.querySelector("[data-aui-dialog-onclose]");
      if (b && b.getAttribute("data-aui-click")) A.send(b, b.getAttribute("data-aui-click"), {});
    },
    true,
  );
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var o = t.closest("[data-aui-dialog-open]");
    if (o) {
      openDlg(dlgOf(o.getAttribute("data-aui-dialog-open")));
      return;
    }
    var d = t.closest("dialog.aui-dlg");
    if (!d) return;
    if (t.closest("[data-aui-dialog-close]")) return closeDlg(d);
    // a tap on the backdrop (the dialog element itself, outside its box)
    if (t === d) {
      var r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDlg(d);
    }
  });
  // after a successful action inside: AlertDialog's action closes it; a submitted form closes its Dialog
  A.afterSend.push(function (el, payload, res) {
    if (!el || !res || !res.ok || !el.closest) return;
    var d = el.closest("dialog.aui-dlg");
    if (!d || !d.open) return;
    if (el.hasAttribute("data-aui-dialog-ok")) return closeDlg(d);
    var form = el.tagName === "FORM" ? el : el.closest("form");
    if (form && d.hasAttribute("data-submit-close") && payload && payload.values) closeDlg(d);
  });

  var hashDone = false;
  function hashDialog() {
    var m = /(?:^#|&)dialog=([^&]+)/.exec(location.hash || "");
    return m ? decodeURIComponent(m[1]) : null;
  }

  // ---------------------------------------------------------------- popovers
  var open = []; // { wrap, pop }
  var hoverTimer = 0, leaveTimer = 0;
  function popOf(wrap) {
    for (var c = wrap.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains("aui-fpop")) return c;
    return null;
  }
  function trigOf(wrap) {
    return wrap.firstElementChild;
  }
  function isOpen(p) {
    try {
      return p.matches(":popover-open");
    } catch (e) {
      return p.hasAttribute("data-open");
    }
  }
  function rectOf(t) {
    var rs = t.getClientRects();
    // an inline trigger spanning lines: anchor to its first line; display:contents children: their box
    if (rs.length) return rs[0];
    var c = t.firstElementChild;
    return c ? c.getBoundingClientRect() : t.getBoundingClientRect();
  }
  function place(wrap) {
    var p = popOf(wrap), t = trigOf(wrap);
    if (!p || !t) return;
    var r = rectOf(t);
    if (r.bottom < 0 || r.top > innerHeight) return hide(wrap);
    var at = placeBox(r, p.offsetWidth, p.offsetHeight, document.documentElement.clientWidth || innerWidth, innerHeight, p.getAttribute("data-side") || "bottom", p.getAttribute("data-align") || "center");
    p.style.left = at.x + "px";
    p.style.top = at.y + "px";
    p.setAttribute("data-placed", at.side);
  }
  function show(wrap) {
    var p = popOf(wrap);
    if (!p) return;
    if (!isOpen(p)) {
      try {
        p.showPopover();
      } catch (e) {
        p.setAttribute("data-open", "");
      }
    }
    if (!open.some(function (o) { return o.wrap === wrap; })) open.push({ wrap: wrap, pop: p });
    trigOf(wrap).setAttribute("aria-expanded", "true");
    place(wrap);
  }
  function hide(wrap) {
    var p = popOf(wrap);
    open = open.filter(function (o) {
      return o.wrap !== wrap;
    });
    if (p && isOpen(p)) {
      try {
        p.hidePopover();
      } catch (e) {
        p.removeAttribute("data-open");
      }
    }
    var t = trigOf(wrap);
    if (t) t.removeAttribute("aria-expanded");
  }
  function hideAll(except) {
    open.slice().forEach(function (o) {
      if (o.wrap !== except && !(except && o.pop.contains(except))) hide(o.wrap);
    });
  }
  A.popover = { show: show, hide: hide, hideAll: hideAll };
  function wrapOfTrigger(t) {
    var tr = t.closest && t.closest("[data-aui-flt-trigger]");
    return tr && tr.parentElement && tr.parentElement.classList.contains("aui-flt") ? tr.parentElement : null;
  }

  // outside tap / click closes (popovers are manual: no native light dismiss racing the trigger's own click)
  document.addEventListener(
    "pointerdown",
    function (e) {
      var t = e.target;
      if (!open.length || !t.closest) return;
      open.slice().forEach(function (o) {
        if (o.pop.contains(t) || trigOf(o.wrap).contains(t)) return;
        // a popover holding the tapped popover's trigger stays (nested: tooltip inside a popover)
        var w = wrapOfTrigger(t);
        if (w && o.pop.contains(w)) return;
        hide(o.wrap);
      });
    },
    true,
  );
  document.addEventListener("click", function (e) {
    var w = wrapOfTrigger(e.target);
    if (!w) return;
    var mode = w.getAttribute("data-mode");
    var mouse = hoverMq.matches && e.pointerType !== "touch" && e.pointerType !== "pen";
    if (mode === "hover" && mouse) return; // desktop hover cards / tooltips open on hover; a click is the trigger's own
    var p = popOf(w);
    if (!p) return;
    if (isOpen(p)) {
      if (mode === "click" || !mouse) hide(w);
      return;
    }
    // phones: the first tap on a hover card's link only opens the card
    if (mode === "hover" && e.target.closest("a[href]")) e.preventDefault();
    show(w);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && open.length) {
      hide(open[open.length - 1].wrap);
      e.stopPropagation();
    }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".aui-flt-u[data-aui-flt-trigger]")) {
      e.preventDefault();
      var w = e.target.parentElement;
      if (isOpen(popOf(w))) hide(w);
      else show(w);
    }
  });
  // desktop hover (mouse only): tooltip after 250 ms, hover card after 400 ms; leaving waits 150 ms so the pointer can
  // move into a hover card
  document.addEventListener("pointerover", function (e) {
    if (e.pointerType !== "mouse" || !hoverMq.matches) return;
    var t = e.target;
    if (!t.closest) return;
    var w = wrapOfTrigger(t);
    var inPop = t.closest(".aui-fpop-hovercard");
    if (inPop) {
      clearTimeout(leaveTimer);
      return;
    }
    if (!w || w.getAttribute("data-mode") !== "hover") return;
    clearTimeout(leaveTimer);
    if (isOpen(popOf(w))) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(function () {
      open.slice().forEach(function (o) {
        if (o.wrap.getAttribute("data-mode") === "hover" && !o.pop.contains(w)) hide(o.wrap);
      });
      show(w);
    }, w.getAttribute("data-aui") === "tooltip" ? 250 : 400);
  });
  document.addEventListener("pointerout", function (e) {
    if (e.pointerType !== "mouse" || !hoverMq.matches) return;
    var t = e.target, to = e.relatedTarget;
    if (!t.closest) return;
    var w = wrapOfTrigger(t) || (t.closest(".aui-fpop-hovercard") && t.closest(".aui-flt"));
    if (!w || w.getAttribute("data-mode") !== "hover") return;
    if (to && (w.contains(to) || popOf(w).contains(to))) return;
    clearTimeout(hoverTimer);
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(function () {
      hide(w);
    }, 150);
  });
  // keyboard focus shows tooltips too
  document.addEventListener("focusin", function (e) {
    var w = wrapOfTrigger(e.target);
    if (w && w.getAttribute("data-aui") === "tooltip" && e.target.matches && e.target.matches(":focus-visible")) show(w);
  });
  document.addEventListener("focusout", function (e) {
    var w = wrapOfTrigger(e.target);
    if (w && w.getAttribute("data-aui") === "tooltip") hide(w);
  });
  var raf = 0;
  function replace() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      open.slice().forEach(function (o) {
        if (!document.contains(o.pop) || !isOpen(o.pop)) return hide(o.wrap);
        place(o.wrap);
      });
    });
  }
  window.addEventListener("scroll", replace, true);
  window.addEventListener("resize", replace);

  // after every render: server-driven `open`, the #dialog= deep link, re-place open popovers (content may have grown)
  A.after.push(function (initial) {
    var ds = root.querySelectorAll("dialog.aui-dlg");
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i], want = d.hasAttribute("data-open");
      if (d.__auiSrv === want) continue;
      var first = d.__auiSrv === undefined;
      d.__auiSrv = want;
      if (want) openDlg(d);
      else if (!first && d.open) {
        d.__auiQuiet = true; // the server closed it: not the human, so no onClose
        closeDlg(d);
      }
    }
    if (!hashDone) {
      hashDone = true;
      var id = hashDialog();
      if (id) openDlg(dlgOf(id));
    }
    replace();
  });
})();
