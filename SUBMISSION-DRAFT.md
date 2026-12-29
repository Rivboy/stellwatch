# STELLWATCH — DoraHacks submission draft (Stellar Hacks: Full Orbit)

**Title:** STELLWATCH — Stellar Issuer & Account Early Warning

**Tagline:** Paste a Stellar account or asset issuer; get evidence-backed risk signals from live Horizon data before you trust it.

**Track:** Default Track

**Links (fill before submitting):**
- GitHub repo: [PLACEHOLDER — public repo URL]
- Live demo: [PLACEHOLDER — deployed URL, or "run index.html" per README]
- Demo video: [PLACEHOLDER — optional]

**Stellar proof (testnet):**
- Account: `GDTUNXUYUGVQ4HWYSFL2OS2OTXXAUAW5O5MHHHSIVNWMQRGDIQR23VY2`
- Transaction: `e4d6a948336dd4de9a4faad054e39917418fffc90bfe4a397feb8166444a7214`
- Explorer: https://stellar.expert/explorer/testnet/tx/e4d6a948336dd4de9a4faad054e39917418fffc90bfe4a397feb8166444a7214

## Description

New Stellar assets appear daily, and the first question is always the same:
can this issuer be trusted? STELLWATCH answers with evidence, not vibes.

Paste any Stellar account ID or asset (`CODE:ISSUER`) and STELLWATCH reads live
Horizon data — mainnet or testnet — and scores eight weighted signals:
account age, issuer control flags (clawback / revocable freeze / auth required),
home domain identity anchor, signers and thresholds (including locked master
keys), recent outflows, XLM reserve headroom, trustlines held, and issued-asset
holder footprint. Every signal shows its evidence in plain words with a
confidence label. Signals that cannot be verified are marked UNKNOWN, excluded
from the 0–100 score, and coverage is displayed — never guessed.

Two honesty rules are built into the product: a transfer is not a sale, and the
score is an evidence summary, not a rug probability. A watchlist (on-device)
lets you rescan accounts and see score movement over time, and any report can
be copied as text to share.

Try it: scan the built-in example (Circle's USDC issuer — CALM, locked master
key, auth-revocable flag surfaced honestly) or our fresh testnet account, which
scores as young, anonymous and single-signer — exactly what it is.

## Declaration of prior work

Concept inspired by the author's prior Solana tool SOLWATCH (Dec 23, 2026).
All STELLWATCH code — Horizon integration, scoring, UI, tests, testnet proof —
was written fresh on Dec 29, 2026 during this hackathon. No prior code copied.

## Tech

Vanilla JS static app (no build, no backend), Stellar Horizon REST API,
@stellar/stellar-sdk for the testnet proof transaction, Node test suite
(39 checks) plus live mainnet/testnet and DOM smoke tests.
