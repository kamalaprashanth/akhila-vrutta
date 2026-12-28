/* The EPFO test (28 Dec 2026): describes the page's shape. Never reads what is typed; numbers and names are masked.
   Runs every two seconds; also remembers PDFs the page makes itself, and how it asks for one, so they can be collected. */
(function () {
  var W = window, mask = function (s) { return String(s || "").replace(/\d{3,}/g, "#").slice(0, 60); };
  if (!W.__avP) {
    var P = W.__avP = { blobs: [], posts: [], out: {} };
    try {
      var mk = URL.createObjectURL;
      URL.createObjectURL = function (b) { var u = mk.apply(URL, arguments); if (b instanceof Blob) { P.blobs.push({ u: u, b: b }); if (P.blobs.length > 8) P.blobs.shift(); } return u; };
    } catch (e) { /* the page's own rules */ }
    var keep = function (f) {
      try {
        if (String(f.method).toLowerCase() !== "post" || f.querySelector('input[type="password"]')) return;
        P.posts.push({ u: f.action, d: new URLSearchParams(new FormData(f)).toString() }); if (P.posts.length > 5) P.posts.shift();
      } catch (e) { /* nothing kept */ }
    };
    document.addEventListener("submit", function (e) { keep(e.target); }, true);
    try { var sub = HTMLFormElement.prototype.submit; HTMLFormElement.prototype.submit = function () { keep(this); return sub.apply(this, arguments); }; } catch (e) { /* as above */ }
  }
  var WORD = /^(sign ?in|log ?in|log ?out|sign ?out|submit|verify|continue|next|ok|close|view|download|print|passbook|view passbook|download passbook|(view |download )?passbook( \[?(old|new|yearly)[^\d]{0,20})?|get otp|resend otp|refresh|search|home|claims?|select|member passbook|download as pdf|pdf)$/i;
  var HEAD = /month|wage|epf|eps|contribution|balance|date|particular|employee|employer|pension|credit|debit|transaction|interest|withdraw/i;
  var docs = [document]; Array.prototype.forEach.call(document.querySelectorAll("iframe"), function (f) { try { if (f.contentDocument) docs.push(f.contentDocument); } catch (e) { /* another site's */ } });
  var r = { p: location.pathname.split("/").map(mask).join("/") + (location.hash ? "#…" : ""), fields: [], buttons: [], selects: [], captcha: [], tables: [], frames: docs.length - 1, lib: (document.querySelector("[ng-version]") ? "angular " : "") + (W.jQuery ? "jquery " : "") + (document.querySelector("#root,#app") ? "app " : "") };
  var each = function (d, q, n, f) { Array.prototype.slice.call(d.querySelectorAll(q), 0, n).forEach(f); }, seen = function (e) { return !!(e.offsetWidth || e.offsetHeight); };
  docs.forEach(function (d) {
    each(d, "input,textarea", 25, function (e) { if (e.type !== "hidden") r.fields.push([e.type, mask(e.id), mask(e.name), mask(e.placeholder), seen(e) ? "" : "hidden"].join("|")); });
    each(d, "button,a,input[type=button],input[type=submit]", 200, function (e) { var t = String(e.innerText || e.value || "").trim().replace(/\s+/g, " "); if (WORD.test(t) && r.buttons.length < 25) r.buttons.push([e.tagName.toLowerCase(), mask(e.id), t, seen(e) ? "" : "hidden"].join("|")); });
    each(d, "select", 8, function (e) { var o = e.options[e.options.length - 1]; r.selects.push([mask(e.id), mask(e.name), e.options.length, o ? o.text.replace(/[A-Za-z]/g, "A").replace(/\d/g, "0").slice(0, 30) : ""].join("|")); });
    each(d, "img,canvas", 60, function (e) {
      if (!/captcha/i.test(e.id + " " + e.className + " " + (e.src || "").slice(0, 200) + " " + (e.alt || ""))) return;
      var can = "no";
      try { var c = document.createElement("canvas"); c.width = e.naturalWidth || e.width; c.height = e.naturalHeight || e.height; if (c.width && c.height) { c.getContext("2d").drawImage(e, 0, 0); c.toDataURL(); can = "yes " + c.width + "x" + c.height; } } catch (x) { can = "blocked"; }
      r.captcha.push([e.tagName.toLowerCase(), mask(e.id), /^data:/.test(e.src || "") ? "in the page" : /^blob:/.test(e.src || "") ? "blob" : "a file", "can be shown in our own box: " + can].join("|"));
    });
    each(d, "table", 8, function (e) { r.tables.push([e.rows.length + " rows", Array.prototype.slice.call(e.querySelectorAll("th"), 0, 14).map(function (h) { return String(h.innerText).trim(); }).filter(function (t) { return HEAD.test(t); }).map(mask).join(", ")].join("|")); });
  });
  return JSON.stringify(r);
})()
