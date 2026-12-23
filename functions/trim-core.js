/* Which requests or shared loans go (Phase 2 review, 23 Dec 2026): older than `days` (0: never by age), then all but each
   account's newest `max`. `list` = [{ who, at (ms), ref }]. No dependencies, so the unit tests load it directly. */
function overLimit(list, max, days, now = Date.now()) {
  const cut = days ? now - days * 864e5 : -Infinity, by = new Map(), gone = [];
  for (const x of list) {
    if (x.at < cut) { gone.push(x.ref); continue; }
    if (!by.has(x.who)) by.set(x.who, []);
    by.get(x.who).push(x);
  }
  for (const l of by.values()) if (l.length > max) gone.push(...l.sort((a, b) => b.at - a.at).slice(max).map((x) => x.ref));
  return gone;
}
module.exports = { overLimit };
