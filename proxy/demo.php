<?php
// Assinante da carteira patrocinadora da demo (devnet).
// A chave fica só no servidor (antibet-config.php, fora da pasta pública). O navegador monta as
// transações da temporada e pede a assinatura; este script só assina o que passa numa lista fechada:
// - instruções do programa Anti-Bet (create_league, deposit, accrue_yield, lend, repay, settle, payout, withdraw) e
//   transferências do System Program;
// - todo depósito é em nome da patrocinadora ou de um dos 27 bots, cujas chaves também só existem aqui;
// - transferências só saem dos bots e só voltam para a patrocinadora;
// - principal e yield limitados, e teto de temporadas por IP e por dia.
// Assim ninguém consegue tirar SOL da patrocinadora para uma carteira própria.
//
// GET  /api/demo.php?op=info  -> { sponsor, bots[27] }       (chaves públicas em base64)
// POST /api/demo.php?op=sign  { message: base64 }            -> { signatures: [{ pubkey, signature }] }
declare(strict_types=1);
require __DIR__ . '/ed25519.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('X-Content-Type-Options: nosniff');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') exit;

function fail(int $code, string $msg): never
{
    http_response_code($code);
    echo json_encode(['error' => $msg]);
    exit;
}

$configFile = null;
foreach ([__DIR__ . '/../../antibet-config.php', __DIR__ . '/../antibet-config.php'] as $c) {
    if (is_file($c)) { $configFile = $c; break; }
}
$config = $configFile ? require $configFile : [];
$seedHex = (string)($config['demo_sponsor_seed'] ?? getenv('DEMO_SPONSOR_SEED') ?: '');
if (!preg_match('/^[0-9a-f]{64}$/', $seedHex)) fail(503, 'Patrocinadora da demo não configurada');
$dataDir = $config['cache_dir'] ?? (sys_get_temp_dir() . '/antibet-cg-cache');

const PROGRAM_ID = 'eb4b5b28d47d590da8717fc2a38f9a465bb1c236b826825d3b73f650b1acb95a';
const SYSTEM_PROGRAM = '0000000000000000000000000000000000000000000000000000000000000000';
const DISC = [
    'create_league' => '81e546c94039b4a4',
    'deposit' => 'f223c68952e1f2b6',
    'accrue_yield' => 'f31c5141afb20570',
    'settle' => 'af2ab957908366d4',
    'withdraw' => 'b712469c946da122',
    'lend' => '59224ba87a2fb92d',
    'repay' => 'ea674352d0eadba6',
    'payout' => '958cc2ecaebd06ef',
];
const MAX_PRINCIPAL = 100_000_000;   // 0,1 SOL por jogador
const MAX_YIELD = 20_000_000;        // 0,02 SOL de yield simulado por liga (20 clubes × 0,1 SOL, 7% a.a., 38 dias)
const MAX_IX = 12;
const PER_IP_HOUR = 5;               // temporadas por IP por hora (cada uma consome juros da financeira)
const PER_DAY = 40;                  // temporadas por dia, no total

// Chaves: a patrocinadora e 27 bots derivados dela (os outros clubes de uma liga de 28;
// determinísticos, nunca saem do servidor).
const BOTS = 27;
$seeds = [hex2bin($seedHex)];
for ($i = 1; $i <= BOTS; $i++) $seeds[] = hash('sha256', $seeds[0] . "antibet-demo-bot-$i", true);
$keys = [];  // pubkey (binário) => semente
foreach ($seeds as $s) $keys[Ed25519::publicKey($s)] = $s;
$pubkeys = array_keys($keys);
$sponsor = $pubkeys[0];
$bots = array_slice($pubkeys, 1);

