<?php
// Liga compartilhada da demo: perfis (nome do time + escalação), membros de cada liga aberta,
// trava de quem fecha a temporada e o resultado final para os outros jogadores verem.
//
// GET  /api/league.php?op=state&address=<base58>
// POST /api/league.php  { op, auth: { address, signed, signature }, ... }
//   op = profile  { team, lineup }          nome do time e escalação
//   op = register { tier, leagueId }        registra um cofre novo como a liga aberta da faixa
//   op = join     { leagueId, tx }          entra na liga (depois do depósito on-chain)
//   op = claim    { leagueId }              trava a liga para fechar; devolve as escalações
//   op = release  { leagueId }              desfaz a trava (o fechamento falhou)
//   op = close    { leagueId, result }      grava o resultado
//
// `auth` é o login da carteira (mensagem "Sign in to Anti-Bet" assinada): o servidor confere a
// assinatura Ed25519 e que a mensagem cita o endereço. Nada aqui move dinheiro; o on-chain é a
// fonte da verdade para depósitos e pagamentos.
declare(strict_types=1);
require __DIR__ . '/ed25519.php';

header('Content-Type: application/json');
header('Cache-Control: no-store');

function out(int $code, array $body): never
{
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

const TIERS = ['10', '50', '200'];
const MAX_MEMBERS = 28;
const CLAIM_TTL = 15 * 60;          // trava de fechamento expira se o fechador sumir
const AUTH_MAX_AGE = 30 * 86400;    // login vale 30 dias

$configFile = null;
foreach ([__DIR__ . '/../../antibet-config.php', __DIR__ . '/../antibet-config.php'] as $c) {
    if (is_file($c)) { $configFile = $c; break; }
}
$config = $configFile ? require $configFile : [];
$dataDir = $config['cache_dir'] ?? (sys_get_temp_dir() . '/antibet-cg-cache');
if (!is_dir($dataDir)) @mkdir($dataDir, 0700, true);

function b58decode(string $s): ?string
{
    $alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    $n = '0';
    for ($i = 0; $i < strlen($s); $i++) {
        $p = strpos($alphabet, $s[$i]);
        if ($p === false) return null;
        $n = bcadd(bcmul($n, '58'), (string)$p);
    }
    $bytes = '';
    while (bccomp($n, '0') > 0) {
        $bytes = chr((int)bcmod($n, '256')) . $bytes;
        $n = bcdiv($n, '256', 0);
    }
    for ($i = 0; $i < strlen($s) && $s[$i] === '1'; $i++) $bytes = "\0" . $bytes;
    return $bytes;
}

/** Abre o estado com trava exclusiva; `$fn` recebe e devolve o estado. */
function withState(string $dir, callable $fn): array
{
    $fh = fopen("$dir/league.json", 'c+');
    if (!$fh) out(500, ['error' => 'Armazenamento indisponível']);
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    $state = $raw ? (json_decode($raw, true) ?: []) : [];
    $state += ['profiles' => [], 'leagues' => [], 'open' => [], 'auth' => []];
    [$state, $reply] = $fn($state);
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    flock($fh, LOCK_UN);
    fclose($fh);
    return $reply;
}

function readState(string $dir): array
{
    $raw = @file_get_contents("$dir/league.json");
    $state = $raw ? (json_decode($raw, true) ?: []) : [];
    return $state + ['profiles' => [], 'leagues' => [], 'open' => [], 'auth' => []];
}

/** Confere o login da carteira; devolve o endereço base58. */
function authAddress(array $auth, array &$state): string
{
    $address = (string)($auth['address'] ?? '');
    $signed = base64_decode((string)($auth['signed'] ?? ''), true);
    $sig = base64_decode((string)($auth['signature'] ?? ''), true);
    if (!preg_match('/^[1-9A-HJ-NP-Za-km-z]{32,44}$/', $address) || $signed === false || $sig === false) out(401, ['error' => 'Login inválido']);
    if (strlen($signed) > 2048) out(401, ['error' => 'Login inválido']);
    if (strpos($signed, $address) === false || stripos($signed, 'Anti-Bet') === false) out(401, ['error' => 'Mensagem de login não confere']);
    if (preg_match('/Issued At: ([0-9T:.\-Z]+)/', $signed, $m)) {
        $t = strtotime($m[1]);
        if ($t === false || $t < time() - AUTH_MAX_AGE) out(401, ['error' => 'Login expirado: entre de novo']);
    }
    $key = hash('sha256', $sig . $signed);
    if (($state['auth'][$key] ?? null) === $address) return $address;
    $pub = b58decode($address);
    if ($pub === null || strlen($pub) !== 32 || !Ed25519::verify($sig, $signed, $pub)) out(401, ['error' => 'Assinatura de login inválida']);
    $state['auth'][$key] = $address;
    if (count($state['auth']) > 2000) $state['auth'] = array_slice($state['auth'], -1000, null, true);
    return $address;
}

function memberView(array $state, string $address, bool $lineup = false): array
{
    $p = $state['profiles'][$address] ?? [];
    $v = ['address' => $address, 'team' => $p['team'] ?? null];
    if ($lineup) $v['lineup'] = $p['lineup'] ?? null;
    return $v;
}

function leagueView(array $state, array $l, bool $lineups = false): array
{
    $closer = $l['closer'] ?? null;
    return [
        'id' => $l['id'],
        'tier' => $l['tier'],
        'status' => $l['status'],
        'members' => array_map(fn ($a) => memberView($state, $a, $lineups), $l['members']),
        'closer' => $closer ? memberView($state, $closer) : null,
        'result' => $l['result'] ?? null,
    ];
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $state = readState($dataDir);
    $address = (string)($_GET['address'] ?? '');
    $open = [];
    foreach (TIERS as $t) {
        $id = $state['open'][$t] ?? null;
        if ($id && isset($state['leagues'][$id])) $open[$t] = leagueView($state, $state['leagues'][$id]);
    }
    $mine = null;
    $last = null;
    foreach ($state['leagues'] as $l) {
        if (!in_array($address, $l['members'], true)) continue;
        if ($l['status'] !== 'closed') $mine = leagueView($state, $l);
        elseif (!$last || ($l['closedAt'] ?? 0) > ($last['closedAt'] ?? 0)) $last = $l;
    }
    out(200, [
        'profile' => $address !== '' ? ($state['profiles'][$address] ?? null) : null,
        'open' => (object)$open,
        'mine' => $mine,
        'last' => $last ? leagueView($state, $last) : null,
    ]);
}

if ($method !== 'POST') out(405, ['error' => 'Método não suportado']);
$body = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($body)) out(400, ['error' => 'JSON inválido']);
$op = (string)($body['op'] ?? '');

