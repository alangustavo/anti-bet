// Como funciona + FAQ: calendário de 2027 marcado, regras da rodada, temporada, Mundial,
// ligas patrocinadas, de onde vem o rendimento e o que é real ou simulado hoje.
import { motion } from 'motion/react';
import { DIVISIONS, SEASON, seasonCalendar, SPONSORED, WORLD_CUP_RULES } from '@engine';
import { useI18n, type Lang } from '../lib/i18n';
import { useGame } from '../lib/store';
import { CgCredit, rise, stagger } from '../components/ui';

const YEAR = 2027;
const cal = seasonCalendar(YEAR);
const fmt = (d: Date, lang: Lang) => d.toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });

// Exemplo de rendimento para o FAQ (taxa ilustrativa de um empréstimo de USDC).
const APY = 0.05;
const DEPOSIT = 50;
const WINDOW_DAYS = SEASON.rounds + SEASON.playoffDays + 1;
const perPlayer = DEPOSIT * APY * (WINDOW_DAYS / 365);
const pool = perPlayer * SEASON.clubs;
const money = (v: number, sep: string) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', sep));
const usd = (v: number) => `US$ ${money(v, ',')}`;
const usdEn = (v: number) => `US$${money(v, '.')}`;

interface QA {
  q: string;
  a: string[];
}

