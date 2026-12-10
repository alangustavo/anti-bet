use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    /// Signer do backend que cria as ligas oficiais e distribui a Copa do Mundo.
    pub authority: Pubkey,
    pub treasury: Pubkey,
    pub bump: u8,
}

/// Cofre público da Copa do Mundo: recebe 20% do yield de todas as divisões.
#[account]
#[derive(InitSpace)]
pub struct WorldCupVault {
    pub season: u32,
    pub total_received: u64,
    pub total_paid: u64,
    pub bump: u8,
}

/// Cofre de uma liga (38 rodadas). Guarda o principal de todos e o yield gerado.
#[account]
#[derive(InitSpace)]
pub struct DivisionVault {
    pub league_id: u64,
    /// Quem encerra a liga e informa o top 3 (signer do backend nas ligas oficiais).
    pub authority: Pubkey,
    /// 0 = D, 1 = C, 2 = B, 3 = A; 4 = liga patrocinada (prêmio 70/20/10).
    pub division: u8,
    pub principal_per_player: u64,
    pub max_players: u8,
    pub player_count: u8,
    pub total_principal: u64,
    pub yield_accrued: u64,
    pub end_ts: i64,
    pub settled: bool,
    pub total_yield: u64,
    pub winners: [Pubkey; 3],
    pub prizes: [u64; 3],
    pub withdrawn_count: u8,
    pub bump: u8,
}

/// Participação de um clube numa liga. O principal só pode voltar para `owner`.
#[account]
#[derive(InitSpace)]
pub struct Player {
    pub league: Pubkey,
    pub owner: Pubkey,
    pub principal: u64,
    pub prize: u64,
    pub bump: u8,
}
