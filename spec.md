# ESPECIFICAÇÃO COMPLETA DE PRODUTO E ENGENHARIA: ZERO-LOSS LONG-TAIL FANTASY LEAGUE (SOLANA SEEKER)

## 1. VISÃO GERAL E CONTEXTO DO HACKATHON

Construa um aplicativo mobile-first para o hackathon **Long Tail (CoinGecko API x Superteam on Solana)**, focado nas tracks **Seeker Mobile Apps** e **Consumer Apps**.

- **Proposta de Valor ("Anti-Bet"):** Substituir o vício destrutivo em apostas esportivas e cassinos online por um **jogo competitivo de futebol fantasy (estilo Cartola FC + Football Manager) 100% Zero-Loss**, onde o usuário nunca perde seu capital principal e aprende a analisar criptoativos, ações tokenizadas e tokens da cauda longa na prática.
- **Tese Central:** Quanto mais dinheiro o usuário trava no cofre Solana, mais rendimento (yield) ele gera para pagar a inscrição de ligas maiores. Quem perde a disputa perde apenas o rendimento gerado no período e saca 100% do principal intacto.

---

## 2. STACK TECNOLÓGICA OBRIGATÓRIA

- **Blockchain / Smart Contracts:** Solana (Rust + Anchor Framework). Integração com ativo gerador de rendimento (ex.: JitoSOL ou vault USDC na Devnet/Mainnet) e suporte a **Solana Mobile Wallet Adapter (MWA)** + assinatura biométrica via **Seed Vault** no Solana Seeker.
- **Dados de Mercado:** **CoinGecko Analyst API** (endpoints `/coins/markets`, `/simple/price`, `/coins/{id}/ohlc`, `/onchain/networks/solana/trending_pools`, `/onchain/networks/solana/new_pools`, `/onchain/simple/networks/solana/token_price/{addresses}`).
- **Backend & Real-Time:** Node.js + TypeScript + Fastify/Express + WebSockets (para placares ao vivo de amistosos de 15 min e atualizações diárias) + PostgreSQL/SQLite (ou Prisma) para histórico de rodadas, clubes e transferências.
- **Frontend Mobile:** React Native (Expo) otimizado para **Solana Seeker** (Android), com feedback tátil (`expo-haptics`) em gols, lances e confirmações onchain, além de suporte a **Solana Blinks** para convidar amigos para amistosos.

---

## 3. ECONOMIA ZERO-LOSS E SMART CONTRACT SOLANA (ANCHOR)

Implemente dois cofres principais onchain:

1. **`DivisionVault` (Cofre da Liga de 38 Dias):**
   - Recebe o depósito de entrada do jogador (`principal_amount` em SOL ou USDC) e estaciona em fonte de rendimento (ex.: JitoSOL ou vault simulado/real de APY na Devnet).
   - **Garantia Matemática:** O contrato bloqueia qualquer saque do principal pelo protocolo. Ao fim das 38 rodadas, todo jogador chama `withdraw_principal()` e recebe exatamente `100%` do `principal_amount`.
   - **Cálculo e Divisão do Rendimento:** No encerramento da 38ª rodada, o contrato calcula `total_yield = current_vault_value - total_principal_deposited` e distribui automaticamente:
     - **40%** -> Campeão da Divisão (1º lugar)
     - **22%** -> Vice-Campeão (2º lugar)
     - **13%** -> Terceiro Colocado (3º lugar)
     - **20%** -> Transferido automaticamente via CPI/transfer para o **`WorldCupVault`**
     - **5%** -> Tesouro do Protocolo
2. **`WorldCupVault` (Cofre do Campeonato Mundial):**
   - Conta PDA pública e auditável que acumula os `20%` de yield de todas as divisões (Séries D, C, B e A) ao longo do mês/temporada.
   - Exibe seu saldo crescendo em tempo real no topo da Home do app.
   - Distribui o superpote acumulado aos finalistas do Campeonato Mundial (50% Campeão, 30% Vice, 20% 3º lugar) + emite um NFT Soulbound de troféu.

---

## 4. ESTRUTURA DO CAMPEONATO E PIRÂMIDE DE DIVISÕES

