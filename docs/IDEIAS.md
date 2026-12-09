# Ideias e decisões pendentes

Backlog de produto do Anti-Bet. O que está aqui **não** está implementado, a menos que diga o contrário.
Prazo do MVP: 15/12/2026.

## Decisões pendentes

### Tirar o preço (C$) dos jogadores
- Proposta: remover orçamento, teto por ativo e a barra de C$ do Elenco. A formação por volatilidade
  (GK/DEF/MID/FWD) já força a diversificação de risco; o placar é em retorno percentual, então o preço
  não muda o jogo. O preço causou o bug do orçamento estourado (09/12).
- Manter no scout: market cap, liquidez e Volume/Liquidez (parte educativa).
- Divisões passam a se diferenciar só pelo universo de ativos (Top 100, ações tokenizadas, mid-caps, cauda longa).
- O contrato on-chain não usa preço.

### Divisão do dinheiro do patrocínio
- Hoje: nenhum dinheiro circula; a tela diz "80% vira prêmio" (`SPONSORSHIP.toPrizesBps`) e os 20% não estão
  definidos. O técnico patrocinado não recebe nada.
- Proposta para o contrato de um técnico (temporada):
  - 50% renda do técnico, paga 1/38 por rodada, só nos dias em que ele entrega a escalação até 00:00 UTC;
  - 40% prêmio da liga dele, via `accrue_yield` (segue o split 40/22/13/20/5);
  - 10% protocolo.
- Contrato da liga: 90% prêmio da liga + 10% protocolo, ou a renda dividida entre os técnicos humanos (bots não recebem).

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
