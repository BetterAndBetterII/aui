// aui browser module: agent views (Trace running timers, MessageList stick-to-bottom). Appended after client.js; uses
// window.__aui. View state only: scroll position and the "new messages" pill never reach the server.
(function () {
  function fmtMs(ms) {
    if (ms == null || !isFinite(ms) || ms < 0) return "";
    if (ms < 1000) return Math.round(ms) + " ms";
    if (ms < 60000) return (ms / 1000).toFixed(ms < 10000 ? 2 : 1).replace(/\.?0+$/, "") + " s";
    var m = Math.floor(ms / 60000), s = Math.round((ms % 60000) / 1000);
    if (m < 60) return m + "m " + (s < 10 ? "0" : "") + s + "s";
    var hh = Math.floor(m / 60);
    m %= 60;
    return hh + "h " + (m < 10 ? "0" : "") + m + "m";
  }
  window.__auiAgentMath = { fmtMs: fmtMs };

  var A = window.__aui;
  if (!A || typeof document === "undefined") return;
  var root = A.root;

  // running steps: "12.3 s" keeps counting
  setInterval(function () {
    var els = root.querySelectorAll("[data-aui-since]");
    for (var i = 0; i < els.length; i++) {
      var t = +els[i].getAttribute("data-aui-since");
      if (t) els[i].textContent = fmtMs(Date.now() - t);
    }
  }, 250);

  // ---------------------------------------------------------------- message list
  function atBottom(sc) {
    return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 48;
  }
  function jumpOf(sc) {
    return sc.parentElement && sc.parentElement.querySelector(":scope > [data-aui-msgs-jump]");
  }
  function showJump(sc, on) {
    var b = jumpOf(sc);
    if (b && b.hidden === on) A.own(b, "hidden", on ? null : "");
  }
  function toBottom(sc, smooth) {
    sc.__autoUntil = Date.now() + (smooth ? 700 : 50);
    if (smooth && sc.scrollTo) sc.scrollTo({ top: sc.scrollHeight, behavior: "smooth" });
    else sc.scrollTop = sc.scrollHeight;
  }
  document.addEventListener(
    "scroll",
    function (e) {
      var sc = e.target;
      if (!sc || !sc.hasAttribute || !sc.hasAttribute("data-aui-msgs")) return;
      if (atBottom(sc)) {
        sc.__stuck = true;
        sc.__autoUntil = 0;
        showJump(sc, false);
      } else if (!(sc.__autoUntil > Date.now())) sc.__stuck = false; // the human scrolled up to read
    },
    true,
  );
  // a finger or wheel during our own smooth scroll means the human took over
  ["wheel", "touchstart"].forEach(function (ev) {
    document.addEventListener(
      ev,
      function (e) {
        var sc = e.target.closest && e.target.closest("[data-aui-msgs]");
        if (sc) sc.__autoUntil = 0;
      },
      { passive: true, capture: true },
    );
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-aui-msgs-jump]");
    if (!b) return;
    var sc = b.parentElement.querySelector("[data-aui-msgs]");
    if (!sc) return;
    sc.__stuck = true;
    showJump(sc, false);
    toBottom(sc, true);
  });

  A.after.push(function () {
    var ss = root.querySelectorAll("[data-aui-msgs]");
    for (var i = 0; i < ss.length; i++) {
      var sc = ss[i], first = sc.__h == null, grew = sc.scrollHeight > (sc.__h || 0) + 1;
      if (first) {
        sc.__stuck = true;
        toBottom(sc, false);
        var box = sc.parentElement;
        // new messages animate in from now on (not the ones already there on load)
        setTimeout(function (b) {
          return function () {
            A.own(b, "data-ready", "");
          };
        }(box), 50);
      } else if (grew) {
        if (sc.__stuck) toBottom(sc, sc.scrollHeight - sc.scrollTop - sc.clientHeight < sc.clientHeight * 1.5);
        else showJump(sc, true);
      }
      sc.__h = sc.scrollHeight;
    }
  });
})();
