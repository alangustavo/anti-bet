import fs from "node:fs";
import os from "node:os";
import { Connection, Keypair, PublicKey, TransactionInstruction, Transaction, SystemProgram, sendAndConfirmTransaction } from "@solana/web3.js";
const idl = JSON.parse(fs.readFileSync(os.homedir()+"/antibet/repo/contracts/target/idl/antibet_vault.json"));
const pid = new PublicKey(idl.address);
const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(os.homedir()+"/.config/solana/antibet-devnet.json"))));
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const [config] = PublicKey.findProgramAddressSync([Buffer.from("config")], pid);
const [wc] = PublicKey.findProgramAddressSync([Buffer.from("world_cup")], pid);
if (await conn.getAccountInfo(config)) { console.log("já inicializado", config.toBase58(), wc.toBase58()); process.exit(0); }
const disc = Buffer.from(idl.instructions.find(i => i.name === "initialize").discriminator);
const data = Buffer.concat([disc, kp.publicKey.toBuffer()]);
const ix = new TransactionInstruction({ programId: pid, data, keys: [
  { pubkey: kp.publicKey, isSigner: true, isWritable: true },
  { pubkey: config, isSigner: false, isWritable: true },
  { pubkey: wc, isSigner: false, isWritable: true },
  { pubkey: SystemProgram.programId, isSigner: false, isWritable: false } ] });
const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [kp]);
console.log("config", config.toBase58(), "world_cup", wc.toBase58(), "tx", sig);
