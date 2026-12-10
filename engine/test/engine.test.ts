import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateLineup, isMirror, commitLineup, verifyCommit, teamPerformance, playLeagueMatch, scoreline,
  doubleRoundRobin, simulateSeason, friendlyScore, FriendlyMatch, botLineup, LEAGUE,
} from '../src/index.ts';
import { team, flat, IDS, pool } from './fixtures.ts';

test('escalação válida e inválida', () => {
  assert.deepEqual(validateLineup(team('a')), []);
  const bad = team('a');
  bad.picks[0]!.weight = 0.25;
  assert.ok(validateLineup(bad).length >= 2); // peso fora do limite + soma != 100%
});

test('capitão é bônus sobre a contribuição (2x neutro, 2,5x casa)', () => {
  const r = { ...flat(IDS, 0), f1: 0.04 };
  assert.ok(Math.abs(teamPerformance(team('a'), r, 'neutral').ret - 0.1 * 0.04 * 2) < 1e-12);
  assert.ok(Math.abs(teamPerformance(team('a'), r, 'home').ret - 0.1 * 0.04 * 2.5) < 1e-12);
});

test('escudo de visitante corta perdas de GK/DEF pela metade', () => {
  const r = { ...flat(IDS, 0), gk: -0.1, d1: -0.1 };
  assert.ok(Math.abs(teamPerformance(team('a'), r, 'away').ret - -0.01) < 1e-12);
  assert.ok(Math.abs(teamPerformance(team('a'), r, 'home').ret - -0.02) < 1e-12);
});

test('placar: exemplo da spec 3,4% x 1,1% = 3x1', () => {
  assert.deepEqual(scoreline(0.034, 0.011, 0.01, 0.005, 0.0015), { a: 3, b: 1, counterAttack: false });
});

test('placar: margem de 0,15 p.p. é empate', () => {
  const s = scoreline(0.0205, 0.0195, 0.01, 0.005, 0.0015);
  assert.equal(s.a, s.b);
});

test('placar: vencedor sempre tem mais gols', () => {
  assert.deepEqual(scoreline(0.025, 0.021, 0.01, 0.005, 0.0015), { a: 3, b: 2, counterAttack: false });
});

test('placar: ambos negativos vira contra-ataque', () => {
  assert.deepEqual(scoreline(-0.01, -0.023, 0.01, 0.005, 0.0015), { a: 2, b: 0, counterAttack: true });
});

test('Empate Espelho', async () => {
  const a = team('a');
  const b = { ...team('b'), picks: [...team('b').picks].reverse() };
  assert.ok(isMirror(a, b));
  const res = playLeagueMatch(a, b, { ...flat(IDS, 0.01), f1: 0.2 });
  assert.equal(res.outcome, 'draw');
  assert.ok(res.mirror);
  const c = await commitLineup(a, 'sal');
  assert.ok(await verifyCommit(b, 'sal', c));
  assert.ok(!(await verifyCommit(team('a', 'f2'), 'sal', c)));
});

test('Gol de Pressão para mandante com 4 atacantes no verde', () => {
  const home = team('h');
  const away = team('a', 'f1', 'x');
  const r = { ...flat(IDS, 0.001), ...flat(IDS.map((i) => 'x' + i), 0.001) };
  const res = playLeagueMatch(home, away, r);
  assert.ok(res.home.pressureGoal);
  assert.equal(res.homeGoals, res.awayGoals + 1);
});

test('turno e returno: 38 rodadas, todos se enfrentam 2x com mando trocado', () => {
  const clubs = Array.from({ length: 20 }, (_, i) => `c${i}`);
  const fx = doubleRoundRobin(clubs);
  assert.equal(fx.length, 380);
  assert.equal(Math.max(...fx.map((f) => f.round)), 38);
  for (let r = 1; r <= 38; r++) {
    const ids = fx.filter((f) => f.round === r).flatMap((f) => [f.home, f.away]);
    assert.equal(new Set(ids).size, 20);
  }
  const pairs = new Set(fx.map((f) => `${f.home}>${f.away}`));
  assert.equal(pairs.size, 380);
  for (const c of clubs) {
    const home = fx.filter((f) => f.home === c).length;
    assert.equal(home, 19);
  }
});

