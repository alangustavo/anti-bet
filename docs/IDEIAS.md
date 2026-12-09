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
- Acesso é misto (decidido): para subir, terminar no G-3 **e** ter travado o mínimo da divisão de cima.
  Quem é G-3 sem a poupança fica onde está; quem saca abaixo do mínimo da própria divisão desce.
  Implementado em `engine/src/divisions.ts` (`nextDivision`).
- **Pendente:** os valores. No código estão provisórios: D $10, C $50, B $200, A $1.000 travados.

### Calendário de campeonatos (decidido) — datas no motor (`engine/src/calendar.ts`)
- 6 temporadas por ano, bimestrais: no dia 1º de jan/mar/mai/jul/set/nov os jogadores travam a poupança e
  são classificados para os campeonatos conforme o ranking geral e o valor travado.
- 38 rodadas diárias (ex.: 1/jan a 7/fev). No dia seguinte, apuração dos prêmios de cada liga.
- Até o próximo dia 1º: período de formação das ligas. Os melhores são convidados para o campeonato maior,
  que exige mais poupança.
- Dezembro: a última temporada termina em 8/dez e a apuração é em 9/dez. A Copa do Mundo vai de 10 a 31/dez com
  os **32 melhores do ranking do ano** (que tenham a poupança mínima travada):
  - fase de grupos: 8 grupos de 4, todos contra todos (3 rodadas);
  - os 2 primeiros de cada grupo vão ao mata-mata de 16: oitavas, quartas, semis e final;
  - prêmio do WorldCupVault: 50/30/20 (campeão, vice, 3º). Falta definir se há disputa de 3º lugar.
- Falta implementar: fase de grupos e mata-mata da Copa (dá para reaproveitar o motor da Copa do Dia),
  e a tela de calendário.

### Ranking geral (proposta em discussão)
- Ideia: um ranking geral de todos os técnicos classifica cada um para a liga que vai jogar; o dinheiro
  travado continua obrigatório para entrar.
- Proposta de desenho:
  - pontos de ranking por temporada, conforme a colocação e o peso da divisão (vencer a A vale mais que
    vencer a D), mais bônus da Copa do Dia; temporadas antigas pesam menos (decaimento);
  - no início da temporada, as vagas são preenchidas na ordem do ranking entre quem tem a poupança:
    os 20 melhores com o mínimo da A jogam a A, os seguintes com o mínimo da B jogam a B, e assim por diante;
  - quem tem ranking alto e pouca poupança joga a divisão mais alta que o saldo cobre;
  - o G-3/Z-4 deixa de mover o jogador diretamente e passa a gerar pontos de ranking.
- Vantagens: compara técnicos de ligas diferentes (Liga 1, Liga 2...), alimenta a vitrine do patrocínio e os
  convites da Copa do Dia.
- Perguntas abertas: o que gera pontos (só colocação, ou também retorno/drawdown); quantas temporadas
  contam; quantas vagas por divisão; o que acontece com quem entra pela primeira vez (começa na D).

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
