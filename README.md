# STELLWATCH — Stellar Issuer & Account Early Warning

Paste a Stellar account ID (`G…`) or an asset (`CODE:ISSUER`) and STELLWATCH reads
live data from the Stellar Horizon public API and returns evidence-backed risk
signals with a transparent 0–100 score.

**Honesty rules, built in:** a transfer is not a sale. The score is an evidence
summary, not a rug/fraud probability. Signals that cannot be verified are marked
UNKNOWN, excluded from the score, and coverage is shown — never guessed.

## What it checks

Eight weighted signals, each with plain-words evidence and a confidence label:

1. **Account age** — first on-chain operation; young accounts have no track record.
2. **Issuer control flags** — clawback (issuer can seize balances), auth revocable
   (issuer can freeze trustlines), auth required.
3. **Home domain** — the public identity anchor (`stellar.toml`); missing = anonymous.
4. **Signers & thresholds** — single-key control vs multisig-style thresholds;
   master weight 0 = locked account.
5. **Recent outflows** — last 50 payments, largest single outflow vs balance.
   Movement alone never proves a sale or intent.
6. **XLM reserve** — headroom above the minimum reserve for its subentries.
7. **Trustlines held** — purpose-built/fresh vs active operator.
8. **Issued asset footprint** — holder count and total issued for `CODE:ISSUER`.

Plus: mainnet/testnet switch, on-device watchlist with rescan and score movement,
copyable text report, deep links (`?q=CODE:ISSUER&network=testnet`), failure
reasons named (no record / rate-limited / timeout / server error).

## Run it

Static site, no build step, no backend, no keys:

```bash
# option A: open directly
open index.html        # or double-click it

# option B: serve
npx serve .
# then visit http://localhost:3000
```

Tests and smoke checks (Node 18+):

```bash
npm install
npm test               # scoring unit tests
node scripts/smoke.mjs       # live Horizon mainnet + testnet scan
node scripts/dom-smoke.mjs   # jsdom UI smoke with a real scan
```

## Stellar testnet proof

Built and exercised on Stellar testnet during the hackathon. A fresh
testnet-only account was created, funded by Friendbot, and submitted a real
transaction (manage-data `stellwatch` + 1 XLM payment, memo
"STELLWATCH testnet proof"):

- **Testnet account:** `GDTUNXUYUGVQ4HWYSFL2OS2OTXXAUAW5O5MHHHSIVNWMQRGDIQR23VY2`
- **Transaction hash:** `e4d6a948336dd4de9a4faad054e39917418fffc90bfe4a397feb8166444a7214`
- **Ledger:** 6501415
- **Explorer:** https://stellar.expert/explorer/testnet/tx/e4d6a948336dd4de9a4faad054e39917418fffc90bfe4a397feb8166444a7214

Reproduce with `node scripts/testnet-proof.mjs` (creates a new testnet-only
keypair; the secret is written to `.testnet-secret`, which is gitignored and
never committed). No mainnet transactions, no real funds, no user wallet.

The app itself reads Horizon mainnet (`horizon.stellar.org`) and testnet
(`horizon-testnet.stellar.org`) — try scanning the testnet account above with
the network switch set to Testnet, or the built-in example (Circle USDC issuer)
on mainnet.

## Declaration of prior work

The concept is inspired by the author's prior Solana tool, SOLWATCH (built
Dec 23, 2026), which monitors Solana dev wallets. **All STELLWATCH code in this
repository — the Stellar Horizon integration, scoring model, UI, tests and
testnet proof — was written fresh on Dec 29, 2026, during Stellar Hacks:
Full Orbit.** No SOLWATCH code, text, or branding was copied; the honesty rules
(transfer ≠ sale, score ≠ probability, UNKNOWN excluded) are the author's own
design principles carried over as ideas.

## Limits

- Horizon data only; no stellar.toml fetching/verification, no order-book depth,
  no Soroban contract analysis yet.
- Outflow signal uses the last 50 payments; amounts are in each asset's own units.
- A low score is not a safety guarantee. Verify the issuer's official channels
  and stellar.toml yourself before trusting any asset.

## License

MIT
