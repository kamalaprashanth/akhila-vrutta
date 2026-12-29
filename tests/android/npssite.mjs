// A made-up copy of Protean's NPS site, built from the masked report of the owner's test (29 Dec 2026): the same names, ids and order of
// pages, with made-up people and figures. `live(w)` keeps state for the page test; `npsSite()` is fixed pages for the emulator.
import { deflateSync, crc32 } from "node:zlib";
const crc = (b) => { const o = Buffer.alloc(4); o.writeUInt32BE(crc32(b) >>> 0); return o; };
const png = (w, h) => { const c = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const x = Buffer.concat([Buffer.from(t), d]); return Buffer.concat([l, x, crc(x)]); }, i = Buffer.alloc(13); i.writeUInt32BE(w, 0); i.writeUInt32BE(h, 4); i[8] = 8; i[9] = 0; const raw = Buffer.alloc((w + 1) * h, 200); for (let y = 0; y < h; y++) raw[y * (w + 1)] = 0; return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), c("IHDR", i), c("IDAT", deflateSync(raw)), c("IEND", Buffer.alloc(0))]); };
const f = (n, d) => n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }), doc = (b) => `<!doctype html><html><head><meta name=viewport content="width=device-width"><title>CRA</title></head><body><style>.h{display:none}</style>${b}</body></html>`;
const MENU = `<table><tr><td><ul><li><a href="#">Home</a></li><li><a href="#">Account Statement</a><ul class="h"><li><a href="/CRA/SOTViewOnload.do">Transaction Statement</a></li><li><a href="#">Holding Statement</a></li></ul></li><li><a href="/CRA/Logoff.do">Log Off</a></li></ul></td></tr></table>`;
const PIC = { img: '<img src="/CRA/RandomNumberGenerator" width="120" height="40">', drawn: `<canvas id="c1" width="120" height="40"></canvas><script>var i=new Image();i.onload=function(){document.getElementById("c1").getContext("2d").drawImage(i,0,0)};i.src="/CRA/RandomNumberGenerator"</script>`, blob: `<img id="c2" width="120" height="40"><script>fetch("/CRA/RandomNumberGenerator").then(function(r){return r.blob()}).then(function(b){document.getElementById("c2").src=URL.createObjectURL(b)})</script>`, back: '<div style="width:120px;height:40px;background:url(/CRA/RandomNumberGenerator)"></div>' };
const NOTICE = '<div style="position:fixed;inset:0;background:#fff;z-index:99"><p>We use cookies</p><button type="button">OK</button></div>';
const login = (say = "", kind = "img") => doc(`<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="300" height="60" alt="logo">${kind === "back" ? NOTICE : ""}` + `<a href="#">Annual Transaction Statement on Email</a><div>${say ? `<span class="err">${say}</span>` : ""}</div>
  <form method="post" action="/CRA/LogonPwd.do" onsubmit="this.k.value='x';return true"><input type="hidden" name="s"><input type="hidden" name="k"><input type="radio" id="npsradio" name="plantype" checked><label>NPS</label><input name="userID"><input type="password" id="passwordId1" name="password">${PIC[kind]}<input id="captchaVal" name="subCaptchaVal"><input type="checkbox" name="terms" value="1"><input type="submit" value="Submit"></form>
  <form class="h" method="post" action="/CRA/loginOptionsValidateURN.do"><input name="pan"><input id="captchaVal1" name="subCaptchaVal"><input type="password" id="URN" name="URN"><input type="submit" value="Submit"></form>
  <form class="h" method="post" action="/CRA/LogonPwd.do"><input name="userID"><input type="password" name="password"><input name="nodelCaptchaVal"><input type="submit" value="Submit"></form><p>If your password is not known, use Reset Password. For wrong details, call us.</p>`);