$reply = withState($dataDir, function (array $state) use ($body, $op) {
    $me = authAddress((array)($body['auth'] ?? []), $state);
    $leagueId = preg_replace('/[^0-9]/', '', (string)($body['leagueId'] ?? ''));
    $league = $leagueId !== '' ? ($state['leagues'][$leagueId] ?? null) : null;

    switch ($op) {
        case 'profile': {
            $team = trim(strip_tags((string)($body['team'] ?? '')));
            $team = preg_replace('/\s+/u', ' ', $team);
            if (mb_strlen($team) < 2 || mb_strlen($team) > 28) out(400, ['error' => 'O nome do time precisa ter de 2 a 28 caracteres']);
            $lineup = $body['lineup'] ?? null;
            if ($lineup !== null && strlen(json_encode($lineup)) > 6000) out(400, ['error' => 'Escalação grande demais']);
            $prev = $state['profiles'][$me] ?? [];
            $state['profiles'][$me] = ['team' => $team, 'lineup' => $lineup ?? ($prev['lineup'] ?? null), 't' => time()];
            return [$state, ['ok' => true, 'profile' => $state['profiles'][$me]]];
        }
        case 'register': {
            $tier = (string)($body['tier'] ?? '');
            if (!in_array($tier, TIERS, true) || $leagueId === '') out(400, ['error' => 'Faixa ou liga inválida']);
            $cur = $state['open'][$tier] ?? null;
            $curL = $cur ? ($state['leagues'][$cur] ?? null) : null;
            // Já existe liga aberta com vaga: o cliente usa essa (o cofre novo fica vazio).
            if ($curL && $curL['status'] === 'open' && count($curL['members']) < MAX_MEMBERS) return [$state, ['leagueId' => $cur]];
            $state['leagues'][$leagueId] = ['id' => $leagueId, 'tier' => $tier, 'created' => time(), 'members' => [], 'status' => 'open'];
            $state['open'][$tier] = $leagueId;
            return [$state, ['leagueId' => $leagueId]];
        }
        case 'join': {
            if (!$league || $league['status'] !== 'open') out(409, ['error' => 'Esta liga não aceita mais jogadores']);
            if (!in_array($me, $league['members'], true)) {
                if (count($league['members']) >= MAX_MEMBERS) out(409, ['error' => 'Liga cheia']);
                $league['members'][] = $me;
            }
            if (count($league['members']) >= MAX_MEMBERS && ($state['open'][$league['tier']] ?? null) === $leagueId) unset($state['open'][$league['tier']]);
            $state['leagues'][$leagueId] = $league;
            return [$state, ['ok' => true, 'league' => leagueView($state, $league)]];
        }
        case 'claim': {
            if (!$league || !in_array($me, $league['members'], true)) out(403, ['error' => 'Você não está nesta liga']);
            $stale = $league['status'] === 'closing' && time() - ($league['claimT'] ?? 0) > CLAIM_TTL;
            if ($league['status'] === 'open' || $stale || ($league['status'] === 'closing' && ($league['closer'] ?? '') === $me)) {
                $league['status'] = 'closing';
                $league['closer'] = $me;
                $league['claimT'] = time();
                if (($state['open'][$league['tier']] ?? null) === $leagueId) unset($state['open'][$league['tier']]);
                $state['leagues'][$leagueId] = $league;
                return [$state, ['ok' => true, 'league' => leagueView($state, $league, true)]];
            }
            return [$state, ['ok' => false, 'league' => leagueView($state, $league)]];
        }
        case 'release': {
            if (!$league || ($league['closer'] ?? '') !== $me || $league['status'] !== 'closing') out(409, ['error' => 'Nada a liberar']);
            $league['status'] = 'open';
            unset($league['closer'], $league['claimT']);
            $state['leagues'][$leagueId] = $league;
            return [$state, ['ok' => true]];
        }
        case 'close': {
            if (!$league || ($league['closer'] ?? '') !== $me) out(403, ['error' => 'Só quem fechou a liga grava o resultado']);
            $result = $body['result'] ?? null;
            if (!is_array($result) || strlen(json_encode($result)) > 60000) out(400, ['error' => 'Resultado inválido']);
            $league['status'] = 'closed';
            $league['closedAt'] = time();
            $league['result'] = $result;
            $state['leagues'][$leagueId] = $league;
            return [$state, ['ok' => true]];
        }
    }
    out(400, ['error' => 'Operação desconhecida']);
});
out(200, $reply);