test('bots respeitam formação e o universo da divisão', () => {
  const universe = new Set(pool.map((a) => a.id));
  for (let i = 0; i < 30; i++) {
    const l = botLineup(`bot${i}`, pool, 'seed');
    assert.deepEqual(validateLineup(l, universe), [], `bot${i}`);
  }
  assert.deepEqual(botLineup('x', pool, 's'), botLineup('x', pool, 's'));
  const outside = botLineup('y', pool, 's');
  outside.picks[0]!.assetId = 'fora';
  outside.captain = outside.picks[1]!.assetId;
  assert.deepEqual(validateLineup(outside, universe).map((e) => e.code), ['universe']);
});

test('temporada simulada completa', () => {
  const clubs = Array.from({ length: 20 }, (_, i) => `c${i}`);
  const lineups = Object.fromEntries(clubs.map((c) => [c, botLineup(c, pool, 'season')]));
  let s = 1;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const days = Array.from({ length: 38 }, () => Object.fromEntries(pool.map((a) => [a.id, (rand() - 0.5) * 0.1])));
  const season = simulateSeason(clubs, (c) => lineups[c]!, days);
  const table = season[37]!.table;
  assert.equal(table.length, 20);
  assert.ok(table.every((r) => r.played === 38));
  const pts = table.reduce((t, r) => t + r.points, 0);
  const draws = table.reduce((t, r) => t + r.draws, 0) / 2;
  assert.equal(pts, 380 * 3 - draws);
  assert.equal(LEAGUE.rounds, 38);
});

test('amistoso: gol a cada +0,15%, contra-ataque e gol contra', () => {
  assert.deepEqual(friendlyScore(0.0031, 0.0016).score, { A: 2, B: 1 });
  assert.deepEqual(friendlyScore(-0.001, -0.005), { score: { A: 2, B: 0 }, counterAttack: true });
  const a = team('a');
  const b = team('b', 'f1', 'x');
  const start = { ...flat(IDS, 100), ...flat(IDS.map((i) => 'x' + i), 100) };
  const m = new FriendlyMatch(a, b, start, { turbo: true });
  m.tick(15, { f1: 101 }); // capitão A +1% => arrancada + gols
  const ev = m.tick(30, { xf2: 98 }); // atacante B -2% => gol contra
  assert.ok(m.events.some((e) => e.kind === 'sprint' && e.side === 'A'));
  assert.ok(ev.some((e) => e.kind === 'own_goal' && e.side === 'B'));
  assert.ok(m.current.score.A > 0);
  m.tick(120, {});
  assert.ok(m.current.finished);
  const pr = m.clipboard('A');
  assert.equal(pr.mvp.assetId, 'f1');
  assert.ok(pr.homeRet > pr.awayRet);
});

test('patrocínio: 30/40/10/20, renda do técnico por rodada e prêmio da liga 40:22:13', async () => {
  const { sponsorshipSplit, coachEarnings, leaguePrizeSplit } = await import('../src/index.ts');
  const s = sponsorshipSplit(4_900); // $49,00 em centavos
  assert.deepEqual(s, { coach: 1470, leaguePrize: 1960, worldCup: 490, platform: 980 });
  assert.equal(s.coach + s.leaguePrize + s.worldCup + s.platform, 4_900);
  const odd = sponsorshipSplit(1_001);
  assert.equal(odd.coach + odd.leaguePrize + odd.worldCup + odd.platform, 1_001);
  assert.equal(coachEarnings(3_800, 19), 1_900);
  assert.equal(coachEarnings(3_800, 50), 3_800);
  assert.equal(coachEarnings(3_800, 0), 0);
  const p = leaguePrizeSplit(7_500);
  assert.deepEqual(p, { first: 4_000, second: 2_200, third: 1_300 });
  const q = leaguePrizeSplit(1_000);
  assert.equal(q.first + q.second + q.third, 1_000);
});

