/* STELLWATCH testnet proof — fresh TESTNET-ONLY keypair, Friendbot funding,
   one real testnet transaction (manage-data + payment to self).
   Secret key is written to .testnet-secret (gitignored), never committed.
   No mainnet, no real funds, no user wallet involved. */
import { Keypair, Horizon, TransactionBuilder, Networks, Operation, Asset, BASE_FEE, Memo } from "@stellar/stellar-sdk";
import { writeFileSync } from "node:fs";

const server = new Horizon.Server("https://horizon-testnet.stellar.org");
const pair = Keypair.random();
console.log("Testnet account:", pair.publicKey());
writeFileSync(new URL("../.testnet-secret", import.meta.url), pair.secret() + "\n", { mode: 0o600 });

const fb = await fetch("https://friendbot.stellar.org?addr=" + encodeURIComponent(pair.publicKey()));
if (!fb.ok) { console.error("Friendbot failed:", fb.status, await fb.text()); process.exit(1); }
console.log("Friendbot funded.");

const account = await server.loadAccount(pair.publicKey());
const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.manageData({ name: "stellwatch", value: "Stellar Hacks Full Orbit Dec 29 2026" }))
  .addOperation(Operation.payment({ destination: pair.publicKey(), asset: Asset.native(), amount: "1" }))
  .addMemo(Memo.text("STELLWATCH testnet proof"))
  .setTimeout(120)
  .build();
tx.sign(pair);
const res = await server.submitTransaction(tx);
console.log("TX HASH:", res.hash);
console.log("Ledger:", res.ledger);
console.log("Explorer: https://stellar.expert/explorer/testnet/tx/" + res.hash);
console.log("Account:  https://stellar.expert/explorer/testnet/account/" + pair.publicKey());
writeFileSync(new URL("../testnet-proof.json", import.meta.url), JSON.stringify({
  account: pair.publicKey(), txHash: res.hash, ledger: res.ledger,
  explorer: "https://stellar.expert/explorer/testnet/tx/" + res.hash,
  network: "testnet", date: new Date().toISOString()
}, null, 2) + "\n");
