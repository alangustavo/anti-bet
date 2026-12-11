pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("GqVTMD9xzsPGZvbaNckexdjq2XLgp1Xz5YxZ2xoWxQpH");

#[program]
pub mod antibet_vault {
    use super::*;

    /// Cria a Config e o WorldCupVault (uma vez).
    pub fn initialize(ctx: Context<Initialize>, treasury: Pubkey) -> Result<()> {
        instructions::admin::handle_initialize(ctx, treasury)
    }

    /// Cria o cofre de uma liga. Quem cria vira a authority dela.
    pub fn create_league(
        ctx: Context<CreateLeague>,
        league_id: u64,
        division: u8,
        principal_per_player: u64,
        max_players: u8,
        end_ts: i64,
    ) -> Result<()> {
        instructions::league::handle_create_league(ctx, league_id, division, principal_per_player, max_players, end_ts)
    }

    /// Deposita o principal fixo da liga em nome de `owner` (o pagador pode ser outra carteira).
    pub fn deposit(ctx: Context<Deposit>, owner: Pubkey) -> Result<()> {
        instructions::league::handle_deposit(ctx, owner)
    }

    /// Fonte de rendimento: na devnet simula o yield do JitoSOL entrando no cofre.
    pub fn accrue_yield(ctx: Context<AccrueYield>, amount: u64) -> Result<()> {
        instructions::league::handle_accrue_yield(ctx, amount)
    }

    /// Encerra a liga e executa o split 40/22/13/20/5 do yield.
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        instructions::league::handle_settle(ctx)
    }

    /// Encerra uma liga patrocinada (division = 4): 70% pódio (3 ou 4), 10% Copa, 20% plataforma.
    /// O 4º colocado, se houver, vai em remaining_accounts[0].
    pub fn settle_sponsored<'info>(ctx: Context<'info, Settle<'info>>) -> Result<()> {
        instructions::league::handle_settle_sponsored(ctx)
    }

    /// Devolve 100% do principal (+ prêmio, se houver) ao dono e fecha a conta do jogador.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        instructions::league::handle_withdraw(ctx)
    }

    /// Cria a financeira simulada (uma vez): juros de `apy_bps` ao ano por `term_months` meses.
    pub fn init_reserve(ctx: Context<InitReserve>, apy_bps: u16, term_months: u8) -> Result<()> {
        instructions::lending::handle_init_reserve(ctx, apy_bps, term_months)
    }

    /// A liga empresta o principal depositado à financeira.
    pub fn lend(ctx: Context<Lend>) -> Result<()> {
        instructions::lending::handle_lend(ctx)
    }

    /// A financeira devolve principal + juros ao cofre da liga.
    pub fn repay(ctx: Context<Repay>) -> Result<()> {
        instructions::lending::handle_repay(ctx)
    }

    /// A plataforma paga o jogador (principal + prêmio vão sempre ao dono registrado), sem a
    /// assinatura dele. Liberado depois do settle (ou da carência).
    pub fn payout(ctx: Context<Payout>) -> Result<()> {
        instructions::league::handle_payout(ctx)
    }

    /// Distribui o superpote da Copa do Mundo: 50/30/20.
    pub fn distribute_world_cup(ctx: Context<DistributeWorldCup>) -> Result<()> {
        instructions::world_cup::handle_distribute_world_cup(ctx)
    }
}