test('short inverte o retorno, inclusive do capitão', () => {
  const l = team('a');
  l.picks.find((p) => p.assetId === 'f1')!.side = 'short';
  const r = { ...flat(IDS, 0), f1: -0.04 }; // f1 caiu 4%: bom para quem está short
  const perf = teamPerformance(l, r, 'neutral');
  assert.ok(Math.abs(perf.ret - 0.1 * 0.04 * 2) < 1e-12);
  assert.equal(perf.picks.find((p) => p.assetId === 'f1')!.signed, 0.04);
});

test('escudo de visitante vale para a perda do short', () => {
  const l = team('a');
  l.picks.find((p) => p.assetId === 'd1')!.side = 'short';
  const r = { ...flat(IDS, 0), d1: 0.1 }; // d1 subiu: short perde 10%, escudo corta para 5%
  assert.ok(Math.abs(teamPerformance(l, r, 'away').ret - -0.005) < 1e-12);
});

test('mesmo time com direção diferente não é Empate Espelho', () => {
  const a = team('a');
  const b = team('b');
  b.picks.find((p) => p.assetId === 'm1')!.side = 'short';
  assert.ok(!isMirror(a, b));
});

test('Gol de Pressão conta atacantes na direção escolhida', () => {
  const home = team('h');
  home.picks.filter((p) => p.position === 'FWD').forEach((p) => (p.side = 'short'));
  const away = team('a', 'f1', 'x');
  const r = { ...flat(IDS, -0.001), ...flat(IDS.map((i) => 'x' + i), 0) };
  assert.ok(playLeagueMatch(home, away, r).home.pressureGoal);
});

test('amistoso: atacante short que dispara vira gol contra', () => {
  const a = team('a');
  a.picks.find((p) => p.assetId === 'f2')!.side = 'short';
  const b = team('b', 'f1', 'x');
  const start = { ...flat(IDS, 100), ...flat(IDS.map((i) => 'x' + i), 100) };
  const m = new FriendlyMatch(a, b, start, { turbo: true });
  const ev = m.tick(15, { f2: 102 }); // subiu 2%: contra o short
  assert.ok(ev.some((e) => e.kind === 'own_goal' && e.side === 'A' && e.assetId === 'f2'));
});

test('bots às vezes ficam short e seguem válidos', () => {
  const all = Array.from({ length: 40 }, (_, i) => botLineup(`bot${i}`, pool, 'ls'));
  assert.ok(all.some((l) => l.picks.some((p) => p.side === 'short')));
  assert.ok(all.every((l) => l.picks.find((p) => p.position === 'GK')!.side === 'long'));
  assert.ok(all.every((l) => validateLineup(l).length === 0));
});

test('validação devolve códigos traduzíveis', () => {
  const bad = team('a');
  bad.picks[0]!.weight = 0.25;
  const codes = validateLineup(bad).map((e) => e.code);
  assert.ok(codes.includes('weight') && codes.includes('sum'));
});

