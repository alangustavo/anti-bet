// Teste on-chain (devnet) da liga patrocinada: create(div 4, 28 vagas) → 5 depósitos → prêmio →
// Roda no Mac (lê o IDL de ~/antibet/repo/contracts/target/idl e a chave da autoridade de ~/.config/solana).
// settle normal recusado → settle_sponsored (pódio de 4) → 5 saques → sobras voltam à autoridade.
import fs from "node:fs";
import os from "node:os";
import { Connection, Keypair, PublicKey, TransactionInstruction, Transaction, SystemProgram, sendAndConfirmTransaction } from "@solana/web3.js";
const idl = JSON.parse(fs.readFileSync(os.homedir() + "/antibet/repo/contracts/target/idl/antibet_vault.json"));
const pid = new PublicKey(idl.address);
const auth = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(os.homedir() + "/.config/solana/antibet-devnet.json"))));
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const ix = (name) => idl.instructions.find((i) => i.name === name);
for (const n of ["settle", "settle_sponsored", "withdraw", "deposit", "accrue_yield"]) console.log(n, ix(n).accounts.map((a) => a.name).join(","));
const disc = (n) => Buffer.from(ix(n).discriminator);
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; };
const i64 = (v) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); return b; };
const pda = (...s) => PublicKey.findProgramAddressSync(s, pid)[0];
const config = pda(Buffer.from("config")), worldCup = pda(Buffer.from("world_cup"));
const cfg = await conn.getAccountInfo(config);
const treasury = new PublicKey(cfg.data.subarray(8 + 32, 8 + 64));
const id = BigInt(Date.now());
const division = pda(Buffer.from("division"), u64(id));
const player = (o) => pda(Buffer.from("player"), division.toBuffer(), o.toBuffer());
const W = (k, s = false) => ({ pubkey: k, isSigner: s, isWritable: true });
const R = (k, s = false) => ({ pubkey: k, isSigner: s, isWritable: false });
const send = (ixs, signers = []) => sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [auth, ...signers]);
const owners = Array.from({ length: 5 }, () => Keypair.generate());
const PRINCIPAL = 1_000_000, PRIZE = 10_000_000;
const end = Math.floor(Date.now() / 1000) + 25;

await send([new TransactionInstruction({ programId: pid, keys: [W(auth.publicKey, true), W(division), R(SystemProgram.programId)],
  data: Buffer.concat([disc("create_league"), u64(id), Buffer.from([4]), u64(PRINCIPAL), Buffer.from([28]), i64(end)]) })]);
console.log("create ok (div 4, 28 vagas)", division.toBase58());
await send(owners.map((o) => new TransactionInstruction({ programId: pid, keys: [W(auth.publicKey, true), W(division), W(player(o.publicKey)), R(SystemProgram.programId)],
  data: Buffer.concat([disc("deposit"), o.publicKey.toBuffer()]) })));
await send([new TransactionInstruction({ programId: pid, keys: [W(auth.publicKey, true), W(division), R(SystemProgram.programId)], data: Buffer.concat([disc("accrue_yield"), u64(PRIZE)]) })]);
console.log("5 depósitos + prêmio de", PRIZE);
await new Promise((r) => setTimeout(r, 30_000));
const settleKeys = (p) => [R(auth.publicKey, true), W(division), R(config), W(worldCup), W(treasury), W(player(p[0])), W(player(p[1])), W(player(p[2]))];
const podium = owners.map((o) => o.publicKey);
try { await send([new TransactionInstruction({ programId: pid, keys: settleKeys(podium), data: disc("settle") })]); console.log("ERRO: settle normal aceitou liga patrocinada"); }
catch (e) { console.log("settle normal recusado ok:", /InvalidParam|0x1776|6006/.test(String(e)) ? "InvalidParam" : String(e).slice(0, 120)); }
const wc0 = (await conn.getBalance(worldCup)), tr0 = await conn.getBalance(treasury);
const sig = await send([new TransactionInstruction({ programId: pid, keys: [...settleKeys(podium), W(player(podium[3]))], data: disc("settle_sponsored") })]);
const prizes = [];
for (const o of podium) { const a = await conn.getAccountInfo(player(o)); prizes.push(Number(a.data.readBigUInt64LE(8 + 32 + 32 + 8))); }
console.log("settle_sponsored", sig);
console.log("prêmios", prizes.join(" "), "| esperado 2800000 2100000 1400000 700000 0");
console.log("copa +", (await conn.getBalance(worldCup)) - wc0, "| esperado 1000000; tesouro +", (await conn.getBalance(treasury)) - tr0, "| esperado 2000000");
for (const o of owners) {
  await sendAndConfirmTransaction(conn, new Transaction({ feePayer: auth.publicKey }).add(
    new TransactionInstruction({ programId: pid, keys: [W(o.publicKey, true), W(division), W(player(o.publicKey))], data: disc("withdraw") })), [auth, o]);
  const bal = await conn.getBalance(o.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction({ feePayer: auth.publicKey }).add(SystemProgram.transfer({ fromPubkey: o.publicKey, toPubkey: auth.publicKey, lamports: bal })), [auth, o]);
  console.log("saque", o.publicKey.toBase58().slice(0, 6), "recebeu", bal, "(principal+prêmio+aluguel) → devolvido à autoridade");
}
const d = await conn.getAccountInfo(division);
console.log("cofre: players", d.data[58], "settled", d.data[83]);
