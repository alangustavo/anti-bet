// Financeira simulada (devnet): faz o papel de um protocolo de empréstimo. As ligas emprestam o
// principal dos jogadores à reserva no início da temporada; no fim, a reserva devolve o principal
// + juros de 7% a.a. pelo prazo de 2/12 avos do ano. Os juros saem do capital próprio da reserva
// (abastecido por qualquer transferência de SOL para o endereço dela); o principal emprestado
// fica reservado e nunca pode ser usado para pagar juros de outra liga.
use anchor_lang::prelude::*;

use crate::{constants::*, error::VaultError, state::*};

/// Lamports livres da reserva: saldo - aluguel - principal de todos os empréstimos em aberto.
fn reserve_free(reserve: &Account<LendingReserve>) -> Result<u64> {
    let info = reserve.to_account_info();
    let rent = Rent::get()?.minimum_balance(info.data_len());
    Ok(info.lamports().saturating_sub(rent).saturating_sub(reserve.total_lent))
}

// ---------------------------------------------------------------- init_reserve

#[derive(Accounts)]
pub struct InitReserve<'info> {
    #[account(mut, address = config.authority @ VaultError::Unauthorized)]
    pub authority: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = authority, space = 8 + LendingReserve::INIT_SPACE, seeds = [RESERVE_SEED], bump)]
    pub reserve: Account<'info, LendingReserve>,
    pub system_program: Program<'info, System>,
}

pub fn handle_init_reserve(ctx: Context<InitReserve>, apy_bps: u16, term_months: u8) -> Result<()> {
    require!(apy_bps > 0 && apy_bps <= 5_000, VaultError::InvalidParam);
    require!(term_months >= 1 && term_months <= 12, VaultError::InvalidParam);
    let r = &mut ctx.accounts.reserve;
    r.apy_bps = apy_bps;
    r.term_months = term_months;
    r.bump = ctx.bumps.reserve;
    Ok(())
}

// ---------------------------------------------------------------- lend

#[derive(Accounts)]
pub struct Lend<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        mut,
        has_one = authority @ VaultError::Unauthorized,
        seeds = [DIVISION_SEED, &division.league_id.to_le_bytes()],
        bump = division.bump
    )]
    pub division: Account<'info, DivisionVault>,
    #[account(mut, seeds = [RESERVE_SEED], bump = reserve.bump)]
    pub reserve: Account<'info, LendingReserve>,
    #[account(init, payer = authority, space = 8 + Loan::INIT_SPACE, seeds = [LOAN_SEED, division.key().as_ref()], bump)]
    pub loan: Account<'info, Loan>,
    pub system_program: Program<'info, System>,
}

/// A liga empresta todo o principal depositado à financeira (uma vez por liga).
pub fn handle_lend(ctx: Context<Lend>) -> Result<()> {
    let d = &ctx.accounts.division;
    require!(!d.settled, VaultError::AlreadySettled);
    let principal = d.total_principal;
    require!(principal > 0, VaultError::InvalidParam);
    let r = &ctx.accounts.reserve;
    let interest = ((principal as u128) * (r.apy_bps as u128) * (r.term_months as u128) / (BPS as u128 * 12)) as u64;

    ctx.accounts.division.sub_lamports(principal)?;
    ctx.accounts.reserve.add_lamports(principal)?;

    let r = &mut ctx.accounts.reserve;
    r.total_lent = r.total_lent.checked_add(principal).ok_or(VaultError::Overflow)?;
    r.loans = r.loans.saturating_add(1);

    let loan = &mut ctx.accounts.loan;
    loan.division = ctx.accounts.division.key();
    loan.principal = principal;
    loan.interest = interest;
    loan.repaid = false;
    loan.bump = ctx.bumps.loan;
    msg!("lend: principal={} juros_previstos={}", principal, interest);
    Ok(())
}

// ---------------------------------------------------------------- repay

#[derive(Accounts)]
pub struct Repay<'info> {
    pub caller: Signer<'info>,
    #[account(mut, seeds = [DIVISION_SEED, &division.league_id.to_le_bytes()], bump = division.bump)]
    pub division: Account<'info, DivisionVault>,
    #[account(mut, seeds = [RESERVE_SEED], bump = reserve.bump)]
    pub reserve: Account<'info, LendingReserve>,
    #[account(mut, seeds = [LOAN_SEED, division.key().as_ref()], bump = loan.bump, has_one = division @ VaultError::InvalidParam)]
    pub loan: Account<'info, Loan>,
}

/// A financeira devolve principal + juros ao cofre da liga. A authority da liga pode chamar a
/// qualquer momento; depois do fim da liga, qualquer pessoa pode (o principal nunca fica preso).
/// Se a reserva não tiver capital para todos os juros, paga o que tiver; o principal é sempre pago.
pub fn handle_repay(ctx: Context<Repay>) -> Result<()> {
    let d = &ctx.accounts.division;
    let loan = &ctx.accounts.loan;
    require!(!loan.repaid, VaultError::AlreadySettled);
    let now = Clock::get()?.unix_timestamp;
    require!(ctx.accounts.caller.key() == d.authority || now >= d.end_ts, VaultError::Unauthorized);

    let principal = loan.principal;
    let interest = loan.interest.min(reserve_free(&ctx.accounts.reserve)?);
    let amount = principal.checked_add(interest).ok_or(VaultError::Overflow)?;

    ctx.accounts.reserve.sub_lamports(amount)?;
    ctx.accounts.division.add_lamports(amount)?;

    let r = &mut ctx.accounts.reserve;
    r.total_lent = r.total_lent.saturating_sub(principal);
    r.total_interest_paid = r.total_interest_paid.checked_add(interest).ok_or(VaultError::Overflow)?;

    let d = &mut ctx.accounts.division;
    d.yield_accrued = d.yield_accrued.checked_add(interest).ok_or(VaultError::Overflow)?;

    let loan = &mut ctx.accounts.loan;
    loan.interest = interest;
    loan.repaid = true;
    msg!("repay: principal={} juros={}", principal, interest);
    Ok(())
}
