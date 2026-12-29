// A made-up copy of the kind of site Protean's NPS one could be, for the NPS test (29 Dec 2026): a sign-in with a captcha, a menu, and a
// statement shown as a page, with its PDF asked for by a form or by a link. Not a real person.
import { cells, pdf } from "./npsstmt.mjs";
const s = { E: [4812.331, 60.2914], C: [1204.118, 48.101], G: [905.442, 42.365] };
export const statement = pdf(cells({ s, paid: [["06-Nov-", "2026", 10000]] })), older = pdf(cells({ s, old: true }));
const b64 = (x) => Buffer.from(x).toString("base64"), page = (body) => ["text/html", b64(`<!doctype html><meta name=viewport content="width=device-width"><title>x</title>${body}`)];
/** path → [type, base64]. `auto`: it signs in and downloads by itself (the emulator can't be typed into through the plugin). */
export const npsSite = (auto) => ({
  "/CRA/": page(`<form id="f" action="/CRA/home.do" method="get"><label for="u">User ID</label><input id="u" name="userID" placeholder="PRAN"><input id="p" type="password" name="password"><canvas id="captchaImg" width="120" height="40"></canvas><input id="c" name="captcha"><button id="go">Submit</button></form><p>SAMPLE PERSON 110099887766</p>
    <script>document.getElementById("captchaImg").getContext("2d").fillText("AB12",10,20);${auto ? 'u.value="110099887766";p.value="TOPSECRET9";c.value="AB12";setTimeout(function(){location.href="/CRA/home.do"},3000)' : ""}</script>`),
  "/CRA/home.do": page(`<h2>Welcome SAMPLE PERSON</h2><a href="#">Transaction Statement</a><a href="#">Holding Statement</a><a href="#">Log Out</a>
    <form id="ask" method="post" action="/CRA/generatePdf.do"><input type="hidden" name="token" value="SECRETTOKEN"><input type="hidden" name="pran" value="110099887766"><select name="finYear"><option>Select</option><option>2026-2027</option></select><select name="tier"><option>Tier I</option></select><button id="gen">Generate PDF</button></form><a id="old" href="/CRA/files/12345/sot.pdf" download>Download</a>
    <table><tr><td>Particulars</td><td>Total Units</td><td>NAV</td></tr><tr><td>SAMPLE PENSION FUND SCHEME E - TIER I</td><td>4,812.3310</td><td>60.2914</td></tr></table>
    <script>${auto ? 'setTimeout(function(){alert("Statement of SAMPLE for 2026 is ready");gen.click()},3000);setTimeout(function(){old.click()},9000)' : ""}</script>`),
  "/CRA/generatePdf.do": ["application/pdf", statement.toString("base64")],
  "/CRA/files/12345/sot.pdf": ["application/pdf", older.toString("base64"), "once"],
});
