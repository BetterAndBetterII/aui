// aui browser module: feedback. Appended after client.js; uses window.__aui (see client.js).
// - toasts from the page process (`toast("…")` in a callback / source): drawn like the undo toast, one at a time;
//   the same toast can arrive twice (live connection + the /act answer) and is shown once.
// - CopyButton: copies to the clipboard locally (plain-http pages too); nothing is sent unless the page gave onCopy.
(function () {
  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var T = A.T;
  var ICON_CHECK = '<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>';

  // ---------------------------------------------------------------- toast()
  var shown = {}, seen = [], el = null, timer = 0;
  function hide() {
    clearTimeout(timer);
    if (el) el.hidden = true;
  }
  /** m: { k, text, tone, ms, svg? } */
  function showToast(m) {
    if (!m || m.text == null) return;
    if (m.k) {
      if (shown[m.k]) return;
      shown[m.k] = 1;
      seen.push(m.k);
      if (seen.length > 60) delete shown[seen.shift()];
    }
    if (!el) {
      el = document.createElement("div");
      el.className = "aui-stoast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      el.innerHTML = '<div class="row"><span class="ic"></span><span class="msg"></span></div>';
      el.addEventListener("click", hide);
      document.body.appendChild(el);
    }
    el.setAttribute("data-tone", m.tone || "neutral");
    var ic = el.querySelector(".ic");
    ic.innerHTML = m.svg || "";
    ic.hidden = !m.svg;
    el.querySelector(".msg").textContent = String(m.text);
    el.hidden = false;
    el.style.animation = "none";
    void el.offsetWidth; // replay the entrance for a new message
    el.style.animation = "";
    clearTimeout(timer);
    timer = setTimeout(hide, +m.ms || 2600);
  }
  A.showToast = showToast;

  // ---------------------------------------------------------------- CopyButton
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", ""); // no keyboard on phones
    ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px";
    document.body.appendChild(ta);
    var sel = document.getSelection(), prev = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    ta.focus({ preventScroll: true });
    ta.select();
    try {
      ta.setSelectionRange(0, text.length);
    } catch (e) {}
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {}
    ta.remove();
    if (prev && sel) {
      sel.removeAllRanges();
      sel.addRange(prev);
    }
    return ok;
  }
  /** → Promise<boolean>. navigator.clipboard needs https / localhost; tailnet pages over http use the old way. */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext)
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return legacyCopy(text);
        },
      );
    return Promise.resolve(legacyCopy(text));
  }
  A.copyText = copyText;
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-aui-copy],[data-aui-copy-prev]");
    if (!b) return;
    var text;
    if (b.hasAttribute("data-aui-copy")) text = b.getAttribute("data-aui-copy") || "";
    else {
      var p = b.previousElementSibling;
      text = p ? (p.innerText || p.textContent || "").trim() : "";
    }
    copyText(text).then(function (ok) {
      try {
        b.focus({ preventScroll: true });
      } catch (e) {}
      if (!ok) return A.toast(T("Could not copy", "复制失败"), true);
      b.setAttribute("data-copied", "");
      var t = b.querySelector(".aui-copy-t");
      if (t) {
        if (!b.__word) b.__word = t.textContent;
        t.textContent = b.getAttribute("data-done") || T("Copied", "已复制");
      } else showToast({ text: b.getAttribute("data-done") || T("Copied", "已复制"), tone: "good", ms: 1400, svg: ICON_CHECK });
      clearTimeout(b.__ct);
      b.__ct = setTimeout(function () {
        b.removeAttribute("data-copied");
        var t2 = b.querySelector(".aui-copy-t");
        if (t2 && b.__word) t2.textContent = b.__word;
      }, 1600);
    });
  });
})();
