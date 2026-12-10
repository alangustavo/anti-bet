pub const CONFIG_SEED: &[u8] = b"config";
pub const WORLD_CUP_SEED: &[u8] = b"world_cup";
pub const DIVISION_SEED: &[u8] = b"division";
pub const PLAYER_SEED: &[u8] = b"player";
pub const RESERVE_SEED: &[u8] = b"lending_reserve";
pub const LOAN_SEED: &[u8] = b"loan";

pub const BPS: u64 = 10_000;
/// Split do yield da divisão: campeão, vice, terceiro, Copa do Mundo. O tesouro fica com o
/// restante (5% + poeira do arredondamento).
pub const SPLIT_FIRST_BPS: u64 = 4_000;
pub const SPLIT_SECOND_BPS: u64 = 2_200;
pub const SPLIT_THIRD_BPS: u64 = 1_300;
pub const SPLIT_WORLD_CUP_BPS: u64 = 2_000;

/// Split da Copa do Mundo: o terceiro leva o restante (20% + poeira).
pub const WC_FIRST_BPS: u64 = 5_000;
pub const WC_SECOND_BPS: u64 = 3_000;

/// Se a liga não for encerrada até `end_ts + GRACE`, qualquer jogador saca o principal sozinho.
pub const WITHDRAW_GRACE_SECS: i64 = 7 * 24 * 60 * 60;
/// Temporada oficial: 28 clubes (turno e returno = 54 rodadas).
pub const MAX_PLAYERS: u8 = 28;

/// Liga patrocinada: `division = 4`. O prêmio do patrocinador entra pelo `accrue_yield` e é
/// dividido 70% pódio / 10% Copa do Mundo / 20% plataforma (tesouro, com a poeira).
pub const SPONSORED_DIVISION: u8 = 4;
pub const SP_PODIUM3_BPS: [u64; 3] = [3_500, 2_100, 1_400];
pub const SP_PODIUM4_BPS: [u64; 4] = [2_800, 2_100, 1_400, 700];
pub const SP_WORLD_CUP_BPS: u64 = 1_000;
