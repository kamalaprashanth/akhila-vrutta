/* Works EPFO's passbook page for "Get from EPFO" (28 Dec 2026): fills the sign-in, tells what the page shows, picks a year and
   downloads it. The captcha is only shown to the person, who types it. Put in the page again before every question; it starts once. */
(function () {
  if (window.__avD) return;
  var D = window.__avD = { open: 0, n: {}, last: null }, W = window;
  var q = function (s) { return document.querySelector(s); }, all = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var seen = function (e) { return !!(e && (e.offsetWidth || e.offsetHeight)); }, txt = function (e) { return String((e && (e.innerText || e.value)) || "").replace(/\s+/g, " ").trim(); };
  /* EPFO's own words from an answer, whatever its shape: a message field in JSON, or the text of a bit of HTML */
  var words = function (t) {
    var out = "";
    try {
      (function walk(o, k, deep) {
        if (out || deep > 4) return;
        if (typeof o === "string") { if (/mess|msg|err|reason|desc|info/i.test(k) && /[a-z]{3}/i.test(o)) out = o; return; }
        if (o && typeof o === "object") Object.keys(o).forEach(function (x) { walk(o[x], x, deep + 1); });
      })(JSON.parse(t), "", 0);
    } catch (e) { if (t.length < 3000) out = t; }
    var d = document.createElement("template"); d.innerHTML = out; return String(d.content.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
  };
  var tail = function (u) { return String(u).split("?")[0].split("/").pop(); };
  var over = function (u, s, t) { D.open = Math.max(0, D.open - 1); var k = tail(u); D.n[k] = (D.n[k] || 0) + 1; D.last = { what: k, status: s, says: /login|otp/i.test(k) || s >= 400 ? words(String(t || "")) : "" }; };
  var X = XMLHttpRequest.prototype, open = X.open, send = X.send;
  X.open = function (m, u) { this.__u = u; return open.apply(this, arguments); };
  X.send = function () { var x = this; D.open++; x.addEventListener("loadend", function () { var t = ""; try { t = x.responseType && x.responseType !== "text" ? JSON.stringify(x.response) : x.responseText; } catch (e) { /* none */ } over(x.__u, x.status, t); }); return send.apply(x, arguments); };
  if (W.fetch) { var f = W.fetch; W.fetch = function (u) { D.open++; var a = u && u.url ? u.url : u; return f.apply(W, arguments).then(function (r) { r.clone().text().then(function (t) { over(a, r.status, t); }, function () { over(a, r.status, ""); }); return r; }, function (e) { over(a, 0, ""); throw e; }); }; }
  var put = function (e, v) {
    var P = e.tagName === "SELECT" ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, "value").set.call(e, v);
    ["input", "keyup", "change"].forEach(function (k) { if (e.tagName !== "SELECT" || k === "change") e.dispatchEvent(new Event(k, { bubbles: true })); });
  };
  var boxes = function () { return all('input[type="number"],input[type="tel"],input[autocomplete="one-time-code"]').filter(seen); };
  var verify = function () { return all("button,input[type=button],input[type=submit]").filter(function (e) { return seen(e) && /^verify|^submit/i.test(txt(e)); })[0]; };
  var pdfBtn = function () { return all("button,a").filter(function (e) { return seen(e) && /download as pdf/i.test(txt(e)); })[0]; };
  var opts = function (s) { var e = q(s); return e ? Array.prototype.slice.call(e.options).map(function (o) { return [o.value, txt(o) || o.text]; }) : []; };
  var on = function (s) { var e = q(s); return e ? e.value : ""; };
  D.state = function () {
    var at = location.pathname.split("/").pop() || "", b = boxes(), im = q("#captcha_id");
    return JSON.stringify({ at: at, ready: document.readyState === "complete", form: seen(q("#username")) && seen(q("#password")) && !!q("#login"), cap: im && im.naturalWidth ? String(im.src).length + String(im.src).slice(-24) : "", otp: b.length > 3 && !!verify() ? b.length : b.length === 1 && !!verify() ? 1 : 0,
      busy: D.open, n: D.n, last: D.last, mids: opts("#selectmid"), fys: opts("#selectfy"), mid: on("#selectmid"), fy: on("#selectfy"), pdf: txt(pdfBtn()), file: !!q("#downloadPassbook") });
  };
  /* the picture itself, for the person to read */
  D.captcha = function () { var e = q("#captcha_id"); if (!e || !e.naturalWidth) return ""; try { var c = document.createElement("canvas"); c.width = e.naturalWidth; c.height = e.naturalHeight; c.getContext("2d").drawImage(e, 0, 0); return c.toDataURL("image/png"); } catch (x) { return ""; } };
  D.login = function (u, p, c) { if (!q("#login")) return "no"; put(q("#username"), u); put(q("#password"), p); put(q("#captcha"), c); D.last = null; q("#login").click(); return "ok"; };
  D.otp = function (c) { var b = boxes(), v = verify(); if (!b.length || !v) return "no"; if (b.length === 1) put(b[0], c); else b.forEach(function (e, i) { put(e, c.charAt(i)); }); D.last = null; verify().click(); return "ok"; };
  D.passbook = function () { var a = all("a").filter(function (e) { return /^passbook$/i.test(txt(e) || String(e.textContent).trim()); })[0]; if (a && /^https:/.test(a.href) && !/#$/.test(a.href)) location.assign(a.href); else if (a) a.click(); else location.assign("/MemberPassBook/passbook"); return "ok"; };
  var pick = function (s, v) { var e = q(s); if (!e) return "no"; put(e, v); if (e.value !== v) return "no"; return "ok"; };
  D.mid = function (v) { return pick("#selectmid", v); };
  D.fy = function (v) { return pick("#selectfy", v); };
  D.make = function () { var b = pdfBtn(); if (!b) return "no"; b.click(); return "ok"; };
  D.get = function () { var b = q("#downloadPassbook"); if (!b) return "no"; b.click(); return "ok"; };
  D.out = function () { var b = q("#logout"); if (!b) return "no"; b.click(); return "ok"; };
})();