const TEXT: Record<Lang, { eyebrow: string; title: string; lead: string; calTitle: string; calNote: string; now: string; season: (n: number) => string; lock: string; last: string; playoff: string; settle: string; wc: string; wcStages: Record<string, string>; wcPrizes: string; entryOpen: string; faqTitle: string; faq: QA[]; back: string }> = {
  pt: {
    eyebrow: 'Como funciona',
    title: 'O modelo do Anti-Bet',
    lead: 'Você trava uma poupança, escala um time de criptos e disputa só o rendimento. O principal volta inteiro no fim.',
    calTitle: `Calendário ${YEAR}`,
    calNote: `5 temporadas de ${SEASON.clubs} times e ${SEASON.rounds} rodadas diárias + mata-mata final do G-4, travando no dia ${SEASON.lockDay}. No lugar da 6ª temporada, o Mundial.`,
    now: 'Hoje: pré-temporada (hackathon, Solana devnet)',
    season: (n) => `Temporada ${n}`,
    lock: 'Trava e 1ª rodada',
    last: 'Última rodada',
    playoff: 'Mata-mata',
    settle: 'Liquidação e saque',
    wc: 'Mundial',
    wcStages: { r32: '16-avos', r16: 'Oitavas', qf: 'Quartas', sf: 'Semifinal', final: 'Final' },
    wcPrizes: 'Prêmios do Mundial',
    entryOpen: 'Cofres de entrada abertos no devnet',
    faqTitle: 'Perguntas frequentes',
    back: '← Voltar ao início',
    faq: [
      {
        q: 'Como funciona uma rodada?',
        a: [
          'Toda rodada fecha às 00:00 UTC, no mesmo instante em que fecha a vela diária da CoinGecko.',
          'Você pode mexer na escalação a qualquer hora do dia (até 3 trocas por rodada). O que estiver salvo às 00:00 UTC é travado e joga a rodada que começa ali: salvou às 23:59, joga amanhã; salvou às 00:01, joga depois de amanhã.',
          'A trava é às cegas: grava-se só o hash da escalação, revelada depois, para ninguém copiar o time do rival.',
          'O placar compara o retorno ponderado dos dois times no dia: cada +1,0% de vantagem é um gol; diferença de até 0,15 p.p. é empate.',
        ],
      },
      {
        q: 'Como é a temporada?',
        a: [
          `${SEASON.clubs} times em turno e returno: ${SEASON.rounds} rodadas, uma por dia. Depois, o G-4 joga um mata-mata final: 1º × 4º e 2º × 3º nas semifinais, e a final. Cada confronto dura 2 dias e vale o retorno acumulado; empate favorece a melhor campanha.`,
          `O pódio sai do mata-mata: campeão, vice e, em 3º, o semifinalista eliminado com a melhor campanha. São ${SEASON.rounds + SEASON.playoffDays} dias de jogo e a liquidação no dia seguinte, preenchendo toda a janela de trava até a próxima temporada (59 a 62 dias): o dinheiro rende o período inteiro e a disputa vale até o fim.`,
          `Divisões são faixas de poupança: Série D a partir de US$ ${DIVISIONS.D.minLockedUsd}, C de US$ ${DIVISIONS.C.minLockedUsd}, B de US$ ${DIVISIONS.B.minLockedUsd} e A de US$ ${DIVISIONS.A.minLockedUsd}.`,
          `Acesso e rebaixamento seguem a tabela dos pontos corridos: sobem os ${SEASON.promoted} primeiros (se tiverem o saldo da divisão de cima) e caem os ${SEASON.relegated} últimos. Subir de liga é poupar mais: esse é o hábito que queremos criar.`,
          'Depois da liquidação, você saca 100% do principal ou deixa o dinheiro seguir para a próxima temporada.',
        ],
      },
      {
        q: 'Nunca usei uma carteira Solana. Como começo?',
        a: [
          '1. Instale a Phantom ([phantom.com/download](https://phantom.com/download)): extensão no Chrome, Brave, Edge ou Firefox, ou o app no celular. Crie uma carteira nova só para testar, nunca uma com dinheiro de verdade.',
          '2. Ative o devnet: Configurações → Configurações de desenvolvedor → ligue o Modo Testnet → escolha Solana Devnet. SOL de devnet não vale nada.',
          '3. Pegue SOL grátis: copie seu endereço na Phantom, abra o [faucet.solana.com](https://faucet.solana.com), escolha Devnet e peça 0,5 SOL (0,05 já basta para a Demo).',
          '4. Aqui no app, toque em Select Wallet → Phantom → Entrar. No celular, abra o app pelo navegador interno da Phantom.',
          'Sem carteira, a Demo joga a temporada inteira, mas para antes da etapa on-chain. Para ver uma liquidação real sem instalar nada, veja esta Demo de 12/12 no Solana Explorer: [o depósito do jogador](https://explorer.solana.com/tx/5ExessXabbrVMbn1bptZ9n7t9QKtH8ZrFn7TRyFvwuBbaakvtxNtM7okrdjvBxKLGS5sZ32qyACKkrj4BHhqAYFN?cluster=devnet) (0,01 SOL), [o empréstimo à financeira](https://explorer.solana.com/tx/417bZCFjUhXwoaMDwBz7VhcwASfMuFcJrPGR2pkxvyYHz7i7vYa9aoCMxgmb8xZXC9pcc7SHoZgNb9XVsMyk4hrb?cluster=devnet) (0,28 SOL dos 28 clubes), [a devolução com juros e a divisão do rendimento](https://explorer.solana.com/tx/8bPMTadCXfuuqpXYEScmcEF4dKHmFh5i5v1AcVwpdP5YSbiWvpC49sGPKK1qK3epVAQkHtfkUbNDMD8YUQso5M6?cluster=devnet) (7% a.a. × 2/12 = 0,00327 SOL) e [o saque do jogador](https://explorer.solana.com/tx/4ifLjqXhbNRCbxuucwJU4zZohyxVAXHpyo7kD41W5r5UgEF5zcrpRsh2BqyHp2icTdPkFx2Yh48huU3SLANaJFsi?cluster=devnet): 100% do principal + o prêmio de campeão.',
        ],
      },
      {
        q: 'Isto é aposta?',
        a: [
          'Não. Ninguém perde o que depositou, não há banca e não há odds: o jogo divide só o rendimento do dinheiro de todos. Também não prometemos retorno: numa temporada, o rendimento de cada um é pequeno (veja "Quanto isso rende").',
          'O ganho de verdade está em outro lugar: aprender a montar e defender uma carteira com dados reais, disputar prêmios pagos por patrocinadores e ser descoberto por investidores como um bom analista.',
        ],
      },
      {
        q: 'Posso perder meu dinheiro?',
        a: [
          'O jogo nunca usa o seu principal: o contrato só divide o rendimento, e todos, inclusive o último colocado, sacam 100% do que depositaram.',
          'Isso não é risco zero: o principal fica aplicado num protocolo de empréstimo (veja abaixo), que tem risco próprio de contrato inteligente. Vamos sempre dizer qual protocolo é usado e por quê.',
        ],
      },
      {
        q: 'De onde vem o rendimento?',
        a: [
          'Os depósitos serão em dólar digital (USDC), não em SOL: é uma poupança, e o principal não deve subir e descer com o preço de uma moeda.',
          'Enquanto a temporada roda, o cofre empresta esse USDC num protocolo de empréstimo da Solana (no estilo Kamino ou marginfi). Quem toma emprestado paga juros.',
          'Na liquidação, o cofre resgata tudo, devolve 100% do principal e divide só os juros: 40% / 22% / 13% para o pódio, 20% para o cofre do Mundial e 5% para a plataforma.',
          'Alternativa para a narrativa RWA: títulos do Tesouro dos EUA tokenizados, com rendimento mais estável (por volta de 4–5% ao ano).',
          'A taxa de empréstimo varia com o mercado. Hoje, no devnet, uma financeira simulada on-chain faz o papel do protocolo: a liga empresta todo o principal a ela, e ela devolve o principal + juros de 7% ao ano por 2/12 avos do ano, calculados pelo próprio contrato.',
        ],
      },
      {
        q: 'Quanto isso rende, na prática?',
        a: [
          `Com ${usd(DEPOSIT)} a ${APY * 100}% ao ano, uma temporada (${WINDOW_DAYS} dias) rende cerca de ${usd(perPlayer)} por pessoa.`,
          `O prêmio fica interessante porque soma os juros de todos: numa liga de ${SEASON.clubs} pessoas com ${usd(DEPOSIT)} cada, são cerca de ${usd(pool)} por temporada, e o campeão leva 40%. Nas divisões de cima, com depósitos maiores, o prêmio cresce junto.`,
          'Por cima disso entram os prêmios das ligas patrocinadas e do Mundial, pagos por investidores e não pelos jogadores.',
        ],
      },
      {
        q: 'Como me classifico para o Mundial?',
        a: [
          `O Mundial acontece no fim do ano, no lugar de uma 6ª temporada: os ${WORLD_CUP_RULES.qualifiers} melhores do ano, em mata-mata direto, com uma semana (${WORLD_CUP_RULES.tieDays} rodadas) por fase.`,
          'Nota de cada temporada = aproveitamento (pontos ÷ máximo possível) × peso da divisão (D 1,0 · C 1,25 · B 1,5 · A 2,0).',
          `Nota do ano = soma das ${WORLD_CUP_RULES.bestSeasons} melhores temporadas (de 5). Quem jogou uma única temporada soma no máximo uma parcela; quem jogou o ano inteiro soma quatro. Descartar a pior dá margem para um tropeço.`,
          `É preciso ter jogado pelo menos ${WORLD_CUP_RULES.minSeasons} temporadas. Desempate: menor oscilação dos pontos por rodada (o mais consistente).`,
          'O prêmio vem do cofre do Mundial, alimentado por 20% dos juros de todas as ligas e 10% dos prêmios patrocinados.',
        ],
      },
      {
        q: 'O que são as ligas patrocinadas?',
        a: [
          'Um investidor cria a liga: escolhe as moedas (geral ou por narrativa, como ações tokenizadas, IA, DePIN), a duração, convida técnicos ou escolhe entre os candidatos, e põe o prêmio.',
          'O formato é um ranking de rentabilidade, sem partidas: cada técnico monta uma carteira com as moedas da liga e vence quem tiver o maior retorno acumulado. Desempate: a menor queda máxima no período.',
          `Prêmio: ${SPONSORED.bps.podium / 100}% para o pódio (3 ou 4 primeiros), ${SPONSORED.bps.platform / 100}% para a plataforma e ${SPONSORED.bps.worldCup / 100}% para o Mundial.`,
          `Liga Relâmpago: das 00:00 às 06:00 UTC, ${SPONSORED.flash.hours} rodadas de 1 hora. A tabela muda a cada hora e o pódio sai às 06:00.`,
          'Para participar é preciso ter saldo no cofre de uma temporada; o principal continua protegido.',
        ],
      },
      {
        q: 'O que o investidor ganha?',
        a: [
          'Um histórico público e auditável de quem lê melhor cada setor, temporada após temporada.',
          'Com um contrato de patrocínio, ele desbloqueia os dados privados de um técnico (escalações diárias, setores, drawdown, volatilidade, CSV). Os analistas mais consistentes podem virar contratações.',
        ],
      },
      {
        q: 'O que é real hoje e o que é simulado?',
        a: [
          'Real: os dados de mercado da CoinGecko, o motor de partidas, o login com carteira, o depósito (transação assinada por você no devnet) e a liquidação on-chain do Modo Demo (depósitos, divisão do rendimento e saque de 100%).',
          'Simulado: o credor (uma financeira on-chain no lugar de um protocolo real) e a escala do devnet (US$ 1 = 0,001 SOL). O programa já paga o prêmio patrocinado 70/20/10 on-chain (settle_sponsored, testado no devnet), mas as ligas patrocinadas e a Liga Relâmpago do app ainda mostram o prêmio sem liquidá-lo.',
          `O Modo Demo joga uma temporada no formato oficial (${SEASON.clubs} times, ${SEASON.rounds} rodadas e o mata-mata do G-4) com 58 dias reais da CoinGecko, em 15 segundos. Depois, os 28 clubes depositam na Solana, a liga empresta à financeira simulada e a plataforma paga todos: você só assina o seu depósito.`,
          'Limites do MVP: escalações e contratos de patrocínio ficam no seu navegador (sem banco de dados). Os 27 adversários da Demo são robôs com chaves no servidor, e um patrocinador da demo paga as taxas deles e os saques. No uso real, cada jogador assina o próprio depósito, e o saque vai sempre para o dono registrado no contrato.',
        ],
      },
    ],
  },
  en: {
    eyebrow: 'How it works',
    title: 'The Anti-Bet model',
    lead: 'You lock savings, pick a squad of crypto assets and compete only for the yield. Your principal comes back in full.',
    calTitle: `${YEAR} calendar`,
    calNote: `5 seasons of ${SEASON.clubs} clubs and ${SEASON.rounds} daily rounds + a top-4 final knockout, locking on day ${SEASON.lockDay}. The World Cup takes the place of a 6th season.`,
    now: 'Today: pre-season (hackathon, Solana devnet)',
    season: (n) => `Season ${n}`,
    lock: 'Lock and round 1',
    last: 'Last round',
    playoff: 'Knockout',
    settle: 'Settlement and withdrawal',
    wc: 'World Cup',
    wcStages: { r32: 'Round of 32', r16: 'Round of 16', qf: 'Quarter-finals', sf: 'Semi-finals', final: 'Final' },
    wcPrizes: 'World Cup prizes',
    entryOpen: 'Entry vaults open on devnet',
    faqTitle: 'FAQ',
    back: '← Back home',
    faq: [
      {
        q: 'How does a round work?',
        a: [
          'Every round closes at 00:00 UTC, the same moment CoinGecko closes its daily candle.',
          'You can change your line-up at any time of day (up to 3 transfers per round). Whatever is saved at 00:00 UTC is locked and plays the round that starts then: save at 23:59 and you play tomorrow; save at 00:01 and you play the day after.',
          'The lock is blind: only a hash of the line-up is recorded and revealed later, so nobody can copy a rival.',
          'The score compares both teams’ weighted return for the day: every +1.0% of advantage is a goal; within 0.15 pp it is a draw.',
        ],
      },
      {
        q: 'What does a season look like?',
        a: [
          `${SEASON.clubs} clubs, home and away: ${SEASON.rounds} rounds, one per day. Then the top 4 play a final knockout: 1st v 4th and 2nd v 3rd in the semi-finals, then the final. Each tie lasts 2 days on cumulative return; a draw goes to the better league record.`,
          `The podium comes from the knockout: champion, runner-up and, in 3rd, the eliminated semi-finalist with the better league record. That is ${SEASON.rounds + SEASON.playoffDays} match days plus settlement the next day, filling the whole lock window until the next season (59 to 62 days): your money earns the full period and the race lasts to the end.`,
          `Divisions are savings tiers: Serie D from US$${DIVISIONS.D.minLockedUsd}, C from US$${DIVISIONS.C.minLockedUsd}, B from US$${DIVISIONS.B.minLockedUsd} and A from US$${DIVISIONS.A.minLockedUsd}.`,
          `Promotion and relegation follow the league table: the top ${SEASON.promoted} go up (if they hold the next tier’s balance) and the bottom ${SEASON.relegated} go down. Moving up a league means saving more: that is the habit we want to build.`,
          'After settlement you withdraw 100% of your principal or roll it into the next season.',
        ],
      },
      {
        q: 'Never used a Solana wallet? Start here',
        a: [
          '1. Install Phantom ([phantom.com/download](https://phantom.com/download)): a browser extension for Chrome, Brave, Edge or Firefox, or the phone app. Create a new wallet just for testing, never one that holds real funds.',
          '2. Switch to devnet: Settings → Developer Settings → turn on Testnet Mode → choose Solana Devnet. Devnet SOL has no value.',
          '3. Get free SOL: copy your address in Phantom, open [faucet.solana.com](https://faucet.solana.com), choose Devnet and request 0.5 SOL (0.05 is plenty for the Demo).',
          '4. Here in the app, tap Select Wallet → Phantom → Sign in. On a phone, open the app inside Phantom’s own browser.',
          'Without a wallet, the Demo plays the whole season but stops before the on-chain step. To see a real settlement without installing anything, here is a Demo from 12 Dec on Solana Explorer: [the player’s deposit](https://explorer.solana.com/tx/5ExessXabbrVMbn1bptZ9n7t9QKtH8ZrFn7TRyFvwuBbaakvtxNtM7okrdjvBxKLGS5sZ32qyACKkrj4BHhqAYFN?cluster=devnet) (0.01 SOL), [the loan to the lending reserve](https://explorer.solana.com/tx/417bZCFjUhXwoaMDwBz7VhcwASfMuFcJrPGR2pkxvyYHz7i7vYa9aoCMxgmb8xZXC9pcc7SHoZgNb9XVsMyk4hrb?cluster=devnet) (0.28 SOL from all 28 clubs), [the repayment with interest and the yield split](https://explorer.solana.com/tx/8bPMTadCXfuuqpXYEScmcEF4dKHmFh5i5v1AcVwpdP5YSbiWvpC49sGPKK1qK3epVAQkHtfkUbNDMD8YUQso5M6?cluster=devnet) (7% APY × 2/12 = 0.00327 SOL) and [the player’s payout](https://explorer.solana.com/tx/4ifLjqXhbNRCbxuucwJU4zZohyxVAXHpyo7kD41W5r5UgEF5zcrpRsh2BqyHp2icTdPkFx2Yh48huU3SLANaJFsi?cluster=devnet): 100% of the principal + the champion’s prize.',
        ],
      },
      {
        q: 'Is this a bet?',
        a: [
          'No. Nobody loses their deposit, there is no house and no odds: the game only splits the yield on everyone’s money. We also promise no return: over one season each player’s yield is small (see "How much does it actually earn?").',
          'The real gain is elsewhere: learning to build and defend a portfolio with real data, competing for prizes paid by sponsors, and being discovered by investors as a good analyst.',
        ],
      },
      {
        q: 'Can I lose my money?',
        a: [
          'The game never touches your principal: the contract only splits the yield, and everyone, including last place, withdraws 100% of their deposit.',
          'That is not zero risk: the principal sits in a lending protocol (see below), which carries its own smart-contract risk. We will always say which protocol is used and why.',
        ],
      },
      {
        q: 'Where does the yield come from?',
        a: [
          'Deposits will be in digital dollars (USDC), not SOL: this is savings, and the principal should not swing with a coin’s price.',
          'While the season runs, the vault lends that USDC on a Solana lending protocol (in the style of Kamino or marginfi). Borrowers pay interest.',
          'At settlement the vault withdraws everything, returns 100% of the principal and splits only the interest: 40% / 22% / 13% to the podium, 20% to the World Cup vault and 5% to the platform.',
          'An option for the RWA narrative: tokenized US Treasury bills, with a steadier yield (around 4–5% a year).',
          'Lending rates move with the market. Today, on devnet, a simulated on-chain lending reserve plays the protocol: the league lends it all the principal and it pays back principal + 7% a year for 2/12 of a year, computed by the contract itself.',
        ],
      },
      {
        q: 'How much does it actually earn?',
        a: [
          `With ${usdEn(DEPOSIT)} at ${APY * 100}% a year, a season (${WINDOW_DAYS} days) earns about ${usdEn(perPlayer)} per person.`,
          `The prize matters because it pools everyone’s interest: a league of ${SEASON.clubs} people with ${usdEn(DEPOSIT)} each earns about ${usdEn(pool)} per season, and the champion takes 40%. Higher divisions hold bigger deposits, so their prizes grow too.`,
          'On top of that come the sponsored-league and World Cup prizes, paid by investors, not by players.',
        ],
      },
      {
        q: 'How do I qualify for the World Cup?',
        a: [
          `The World Cup runs at year end, in place of a 6th season: the year’s top ${WORLD_CUP_RULES.qualifiers}, straight knockout, one week (${WORLD_CUP_RULES.tieDays} rounds) per stage.`,
          'Season score = points ÷ maximum possible × division weight (D 1.0 · C 1.25 · B 1.5 · A 2.0).',
          `Year score = sum of your best ${WORLD_CUP_RULES.bestSeasons} seasons (out of 5). Someone who played a single season adds at most one score; someone who played all year adds four. Dropping the worst leaves room for one bad season.`,
          `You need at least ${WORLD_CUP_RULES.minSeasons} seasons played. Tiebreak: the lowest swing in points per round (the most consistent).`,
          'The prize comes from the World Cup vault, fed by 20% of every league’s interest and 10% of sponsored prizes.',
        ],
      },
      {
        q: 'What are sponsored leagues?',
        a: [
          'An investor creates the league: picks the coins (general or a narrative such as tokenized stocks, AI, DePIN), the duration, invites coaches or chooses among applicants, and puts up the prize.',
          'The format is a return ranking, with no matches: each coach builds a portfolio from the league’s coins and the highest cumulative return wins. Tiebreak: the smallest drawdown over the period.',
          `Prize: ${SPONSORED.bps.podium / 100}% to the podium (top 3 or 4), ${SPONSORED.bps.platform / 100}% to the platform and ${SPONSORED.bps.worldCup / 100}% to the World Cup.`,
          `Flash League: 00:00 to 06:00 UTC, ${SPONSORED.flash.hours} one-hour rounds. The table changes every hour and the podium is decided at 06:00.`,
          'To join you need a balance in a season vault; your principal stays protected.',
        ],
      },
      {
        q: 'What does the investor get?',
        a: [
          'A public, auditable track record of who reads each sector best, season after season.',
          'With a sponsorship contract they unlock a coach’s private data (daily line-ups, sectors, drawdown, volatility, CSV). The most consistent analysts can become hires.',
        ],
      },
      {
        q: 'What is real today and what is simulated?',
        a: [
          'Real: CoinGecko market data, the match engine, wallet sign-in, the deposit (a transaction you sign on devnet) and the Demo’s on-chain settlement (deposits, yield split and 100% withdrawal).',
          'Simulated: the lender (an on-chain reserve standing in for a real protocol) and the devnet scale (US$1 = 0.001 SOL). The program already pays the 70/20/10 sponsored prize on-chain (settle_sponsored, tested on devnet), but the app’s sponsored leagues and Flash League still show the prize without settling it.',
          `Demo Mode plays a season in the official format (${SEASON.clubs} clubs, ${SEASON.rounds} rounds and the top-4 knockout) on 58 real CoinGecko days, in 15 seconds. Then all 28 clubs deposit on Solana, the league lends to the simulated lending reserve and the platform pays everyone: you only sign your deposit.`,
          'MVP limits: line-ups and sponsorship contracts live in your browser (no database). The Demo’s 27 opponents are bots whose keys live on the server, and a demo sponsor pays their fees and the payouts. In real use every player signs their own deposit, and the payout always goes to the owner recorded in the contract.',
        ],
      },
    ],
  },
};

