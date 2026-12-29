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
  var pic = function () {
    var f = form(), ok = function (e) { return seen(e) && e.naturalWidth > 30 && e.naturalWidth < 700 && e.naturalHeight > 12 && e.naturalHeight < 260 && /randomnumber|captcha/i.test(e.src + " " + e.id + " " + e.className + " " + e.alt); };
    return f && (all("img", f).filter(ok)[0] || all("img").filter(ok)[0]);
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
    return JSON.stringify({ pg: pg, at: location.pathname.split("/").pop() || "", ready: document.readyState === "complete", form: !!f, cap: im ? im.naturalWidth + "x" + im.naturalHeight : "", menu: !f && !!link(/^transaction statement$/i),
      change: !f && all('input[type="password"]').filter(seen).length > 1, step: !f && all("input").some(function (e) { return seen(e) && /otp/i.test(e.id + e.name + e.placeholder); }), says: says(), years: opts(q('[name="finYear"]')), stmt: isStmt() });
  };
  /* the picture itself, for the person to read */
  D.captcha = function () { var e = pic(); if (!e) return ""; try { var c = document.createElement("canvas"); c.width = e.naturalWidth; c.height = e.naturalHeight; c.getContext("2d").drawImage(e, 0, 0); return c.toDataURL("image/png"); } catch (x) { return ""; } };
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
