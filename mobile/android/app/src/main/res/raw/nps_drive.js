/* Works Protean's NPS site for "Get from Protean" (29 Dec 2026): fills the sign-in, tells what the page shows, picks a year and hands
   over the statement on the page. The captcha is only shown to the person, who types it. Put in the page again before every question;
   it starts once. Names and ids are from the owner's test on the real site, 29 Dec 2026. */
(function () {
  if (window.__avD) return;
  var D = window.__avD = {}, pg = String(Math.random()).slice(2, 10);
  var q = function (s, d) { return (d || document).querySelector(s); }, all = function (s, d) { return Array.prototype.slice.call((d || document).querySelectorAll(s)); };
  var seen = function (e) { return !!(e && (e.offsetWidth || e.offsetHeight)); }, txt = function (e) { return String((e && (e.textContent || e.value)) || "").replace(/\s+/g, " ").trim(); };
  var link = function (re) { return all("a").filter(function (e) { return re.test(txt(e)); })[0]; };
  /* the subscriber's sign-in: the form shown with a password and a captcha */
  var form = function () { return all("form").filter(function (f) { return seen(q('input[type="password"]', f)) && q('[name="userID"]', f) && q('[name*="aptcha"]', f); })[0]; };
  var field = function () { var f = form(); return f && q('[name*="aptcha"]', f); };
  var box = function (e) { return e.getBoundingClientRect(); };
  /* the captcha's picture. Nothing on Protean's page calls it that (his phone, 29 Dec 2026), so it's known by standing beside the box
     for it: a picture, a drawing or a background, of a captcha's size, the nearest one; its address or name settles it when it tells */
  var pic = function () {
    var i = field(); if (!i) return null; var b = box(i), best = null, near = 1e9;
    all("img,canvas,svg,input[type=image],div,span,td,p,label").forEach(function (e) {
      if (!seen(e) || e.contains(i)) return;
      var img = e.tagName === "IMG", drawn = /^(IMG|CANVAS|INPUT|svg)$/i.test(e.tagName); if (img && !(e.complete && e.naturalWidth > 1)) return;
      var bg = drawn ? "" : getComputedStyle(e).backgroundImage; if (!drawn && !/url\(/.test(bg)) return;
      var r = box(e); if (r.width < 45 || r.width > 420 || r.height < 16 || r.height > 170) return;
      var d = Math.max(0, b.top - r.bottom, r.top - b.bottom) + Math.max(0, b.left - r.right, r.left - b.right); if (d > 220) return;
      if (/randomnumber|captcha/i.test([e.src, e.id, e.className && e.className.baseVal === undefined ? e.className : "", e.alt, bg].join(" "))) d -= 1000;
      if (d < near) { near = d; best = e; }
    });
    return best;
  };
  /* what the site says went wrong: short, shown, and about that */
  var says = function () {
    var out = [];
    all("body *").forEach(function (e) {
      if (out.length > 7 || e.children.length > 3 || /^(SCRIPT|STYLE|OPTION|SELECT|A|LABEL|INPUT)$/.test(e.tagName) || !seen(e)) return;
      var t = txt(e); if (t.length > 5 && t.length < 220 && /invalid|incorrect|wrong|mismatch|not match|does ?n.t|expired|locked|blocked|disabled|exceed|already logged|unable|try again|no (record|data|transaction)|not available/i.test(t) && out.indexOf(t) < 0) out.push(t);
    });
    return out;
  };
  var put = function (e, v) {
    if (!e) return;
    var P = e.tagName === "SELECT" ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, "value").set.call(e, v);
    (e.tagName === "SELECT" ? ["change"] : ["input", "keyup", "change", "blur"]).forEach(function (k) { e.dispatchEvent(new Event(k, { bubbles: true })); });
  };
  var opts = function (e) { return e ? Array.prototype.slice.call(e.options).map(function (o) { return [o.value, txt(o)]; }) : []; };
  var tables = function () { return all("table").filter(function (t) { return !q("table", t); }); };
  var isStmt = function () { return !!(q("#invdtlNew") || tables().some(function (t) { return t.rows.length < 3 && /scheme\s*wise\s*summary/i.test(txt(t)); })); };
  D.state = function () {
    var f = form(), im = pic();
    return JSON.stringify({ pg: pg, at: location.pathname.split("/").pop() || "", ready: document.readyState === "complete", form: !!f, cap: im ? im.tagName : f && performance.now() > 5000 ? "area" : "", menu: !f && !!link(/^transaction statement$/i),
      change: !f && all('input[type="password"]').filter(seen).length > 1, step: !f && all("input").some(function (e) { return seen(e) && /otp/i.test(e.id + e.name + e.placeholder); }), says: says(), years: opts(q('[name="finYear"]')), stmt: isStmt() });
  };
  /* the picture itself, for the person to read; nothing when only a photo of the page can show it (box) */
  D.captcha = function (a) {
    var e = pic(); if (!e || a) return "";
    try { if (e.tagName === "CANVAS") return e.toDataURL("image/png"); if (e.tagName !== "IMG") return ""; var c = document.createElement("canvas"); c.width = e.naturalWidth; c.height = e.naturalHeight; c.getContext("2d").drawImage(e, 0, 0); return c.toDataURL("image/png"); } catch (x) { return ""; }
  };
  /* where it is on the screen, as parts of the page's width and height; without a picture, the strip around its box. Whatever lies over it (a notice) is hidden first */
  D.box = function (a) {
    var i = field(); if (!i) return ""; var e = a ? null : pic(); (e || i).scrollIntoView({ block: "center" });
    var r = box(e || i); for (var n = 0; n < 8; n++) { var o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!o || o === (e || i) || (e || i).contains(o) || o.contains(i)) break; while (o.parentElement && !o.parentElement.contains(i)) o = o.parentElement; o.style.setProperty("display", "none", "important"); }
    r = box(e || i); var v = window.visualViewport, W = v ? v.width : innerWidth, H = v ? v.height : innerHeight, X = v ? v.offsetLeft : 0, Y = v ? v.offsetTop : 0, m = e ? 4 : 0;
    var x = e ? r.left - m : r.left - 150, y = e ? r.top - m : r.top - 90, w = e ? r.width + 2 * m : r.width + 300, h = e ? r.height + 2 * m : r.height + 150;
    return JSON.stringify([(x - X) / W, (y - Y) / H, w / W, h / H]);
  };
  D.login = function (u, p, c) {
    var f = form(); if (!f) return "no";
    put(q('[name="userID"]', f), u); put(q('input[type="password"]', f), p); put(q('[name*="aptcha"]', f), c);
    var t = q('input[type="checkbox"][name="terms"]', f); if (t && !t.checked) t.click();
    var b = all('input[type="submit"],button[type="submit"],input[type="image"]', f).filter(seen)[0] || all("button", f).filter(seen)[0]; if (!b) return "no"; b.click(); return "ok";
  };
  D.open = function () { var a = link(/^transaction statement$/i); if (a && /^https:/.test(a.href) && !/#$/.test(a.href)) location.assign(a.href); else if (a) a.click(); else return "no"; return "ok"; };
  D.year = function (v) {
    var y = q('[name="finYear"]'); if (!y) return "no"; put(y, v); if (y.value !== v) return "no";
    // the whole year, when it's offered beside the quarters
    var k = q('[name="quarter"]'), w = opts(k).filter(function (o) { return /\ball\b|full|whole|entire|year/i.test(o[1]); })[0]; if (w) put(k, w[0]);
    var b = q("#searchId") || all('input[type="submit"],button', y.form || document).filter(seen)[0]; if (!b) return "no"; b.click(); return "ok";
  };
  /* the statement on the page, as rows of cells; what was paid in ends where the schemes' own entries begin */
  D.stmt = function () {
    if (!isStmt()) return "";
    var out = [];
    tables().forEach(function (t) {
      Array.prototype.slice.call(t.rows, 0, 400).forEach(function (r) { if (out.length < 3000) { var c = Array.prototype.slice.call(r.cells, 0, 20).map(function (x) { return txt(x).slice(0, 200); }); if (c.join("")) out.push(c); } });
      if (t.id === "contrdtltable") out.push(["Transaction Details"]);
    });
    return JSON.stringify(out);
  };
  D.out = function () { var a = link(/^log\s*-?\s*(off|out)$/i); if (!a) return "no"; a.click(); return "ok"; };
})();
