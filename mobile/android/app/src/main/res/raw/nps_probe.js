/* The NPS test (29 Dec 2026): describes the page's shape. Never reads what is typed; numbers and names are masked.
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
  var docs = [document]; Array.prototype.forEach.call(document.querySelectorAll("iframe"), function (f) { try { if (f.contentDocument) docs.push(f.contentDocument); } catch (e) { /* another site's */ } });
  var r = { p: location.pathname.split("/").map(mask).join("/") + (location.hash ? "#…" : ""), fields: [], buttons: [], selects: [], captcha: [], tables: [], frames: docs.length - 1, lib: (document.querySelector("[ng-version]") ? "angular " : "") + (W.jQuery ? "jquery " : "") + (document.querySelector("#root,#app") ? "app " : "") };
  var each = function (d, q, n, f) { Array.prototype.slice.call(d.querySelectorAll(q), 0, n).forEach(f); }, seen = function (e) { return !!(e.offsetWidth || e.offsetHeight); };
  // words of the site's own forms stay; any other word is "a", any digit "0"
  var FORM = /^(nps|pran|ipin|pin|user|id|password|captcha|otp|aadhaar|login|log|sign|in|out|with|using|submit|verify|continue|next|ok|close|cancel|reset|refresh|back|home|menu|generate|regenerate|resend|enter|get|send|mobile|email|agree|i|to|and|or|by|a|statement|transactions?|holdings?|sot|soh|new|views?|account|accounts|details|tier|ii|both|all|financial|quarter|years?|month|period|dates?|from|as|on|of|the|for|download|print|pdf|excel|file|click|here|select|show|yearly|investment|summary|scheme|schemes|wise|value|total|units?|nav|contributions?|redemptions?|withdrawals?|employee|employer|particulars|uploaded|amount|description|opening|closing|balance|rs|inr|gain|loss|notional|charges|returns?|xirr|e|c|g|u|n|pension|fund|subscriber|services?|requests?|status|profile|changes?|made|during|selected|current|preference|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)$/i;
  var form = function (t) { return String(t || "").trim().replace(/\s+/g, " ").replace(/[A-Za-z]+|\d/g, function (w) { return /\d/.test(w) ? "0" : FORM.test(w) ? w : "a"; }).replace(/[^ -~]+/g, "~").slice(0, 70); };
  r.gets = []; r.forms = []; r.heads = [];
  docs.forEach(function (d) {
    each(d, "a,button,input,i,span,img,div[onclick],[onclick]", 3000, function (e) {
      if (r.gets.length > 11) return;
      var own = [e.id, typeof e.className === "string" ? e.className : "", e.title, e.getAttribute("onclick"), e.getAttribute("href"), e.children.length < 3 ? e.innerText : ""].join(" ");
      if (/download|pdf|print/i.test(own)) r.gets.push([e.tagName.toLowerCase(), mask(e.id), mask(typeof e.className === "string" ? e.className : ""), mask(String(e.getAttribute("onclick") || "").replace(/\(.*/, "()")), form(e.innerText || e.title), seen(e) ? "" : "hidden"].join("|"));
    });
    each(d, "input,textarea", 25, function (e) { if (e.type !== "hidden") r.fields.push([e.type, mask(e.id), mask(e.name), mask(e.placeholder), seen(e) ? "" : "hidden"].join("|")); });
    each(d, "button,a,input[type=button],input[type=submit],input[type=image]", 400, function (e) { var t = String(e.innerText || e.value || "").trim().replace(/\s+/g, " "); var m = form(t); if (/[b-zB-Z]/.test(m) && r.buttons.length < 60) r.buttons.push([e.tagName.toLowerCase(), mask(e.id), m, seen(e) ? "" : "hidden"].join("|")); });
    each(d, "select", 8, function (e) { var o = e.options[e.options.length - 1]; r.selects.push([mask(e.id), mask(e.name), e.options.length, o ? o.text.replace(/[A-Za-z]/g, "A").replace(/\d/g, "0").slice(0, 30) : ""].join("|")); });
    each(d, "img,canvas", 60, function (e) {
      if (!/captcha/i.test(e.id + " " + e.className + " " + (e.src || "").slice(0, 200) + " " + (e.alt || ""))) return;
      var can = "no";
      try { var c = document.createElement("canvas"); c.width = e.naturalWidth || e.width; c.height = e.naturalHeight || e.height; if (c.width && c.height) { c.getContext("2d").drawImage(e, 0, 0); c.toDataURL(); can = "yes " + c.width + "x" + c.height; } } catch (x) { can = "blocked"; }
      r.captcha.push([e.tagName.toLowerCase(), mask(e.id), /^data:/.test(e.src || "") ? "in the page" : /^blob:/.test(e.src || "") ? "blob" : "a file", "can be shown in our own box: " + can].join("|"));
    });
    each(d, "form", 6, function (e) { r.forms.push([String(e.method), mask(String(e.getAttribute("action") || "").split("?")[0]), e.target ? "in " + mask(e.target) : "", Array.prototype.slice.call(e.elements, 0, 40).map(function (x) { return mask(x.name); }).filter(Boolean).join(",")].join("|")); });
    each(d, "h1,h2,h3,h4,label,legend,caption", 30, function (e) { if (seen(e)) r.heads.push(form(e.innerText)); });
    each(d, "table", 60, function (e) { if (r.tables.length > 13 || e.querySelector("table") || !/nav|units|contribution|scheme|statement|tier|financial/i.test(e.innerText || "")) return; r.tables.push([e.rows.length + " rows", mask(e.id), Array.prototype.slice.call(e.rows, 0, 9).map(function (w) { return Array.prototype.slice.call(w.cells, 0, 12).map(function (c) { return form(c.innerText); }).join(" ; "); }).join(" / ")].join("|")); });
  });
  return JSON.stringify(r);
})()
