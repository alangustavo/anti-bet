// Roda no Mac (lê o IDL de ~/antibet/repo/contracts/target/idl e a chave da autoridade de ~/.config/solana).
// Financeira simulada: init_reserve (uma vez, 7% a.a. × 2/12) e teste on-chain do ciclo
// create → 6 depósitos → lend → repay (principal + juros) → settle → 6 saques de 100%.
import fs from "node:fs";
import os from "node:os";
import { Connection, Keypair, PublicKey, TransactionInstruction, Transaction, SystemProgram, sendAndConfirmTransaction } from "@solana/web3.js";
const idl = JSON.parse(fs.readFileSync(os.homedir() + "/antibet/repo/contracts/target/idl/antibet_vault.json"));
const pid = new PublicKey(idl.address);
const auth = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(os.homedir() + "/.config/solana/antibet-devnet.json"))));
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const disc = (n) => Buffer.from(idl.instructions.find((i) => i.name === n).discriminator);
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; };
const i64 = (v) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); return b; };
const pda = (...s) => PublicKey.findProgramAddressSync(s, pid)[0];
const W = (k, s = false) => ({ pubkey: k, isSigner: s, isWritable: true });
const R = (k, s = false) => ({ pubkey: k, isSigner: s, isWritable: false });
const send = (ixs, signers = []) => sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [auth, ...signers]);
const config = pda(Buffer.from("config")), worldCup = pda(Buffer.from("world_cup")), reserve = pda(Buffer.from("lending_reserve"));
const treasury = new PublicKey((await conn.getAccountInfo(config)).data.subarray(8 + 32, 8 + 64));
console.log("financeira", reserve.toBase58());

if (!(await conn.getAccountInfo(reserve)) || (await conn.getAccountInfo(reserve)).owner.equals(SystemProgram.programId)) {
  const apy = Buffer.alloc(2); apy.writeUInt16LE(700);
  await send([new TransactionInstruction({ programId: pid, keys: [W(auth.publicKey, true), R(config), W(reserve), R(SystemProgram.programId)], data: Buffer.concat([disc("init_reserve"), apy, Buffer.from([2])]) })]);
  console.log("init_reserve ok: 7% a.a., prazo 2 meses");
}
if (process.argv[2] === "init") process.exit(0);

const seed = Number(process.argv[3] ?? 0);
if (seed > 0) { await send([SystemProgram.transfer({ fromPubkey: auth.publicKey, toPubkey: reserve, lamports: seed })]); console.log("capital da financeira +", seed); }

const id = BigInt(Date.now());
const division = pda(Buffer.from("division"), u64(id));
const loan = pda(Buffer.from("loan"), division.toBuffer());
const player = (o) => pda(Buffer.from("player"), division.toBuffer(), o.toBuffer());
const owners = Array.from({ length: 6 }, () => Keypair.generate());
const PRINCIPAL = 100_000_000; // 0,1 SOL
const end = Math.floor(Date.now() / 1000) - 60;
await send([new TransactionInstruction({ programId: pid, keys: [W(auth.publicKey, true), W(division), R(SystemProgram.programId)],
  data: Buffer.concat([disc("create_league"), u64(id), Buffer.from([0]), u64(PRINCIPAL), Buffer.from([28]), i64(end)]) })]);
await send(owners.map((o) => new TransactionInstruction({ programId: pid, keys: [W(auth.publicKey, true), W(division), W(player(o.publicKey)), R(SystemProgram.programId)], data: Buffer.concat([disc("deposit"), o.publicKey.toBuffer()]) })));
const v0 = await conn.getBalance(division);
await send([new TransactionInstruction({ programId: pid, keys: [W(auth.publicKey, true), W(division), W(reserve), W(loan), R(SystemProgram.programId)], data: disc("lend") })]);
const v1 = await conn.getBalance(division);
console.log("lend: cofre", v0, "→", v1, "(saíram", v0 - v1, "= 6 × 0,1 SOL)");
const l = (await conn.getAccountInfo(loan)).data;
console.log("juros previstos", Number(l.readBigUInt64LE(8 + 32 + 8)), "| esperado", Math.floor(600_000_000 * 700 * 2 / 120_000));
const wc0 = await conn.getBalance(worldCup);
await send([
  new TransactionInstruction({ programId: pid, keys: [R(auth.publicKey, true), W(division), W(reserve), W(loan)], data: disc("repay") }),
  new TransactionInstruction({ programId: pid, keys: [R(auth.publicKey, true), W(division), R(config), W(worldCup), W(treasury), W(player(owners[0].publicKey)), W(player(owners[1].publicKey)), W(player(owners[2].publicKey))], data: disc("settle") }),
]);
const prizes = [];
for (const o of owners.slice(0, 3)) prizes.push(Number((await conn.getAccountInfo(player(o.publicKey))).data.readBigUInt64LE(8 + 32 + 32 + 8)));
console.log("repay + settle: prêmios", prizes.join(" "), "| copa +", (await conn.getBalance(worldCup)) - wc0);
let back = 0;
for (const o of owners) {
  await sendAndConfirmTransaction(conn, new Transaction({ feePayer: auth.publicKey }).add(new TransactionInstruction({ programId: pid, keys: [W(o.publicKey, true), W(division), W(player(o.publicKey))], data: disc("withdraw") })), [auth, o]);
  const bal = await conn.getBalance(o.publicKey); back += bal;
  await sendAndConfirmTransaction(conn, new Transaction({ feePayer: auth.publicKey }).add(SystemProgram.transfer({ fromPubkey: o.publicKey, toPubkey: auth.publicKey, lamports: bal })), [auth, o]);
}
console.log("6 saques ok, total devolvido", back);
const r = (await conn.getAccountInfo(reserve)).data;
console.log("financeira: emprestado em aberto", Number(r.readBigUInt64LE(8 + 2 + 1)), "juros pagos", Number(r.readBigUInt64LE(8 + 2 + 1 + 8)), "saldo", (await conn.getBalance(reserve)) / 1e9, "SOL");
