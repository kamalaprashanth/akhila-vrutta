// A made-up copy of EPFO's passbook site for Get from EPFO, with the names, steps and answers his test reports showed (28 Dec 2026):
// UAN, password and captcha, an OTP in six boxes, a member ID and a year, a PDF made on asking and given out once. Not a real person.
export function pdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, "\\$&"), body = `BT /F1 9 Tf 14 TL 40 800 Td ${lines.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${body.length}>>stream\n${body}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let o = "%PDF-1.4\n"; const at = objs.map((x, i) => { const n = o.length; o += `${i + 1} 0 obj${x}\nendobj\n`; return n; }), x = o.length;
  return Buffer.from(`${o}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, "latin1");
}
export const book = (fy, months = 2, int = false, acc = "ABCDE12345670000012345") => {
  const M = ["Apr", "May", "Jun", "Jul"], I = int ? [8000, 7000, 0] : [0, 0, 0], n = (v) => v.toLocaleString("en-IN");
  return pdf([`EPF Passbook [ Financial Year - ${fy}-${fy + 1} ]`, "Establishment ID/Name  ABCDE1234567000 / MADE UP COMPANY LTD", `Member ID/Name  ${acc} / SAMPLE PERSON`, `OB Int. Updated upto 31/03/${fy}  1,00,000  90,000  20,000`,
    ...M.slice(0, months).map((m, i) => `${m}-${fy}  08-0${i + 5}-${fy}  CR  Cont. For Due-Month 0${i + 5}${fy}  75,000  15,000  9,000  7,750  1,250`), ...(int ? [`Int. Updated upto 31/03/${fy + 1}  8,000  7,000  0`] : []), `Closing Balance as on 31/03/${fy + 1}  ${n(100000 + 9000 * months + I[0])}  ${n(90000 + 7750 * months + I[1])}  ${n(20000 + 1250 * months)}`]);
};
const b64 = (s) => Buffer.from(s).toString("base64");
const P = "/MemberPassBook", A = `${P}/passbook/api/ajax`;
// a picture with "7K4PX" on it is not needed: any picture does
const PIC = "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP8z4APMOGVHbHSAEEsAROxCnMTAAAAAElFTkSuQmCC";
const head = '<!doctype html><meta name="viewport" content="width=device-width"><title>x</title>', send = 'function ask(u,b,f){var x=new XMLHttpRequest();x.open("POST",u);x.onload=function(){f(JSON.parse(x.responseText))};x.send(JSON.stringify(b))}';
const LOGIN = `${head}<input id="username" placeholder="UAN Number"><input id="password" type="password" placeholder="Password"><img id="captcha_id" src="data:image/png;base64,${PIC}"><input id="captcha" name="captcha" placeholder="Enter Captcha"><button id="login">Sign In</button><p id="err"></p>
<div id="modal" style="display:none">${'<input type="number">'.repeat(6)}<button id="v">Verify</button></div>
<script>${send}
login.onclick=function(){ask("${A}/final/checkLogin",{u:username.value,p:password.value,c:captcha.value},function(r){if(r.status==="otp")modal.style.display="block";else if(r.status==="ok")location.href="${P}/home2";else err.textContent=r.message})};
v.onclick=function(){ask("${A}/verify-login-otp",{o:Array.from(document.querySelectorAll("#modal input")).map(function(e){return e.value}).join("")},function(r){if(r.status==="ok")location.href="${P}/home2";else err.textContent=r.message})};</script>`;
const HOME = `${head}<p>Welcome SAMPLE PERSON</p><nav style="display:none"><a href="${P}/home2">Home</a><a href="${P}/passbook">Passbook</a><a id="logout" href="#">Logout</a></nav><script>if(!sessionStorage.again){sessionStorage.again=1;setTimeout(function(){location.reload()},2500)}</script>`;
const book_ = (mids, fys) => `${head}<p>SAMPLE PERSON</p><nav style="display:none"><a href="${P}/passbook">Passbook</a><a id="logout" href="${P}/login">Logout</a></nav><select id="selectmid">${mids.map((m) => `<option>${m}</option>`).join("")}</select><select id="selectfy">${fys.map((y) => `<option value="${y}">${y}-${y + 1}</option>`).join("")}</select><button class="download-btn">Get Archived/Old Data</button><div id="out"></div><iframe id="fr" name="fr" style="width:1px;height:1px"></iframe>
<script>${send}
function load(){out.innerHTML="";ask("${A}/get-member-yearly-passbook-data",{},function(){var y=selectfy.value;out.innerHTML='<table><tr><td>Particulars<td>Employee Share</table><button id="mk">Download as PDF [ '+y+' ]</button>';
mk.onclick=function(){ask("${A}/final/generate-passbook-pdf",{},function(r){var d=document.createElement("div");d.innerHTML='<button id="downloadPassbook">Download File</button>';out.append(d);downloadPassbook.onclick=function(){document.getElementById("fr").src="${P}/passbook/api/downloads/final/download-file?token=SECRETTOKEN&mid="+selectmid.value+"&year="+y}})}})}
selectfy.onchange=selectmid.onchange=load;load();</script>`;
const J = (o) => JSON.stringify(o);
/** Fixed pages, for the emulator: path → [type, base64, "once"?]. */
export const site = () => ({
  [`${P}/login`]: ["text/html", b64(LOGIN)], [`${P}/home2`]: ["text/html", b64(HOME)], [`${P}/passbook`]: ["text/html", b64(book_(["ABCDE12345670000012345"], [2026, 2025]))],
  [`${A}/final/checkLogin`]: ["application/json", b64(J({ status: "otp" }))], [`${A}/verify-login-otp`]: ["application/json", b64(J({ status: "ok" }))],
  [`${A}/get-member-yearly-passbook-data`]: ["application/json", b64("{}")], [`${A}/final/generate-passbook-pdf`]: ["application/json", b64("{}")],
  [`${P}/passbook/api/downloads/final/download-file`]: ["text/plain", book(2026).toString("base64"), "once"],
});
/** The site with a memory, for the page test. `w`: its password, captcha, OTP, member IDs and years, and the books. */
export function live(w) {
  const log = []; let tok = 0;
  const answer = (method, url, body) => {
    const u = new URL(url), b = body ? JSON.parse(body) : {}; log.push(`${method} ${u.pathname.split("/").pop()}`);
    const js = (o) => ({ status: 200, contentType: "application/json", body: J(o) }), html = (t) => ({ status: 200, contentType: "text/html", body: t });
    if (w.down) return { status: 503, contentType: "text/html", body: "busy" };
    switch (u.pathname.split("/").pop()) {
      case "login": return html(LOGIN); case "home2": return html(HOME); case "passbook": return html(book_(w.mids, w.fys));
      case "checkLogin": w.seen = b; if (b.c !== w.captcha) return js({ status: "error", message: "<b>Invalid Captcha</b>" }); if (b.u !== w.uan || b.p !== w.password) return js({ status: "error", data: { errorMessage: "Invalid UAN or Password" } }); return js({ status: w.otp ? "otp" : "ok" });
      case "verify-login-otp": return js(b.o === w.otp ? { status: "ok" } : { status: "error", message: "Incorrect OTP" });
      case "generate-passbook-pdf": tok = 1; return js({});
      case "download-file": { if (!tok) return { status: 404, body: "" }; tok = 0; return { file: w.book(u.searchParams.get("mid"), +u.searchParams.get("year")) }; }
      default: return js({});
    }
  };
  return { answer, log };
}
