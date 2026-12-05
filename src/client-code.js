// aui browser module: code (CodeBlock copy / wrap / fold, Diff layout switch, Tree folders). Appended after client.js;
// uses window.__aui. View state only — kept on the elements as browser-owned attributes so re-renders leave it alone.
(function () {
  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root, T = A.T;

  function codeText(box) {
    var ls = box.querySelectorAll(".aui-cl"), out = [];
    for (var i = 0; i < ls.length; i++) out.push(ls[i].textContent);
    return out.join("\n");
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    // plain http on a tailnet / LAN address: the old way
    return new Promise(function (res, rej) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (e) {}
      ta.remove();
      if (ok) res();
      else rej(new Error("copy failed"));
    });
  }
  A.copyText = A.copyText || copyText;
  function moreLabel(box) {
    var b = box.querySelector("[data-aui-code-more]");
    if (!b) return;
    var open = box.hasAttribute("data-open"), s = b.querySelector("span");
    if (s) s.textContent = b.getAttribute(open ? "data-less" : "data-more");
    b.setAttribute("aria-expanded", open ? "true" : "false");
  }

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;
    var b = t.closest("[data-aui-code-copy]");
    if (b) {
      var box = b.closest(".aui-code");
      copyText(codeText(box)).then(
        function () {
          A.own(box, "data-copied", "");
          clearTimeout(box.__copyT);
          box.__copyT = setTimeout(function () {
            A.own(box, "data-copied", null);
          }, 1600);
        },
        function () {
          A.toast(T("Could not copy", "复制失败"), true);
        },
      );
      return;
    }
    b = t.closest("[data-aui-code-wrap]");
    if (b) {
      var cb = b.closest(".aui-code");
      A.own(cb, "data-wrap", cb.hasAttribute("data-wrap") ? null : "");
      return;
    }
    b = t.closest("[data-aui-code-more]");
    if (b) {
      var c2 = b.closest(".aui-code"), opening = !c2.hasAttribute("data-open");
      A.own(c2, "data-open", opening ? "" : null);
      moreLabel(c2);
      if (!opening && c2.getBoundingClientRect().top < 0) c2.scrollIntoView({ block: "start" });
      return;
    }
    b = t.closest("[data-aui-diff-mode]");
    if (b) {
      e.preventDefault();
      A.own(b.closest(".aui-diff"), "data-mode", b.getAttribute("data-aui-diff-mode"));
      return;
    }
    // a tree folder with selectFolders: the tap opens / closes it and selects it on the server
    var s = t.closest("summary.aui-tree-r");
    if (s) {
      var sel = s.parentElement && s.parentElement.querySelector(":scope > [data-aui-tree-sel]");
      if (sel && sel.getAttribute("data-aui-click")) A.send(sel, sel.getAttribute("data-aui-click"), { value: sel.value });
    }
  });

  // folders / diff files the human opened or closed stay that way through re-renders
  document.addEventListener(
    "toggle",
    function (e) {
      var d = e.target;
      if (d && d.tagName === "DETAILS" && /(^|\s)open(\s|$)/.test(d.getAttribute("data-aui-own") || "")) (d.__auiTouched || (d.__auiTouched = {})).open = 1;
    },
    true,
  );

  A.after.push(function () {
    var cs = root.querySelectorAll(".aui-code[data-fold][data-open]");
    for (var i = 0; i < cs.length; i++) moreLabel(cs[i]);
  });
})();
