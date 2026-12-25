/* The new look (redesign, Part 1, approved 24 Dec 2026), before the first paint: everyone's since 25 Dec 2026, unless
   it was switched off on this device (app/core/look.ts keeps the choice). With it off, nothing here loads and nothing changes. */
(function () {
  var l = null;
  try { l = JSON.parse(localStorage.getItem("av.look") || "null"); } catch (e) { /* nothing kept: the usual */ }
  if (l && l.on === false) return;
  try {
    document.documentElement.classList.add("sun");
    var s = document.createElement("link"); s.rel = "stylesheet"; s.href = "/sun.css"; s.id = "sunCss";
    document.head.appendChild(s);
  } catch (e) { /* the look before it */ }
})();
