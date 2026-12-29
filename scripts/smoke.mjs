/* Live smoke: real Horizon mainnet (Circle USDC issuer) + testnet proof account. */
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../score.js");

async function scan(base, input) {
  const p = S.parseInput(input);
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u + " -> " + r.status); return r.json(); };
  const account = await get(`${base}/accounts/${p.account}`);
  const payments = (await get(`${base}/accounts/${p.account}/payments?order=desc&limit=50`))._embedded.records;
  const first = (await get(`${base}/accounts/${p.account}/operations?order=asc&limit=1`))._embedded.records[0];
  const asset = p.kind === "asset"
    ? (await get(`${base}/assets?asset_code=${p.code}&asset_issuer=${p.issuer}`))._embedded.records[0] : null;
  const signals = S.buildSignals({ account, payments, firstOpAt: first?.created_at || null, asset });
  const total = S.totalScore(signals);
  console.log(`\n${input} @ ${base}`);
  console.log(`Score ${total.score}/100 ${total.band}, coverage ${total.coverage}%`);
  for (const s of signals) console.log(` - ${s.label}: ${s.score === null ? "UNKNOWN" : s.score} — ${s.evidence}`);
  return total;
}

const usdc = await scan("https://horizon.stellar.org",
  "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN");
const proof = JSON.parse(await (await import("node:fs/promises")).readFile(new URL("../testnet-proof.json", import.meta.url), "utf8"));
const tn = await scan("https://horizon-testnet.stellar.org", proof.account);
if (usdc.coverage !== 100) { console.error("USDC coverage not 100%"); process.exit(1); }
console.log("\nSmoke OK. Testnet account band:", tn.band);
