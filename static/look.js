/* The new look (redesign, Part 1, approved 24 Dec 2026), before the first paint: only when it's switched on, on this device
   (app/core/look.ts keeps the choice). With it off, nothing here loads and nothing changes. */
(function () {
  try {
    var l = JSON.parse(localStorage.getItem("av.look") || "null");
    if (!l || l.on !== true) return;
    document.documentElement.classList.add("sun");
    var s = document.createElement("link"); s.rel = "stylesheet"; s.href = "/sun.css"; s.id = "sunCss";
    document.head.appendChild(s);
  } catch (e) { /* the usual look */ }
})();
