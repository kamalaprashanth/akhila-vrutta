// The new look's logo on its tile, from app/core/logo.ts (run after changing it): node scripts/logo-sun.mjs
import { build } from "esbuild";
import { writeFileSync } from "node:fs";

const js = (await build({ entryPoints: ["app/core/logo.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text;
const { glassArt } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
writeFileSync("static/icons/logo-sun.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="bg" x1=".2" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#5A2AA0"/><stop offset=".55" stop-color="#A02C93"/><stop offset="1" stop-color="#F0578A"/></linearGradient></defs><rect width="512" height="512" rx="128" fill="url(#bg)"/>${glassArt()}</svg>\n`);
console.log("static/icons/logo-sun.svg");
