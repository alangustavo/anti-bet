use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    antibet_vault::{accounts as acc, instruction as ix, state::*, CONFIG_SEED, DIVISION_SEED, PLAYER_SEED, WORLD_CUP_SEED},
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SOL: u64 = 1_000_000_000;

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &antibet_vault::id()).0
}

fn send(svm: &mut LiteSVM, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) -> Result<(), String> {
    let msg = Message::new_with_blockhash(ixs, Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    let r = svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err));
    svm.expire_blockhash();
    r
}

fn read<T: AccountDeserialize>(svm: &LiteSVM, key: &Pubkey) -> T {
    let a = svm.get_account(key).unwrap();
    T::try_deserialize(&mut a.data.as_slice()).unwrap()
}

fn mk(program: Pubkey, data: Vec<u8>, accounts: Vec<anchor_lang::solana_program::instruction::AccountMeta>) -> Instruction {
    Instruction::new_with_bytes(program, &data, accounts)
}

struct Env {
    svm: LiteSVM,
    authority: Keypair,
    treasury: Pubkey,
    config: Pubkey,
    world_cup: Pubkey,
}

fn setup() -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/antibet_vault.so"));
    svm.add_program(antibet_vault::id(), bytes).unwrap();
    let authority = Keypair::new();
    svm.airdrop(&authority.pubkey(), 100 * SOL).unwrap();
    let treasury = Keypair::new().pubkey();
    svm.airdrop(&treasury, SOL).unwrap();
    let config = pda(&[CONFIG_SEED]);
    let world_cup = pda(&[WORLD_CUP_SEED]);
    let p = antibet_vault::id();
    send(
        &mut svm,
        &[mk(
            p,
            ix::Initialize { treasury }.data(),
            acc::Initialize { authority: authority.pubkey(), config, world_cup, system_program: system_program::ID }
                .to_account_metas(None),
        )],
        &authority,
        &[&authority],
    )
    .unwrap();
    Env { svm, authority, treasury, config, world_cup }
}

fn create_league(env: &mut Env, league_id: u64, end_ts: i64) -> Pubkey {
    let division = pda(&[DIVISION_SEED, &league_id.to_le_bytes()]);
    let a = env.authority.insecure_clone();
    send(
        &mut env.svm,
        &[mk(
            antibet_vault::id(),
            ix::CreateLeague { league_id, division: 0, principal_per_player: SOL / 10, max_players: 20, end_ts }.data(),
            acc::CreateLeague { authority: a.pubkey(), division, system_program: system_program::ID }.to_account_metas(None),
        )],
        &a,
        &[&a],
    )
    .unwrap();
    division
}

fn deposit(env: &mut Env, division: Pubkey, payer: &Keypair, owner: Pubkey) -> Pubkey {
    let player = pda(&[PLAYER_SEED, division.as_ref(), owner.as_ref()]);
    send(
        &mut env.svm,
        &[mk(
            antibet_vault::id(),
            ix::Deposit { owner }.data(),
            acc::Deposit { payer: payer.pubkey(), division, player, system_program: system_program::ID }.to_account_metas(None),
        )],
        payer,
        &[payer],
    )
    .unwrap();
    player
}

fn withdraw_ix(division: Pubkey, owner: Pubkey) -> Instruction {
    let player = pda(&[PLAYER_SEED, division.as_ref(), owner.as_ref()]);
    mk(antibet_vault::id(), ix::Withdraw {}.data(), acc::Withdraw { owner, division, player }.to_account_metas(None))
}

