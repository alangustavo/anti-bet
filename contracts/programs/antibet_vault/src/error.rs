use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {
    #[msg("Apenas a authority pode executar esta instrução")]
    Unauthorized,
    #[msg("A liga já foi encerrada")]
    AlreadySettled,
    #[msg("A liga ainda não terminou")]
    NotEnded,
    #[msg("A liga está cheia")]
    LeagueFull,
    #[msg("O principal ainda está travado: a liga não foi encerrada e o prazo de carência não acabou")]
    PrincipalLocked,
    #[msg("Os três primeiros precisam ser jogadores distintos desta liga")]
    InvalidWinners,
    #[msg("Parâmetro inválido")]
    InvalidParam,
    #[msg("Overflow aritmético")]
    Overflow,
    #[msg("Sem saldo para distribuir")]
    NothingToDistribute,
}