- **Formato da Liga:** Grupos fechados de **20 clubes**, disputando **38 rodadas diárias** em pontos corridos (**19 jogos de Ida + 19 jogos de Volta**).
- **Pontuação:** Vitória = `3 pontos` | Empate = `1 ponto` | Derrota = `0 pontos`.
- **Critérios de Desempate:** 1º Vitórias -> 2º Saldo de Retorno (`%` acumulado nas 38 rodadas) -> 3º Confronto Direto.
- **Acesso e Rebaixamento:**
  - **G-3 (1º ao 3º):** Dividem 75% do yield da sala (40%/22%/13%) e sobem para a divisão superior.
  - **Z-4 (17º ao 20º):** Rebaixados para a divisão inferior.
  - **Regra Meritocrática:** Nenhum jogador pode comprar vaga direta na Série A; todos começam na Série D e sobem por mérito.
- **Tabela de Divisões, Orçamento (`C$`) e Ativos Liberados:**
  - **Série D (Base):** Entrada yield equivalente a `$0,10` | Orçamento: `C$ 100` | Teto por ativo: `C$ 12` | Elenco liberado: Top 100 CoinGecko ("barganhas" em baixa ou fora do hype).
  - **Série C (Regional):** Entrada `$0,50` | Orçamento: `C$ 160` | Teto por ativo: `C$ 22` | Libera **Ações Tokenizadas** (ex.: NVDAx, TSLAx, AAPLx).
  - **Série B (Nacional):** Entrada `$2,00` | Orçamento: `C$ 240` | Teto por ativo: `C$ 35` | Libera Mid-caps e setores temáticos (AI, DePIN, RWA).
  - **Série A (Elite):** Entrada `$5,00` | Orçamento: `C$ 350+` | **Sem teto** | Libera **Cauda Longa completa da Solana** (`/trending_pools` e `/new_pools` com filtro anti-fraude de liquidez mínima > `$100.000`).
- **Campeonato Mundial (Mata-Mata Ida e Volta):**
  - Disputado ao fim da temporada entre os melhores da Série A + vagas de repescagem das Séries B e C.
  - Confrontos de **Ida (24h) e Volta (24h)** com placar agregado. Empate no agregado vai para **Pênaltis Onchain**: (1) maior retorno do Capitão no jogo de volta; (2) maior valorização do ativo de menor passe `C$` do time; (3) menor drawdown intradiário via OHLCV horário.

---

## 5. MERCADO DA BOLA (`C$`), PRECIFICAÇÃO DINÂMICA E SCOUT EDUCATIVO

- **Moeda Esportiva (`C$`):** Não pode ser comprada com dinheiro real. O patrimônio do clube cresce conforme os ativos contratados valorizam nas rodadas e com bônus de acesso.
- **Motor de Precificação (`pricingEngine.ts`):** Calcula o passe de cada ativo entre `C$ 5` e `C$ 50` antes de cada rodada usando dados da CoinGecko API (nunca usar preço unitário da moeda para evitar _unit bias_):
  - `Passe (C$) = Base de Mercado (Market Cap / Liquidez) + Fase Atual (Momentum 24h + Volume/Liquidez) + Volatilidade Histórica`.
- **Janela de Transferências:** O elenco permanece salvo no clube; entre uma rodada e outra, o técnico pode fazer até **3 trocas** no Mercado da Bola.
- **Bônus "Olheiro da Cauda Longa":** Ativos baratos (`<= C$ 10`) escalados por menos de `5%` da sala que terminarem no Top 3 de retorno do dia geram `+25%` de bônus de pontuação e valorização em dobro do passe `C$`.
- **Ficha de Scout Educativa:** Ao tocar em qualquer ativo antes de contratar, exibir: (1) Mini-gráfico sparkline OHLCV; (2) Índice Volume/Liquidez explicado em linguagem simples; (3) Perfil de risco ("Defensivo", "Equilibrado", "Artilheiro Explosivo"); (4) Dica educativa de 1 linha sobre comportamento de mercado.

---

## 6. ESCALAÇÃO TÁTICA, MANDO DE CAMPO E EMPATE ESPELHO

- **Formação de 11 Ativos (orçamento de `100%` de pesos distribuídos pelo usuário + 1 `Capitão`):**
  - `1 Goleiro` (Escudo: Ouro/PAXG ou BTC)
  - `3 Defensores` (Top 100 alta liquidez)
  - `3 Meio-Campistas` (Ações Tokenizadas / Mid-caps)
  - `4 Atacantes` (Cauda Longa Solana / Alta volatilidade)