test('dossiê: curva de capital, drawdown e acertos por tipo e direção', async () => {
  const { coachDossier, maxDrawdown } = await import('../src/index.ts');
  assert.ok(Math.abs(maxDrawdown([1, 1.1, 0.99, 1.2, 1.08]) - (0.99 / 1.1 - 1)) < 1e-12);
  const l = team('a');
  l.picks.find((p) => p.assetId === 'f1')!.side = 'short';
  const days = [
    { ...flat(IDS, 0.01), f1: -0.05 }, // short acerta
    { ...flat(IDS, -0.02), f1: 0.05 }, // tudo erra
  ];
  const group = (id: string) => (id.startsWith('f') ? 'meme' : 'l1');
  const d = coachDossier(l, days, group);
  assert.equal(d.days, 2);
  const day1 = 0.9 * 0.01 + 0.1 * 0.05;
  const day2 = 0.9 * -0.02 + 0.1 * -0.05;
  assert.ok(Math.abs(d.totalReturn - ((1 + day1) * (1 + day2) - 1)) < 1e-12);
  assert.ok(d.maxDrawdown < 0);
  assert.equal(d.positiveDays, 1);
  assert.equal(d.bySide.short.hits, 1);
  assert.equal(d.bySide.short.total, 2);
  assert.equal(d.bySide.long.hits, 10);
  const meme = d.byGroup.find((g) => g.key === 'meme')!;
  assert.equal(meme.total, 8);
  assert.equal(meme.hits, 4);
});

test('moedas da temporada: melhor sentido, dias de acerto e lado da liga', async () => {
  const { assetEdges } = await import('../src/index.ts');
  const a = team('a');
  const b = team('b');
  b.picks.find((p) => p.assetId === 'f1')!.side = 'short';
  const days = [
    { ...flat(IDS, 0.01), f1: -0.1 },
    { ...flat(IDS, 0.01), f1: -0.1 },
    { ...flat(IDS, 0.01), f1: 0.05 },
  ];
  const edges = assetEdges(days, [a, b]);
  const f1 = edges.find((e) => e.assetId === 'f1')!;
  assert.equal(f1.bestSide, 'short');
  assert.ok(Math.abs(f1.shortReturn - (1.1 * 1.1 * 0.95 - 1)) < 1e-12);
  assert.ok(Math.abs(f1.longReturn - (0.9 * 0.9 * 1.05 - 1)) < 1e-12);
  assert.equal(f1.bestDays, 2);
  assert.equal(f1.days, 3);
  assert.equal(f1.coachesRight, 1);
  assert.equal(f1.coachesWrong, 1);
  assert.equal(edges[0]!.assetId, 'f1'); // o short de f1 (+15%) supera os longs de +3%
  for (let i = 1; i < edges.length; i++) assert.ok(edges[i - 1]!.bestReturn >= edges[i]!.bestReturn);
});

test('consistência e padrões dos melhores técnicos', async () => {
  const { coachDossier, pickPatterns, shortShare } = await import('../src/index.ts');
  const steady = coachDossier(team('a'), [flat(IDS, 0.01), flat(IDS, 0.012), flat(IDS, 0.011)], () => 'x');
  const wild = coachDossier(team('b'), [flat(IDS, 0.05), flat(IDS, -0.04), flat(IDS, 0.03)], () => 'x');
  assert.ok(steady.consistency > wild.consistency);
  const a = team('a');
  const b = team('b');
  const c = team('c');
  a.picks.find((p) => p.assetId === 'f1')!.side = 'short';
  b.picks.find((p) => p.assetId === 'f1')!.side = 'short';
  const pats = pickPatterns([a, b], [c]);
  assert.deepEqual(pats[0], { assetId: 'f1', side: 'short', topCount: 2, topShare: 1, restShare: 0 });
  const gk = pats.find((p) => p.assetId === 'gk')!;
  assert.equal(gk.restShare, 1);
  assert.ok(Math.abs(shortShare([a]) - 0.1) < 1e-12);
});

