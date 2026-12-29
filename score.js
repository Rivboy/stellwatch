/* STELLWATCH scoring core — pure functions, shared by browser app and node tests.
   Written Dec 29, 2026 during Stellar Hacks: Full Orbit.
   Honesty rules: a transfer is not a sale. The score is an evidence summary,
   NOT a rug/fraud probability. UNKNOWN signals are excluded and coverage shown. */
(function (global) {
  "use strict";

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function round1(n) { return Math.round(n * 10) / 10; }

  var ACCOUNT_RE = /^G[A-Z2-7]{55}$/;

  function isAccountId(s) {
    return typeof s === "string" && ACCOUNT_RE.test(s.trim().toUpperCase());
  }

  /* Parse user input: bare G... account, or CODE:G... asset, or CODE + issuer separately. */
  function parseInput(raw) {
    if (!raw || typeof raw !== "string") return { ok: false, reason: "Empty input." };
    var s = raw.trim();
    if (isAccountId(s)) return { ok: true, kind: "account", account: s.toUpperCase() };
    var parts = s.split(/[:\s,]+/).filter(Boolean);
    if (parts.length === 2) {
      var code = parts[0].toUpperCase(), issuer = parts[1].toUpperCase();
      if (/^[A-Z0-9]{1,12}$/.test(code) && isAccountId(issuer)) {
        return { ok: true, kind: "asset", code: code, issuer: issuer, account: issuer };
      }
      if (/^[A-Z0-9]{1,12}$/.test(parts[1].toUpperCase()) && isAccountId(parts[0])) {
        return { ok: true, kind: "asset", code: parts[1].toUpperCase(), issuer: parts[0].toUpperCase(), account: parts[0].toUpperCase() };
      }
    }
    return { ok: false, reason: "Enter a Stellar account ID (G…, 56 characters) or an asset as CODE:ISSUER." };
  }

  function nativeBalance(account) {
    var b = (account.balances || []).find(function (x) { return x.asset_type === "native"; });
    return b ? parseFloat(b.balance) : null;
  }

  function trustlineCount(account) {
    return (account.balances || []).filter(function (x) { return x.asset_type !== "native"; }).length;
  }

  /* Classify recent payments relative to the watched account.
     A payment out is a transfer — never labelled a sale. */
  function classifyPayments(payments, accountId) {
    var out = [], into = [], outSum = 0, inSum = 0, largestOut = 0;
    (payments || []).forEach(function (p) {
      if (p.type !== "payment" && p.type !== "path_payment_strict_receive" && p.type !== "path_payment_strict_send") return;
      var amt = parseFloat(p.amount || "0");
      if (!isFinite(amt)) return;
      if (p.from === accountId) { out.push(p); outSum += amt; if (amt > largestOut) largestOut = amt; }
      else if (p.to === accountId) { into.push(p); inSum += amt; }
    });
    return { outCount: out.length, inCount: into.length, outSum: outSum, inSum: inSum, largestOut: largestOut };
  }

  /* Each signal: {id,label,weight,score|null,evidence,confidence}
     score 0 (calm) .. 100 (alarming). null = UNKNOWN, excluded from total. */
  function buildSignals(input) {
    var account = input.account || {};
    var payments = input.payments || null;      // null = fetch failed
    var firstOpAt = input.firstOpAt || null;    // ISO string or null
    var asset = input.asset || null;            // Horizon asset record or null
    var now = input.now ? new Date(input.now) : new Date();
    var signals = [];

    // 1. Account age
    (function () {
      if (!firstOpAt) {
        signals.push({ id: "age", label: "Account age", weight: 15, score: null, confidence: "UNKNOWN",
          evidence: "Earliest operation not available, so age cannot be verified." });
        return;
      }
      var days = (now - new Date(firstOpAt)) / 86400000;
      var score = days < 1 ? 95 : days < 7 ? 80 : days < 30 ? 60 : days < 90 ? 40 : days < 365 ? 20 : 8;
      signals.push({ id: "age", label: "Account age", weight: 15, score: score, confidence: "High",
        evidence: "First on-chain operation " + firstOpAt.slice(0, 10) + " (" + Math.floor(days) + " days ago). Younger accounts have less track record to judge." });
    })();

    // 2. Issuer control flags
    (function () {
      var f = account.flags || null;
      if (!f) {
        signals.push({ id: "flags", label: "Issuer control flags", weight: 20, score: null, confidence: "UNKNOWN",
          evidence: "Account flags not returned by Horizon." });
        return;
      }
      var score = 5, notes = [];
      if (f.auth_clawback_enabled) { score += 55; notes.push("clawback enabled — issuer can seize issued balances back"); }
      if (f.auth_revocable) { score += 30; notes.push("auth revocable — issuer can freeze trustlines"); }
      if (f.auth_required) { score += 5; notes.push("auth required — trustlines need issuer approval"); }
      if (!notes.length) notes.push("no clawback, no revocable freeze, no auth gate");
      signals.push({ id: "flags", label: "Issuer control flags", weight: 20, score: clamp(score, 0, 100), confidence: "High",
        evidence: "Flags: " + notes.join("; ") + "." });
    })();

    // 3. Home domain (identity anchor for stellar.toml)
    (function () {
      var hd = account.home_domain || null;
      signals.push({ id: "domain", label: "Home domain", weight: 10, score: hd ? 10 : 65, confidence: "High",
        evidence: hd ? "Home domain set: " + hd + " (check its stellar.toml yourself before trusting it)."
                     : "No home domain set — no public identity anchor (stellar.toml) for this account." });
    })();

    // 4. Signers & thresholds
    (function () {
      var signers = account.signers || null;
      var th = account.thresholds || null;
      if (!signers || !th) {
        signals.push({ id: "signers", label: "Signers & thresholds", weight: 15, score: null, confidence: "UNKNOWN",
          evidence: "Signer/threshold data not returned by Horizon." });
        return;
      }
      var master = signers.find(function (s) { return s.key === account.account_id || s.key === account.id; });
      var masterWeight = master ? master.weight : null;
      var score, note;
      if (masterWeight === 0) { score = 5; note = "master key weight is 0 — account is locked/immutable by its master key"; }
      else if (signers.length > 1 && th.high_threshold > masterWeight) { score = 15; note = signers.length + " signers, high threshold " + th.high_threshold + " above master weight " + masterWeight + " (multisig-style control)"; }
      else if (signers.length > 1) { score = 35; note = signers.length + " signers but master key alone (weight " + masterWeight + ") can still act"; }
      else { score = 55; note = "single signer, master key weight " + masterWeight + " — one key controls everything"; }
      signals.push({ id: "signers", label: "Signers & thresholds", weight: 15, score: score, confidence: "High",
        evidence: "Control: " + note + ". Thresholds low/med/high: " + th.low_threshold + "/" + th.med_threshold + "/" + th.high_threshold + "." });
    })();

    // 5. Recent outflows (transfers, not sales)
    (function () {
      if (!payments) {
        signals.push({ id: "outflow", label: "Recent outflows", weight: 15, score: null, confidence: "UNKNOWN",
          evidence: "Recent payments could not be loaded." });
        return;
      }
      var c = classifyPayments(payments, account.account_id || account.id);
      var bal = nativeBalance(account);
      var ratio = bal && bal > 0 ? c.largestOut / (bal + c.largestOut) : null;
      var score = c.outCount === 0 ? 10
        : ratio !== null && ratio > 0.5 ? 85
        : ratio !== null && ratio > 0.25 ? 65
        : c.outCount >= 10 ? 55 : 35;
      signals.push({ id: "outflow", label: "Recent outflows", weight: 15, score: score, confidence: "Medium",
        evidence: "Last " + payments.length + " payments: " + c.outCount + " out, " + c.inCount + " in. Largest single outflow " +
          round1(c.largestOut) + " (asset units as listed). A transfer is not a sale — destination and intent are not proven by movement alone." });
    })();

    // 6. XLM reserve headroom
    (function () {
      var bal = nativeBalance(account);
      if (bal === null) {
        signals.push({ id: "reserve", label: "XLM reserve", weight: 10, score: null, confidence: "UNKNOWN",
          evidence: "Native balance not returned by Horizon." });
        return;
      }
      var subentries = account.subentry_count || 0;
      var minReserve = (2 + subentries) * 0.5;
      var headroom = bal - minReserve;
      var score = headroom < 0.5 ? 75 : headroom < 5 ? 50 : headroom < 50 ? 30 : 12;
      signals.push({ id: "reserve", label: "XLM reserve", weight: 10, score: score, confidence: "High",
        evidence: "Native balance " + round1(bal) + " XLM, minimum reserve about " + round1(minReserve) +
          " XLM (" + subentries + " subentries), headroom about " + round1(headroom) + " XLM." });
    })();

    // 7. Trustlines held
    (function () {
      var n = trustlineCount(account);
      var score = n === 0 ? 45 : n < 3 ? 35 : n < 10 ? 22 : 15;
      signals.push({ id: "trustlines", label: "Trustlines held", weight: 5, score: score, confidence: "High",
        evidence: "Account holds " + n + " non-native trustline(s). Very few can mean a purpose-built or fresh account; many can mean an active operator." });
    })();

    // 8. Issued-asset footprint (only when an asset was asked about)
    (function () {
      if (!asset) {
        signals.push({ id: "asset", label: "Issued asset footprint", weight: 10, score: null, confidence: "UNKNOWN",
          evidence: "No specific asset checked — enter CODE:ISSUER to score holder footprint." });
        return;
      }
      var holders = asset.num_accounts != null ? asset.num_accounts
        : (asset.accounts && asset.accounts.authorized != null ? asset.accounts.authorized : null);
      var issued = asset.amount != null ? asset.amount
        : (asset.balances && asset.balances.authorized != null ? asset.balances.authorized : null);
      if (holders === null) {
        signals.push({ id: "asset", label: "Issued asset footprint", weight: 10, score: null, confidence: "UNKNOWN",
          evidence: "Asset record returned without holder count." });
        return;
      }
      var score = holders < 10 ? 85 : holders < 100 ? 65 : holders < 1000 ? 40 : holders < 10000 ? 22 : 10;
      signals.push({ id: "asset", label: "Issued asset footprint", weight: 10, score: score, confidence: "High",
        evidence: asset.asset_code + " issued by this account: " + holders + " holder account(s), total issued " +
          (issued != null ? issued : "UNKNOWN") + ". Few holders means exit liquidity and price discovery are thin." });
    })();

    return signals;
  }

  function totalScore(signals) {
    var known = signals.filter(function (s) { return s.score !== null; });
    var totalWeight = signals.reduce(function (a, s) { return a + s.weight; }, 0);
    var knownWeight = known.reduce(function (a, s) { return a + s.weight; }, 0);
    if (!known.length) return { score: null, coverage: 0, band: "UNKNOWN" };
    var weighted = known.reduce(function (a, s) { return a + s.score * s.weight; }, 0) / knownWeight;
    var score = Math.round(weighted);
    var band = score < 25 ? "CALM" : score < 45 ? "GUARDED" : score < 65 ? "ELEVATED" : "HIGH RISK";
    return { score: score, coverage: Math.round((knownWeight / totalWeight) * 100), band: band };
  }

  function failureReason(status, err) {
    if (status === 404) return "no record found on Horizon for that account/asset";
    if (status === 429) return "rate-limited by Horizon — wait a moment and rescan";
    if (status >= 500) return "Horizon server error (" + status + ")";
    if (err && err.name === "AbortError") return "request timed out";
    if (status) return "Horizon returned HTTP " + status;
    return "network error reaching Horizon";
  }

  var api = { isAccountId: isAccountId, parseInput: parseInput, nativeBalance: nativeBalance,
    trustlineCount: trustlineCount, classifyPayments: classifyPayments,
    buildSignals: buildSignals, totalScore: totalScore, failureReason: failureReason };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.StellwatchScore = api;
})(typeof window !== "undefined" ? window : globalThis);