#[test]
fn fluxo_completo_zero_loss() {
    let mut env = setup();
    let division = create_league(&mut env, 1, 0);

    // Três clubes: o usuário deposita por si, a authority deposita pelos dois bots.
    let user = Keypair::new();
    env.svm.airdrop(&user.pubkey(), 2 * SOL).unwrap();
    let bot2 = Keypair::new();
    let bot3 = Keypair::new();
    let auth = env.authority.insecure_clone();
    let p1 = deposit(&mut env, division, &user, user.pubkey());
    let p2 = deposit(&mut env, division, &auth, bot2.pubkey());
    let p3 = deposit(&mut env, division, &auth, bot3.pubkey());

    // Antes do settle o principal está travado (end_ts=0, mas a carência de 7 dias não passou).
    assert!(send(&mut env.svm, &[withdraw_ix(division, user.pubkey())], &user, &[&user]).is_err());

    // Yield simulado: 0,01 SOL.
    let y = SOL / 100;
    send(
        &mut env.svm,
        &[mk(
            antibet_vault::id(),
            ix::AccrueYield { amount: y }.data(),
            acc::AccrueYield { source: auth.pubkey(), division, system_program: system_program::ID }.to_account_metas(None),
        )],
        &auth,
        &[&auth],
    )
    .unwrap();

    // Um estranho não consegue encerrar a liga.
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), SOL).unwrap();
    let settle = |signer: Pubkey| {
        mk(
            antibet_vault::id(),
            ix::Settle {}.data(),
            acc::Settle {
                authority: signer,
                division,
                config: env.config,
                world_cup: env.world_cup,
                treasury: env.treasury,
                first: p1,
                second: p2,
                third: p3,
            }
            .to_account_metas(None),
        )
    };
    let bad = settle(stranger.pubkey());
    let good = settle(auth.pubkey());
    assert!(send(&mut env.svm, &[bad], &stranger, &[&stranger]).is_err());

    let wc_before = env.svm.get_balance(&env.world_cup).unwrap();
    let tr_before = env.svm.get_balance(&env.treasury).unwrap();
    send(&mut env.svm, &[good.clone()], &auth, &[&auth]).unwrap();
    assert!(send(&mut env.svm, &[good], &auth, &[&auth]).is_err(), "settle duplo");

    let d: DivisionVault = read(&env.svm, &division);
    assert!(d.settled);
    assert_eq!(d.total_yield, y);
    assert_eq!(d.prizes, [y * 40 / 100, y * 22 / 100, y * 13 / 100]);
    assert_eq!(env.svm.get_balance(&env.world_cup).unwrap() - wc_before, y * 20 / 100);
    assert_eq!(env.svm.get_balance(&env.treasury).unwrap() - tr_before, y * 5 / 100);
    let wc: WorldCupVault = read(&env.svm, &env.world_cup);
    assert_eq!(wc.total_received, y * 20 / 100);

    // Saque: 100% do principal + prêmio para cada dono, inclusive bots (pagos pela authority).
    let before = env.svm.get_balance(&user.pubkey()).unwrap();
    let rent_player = env.svm.get_balance(&p1).unwrap();
    send(&mut env.svm, &[withdraw_ix(division, user.pubkey())], &user, &[&user]).unwrap();
    let after = env.svm.get_balance(&user.pubkey()).unwrap();
    assert_eq!(after - before + 5_000, SOL / 10 + y * 40 / 100 + rent_player);

    for (bot, prize) in [(&bot2, y * 22 / 100), (&bot3, y * 13 / 100)] {
        env.svm.airdrop(&bot.pubkey(), SOL / 100).unwrap();
        let b0 = env.svm.get_balance(&bot.pubkey()).unwrap();
        send(&mut env.svm, &[withdraw_ix(division, bot.pubkey())], bot, &[bot]).unwrap();
        let b1 = env.svm.get_balance(&bot.pubkey()).unwrap();
        assert!(b1 + 5_000 >= b0 + SOL / 10 + prize);
    }
    let d: DivisionVault = read(&env.svm, &division);
    assert_eq!(d.total_principal, 0);
    assert_eq!(d.withdrawn_count, 3);
}

#[test]
fn copa_do_mundo_50_30_20() {
    let mut env = setup();
    let auth = env.authority.insecure_clone();
    // Abastece a Copa via uma liga encerrada com 0,1 SOL de yield (20% = 0,02 SOL).
    let division = create_league(&mut env, 7, 0);
    let owners: Vec<Keypair> = (0..3).map(|_| Keypair::new()).collect();
    let players: Vec<Pubkey> = owners.iter().map(|o| deposit(&mut env, division, &auth, o.pubkey())).collect();
    send(
        &mut env.svm,
        &[
            mk(
                antibet_vault::id(),
                ix::AccrueYield { amount: SOL / 10 }.data(),
                acc::AccrueYield { source: auth.pubkey(), division, system_program: system_program::ID }.to_account_metas(None),
            ),
            mk(
                antibet_vault::id(),
                ix::Settle {}.data(),
                acc::Settle {
                    authority: auth.pubkey(),
                    division,
                    config: env.config,
                    world_cup: env.world_cup,
                    treasury: env.treasury,
                    first: players[0],
                    second: players[1],
                    third: players[2],
                }
                .to_account_metas(None),
            ),
        ],
        &auth,
        &[&auth],
    )
    .unwrap();

    let w: Vec<Pubkey> = (0..3).map(|_| Keypair::new().pubkey()).collect();
    for k in &w {
        env.svm.airdrop(k, SOL).unwrap();
    }
    send(
        &mut env.svm,
        &[mk(
            antibet_vault::id(),
            ix::DistributeWorldCup {}.data(),
            acc::DistributeWorldCup {
                authority: auth.pubkey(),
                config: env.config,
                world_cup: env.world_cup,
                first: w[0],
                second: w[1],
                third: w[2],
            }
            .to_account_metas(None),
        )],
        &auth,
        &[&auth],
    )
    .unwrap();
    let pot = SOL / 10 * 20 / 100;
    assert_eq!(env.svm.get_balance(&w[0]).unwrap() - SOL, pot / 2);
    assert_eq!(env.svm.get_balance(&w[1]).unwrap() - SOL, pot * 3 / 10);
    assert_eq!(env.svm.get_balance(&w[2]).unwrap() - SOL, pot - pot / 2 - pot * 3 / 10);
    let wc: WorldCupVault = read(&env.svm, &env.world_cup);
    assert_eq!(wc.season, 2);
}