test('Copa do Dia: chave 1x8/4x5/2x7/3x6, sempre há campeão e o prêmio fecha', async () => {
  const { dayCup, dayCupPrizes, playCupTie } = await import('../src/index.ts');
  const seeds = Array.from({ length: 8 }, (_, i) => team(`c${i}`, 'f1', `c${i}-`));
  const ids = seeds.flatMap((l) => l.picks.map((p) => p.assetId));
  // Quem tem índice maior rende mais em todas as janelas.
  const w = Object.fromEntries(ids.map((id) => [id, Number(id.split('-')[0]!.slice(1)) * 0.004]));
  const r = dayCup(seeds, [w, w, w]);
  assert.deepEqual(r.stages.qf.map((t) => [t.a, t.b]), [['c0', 'c7'], ['c3', 'c4'], ['c1', 'c6'], ['c2', 'c5']]);
  assert.equal(r.champion, 'c7');
  assert.equal(r.runnerUp, 'c6');
  assert.deepEqual(r.semifinalists.sort(), ['c4', 'c5']);
  const prizes = dayCupPrizes(1001, r);
  assert.equal(Object.values(prizes).reduce((s, v) => s + v, 0), 1001);
  assert.equal(prizes.c6, 250);
  // Empate no placar vai para os pênaltis (maior retorno).
  const z = Object.fromEntries(ids.map((id) => [id, 0]));
  const tie = playCupTie('qf', seeds[0]!, seeds[1]!, { ...z, 'c1-gk': 0.0001 });
  assert.equal(tie.penalties, true);
  assert.equal(tie.winner, 'c1');
});

test('acesso: G-3 sobe só com a poupança da divisão de cima; Z-4 cai; saque abaixo do mínimo desce', async () => {
  const { nextDivision, canJoinEntry, DIVISIONS } = await import('../src/index.ts');
  const C = DIVISIONS.C.minLockedUsd;
  assert.deepEqual(nextDivision('D', 1, C), { division: 'C', movement: 'promoted', missingUsd: 0 });
  assert.deepEqual(nextDivision('D', 3, C - 15), { division: 'D', movement: 'promotion_blocked', missingUsd: 15 });
  assert.equal(nextDivision('D', 4, 1e9).movement, 'stays');
  assert.equal(nextDivision('D', 20, 1e9).movement, 'stays'); // não há divisão abaixo da D
  assert.deepEqual(nextDivision('C', 17, C), { division: 'D', movement: 'relegated', missingUsd: 0 });
  assert.equal(nextDivision('A', 1, 1e9).movement, 'stays');
  // Na Série B com saldo que só cobre a C: desce para a C mesmo no G-3.
  assert.deepEqual(nextDivision('B', 1, C), { division: 'C', movement: 'underfunded', missingUsd: 0 });
  assert.ok(canJoinEntry(DIVISIONS.D.minLockedUsd));
  assert.ok(!canJoinEntry(DIVISIONS.D.minLockedUsd - 0.01));
});

