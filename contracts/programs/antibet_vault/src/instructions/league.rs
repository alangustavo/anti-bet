use anchor_lang::prelude::*;

use crate::{constants::*, error::VaultError, state::*};

fn bps(amount: u64, bps: u64) -> Result<u64> {
    let v = (amount as u128)
        .checked_mul(bps as u128)
        .ok_or(VaultError::Overflow)?
        / BPS as u128;
    Ok(v as u64)
}

/// Lamports do cofre acima do mínimo de rent: principal + yield ainda não pagos.
fn free_lamports(info: &AccountInfo) -> Result<u64> {
    let rent = Rent::get()?.minimum_balance(info.data_len());
    Ok(info.lamports().saturating_sub(rent))
}

// ---------------------------------------------------------------- create_league

#[derive(Accounts)]
#[instruction(league_id: u64)]
pub struct CreateLeague<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + DivisionVault::INIT_SPACE,
        seeds = [DIVISION_SEED, &league_id.to_le_bytes()],
        bump
    )]
    pub division: Account<'info, DivisionVault>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_league(
    ctx: Context<CreateLeague>,
    league_id: u64,
    division: u8,
    principal_per_player: u64,
    max_players: u8,
    end_ts: i64,
) -> Result<()> {
    require!(division <= SPONSORED_DIVISION, VaultError::InvalidParam);
    require!(principal_per_player > 0, VaultError::InvalidParam);
    require!(max_players >= 3 && max_players <= MAX_PLAYERS, VaultError::InvalidParam);

    let d = &mut ctx.accounts.division;
    d.league_id = league_id;
    d.authority = ctx.accounts.authority.key();
    d.division = division;
    d.principal_per_player = principal_per_player;
    d.max_players = max_players;
    d.end_ts = end_ts;
    d.bump = ctx.bumps.division;
    Ok(())
}

// ---------------------------------------------------------------- deposit

#[derive(Accounts)]
#[instruction(owner: Pubkey)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [DIVISION_SEED, &division.league_id.to_le_bytes()], bump = division.bump)]
    pub division: Account<'info, DivisionVault>,
    #[account(
        init,
        payer = payer,
        space = 8 + Player::INIT_SPACE,
        seeds = [PLAYER_SEED, division.key().as_ref(), owner.as_ref()],
        bump
    )]
    pub player: Account<'info, Player>,
    pub system_program: Program<'info, System>,
}

pub fn handle_deposit(ctx: Context<Deposit>, owner: Pubkey) -> Result<()> {
    let d = &ctx.accounts.division;
    require!(!d.settled, VaultError::AlreadySettled);
    require!(d.player_count < d.max_players, VaultError::LeagueFull);
    let amount = d.principal_per_player;

    anchor_lang::system_program::transfer(
        CpiContext::new(
            anchor_lang::system_program::ID,
            anchor_lang::system_program::Transfer {
                from: ctx.accounts.payer.to_account_info(),
                to: ctx.accounts.division.to_account_info(),
            },
        ),
        amount,
    )?;

    let p = &mut ctx.accounts.player;
    p.league = ctx.accounts.division.key();
    p.owner = owner;
    p.principal = amount;
    p.prize = 0;
    p.bump = ctx.bumps.player;

    let d = &mut ctx.accounts.division;
    d.player_count += 1;
    d.total_principal = d.total_principal.checked_add(amount).ok_or(VaultError::Overflow)?;
    Ok(())
}

// ---------------------------------------------------------------- accrue_yield

#[derive(Accounts)]
pub struct AccrueYield<'info> {
    #[account(mut)]
    pub source: Signer<'info>,
    #[account(mut, seeds = [DIVISION_SEED, &division.league_id.to_le_bytes()], bump = division.bump)]
    pub division: Account<'info, DivisionVault>,
    pub system_program: Program<'info, System>,
}

pub fn handle_accrue_yield(ctx: Context<AccrueYield>, amount: u64) -> Result<()> {
    require!(!ctx.accounts.division.settled, VaultError::AlreadySettled);
    require!(amount > 0, VaultError::InvalidParam);
    anchor_lang::system_program::transfer(
        CpiContext::new(
            anchor_lang::system_program::ID,
            anchor_lang::system_program::Transfer {
                from: ctx.accounts.source.to_account_info(),
                to: ctx.accounts.division.to_account_info(),
            },
        ),
        amount,
    )?;
    let d = &mut ctx.accounts.division;
    d.yield_accrued = d.yield_accrued.checked_add(amount).ok_or(VaultError::Overflow)?;
    Ok(())
}

// ---------------------------------------------------------------- settle

