/* The app's look, before the first paint (app/core/look.ts does the rest). The new design, when it's on, comes over Sunrise's. */
(function () {
  var h = document.documentElement, on = false;
  try { on = (JSON.parse(localStorage.getItem("av.look") || "{}") || {}).design === "new"; } catch (e) { /* the usual look */ }
  function add(id, href) { var s = document.createElement("link"); s.rel = "stylesheet"; s.href = href; s.id = id; document.head.appendChild(s); }
  h.classList.add("sun"); add("sunCss", "/sun.css");
  if (on) { h.classList.add("orb"); add("orbCss", "/orbit.css"); }
})();