test('calendário: 5 temporadas travando no dia 10, 54 rodadas + mata-mata final, e o Mundial no lugar da 6ª', async () => {
  const { seasonCalendar, calendarPhase, roundForLineup, SEASON } = await import('../src/index.ts');
  assert.equal(SEASON.rounds, 2 * (SEASON.clubs - 1));
  const c = seasonCalendar(2027);
  assert.equal(c.seasons.length, 5);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  assert.equal(iso(c.seasons[0]!.lock), '2027-01-10');
  assert.equal(iso(c.seasons[0]!.lastRound), '2027-03-04');
  assert.equal(iso(c.seasons[0]!.playoff.semis.start), '2027-03-05');
  assert.equal(iso(c.seasons[0]!.playoff.final.end), '2027-03-08');
  assert.equal(iso(c.seasons[0]!.settle), '2027-03-09');
  assert.equal(iso(c.seasons[4]!.settle), '2027-11-07');
  assert.equal(iso(c.seasons[4]!.lock), '2027-09-10');
  assert.equal(iso(c.worldCup.start), '2027-11-10');
  assert.deepEqual(c.worldCup.stages.map((s) => iso(s.start)), ['2027-11-10', '2027-11-17', '2027-11-24', '2027-12-01', '2027-12-08']);
  assert.equal(iso(c.worldCup.prizes), '2027-12-15');
  // Toda temporada liquida antes da trava seguinte e cabe na janela de ~60 dias.
  for (const s of c.seasons) {
    assert.ok(s.settle < s.windowEnd);
    assert.ok((s.windowEnd.getTime() - s.lock.getTime()) / 86_400_000 <= SEASON.lockDays + 2);
  }
  assert.equal(calendarPhase(new Date('2027-01-15T12:00:00Z')).phase, 'season');
  assert.equal(calendarPhase(new Date('2027-03-07T12:00:00Z')).phase, 'season'); // final em andamento
  assert.equal(calendarPhase(new Date('2027-03-09T12:00:00Z')).phase, 'settlement');
  // O formato cabe em todas as janelas, inclusive em ano bissexto: liquida antes da trava seguinte.
  for (const y of [2027, 2028, 2029, 2030, 2031, 2032]) {
    const k = seasonCalendar(y);
    for (const s of k.seasons) assert.ok(s.settle < s.windowEnd, `${y} T${s.index}`);
    assert.ok(k.seasons.at(-1)!.settle < k.worldCup.start);
  }
  assert.equal(calendarPhase(new Date('2027-11-20T12:00:00Z')).phase, 'world_cup');
  const off = calendarPhase(new Date('2027-12-28T12:00:00Z'));
  assert.equal(off.phase, 'off_season');
  assert.equal(iso(off.season!.lock), '2028-01-10');
  // Escalação salva às 23:59 joga o dia seguinte; às 00:01 já vai para o outro.
  assert.equal(roundForLineup(new Date('2027-01-11T23:59:00Z')).playsOn.toISOString(), '2027-01-12T00:00:00.000Z');
  assert.equal(roundForLineup(new Date('2027-01-12T00:01:00Z')).playsOn.toISOString(), '2027-01-13T00:00:00.000Z');
});

test('zonas da temporada oficial: 28 clubes, sobem 4 e caem 5', async () => {
  const { zoneOf } = await import('../src/index.ts');
  assert.equal(zoneOf(4, 28), 'promotion');
  assert.equal(zoneOf(5, 28), null);
  assert.equal(zoneOf(23, 28), null);
  assert.equal(zoneOf(24, 28), 'relegation');
  assert.equal(zoneOf(3, 20), 'promotion');
  assert.equal(zoneOf(4, 20), null);
});

test('Mundial: soma das 4 melhores temporadas premia consistência, mínimo de 3', async () => {
  const { worldCupRanking, seasonScore, knockoutBracket } = await import('../src/index.ts');
  const S = (division: 'D' | 'C' | 'B' | 'A', points: number) => ({ division, points, rounds: 54 });
  assert.equal(seasonScore(S('A', 162)), 2);
  const r = worldCupRanking([
    // Uma temporada perfeita, mas só uma: não se classifica e não passaria de 2,0.
    { coachId: 'cometa', seasons: [S('A', 162)] },
    // Ano inteiro na D com 60% de aproveitamento: 4 × 0,6 = 2,4.
    { coachId: 'constante', seasons: [S('D', 97.2), S('D', 97.2), S('D', 97.2), S('D', 97.2), S('D', 50)] },
    // Três temporadas boas na B: 3 × 0,75 = 2,25.
    { coachId: 'tres', seasons: [S('B', 81), S('B', 81), S('B', 81)] },
  ]);
  assert.deepEqual(r.map((x) => x.coachId), ['constante', 'tres', 'cometa']);
  assert.ok(Math.abs(r[0]!.score - 2.4) < 1e-9);
  assert.equal(r[0]!.counted.length, 4); // a pior (50 pts) foi descartada
  assert.equal(r[2]!.qualified, false);
  // Desempate pela menor oscilação dos pontos por rodada.
  const t = worldCupRanking([
    { coachId: 'oscila', seasons: [1, 2, 3].map(() => ({ division: 'D' as const, points: 6, rounds: 4, roundPoints: [3, 0, 3, 0] })) },
    { coachId: 'firme', seasons: [1, 2, 3].map(() => ({ division: 'D' as const, points: 6, rounds: 4, roundPoints: [1, 1, 3, 1] })) },
  ]);
  assert.equal(t[0]!.coachId, 'firme');
  // Chave de 32: 1 × 32 e 2 só encontra 1 na final.
  const b = knockoutBracket(Array.from({ length: 32 }, (_, i) => i + 1));
  assert.deepEqual(b[0], [1, 32]);
  assert.equal(b.length, 16);
  const half = b.slice(0, 8).flat();
  assert.ok(half.includes(1) && !half.includes(2));
});