#[derive(Accounts)]
pub struct Settle<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        has_one = authority @ VaultError::Unauthorized,
        seeds = [DIVISION_SEED, &division.league_id.to_le_bytes()],
        bump = division.bump
    )]
    pub division: Account<'info, DivisionVault>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [WORLD_CUP_SEED], bump = world_cup.bump)]
    pub world_cup: Account<'info, WorldCupVault>,
    /// CHECK: só recebe lamports; o endereço é conferido contra a Config.
    #[account(mut, address = config.treasury)]
    pub treasury: UncheckedAccount<'info>,
    #[account(mut, constraint = first.league == division.key() @ VaultError::InvalidWinners)]
    pub first: Account<'info, Player>,
    #[account(mut, constraint = second.league == division.key() @ VaultError::InvalidWinners)]
    pub second: Account<'info, Player>,
    #[account(mut, constraint = third.league == division.key() @ VaultError::InvalidWinners)]
    pub third: Account<'info, Player>,
}

pub fn handle_settle(ctx: Context<Settle>) -> Result<()> {
    let a = &ctx.accounts;
    require!(!a.division.settled, VaultError::AlreadySettled);
    // Liga patrocinada tem split próprio (settle_sponsored).
    require!(a.division.division != SPONSORED_DIVISION, VaultError::InvalidParam);
    require!(Clock::get()?.unix_timestamp >= a.division.end_ts, VaultError::NotEnded);
    let (k1, k2, k3) = (a.first.key(), a.second.key(), a.third.key());
    require!(k1 != k2 && k1 != k3 && k2 != k3, VaultError::InvalidWinners);

    // total_yield = valor atual do cofre - principal total depositado.
    let current = free_lamports(&a.division.to_account_info())?;
    let total_yield = current.saturating_sub(a.division.total_principal);

    let p1 = bps(total_yield, SPLIT_FIRST_BPS)?;
    let p2 = bps(total_yield, SPLIT_SECOND_BPS)?;
    let p3 = bps(total_yield, SPLIT_THIRD_BPS)?;
    let wc = bps(total_yield, SPLIT_WORLD_CUP_BPS)?;
    let treasury = total_yield - p1 - p2 - p3 - wc; // 5% + poeira

    let accounts = ctx.accounts;
    if wc > 0 {
        accounts.division.sub_lamports(wc)?;
        accounts.world_cup.add_lamports(wc)?;
    }
    if treasury > 0 {
        accounts.division.sub_lamports(treasury)?;
        accounts.treasury.add_lamports(treasury)?;
    }
    accounts.world_cup.total_received = accounts.world_cup.total_received.checked_add(wc).ok_or(VaultError::Overflow)?;

    accounts.first.prize = p1;
    accounts.second.prize = p2;
    accounts.third.prize = p3;

    let d = &mut accounts.division;
    d.settled = true;
    d.total_yield = total_yield;
    d.winners = [accounts.first.owner, accounts.second.owner, accounts.third.owner];
    d.prizes = [p1, p2, p3];

    msg!("settle: yield={} 1o={} 2o={} 3o={} copa={} tesouro={}", total_yield, p1, p2, p3, wc, treasury);
    Ok(())
}

// ---------------------------------------------------------------- settle_sponsored

/// Encerra uma liga patrocinada (division = 4). Contas: as mesmas do `settle`; o 4º colocado,
/// se o pódio for de 4, vai em `remaining_accounts[0]` (Player desta liga, gravável).
pub fn handle_settle_sponsored<'info>(ctx: Context<'info, Settle<'info>>) -> Result<()> {
    let a = &ctx.accounts;
    require!(!a.division.settled, VaultError::AlreadySettled);
    require!(a.division.division == SPONSORED_DIVISION, VaultError::InvalidParam);
    require!(Clock::get()?.unix_timestamp >= a.division.end_ts, VaultError::NotEnded);
    let (k1, k2, k3) = (a.first.key(), a.second.key(), a.third.key());
    require!(k1 != k2 && k1 != k3 && k2 != k3, VaultError::InvalidWinners);

    let mut fourth: Option<Account<'info, Player>> = None;
    if let Some(info) = ctx.remaining_accounts.first() {
        require!(info.is_writable, VaultError::InvalidWinners);
        let p: Account<'info, Player> = Account::try_from(info)?;
        let k4 = p.key();
        require!(p.league == a.division.key(), VaultError::InvalidWinners);
        require!(k4 != k1 && k4 != k2 && k4 != k3, VaultError::InvalidWinners);
        fourth = Some(p);
    }

    // Prêmio = valor atual do cofre - principal total (o principal dos jogadores fica intacto).
    let current = free_lamports(&a.division.to_account_info())?;
    let prize = current.saturating_sub(a.division.total_principal);

    let shares: &[u64] = if fourth.is_some() { &SP_PODIUM4_BPS } else { &SP_PODIUM3_BPS };
    let mut podium = [0u64; 4];
    for (i, b) in shares.iter().enumerate() {
        podium[i] = bps(prize, *b)?;
    }
    let wc = bps(prize, SP_WORLD_CUP_BPS)?;
    let paid: u64 = podium.iter().sum::<u64>() + wc;
    let treasury = prize.checked_sub(paid).ok_or(VaultError::Overflow)?; // 20% + poeira

    let accounts = ctx.accounts;
    if wc > 0 {
        accounts.division.sub_lamports(wc)?;
        accounts.world_cup.add_lamports(wc)?;
    }
    if treasury > 0 {
        accounts.division.sub_lamports(treasury)?;
        accounts.treasury.add_lamports(treasury)?;
    }
    accounts.world_cup.total_received = accounts.world_cup.total_received.checked_add(wc).ok_or(VaultError::Overflow)?;

    accounts.first.prize = podium[0];
    accounts.second.prize = podium[1];
    accounts.third.prize = podium[2];
    if let Some(mut p4) = fourth {
        p4.prize = podium[3];
        p4.exit(&crate::ID)?;
    }

    let d = &mut accounts.division;
    d.settled = true;
    d.total_yield = prize;
    d.winners = [accounts.first.owner, accounts.second.owner, accounts.third.owner];
    d.prizes = [podium[0], podium[1], podium[2]];

    msg!(
        "settle_sponsored: premio={} 1o={} 2o={} 3o={} 4o={} copa={} plataforma={}",
        prize, podium[0], podium[1], podium[2], podium[3], wc, treasury
    );
    Ok(())
}

