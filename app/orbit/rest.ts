/** The hero's endless movement rests while it's out of sight (owner's choice, 31 Dec 2026: it stays, paused when not seen). */
let seen: IntersectionObserver | null = null;
export function restHero(root: ParentNode): void {
  seen?.disconnect(); const h = root.querySelector(".o-hero"); if (!h || typeof IntersectionObserver === "undefined") return;
  seen = new IntersectionObserver((l) => { for (const e of l) e.target.classList.toggle("away", !e.isIntersecting); }); seen.observe(h);
}
