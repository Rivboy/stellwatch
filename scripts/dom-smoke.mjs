/* DOM smoke: load index.html in jsdom, run a real mainnet scan, check render + tabs. */
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const dom = new JSDOM(html, { url: "http://localhost/", runScripts: "outside-only", pretendToBeVisual: true });
const { window } = dom;
window.fetch = fetch; window.AbortController = AbortController; window.URLSearchParams = URLSearchParams;
window.eval(readFileSync(new URL("../score.js", import.meta.url), "utf8"));
window.eval(readFileSync(new URL("../app.js", import.meta.url), "utf8"));

const errors = [];
window.addEventListener("error", e => errors.push(e.message));

window.document.getElementById("exampleBtn").click();
await new Promise(r => setTimeout(r, 8000));
const result = window.document.getElementById("result").innerHTML;
const status = window.document.getElementById("status").textContent;
console.log("status:", status || "(empty)");
console.log("has scorebox:", result.includes("scorebox"));
console.log("has CALM/GUARDED band:", /CALM|GUARDED/.test(result));
console.log("signals rendered:", (result.match(/class="signal"/g) || []).length);
console.log("watch/copy buttons:", !!window.document.getElementById("watchBtn"), !!window.document.getElementById("copyBtn"));

window.document.getElementById("watchBtn")?.click();
window.document.querySelector('[data-tab="watch"]').click();
const watch = window.document.getElementById("watchlist").innerHTML;
console.log("watchlist has USDC entry:", watch.includes("USDC:"));
console.log("rescan/remove present:", watch.includes("Rescan"), watch.includes("Remove"));
window.document.querySelector('[data-tab="guide"]').click();
console.log("guide tab active:", window.document.getElementById("tab-guide").classList.contains("active"));
console.log("js errors:", errors.length, errors);
if (!result.includes("scorebox") || errors.length) process.exit(1);
console.log("DOM smoke OK");