- **Escalação Cega (_Blind Lock_):** O servidor/contrato salva o hash das escalações e mantém o time do adversário oculto até o início oficial da rodada (`00:00 UTC`).
- **Regra do Empate Espelho:** Se dois adversários escalarem exatamente o mesmo time (mesmos 11 ativos, mesmos pesos e mesmo Capitão), o jogo termina automaticamente em **empate (`1 ponto` para cada)**, punindo quem copia escalações óbvias e incentivando o garimpo na cauda longa.
- **Regras Táticas de Ida e Volta (Casa vs. Fora):**
  - **Em Casa (Mandante - Postura Ofensiva):** Capitão ganha multiplicador **`2,5x`** (em vez de `2,0x`) + **`+1 Gol de Pressão`** caso os 4 atacantes da cauda longa fechem o dia no verde.
  - **Fora de Casa (Visitante - Escudo Defensivo):** Goleiro e Defensores **reduzem pela metade (`50%`)** qualquer variação negativa que tiverem no dia.

---

## 7. MOTOR DE PARTIDAS: LIGA OFICIAL (24H) VS. AMISTOSO AO VIVO (15 MIN)

### A. Jogo Oficial da Liga (Janela de 24h)

- **Conversão em Gols:** Cada **`+1,0%` de retorno ponderado** do elenco no dia = **`1 Gol`** (ex.: `+3,4%` vs. `+1,1%` = Placar `3 x 1`).
- **Margem de Empate:** Diferença de retorno menor ou igual a `0,15%` entre os dois times resulta em empate.

### B. Amistoso Ao Vivo (15 Minutos — Gratuito, Sem Gastar Yield)

Permite testar escalações contra amigos (via link/Solana Blink) ou times da liga em tempo real (`00'` a `15'`), consultando preços da CoinGecko a cada 15 segundos:

- **Regra de Gol (Alta Frequência):** Cada **`+0,15%` de retorno ponderado** acumulado nos 15 min = **`1 Gol`**.
- **Regra de Contra-Ataque (Mercado em Queda):** Se ambos os times ficarem negativos no período, cada **`0,20%` de queda evitada** em relação ao rival = **`1 Gol`**.
- **Eventos Narrados em Tempo Real (com Haptics no Seeker):**
  - `⚽ Gol`: Retorno ponderado cruza múltiplos de `+0,15%`.
  - `⚡ Golaço de Arrancada`: Atacante ou Capitão sobe `+0,60%` dentro de 3 minutos -> bônus de `+0,05%` no retorno do time.
  - `🧤 Defesa Milagrosa`: Mercado cai, mas Goleiro/Defesa sustentam a média acima da linha de gol.
  - `🤦 Gol Contra`: Ativo da cauda longa cai `-1,20%` dentro dos 15 min -> anula `1 Gol` do próprio time.
- **Prancheta do Técnico (Pós-Amistoso):** Mostra o MVP do time, a "âncora" (pior ativo) e simula quanto aquele elenco faria jogando em **Casa** vs. **Fora**.

---

## 8. REQUISITOS CRÍTICOS PARA A DEMO DO HACKATHON (ENTREGA ATÉ 15/DEZ)

Como os juízes avaliam o produto em ~2 minutos, inclua obrigatoriamente na interface principal um painel **"Modo Demo / Juízes"** com:

1. **Simulador Histórico de Temporada (38 Dias em 15 Segundos):** Puxa **38 velas diárias históricas reais** da CoinGecko Analyst API, avança as 38 rodadas (Ida e Volta) em alta velocidade mostrando os placares (`2 x 1`, `3 x 0`), a subida do clube até o **G-3** da Série D e dispara no final a **transação real na Solana** executando o split `40/22/13/20/5`, alimentando o `WorldCupVault` e liberando o saque de `100%` do principal.
2. **Amistoso Ao Vivo de 15 Minutos (ou Turbo 2 Minutos):** Usa preços reais ao vivo da CoinGecko API para gerar gols e vibrações no celular durante a apresentação.

---

## 9. INSTRUÇÕES DE EXECUÇÃO PARA VOCÊ (AGENTE DE CÓDIGO)

Organize o monorepo em `/contracts` (Anchor), `/backend` (TypeScript + CoinGecko + WebSocket) e `/mobile` (Expo React Native + MWA). Comece confirmando a estrutura de pastas e implemente passo a passo, priorizando código funcional, tipado, sem mocks estáticos onde a CoinGecko API deve ser consultada, e com tratamento de rate-limit/cache.
