use anchor_lang::prelude::*;

use crate::{constants::*, state::*};

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = authority, space = 8 + WorldCupVault::INIT_SPACE, seeds = [WORLD_CUP_SEED], bump)]
    pub world_cup: Account<'info, WorldCupVault>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(ctx: Context<Initialize>, treasury: Pubkey) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.authority = ctx.accounts.authority.key();
    config.treasury = treasury;
    config.bump = ctx.bumps.config;

    let wc = &mut ctx.accounts.world_cup;
    wc.season = 1;
    wc.bump = ctx.bumps.world_cup;
    Ok(())
}
