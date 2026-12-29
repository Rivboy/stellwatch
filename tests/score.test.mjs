import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const S = require("../score.js");

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log("FAIL:", name); }
}
const ACCT = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

// parseInput
check("bare account parses", S.parseInput(ACCT).ok && S.parseInput(ACCT).kind === "account");
check("lowercase account parses", S.parseInput(ACCT.toLowerCase()).ok);
check("asset CODE:ISSUER parses", (() => { const p = S.parseInput("USDC:" + ACCT); return p.ok && p.kind === "asset" && p.code === "USDC"; })());
check("asset ISSUER CODE parses", S.parseInput(ACCT + " USDC").ok);
check("garbage rejected", !S.parseInput("hello").ok);
check("empty rejected", !S.parseInput("").ok);
check("short G rejected", !S.parseInput("GABC").ok);
check("isAccountId true", S.isAccountId(ACCT));
check("isAccountId false on secret-like", !S.isAccountId("S" + ACCT.slice(1)));

const baseAccount = {
  account_id: ACCT, id: ACCT, home_domain: "circle.com", subentry_count: 2,
  flags: { auth_required: false, auth_revocable: false, auth_immutable: false, auth_clawback_enabled: false },
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  signers: [{ key: ACCT, weight: 1, type: "ed25519_public_key" }],
  balances: [{ asset_type: "native", balance: "1000.0000000" }]
};
const NOW = "2026-12-29T00:00:00Z";

function sig(signals, id) { return signals.find(s => s.id === id); }

// Age bands
check("old account low age risk", sig(S.buildSignals({ account: baseAccount, payments: [], firstOpAt: "2020-01-01T00:00:00Z", now: NOW }), "age").score === 8);
check("new account high age risk", sig(S.buildSignals({ account: baseAccount, payments: [], firstOpAt: "2026-12-28T12:00:00Z", now: NOW }), "age").score === 95);
check("missing first op UNKNOWN", sig(S.buildSignals({ account: baseAccount, payments: [], firstOpAt: null, now: NOW }), "age").score === null);

// Flags
const claw = JSON.parse(JSON.stringify(baseAccount)); claw.flags.auth_clawback_enabled = true;
check("clawback raises flag risk", sig(S.buildSignals({ account: claw, payments: [], now: NOW }), "flags").score >= 60);
const rev = JSON.parse(JSON.stringify(baseAccount)); rev.flags.auth_revocable = true;
check("revocable raises flag risk", sig(S.buildSignals({ account: rev, payments: [], now: NOW }), "flags").score === 35);
check("clean flags low risk", sig(S.buildSignals({ account: baseAccount, payments: [], now: NOW }), "flags").score === 5);

// Domain
const nodomain = JSON.parse(JSON.stringify(baseAccount)); delete nodomain.home_domain;
check("no home domain flagged", sig(S.buildSignals({ account: nodomain, payments: [], now: NOW }), "domain").score === 65);

// Signers
const locked = JSON.parse(JSON.stringify(baseAccount)); locked.signers[0].weight = 0;
check("master weight 0 = locked low risk", sig(S.buildSignals({ account: locked, payments: [], now: NOW }), "signers").score === 5);
check("single signer medium risk", sig(S.buildSignals({ account: baseAccount, payments: [], now: NOW }), "signers").score === 55);

// Outflows: transfer wording, never "sale" as classification
const pays = [
  { type: "payment", from: ACCT, to: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", amount: "5000.0" },
  { type: "payment", from: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", to: ACCT, amount: "5.0" },
  { type: "create_account", from: ACCT, amount: "1.0" }
];
const c = S.classifyPayments(pays, ACCT);
check("classify out count", c.outCount === 1);
check("classify in count", c.inCount === 1);
check("classify largest out", c.largestOut === 5000);
const outSig = sig(S.buildSignals({ account: baseAccount, payments: pays, now: NOW }), "outflow");
check("large outflow vs balance high risk", outSig.score === 85);
check("outflow evidence says transfer is not a sale", /transfer is not a sale/i.test(outSig.evidence));
check("payments fetch fail UNKNOWN", sig(S.buildSignals({ account: baseAccount, payments: null, now: NOW }), "outflow").score === null);
check("no outflows calm", sig(S.buildSignals({ account: baseAccount, payments: [], now: NOW }), "outflow").score === 10);

// Reserve
const thin = JSON.parse(JSON.stringify(baseAccount)); thin.balances[0].balance = "2.1000000"; thin.subentry_count = 2;
check("thin reserve flagged", sig(S.buildSignals({ account: thin, payments: [], now: NOW }), "reserve").score === 75);

// Asset footprint
check("no asset UNKNOWN", sig(S.buildSignals({ account: baseAccount, payments: [], now: NOW }), "asset").score === null);
check("few holders high risk", sig(S.buildSignals({ account: baseAccount, payments: [], now: NOW, asset: { asset_code: "XYZ", num_accounts: 3, amount: "1000" } }), "asset").score === 85);
check("many holders low risk", sig(S.buildSignals({ account: baseAccount, payments: [], now: NOW, asset: { asset_code: "USDC", num_accounts: 500000, amount: "1" } }), "asset").score === 10);

check("new Horizon asset shape (accounts.authorized)", sig(S.buildSignals({ account: baseAccount, payments: [], now: NOW, asset: { asset_code: "USDC", accounts: { authorized: 2655180 }, balances: { authorized: "100" } } }), "asset").score === 10);

// Total score + coverage
const full = S.buildSignals({ account: baseAccount, payments: [], firstOpAt: "2020-01-01T00:00:00Z", now: NOW, asset: { asset_code: "USDC", num_accounts: 500000, amount: "1" } });
const tFull = S.totalScore(full);
check("full coverage 100%", tFull.coverage === 100);
check("established issuer scores CALM/GUARDED", tFull.score < 45);
const partial = S.buildSignals({ account: baseAccount, payments: null, firstOpAt: null, now: NOW });
const tPartial = S.totalScore(partial);
check("partial coverage below 100", tPartial.coverage < 100 && tPartial.coverage > 0);
check("all UNKNOWN score null", S.totalScore([{ weight: 10, score: null }]).score === null);

// Failure reasons named
check("404 reason", /no record/.test(S.failureReason(404)));
check("429 reason", /rate-limited/.test(S.failureReason(429)));
check("500 reason", /server error/.test(S.failureReason(503)));
check("timeout reason", /timed out/.test(S.failureReason(null, { name: "AbortError" })));

// Honesty: no signal evidence calls a transfer a sale / score a probability
const allText = full.map(s => s.evidence).join(" ");
check("no 'confirmed sale' language", !/confirmed sale/i.test(allText));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