// [texto](url) vira link clicável nas respostas do FAQ.
function linkify(p: string) {
  return p.split(/(\[[^\]]+\]\(https:\/\/[^)\s]+\))/).map((part, i) => {
    const m = part.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
    return m ? <a key={i} href={m[2]} target="_blank" rel="noopener noreferrer">{m[1]}</a> : part;
  });
}

export default function Faq() {
  const { lang } = useI18n();
  const { go } = useGame();
  const T = TEXT[lang];
  const d = (x: Date) => fmt(x, lang);
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="faq">
      <motion.section variants={rise} className="hero">
        <div className="eyebrow">{T.eyebrow}</div>
        <h1 className="mt8">{T.title}</h1>
        <p className="muted" style={{ margin: '12px 0 0' }}>{T.lead}</p>
      </motion.section>

      <motion.section variants={rise} className="card mt16" data-section="calendar">
        <div className="eyebrow lime">{T.calTitle}</div>
        <p className="muted small" style={{ margin: '6px 0 12px' }}>{T.calNote}</p>
        <div className="timeline">
          <div className="tl-item now">
            <span className="tl-dot" />
            <b className="small">{T.now}</b>
          </div>
          {cal.seasons.map((s) => (
            <div key={s.index} className={`tl-item ${s.index === 1 ? 'next' : ''}`}>
              <span className="tl-dot" />
              <div>
                <b>{T.season(s.index)}</b>
                {s.index === 1 && <span className="chip lime" style={{ marginLeft: 8, fontSize: 10 }}>{T.entryOpen}</span>}
                <div className="small mono muted">
                  {T.lock} {d(s.lock)} · {T.last} {d(s.lastRound)} · {T.playoff} {d(s.playoff.semis.start)}–{d(s.playoff.final.end)} · {T.settle} {d(s.settle)}
                </div>
              </div>
            </div>
          ))}
          <div className="tl-item wc">
            <span className="tl-dot" />
            <div>
              <b>🏆 {T.wc}</b>
              <div className="small mono muted">
                {cal.worldCup.stages.map((st) => `${T.wcStages[st.id]} ${d(st.start)}`).join(' · ')} · {T.wcPrizes} {d(cal.worldCup.prizes)}
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      <motion.section variants={rise} className="mt16" data-section="faq">
        <h2>{T.faqTitle}</h2>
        <div className="stack mt12" style={{ gap: 8 }}>
          {T.faq.map((it, i) => (
            <details key={it.q} className="card faq-item" open={i === 0}>
              <summary>{it.q}</summary>
              {it.a.map((p) => (
                <p key={p} className="small" style={{ margin: '8px 0 0' }}>{linkify(p)}</p>
              ))}
            </details>
          ))}
        </div>
      </motion.section>

      <CgCredit />
      <button className="btn block mt16" onClick={() => go('home')}>{T.back}</button>
    </motion.div>
  );
}
