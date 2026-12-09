use anchor_lang::prelude::*;

use crate::{constants::*, error::VaultError, state::*};

#[derive(Accounts)]
pub struct DistributeWorldCup<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = authority @ VaultError::Unauthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [WORLD_CUP_SEED], bump = world_cup.bump)]
    pub world_cup: Account<'info, WorldCupVault>,
    /// CHECK: só recebe lamports.
    #[account(mut)]
    pub first: UncheckedAccount<'info>,
    /// CHECK: só recebe lamports.
    #[account(mut)]
    pub second: UncheckedAccount<'info>,
    /// CHECK: só recebe lamports.
    #[account(mut)]
    pub third: UncheckedAccount<'info>,
}

pub fn handle_distribute_world_cup(ctx: Context<DistributeWorldCup>) -> Result<()> {
    let a = &ctx.accounts;
    let (k1, k2, k3) = (a.first.key(), a.second.key(), a.third.key());
    require!(k1 != k2 && k1 != k3 && k2 != k3, VaultError::InvalidWinners);

    let info = a.world_cup.to_account_info();
    let rent = Rent::get()?.minimum_balance(info.data_len());
    let pot = info.lamports().saturating_sub(rent);
    require!(pot > 0, VaultError::NothingToDistribute);

    let p1 = ((pot as u128) * WC_FIRST_BPS as u128 / BPS as u128) as u64;
    let p2 = ((pot as u128) * WC_SECOND_BPS as u128 / BPS as u128) as u64;
    let p3 = pot - p1 - p2;

    let accounts = ctx.accounts;
    accounts.world_cup.sub_lamports(pot)?;
    accounts.first.add_lamports(p1)?;
    accounts.second.add_lamports(p2)?;
    accounts.third.add_lamports(p3)?;

    let wc = &mut accounts.world_cup;
    wc.total_paid = wc.total_paid.checked_add(pot).ok_or(VaultError::Overflow)?;
    wc.season += 1;
    msg!("copa: pote={} 1o={} 2o={} 3o={}", pot, p1, p2, p3);
    Ok(())
}
