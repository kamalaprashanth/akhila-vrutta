// A made-up copy of the kind of site EPFO's could be, for the EPFO test (28 Dec 2026): a sign-in with a captcha, then a
// passbook offered three ways: a file, a PDF the page makes itself, and one asked for with a form in a new window. Not a real person.
export function pdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, "\\$&"), body = `BT /F1 9 Tf 14 TL 40 800 Td ${lines.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${body.length}>>stream\n${body}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let o = "%PDF-1.4\n"; const at = objs.map((x, i) => { const n = o.length; o += `${i + 1} 0 obj${x}\nendobj\n`; return n; }), x = o.length;
  return Buffer.from(`${o}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, "latin1");
}
export const book = (fy, months = 2) => {
  const M = ["Apr", "May", "Jun", "Jul"], n = (v) => v.toLocaleString("en-IN");
  return pdf([`EPF Passbook [ Financial Year - ${fy}-${fy + 1} ]`, "Establishment ID/Name  ABCDE1234567000 / MADE UP COMPANY LTD", "Member ID/Name  ABCDE12345670000012345 / SAMPLE PERSON", `OB Int. Updated upto 31/03/${fy}  1,00,000  90,000  20,000`,
    ...M.slice(0, months).map((m, i) => `${m}-${fy}  08-0${i + 5}-${fy}  CR  Cont. For Due-Month 0${i + 5}${fy}  75,000  15,000  9,000  7,750  1,250`), `Closing Balance as on 31/03/${fy + 1}  ${n(100000 + 9000 * months)}  ${n(90000 + 7750 * months)}  ${n(20000 + 1250 * months)}`]);
};
const b64 = (s) => Buffer.from(s).toString("base64");
/** path → [type, base64]. `auto`: it signs in and downloads by itself (the emulator can't be typed into through the plugin). */
export const site = (auto) => ({
  "/": ["text/html", b64(`<!doctype html><meta name=viewport content="width=device-width"><title>x</title><form id="login" action="/home" method="get"><input id="username" name="username" placeholder="UAN"><input id="password" type="password"><canvas id="captchaImg" width="120" height="40"></canvas><input id="captcha" placeholder="Captcha"><button id="signIn">Sign In</button></form><p>Hello SAMPLE PERSON 100200300400</p>
    <script>document.getElementById("captchaImg").getContext("2d").fillText("AB12",10,20);${auto ? 'username.value="100200300400";password.value="TOPSECRET9";captcha.value="AB12";setTimeout(function(){signIn.click()},3000)' : ""}</script>`)],
  "/home": ["text/html", b64(`<!doctype html><meta name=viewport content="width=device-width"><p>Welcome SAMPLE PERSON</p><select id="member"><option>Select</option><option>ABCDE12345670000012345</option></select><a id="file" href="/files/12345/pb.pdf" download>Download passbook</a><button id="made">Download</button><form id="ask" method="post" action="/ask/pb.pdf" target="_blank"><input type="hidden" name="m" value="1"></form><button id="form">Print</button><a id="one" class="btn-download" onclick="getFile(1)">Download</a><iframe id="fr" name="fr" style="width:1px;height:1px"></iframe><table><tr><th>Wage Month<th>EPF<th>SAMPLE PERSON<tr><td>1<td>2<td>3</table>
    <script>var B="${book(2025, 4).toString("base64")}";made.onclick=function(){var a=document.createElement("a"),u=URL.createObjectURL(new Blob([Uint8Array.from(atob(B),function(c){return c.charCodeAt(0)})],{type:"application/pdf"}));a.href=u;a.download="p.pdf";document.body.append(a);a.click();URL.revokeObjectURL(u)};form.onclick=function(){ask.submit()};window.getFile=function(){document.getElementById("fr").src="/api/downloads/final/download-file?token=SECRETTOKEN"};${auto ? 'setTimeout(function(){file.click()},3000);setTimeout(function(){made.click()},7000);setTimeout(function(){one.click()},9000);setTimeout(function(){form.click()},12000)' : ""}</script>`)],
  "/files/12345/pb.pdf": ["application/pdf", book(2026).toString("base64")],
  // as EPFO does it (his test, 28 Dec 2026): in a frame, called text, and given only once
  "/api/downloads/final/download-file": ["text/plain", book(2023, 1).toString("base64"), "once"],
  "/ask/pb.pdf": ["application/pdf", book(2024, 3).toString("base64")],
});