const home = () => doc(`${MENU}<h2>Welcome to NPS</h2><button type="button">Close</button>`);
const pick = (years, say = "") => doc(`${MENU}${say ? `<div>${say}</div>` : ""}<form method="post" action="/CRA/SOTViewOnload.do"></form><form method="post" action="/CRA/SOTViewDtlsInterOp.do"><select name="finYear">${years.map((y) => `<option value="${y}-${y + 1}">${y}-${y + 1}</option>`).join("")}</select><select name="quarter"><option value="0">Q1</option><option value="1">Q2</option><option value="2">Q3</option><option value="3">Q4</option><option value="4">All</option></select><select name="tierType"><option value="T1">TIER-1</option></select><input type="hidden" name="currDate"><input type="submit" id="searchId" value="Submit"></form>`);
const FULL = "January February March April May June July August September October November December".split(" "), wd = (d) => `${FULL[+d.slice(5, 7) - 1]} ${d.slice(8, 10)}, ${d.slice(0, 4)}`, sd = (d) => `${d.slice(8, 10)}-${FULL[+d.slice(5, 7) - 1].slice(0, 3)}-${d.slice(0, 4)}`;
/** o: { fy, to, s: { E: [units, nav] }, paid: [[day, rupees]], contrib, charges, xirr, broken } */
export const statement = (o) => {
  const K = Object.entries(o.s), v = K.map(([, [u, n]]) => Math.round(u * n * 100) / 100), tot = v.reduce((a, b) => a + b, 0), to = wd(o.to);
  return doc(`${MENU}<table><tr><td></td><td>NPS TRANSACTION STATEMENT ${wd(`${o.fy}-04-01`)} to ${to} Statement Generation Date :${to} 10:15 AM</td></tr></table>
  <table><tr><td><table><tr><td>PRAN</td><td>${o.pran ?? "110099887766"}</td></tr><tr><td>Subscriber Name</td><td>SHRI SAMPLE PERSON</td></tr></table></td><td><table><tr><td>Registration Date</td><td>${o.reg ?? "14-Sep-23"}</td></tr><tr><td>Tier I Status</td><td>Active</td></tr></table></td></tr></table>
  <table><tr><td>Current Scheme Preference</td></tr>${K.map(([k], i) => `<tr><td>Scheme ${i + 1}</td><td>SAMPLE PENSION FUND SCHEME ${k} - TIER I POP</td><td>33.00%</td></tr>`).join("")}</table>
  <table id="invDtlTable1"><tr><td>Value of your Holdings(Investments) as on ${to} (in ₹)</td><td>No of Contributions</td><td>Total Contribution in your account as on ${to} (in ₹)</td><td>Total Withdrawal as on ${to} (in ₹)</td><td>Total Notional Gain/Loss as on ${to} (in ₹)</td><td>Withdrawal/ deduction in units towards intermediary charges (in ₹)</td><td>Return on Investment (XIRR)</td></tr><tr><td>(A)</td><td></td><td>(B)</td><td>(C)</td><td>D=(A-B)+C</td><td>E</td><td>${o.xirr ?? "9.42"}%</td></tr><tr><td>₹ ${f(tot, 2)}</td><td>14</td><td>₹ ${f(o.contrib, 2)}</td><td>₹ 0.00</td><td>₹ ${f(tot - o.contrib, 2)}</td><td>₹ ${f(o.charges ?? 812.4, 2)}</td><td></td></tr></table>
  <table><tr><td>Investment Details - Scheme Wise Summary</td></tr></table>
  <table id="invdtlNew"><tr><th>Particulars</th><th>Scheme wise Value of your Holdings(Investments) (in ₹) (E = U * N)</th><th>Total Units ( U )</th><th>NAV as on ${sd(o.to)} ( N )</th></tr>${K.map(([k, [u, n]], i) => `<tr><td>SAMPLE PENSION FUND SCHEME ${k} - TIER I POP</td><td>${f(v[i], 2)}</td><td>${f(u, 4)}</td><td>${f(o.broken ? n * 1.02 : n, 4)}</td></tr>`).join("")}</table>
  <table><tr><td>Changes made during the selected period</td></tr><tr><td>10-Jun-2026</td><td>Tier-1</td><td>SUBSCRIBER SHIFTING</td></tr></table>
  <table id="contrdtltable"><tr><td colspan="6">Contribution/Redemption Details during the selected period</td></tr><tr><th>Date</th><th>Particulars</th><th>Uploaded By</th><th>Contribution</th></tr><tr><th>Employee Contribution (₹)</th><th>Employer's Contribution (₹)</th><th>Total (₹)</th></tr>${o.paid.map(([d, a]) => `<tr><td>${sd(d)}</td><td>By Voluntary Contributions</td><td>eNPS - Online (5000682),</td><td>${f(a, 2)}</td><td>0.00</td><td>${f(a, 2)}</td></tr>`).join("")}</table>
  ${K.map(([k, [u, n]]) => `<table><tr><td>SAMPLE PENSION FUND SCHEME ${k} - TIER I POP</td></tr></table><table><tr><th>Date</th><th>Description</th><th>Amount (in ₹)</th><th>NAV</th><th>Units</th></tr><tr><td>01-Apr-${o.fy}</td><td>Opening balance</td><td></td><td></td><td>10.0000</td></tr><tr><td>10-Jun-${o.fy}</td><td>By Contribution On Account of Subscriber Shifting</td><td>1,00,000.00</td><td>${f(n, 4)}</td><td>${f(100000 / n, 4)}</td></tr><tr><td>${sd(o.to)}</td><td>Closing Balance</td><td></td><td></td><td>${f(u, 4)}</td></tr></table>`).join("")}
  <form method="post" action="/CRA/SOTViewValidate.do"><input type="hidden" name="pran" value="110099887766"><input type="submit" name="submit" value="Back"></form>`);
};
/** w: { pran, password, captcha, years: { fy: statement's facts }, list, seen, both, blank } */
export function live(w) {
  let inn = false; const log = []; w.pics = 0;
  return { log, answer(m, url, body) {
    const u = new URL(url), p = u.pathname, q = new URLSearchParams(body ?? ""), html = (b) => ({ status: 200, contentType: "text/html", body: b }); log.push(`${m} ${p}`);
    if (p === "/CRA/RandomNumberGenerator") { w.pics++; return w.nopic ? { status: 404, body: "" } : { status: 200, contentType: "image/png", body: png(120, 40) }; }
    if (p === "/CRA/") { inn = false; return html(login("", w.kind)); }
    if (p === "/CRA/LogonPwd.do") {
      w.seen = Object.fromEntries(q); w.tries = (w.tries ?? 0) + 1;
      if (w.expired) return html(doc('<p>Your password has expired.</p><form><input type="password"><input type="password"></form>'));
      const bad = q.get("subCaptchaVal") !== w.captcha ? "Captcha entered is incorrect" : q.get("userID") !== w.pran || q.get("password") !== w.password ? "Invalid User ID or Password" : q.get("terms") ? "" : "Please accept the terms";
      if (bad) return html(login(w.blank ? "" : w.both ? "Invalid User ID, Password or Captcha" : bad, w.kind)); inn = true; return html(home());
    }
    if (p === "/CRA/Logoff.do") { inn = false; w.out = (w.out ?? 0) + 1; return html(login()); }
    if (!inn) return html(login("Your session has expired"));
    if (p === "/CRA/SOTViewDtlsInterOp.do") { const y = +q.get("finYear").slice(0, 4), s = w.years[y]; (w.asked ??= []).push(y); return html(!s ? pick(w.list, "No data available for the selected period") : statement(q.get("quarter") === "4" ? { fy: y, ...s } : { fy: y, ...s, to: `${y}-06-30` })); }
    return html(pick(w.list));
  } };
}
const b64 = (x) => Buffer.from(x).toString("base64"), page = (x) => ["text/html", b64(x)];
export const npsSite = () => ({
  "/CRA/": page(login("", "back")), "/CRA/RandomNumberGenerator": ["image/png", png(120, 40).toString("base64")], "/CRA/LogonPwd.do": page(home()), "/CRA/SOTViewOnload.do": page(pick([2026, 2025])), "/CRA/Logoff.do": page(login()),
  "/CRA/SOTViewDtlsInterOp.do": page(statement({ fy: 2026, to: "2026-12-28", s: { E: [4901.5521, 61.1102] }, contrib: 250000, paid: [["2026-12-08", 10000]] })),
});