// ---------------------------------------------------------------- withdraw

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [DIVISION_SEED, &division.league_id.to_le_bytes()], bump = division.bump)]
    pub division: Account<'info, DivisionVault>,
    #[account(
        mut,
        close = owner,
        has_one = owner @ VaultError::Unauthorized,
        seeds = [PLAYER_SEED, division.key().as_ref(), owner.key().as_ref()],
        bump = player.bump
    )]
    pub player: Account<'info, Player>,
}

pub fn handle_withdraw(ctx: Context<Withdraw>) -> Result<()> {
    let d = &ctx.accounts.division;
    let now = Clock::get()?.unix_timestamp;
    let unlocked = d.settled || now >= d.end_ts.saturating_add(WITHDRAW_GRACE_SECS);
    require!(unlocked, VaultError::PrincipalLocked);

    let principal = ctx.accounts.player.principal;
    // Sem settle (saída de emergência), não há prêmio: só o principal.
    let prize = if d.settled { ctx.accounts.player.prize } else { 0 };
    let amount = principal.checked_add(prize).ok_or(VaultError::Overflow)?;

    ctx.accounts.division.sub_lamports(amount)?;
    ctx.accounts.owner.add_lamports(amount)?;

    let d = &mut ctx.accounts.division;
    d.total_principal = d.total_principal.saturating_sub(principal);
    d.player_count = d.player_count.saturating_sub(1);
    d.withdrawn_count = d.withdrawn_count.saturating_add(1);
    msg!("withdraw: principal={} premio={}", principal, prize);
    Ok(())
}

// ---------------------------------------------------------------- payout

/// A plataforma (ou qualquer pessoa) paga o jogador depois da liquidação: principal + prêmio vão
/// sempre para o `owner` registrado na conta Player, nunca para quem chama. O jogador só recebe.
#[derive(Accounts)]
pub struct Payout<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    #[account(mut, seeds = [DIVISION_SEED, &division.league_id.to_le_bytes()], bump = division.bump)]
    pub division: Account<'info, DivisionVault>,
    /// CHECK: só recebe lamports; tem de ser o dono gravado na conta Player.
    #[account(mut, address = player.owner @ VaultError::Unauthorized)]
    pub owner: UncheckedAccount<'info>,
    #[account(
        mut,
        close = owner,
        seeds = [PLAYER_SEED, division.key().as_ref(), player.owner.as_ref()],
        bump = player.bump
    )]
    pub player: Account<'info, Player>,
}

pub fn handle_payout(ctx: Context<Payout>) -> Result<()> {
    let d = &ctx.accounts.division;
    let now = Clock::get()?.unix_timestamp;
    let unlocked = d.settled || now >= d.end_ts.saturating_add(WITHDRAW_GRACE_SECS);
    require!(unlocked, VaultError::PrincipalLocked);

    let principal = ctx.accounts.player.principal;
    let prize = if d.settled { ctx.accounts.player.prize } else { 0 };
    let amount = principal.checked_add(prize).ok_or(VaultError::Overflow)?;

    ctx.accounts.division.sub_lamports(amount)?;
    ctx.accounts.owner.add_lamports(amount)?;

    let d = &mut ctx.accounts.division;
    d.total_principal = d.total_principal.saturating_sub(principal);
    d.player_count = d.player_count.saturating_sub(1);
    d.withdrawn_count = d.withdrawn_count.saturating_add(1);
    msg!("payout: dono={} principal={} premio={}", ctx.accounts.owner.key(), principal, prize);
    Ok(())
}
