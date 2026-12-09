# Ideias e decisões pendentes

Backlog de produto do Anti-Bet. O que está aqui **não** está implementado, a menos que diga o contrário.
Prazo do MVP: 15/12/2026.

## Decisões tomadas (09/12)

### Sem preço (C$) nos jogadores — implementado
- Sem orçamento nem teto por ativo. A restrição é a formação por volatilidade (GK/DEF/MID/FWD) e os pesos
  de 3% a 20%. O placar é em retorno percentual, então o preço não mudava o jogo.
- O scout mantém market cap, liquidez e Volume/Liquidez (parte educativa).

### Divisões = alocação de recursos (poupança)
- A divisão representa quanto o usuário trava no cofre. Subir de divisão é poupar mais; o principal volta
  sempre inteiro e o rendimento cresce com ele.
- Cada divisão também tem seu universo de ativos (Top 100, ações tokenizadas, mid-caps, cauda longa).
- **Pendente:** os valores. Hoje são $0,10 / $0,50 / $2 / $5 (herdados da spec como "entrada"), pequenos
  demais para a ideia de poupança. Definir o principal travado de cada divisão e se o acesso exige também
  mérito (G-3) ou só o depósito.

### Divisão do patrocínio: 30/40/10/20 — regra no motor (`sponsorship.ts`)
- 30% técnico patrocinado, pago 1/38 por rodada em que ele entrega a escalação até 00:00 UTC.
- 40% prêmio da liga do técnico, direto ao top 3 na proporção 40:22:13 (não passa de novo pelo split do yield).
- 10% WorldCupVault.
- 20% plataforma, que coleta, organiza e entrega os dados.
- Ainda não há dinheiro circulando: falta a instrução on-chain de patrocínio.
- Contrato da liga (20 configurações): divisão a definir.

## Ideias para depois do MVP

### Moeda da liga
- Ideia: cada liga teria uma moeda com valor interno, lastreada no rendimento do investimento travado.
- Cuidados:
  - um token negociável vira objeto de especulação, o que contradiz a proposta "Anti-Bet";
  - token com expectativa de rendimento pode ser tratado como valor mobiliário;
  - precisa de liquidez para ter preço.
- Variante mais segura: **créditos da liga não transferíveis** (soulbound), emitidos conforme o yield acumulado.
  Serviriam para pagar a inscrição de ligas maiores, a Copa do Dia ou patrocínios dentro do app. Mantêm o
  valor interno sem mercado secundário.

### Patrocínio on-chain
- Instrução de patrocínio que recebe o pagamento, credita o prêmio no cofre da liga e paga o técnico rodada a rodada.
- Revelação às 00:00 UTC vinda do backend: antes disso, só o hash da escalação (`commitLineup`) fica registrado.
- Copa do Dia real: janelas 00–08h, 08–16h e 16–24h UTC do dia corrente (hoje é replay das últimas 24h), convites
  aceitos pelo técnico e prêmio em cofre próprio.
- Contratos de patrocínio visíveis on-chain (quem patrocina quem, por quanto tempo).

### Liga ao vivo
- Motor rodando no Mac/OrangePi: rodada diária real, escalações cegas com commit/reveal, histórico em SQLite.
- Escalações que mudam por rodada (até 3 transferências), em vez de fixas na temporada.
- Outras divisões: C (ações tokenizadas), B (mid-caps/AI/DePIN/RWA), A (cauda longa Solana via onchain/pools).

### Outros
- Solana Blinks para convidar amigos para amistosos.
- NFT soulbound de troféu do Campeonato Mundial.
- Tirar EURC/USDY (quase estáveis) do universo, como foi feito com a USYC.
