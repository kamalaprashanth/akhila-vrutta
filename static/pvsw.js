// Plays a private video while it downloads (11 Dec 2026). The page that opened it holds the key: for each range the
// player asks for, this asks that page for the bytes (it fetches and opens just the pieces needed) and answers with
// them. Nothing is kept here, and every other request goes on as if this weren't here.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || !u.pathname.startsWith("/pvstream/")) return;
  e.respondWith(serve(e, u.pathname.slice("/pvstream/".length)));
});
async function serve(e, token) {
  const m = /bytes=(\d*)-(\d*)/.exec(e.request.headers.get("range") || "");
  const start = m && m[1] ? Number(m[1]) : 0, end = m && m[2] ? Number(m[2]) : undefined;
  const all = await self.clients.matchAll({ type: "window" });
  const first = e.clientId ? await self.clients.get(e.clientId) : null;
  for (const c of first ? [first] : all) {
    const r = await ask(c, { t: "pvrange", token, start, end }, first ? 60000 : 3000);
    if (r && r.ok) {
      return new Response(r.body, { status: 206, headers: {
        "Content-Type": r.mime, "Content-Length": String(r.end - r.start + 1), "Content-Range": `bytes ${r.start}-${r.end}/${r.size}`,
        "Accept-Ranges": "bytes", "Cache-Control": "no-store" } });
    }
  }
  return new Response("", { status: 404 });
}
function ask(client, msg, wait) {
  return new Promise((res) => {
    const ch = new MessageChannel(), t = setTimeout(() => res(null), wait);
    ch.port1.onmessage = (ev) => { clearTimeout(t); res(ev.data); };
    client.postMessage(msg, [ch.port2]);
  });
}