$op = $_GET['op'] ?? '';
if ($op === 'info') {
    echo json_encode(['sponsor' => base64_encode($sponsor), 'bots' => array_map('base64_encode', $bots)]);
    exit;
}
if ($op !== 'sign' || ($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail(400, 'Use op=info ou POST op=sign');

$body = json_decode((string)file_get_contents('php://input'), true);
$msg = base64_decode((string)($body['message'] ?? ''), true);
if ($msg === false || strlen($msg) < 100 || strlen($msg) > 1232) fail(400, 'Mensagem inválida');

// ---------------------------------------------------------------- leitura da mensagem (formato legado)

$pos = 0;
$byte = function () use ($msg, &$pos): int {
    if ($pos >= strlen($msg)) fail(400, 'Mensagem truncada');
    return ord($msg[$pos++]);
};
$bytes = function (int $n) use ($msg, &$pos): string {
    if ($pos + $n > strlen($msg)) fail(400, 'Mensagem truncada');
    $s = substr($msg, $pos, $n);
    $pos += $n;
    return $s;
};
$compact = function () use ($byte): int {
    $v = 0;
    for ($shift = 0; $shift < 21; $shift += 7) {
        $b = $byte();
        $v |= ($b & 0x7f) << $shift;
        if (!($b & 0x80)) return $v;
    }
    fail(400, 'compact-u16 inválido');
};
$u64 = fn (string $data, int $off): int => unpack('P', substr($data, $off, 8))[1];

$numSigners = $byte();
if ($numSigners & 0x80) fail(400, 'Só transações legadas');
$byte();
$byte();
$nKeys = $compact();
if ($nKeys < 2 || $nKeys > 32) fail(400, 'Contas demais');
$accounts = [];
for ($i = 0; $i < $nKeys; $i++) $accounts[] = $bytes(32);
$bytes(32); // blockhash recente
$nIx = $compact();
if ($nIx < 1 || $nIx > MAX_IX) fail(400, 'Instruções demais');

if ($accounts[0] !== $sponsor) fail(403, 'A patrocinadora precisa pagar a taxa');
$signers = array_slice($accounts, 0, $numSigners);
foreach ($signers as $s) if (!isset($keys[$s])) fail(403, 'Assinante desconhecido');

$ours = fn (string $k): bool => isset($keys[$k]);
$isBot = fn (string $k): bool => in_array($k, $bots, true);
$createsLeague = false;

for ($n = 0; $n < $nIx; $n++) {
    $prog = $accounts[$byte()] ?? fail(400, 'Programa inválido');
    $na = $compact();
    $acc = [];
    for ($i = 0; $i < $na; $i++) $acc[] = $accounts[$byte()] ?? fail(400, 'Conta inválida');
    $data = $bytes($compact());

    if (bin2hex($prog) === SYSTEM_PROGRAM) {
        // Só transferência (índice 2) de um bot de volta para a patrocinadora.
        if (strlen($data) !== 12 || unpack('V', substr($data, 0, 4))[1] !== 2) fail(403, 'Só transferências');
        if (count($acc) < 2 || !$isBot($acc[0]) || $acc[1] !== $sponsor) fail(403, 'Transferência fora da regra');
        continue;
    }
    if (bin2hex($prog) !== PROGRAM_ID) fail(403, 'Programa não permitido');
    $name = array_search(bin2hex(substr($data, 0, 8)), DISC, true);
    if ($name === false || count($acc) < 1) fail(403, 'Instrução não permitida');

    switch ($name) {
        case 'create_league': // league_id u64, division u8, principal u64, max_players u8, end_ts i64
            if (strlen($data) !== 8 + 8 + 1 + 8 + 1 + 8 || $acc[0] !== $sponsor) fail(403, 'create_league fora da regra');
            if ($u64($data, 17) > MAX_PRINCIPAL) fail(403, 'Principal acima do limite');
            $createsLeague = true;
            break;
        case 'deposit': // owner pubkey
            if (strlen($data) !== 40 || $acc[0] !== $sponsor || !$ours(substr($data, 8, 32))) fail(403, 'Depósito fora da regra');
            break;
        case 'accrue_yield': // amount u64
            if (strlen($data) !== 16 || $acc[0] !== $sponsor || $u64($data, 8) > MAX_YIELD) fail(403, 'Yield fora da regra');
            break;
        case 'settle':
            if ($acc[0] !== $sponsor) fail(403, 'Settle fora da regra');
            break;
        case 'withdraw':
            if (!$ours($acc[0])) fail(403, 'Saque fora da regra');
            break;
        case 'payout': // a plataforma paga o jogador: o dinheiro vai sempre ao dono gravado na conta Player
        case 'lend':  // a liga (criada pela patrocinadora) empresta o principal à financeira
        case 'repay': // a financeira devolve principal + juros calculados pelo programa
            if ($acc[0] !== $sponsor) fail(403, "$name fora da regra");
            break;
    }
}
if ($pos !== strlen($msg)) fail(400, 'Bytes sobrando na mensagem');

// ---------------------------------------------------------------- limite de uso (por temporada criada)

if ($createsLeague) {
    if (!is_dir($dataDir)) @mkdir($dataDir, 0700, true);
    $fh = fopen("$dataDir/demo-usage.json", 'c+');
    if (!$fh || !flock($fh, LOCK_EX)) fail(503, 'Tente de novo');
    $usage = json_decode((string)stream_get_contents($fh), true) ?: [];
    $now = time();
    $day = gmdate('Y-m-d');
    if (($usage['day'] ?? '') !== $day) $usage = ['day' => $day, 'count' => 0, 'ips' => []];
    $ip = hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? '')); // não guarda o IP em claro
    $recent = array_values(array_filter($usage['ips'][$ip] ?? [], fn ($t) => $t > $now - 3600));
    if (count($recent) >= PER_IP_HOUR || $usage['count'] >= PER_DAY) {
        flock($fh, LOCK_UN);
        fail(429, 'Limite de temporadas da demo atingido. Conecte sua carteira devnet ou tente mais tarde.');
    }
    $recent[] = $now;
    $usage['ips'][$ip] = $recent;
    $usage['count']++;
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($usage));
    flock($fh, LOCK_UN);
    fclose($fh);
}

// ---------------------------------------------------------------- assinaturas

$out = [];
foreach ($signers as $s) $out[] = ['pubkey' => base64_encode($s), 'signature' => base64_encode(Ed25519::sign($msg, $keys[$s]))];
echo json_encode(['signatures' => $out]);
