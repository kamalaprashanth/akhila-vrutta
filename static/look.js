/* Sunrise, the app's look, before the first paint (app/core/look.ts does the rest). */
(function () {
  document.documentElement.classList.add("sun");
  var s = document.createElement("link"); s.rel = "stylesheet"; s.href = "/sun.css"; s.id = "sunCss";
  document.head.appendChild(s);
})();