test('liga patrocinada: ranking de rentabilidade e prêmio 70/20/10', async () => {
  const { returnRanking, sponsoredPrizeSplit, flashLeagueWindow } = await import('../src/index.ts');
  const prices = { a: [100, 110, 120], b: [100, 90, 80], c: [100, 130, 120] };
  const r = returnRanking(
    [
      { id: 'tudo-a', weights: { a: 1 } },
      { id: 'meio', weights: { a: 0.5, b: 0.5 } },
      { id: 'tudo-c', weights: { c: 1 } },
    ],
    prices,
  );
  assert.deepEqual(r.map((x) => x.id), ['tudo-a', 'tudo-c', 'meio']); // empate em 20%: 'a' não teve queda
  assert.ok(Math.abs(r[0]!.ret - 0.2) < 1e-12);
  assert.ok(r[1]!.maxDrawdown > 0 && r[0]!.maxDrawdown === 0);
  assert.equal(returnRanking([{ id: 'x', weights: { c: 1 } }], prices, 1)[0]!.ret.toFixed(2), '0.30');
  const s = sponsoredPrizeSplit(1_000, 3);
  assert.deepEqual(s, { podium: [350, 210, 140], platform: 200, worldCup: 100 });
  const s4 = sponsoredPrizeSplit(1_001, 4);
  assert.equal(s4.podium.reduce((a, b) => a + b, 0) + s4.platform + s4.worldCup, 1_001);
  const w = flashLeagueWindow(new Date('2026-12-11T15:00:00Z'));
  assert.equal(w.start.toISOString(), '2026-12-11T00:00:00.000Z');
  assert.equal(w.end.toISOString(), '2026-12-11T06:00:00.000Z');
  assert.equal(w.closes.length, 6);
});

test('mata-mata final: 1º×4º e 2º×3º, final, 3º é o semifinalista de melhor campanha', async () => {
  const { seasonPlayoff, compound } = await import('../src/index.ts');
  // Dias 0–1 semifinais, 2–3 final. 4º vence o 1º; 2º vence o 3º; na final o 4º vence o 2º.
  const R: Record<string, number[]> = { a: [0.01, 0.0, 0, 0], b: [0.02, 0.01, 0.01, 0.0], c: [0.0, 0.0, 0, 0], d: [0.02, 0.0, 0.02, 0.01] };
  const r = seasonPlayoff(['a', 'b', 'c', 'd'], (club, day) => R[club]![day]!);
  assert.deepEqual(r.semis.map((t) => t.winner), ['d', 'b']);
  assert.equal(r.final.winner, 'd');
  assert.deepEqual(r.podium, ['d', 'b', 'a']); // 'a' (1º) e 'c' (3º) caíram: 'a' tem melhor campanha
  assert.ok(Math.abs(r.final.homeRet - compound([0.02, 0.01])) < 1e-12);
  // Empate no acumulado: passa quem fez a melhor campanha.
  const t = seasonPlayoff(['a', 'b', 'c', 'd'], () => 0);
  assert.deepEqual(t.podium, ['a', 'b', 'c']);
  assert.throws(() => seasonPlayoff(['a', 'b', 'c'], () => 0));
});
