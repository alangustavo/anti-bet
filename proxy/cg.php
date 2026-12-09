<?php
// Proxy da CoinGecko para o Anti-Bet.
// - Lista fechada de endpoints e parâmetros validados: o proxy não gasta créditos com pedidos arbitrários.
// - Cache em arquivo por endpoint: com qualquer número de visitantes, no máximo ~1 chamada por TTL.
// - A chave fica em antibet-config.php FORA da pasta pública (um nível acima), nunca no navegador.
//
// Uso: /api/cg.php?ep=simple_price&ids=bitcoin,solana
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('X-Content-Type-Options: nosniff');

$configFile = null;
foreach ([__DIR__ . '/../../antibet-config.php', __DIR__ . '/../antibet-config.php'] as $c) {
    if (is_file($c)) { $configFile = $c; break; }
}
$config = $configFile ? require $configFile : [];
$key = $config['coingecko_key'] ?? getenv('COINGECKO_API_KEY') ?: '';
$base = 'https://pro-api.coingecko.com/api/v3';
$cacheDir = $config['cache_dir'] ?? (sys_get_temp_dir() . '/antibet-cg-cache');

function fail(int $code, string $msg): never {
    http_response_code($code);
    echo json_encode(['error' => $msg]);
    exit;
}

/** Lista de ids/endereços separados por vírgula, com limite de itens. */
function list_param(string $name, int $max, string $pattern): string {
    $raw = (string)($_GET[$name] ?? '');
    $items = array_values(array_filter(array_map('trim', explode(',', $raw)), 'strlen'));
    if (!$items) fail(400, "Parâmetro $name obrigatório");
    if (count($items) > $max) fail(400, "Máximo de $max itens em $name");
    foreach ($items as $i) if (!preg_match($pattern, $i)) fail(400, "Valor inválido em $name");
    sort($items);
    return implode(',', $items);
}

function one_param(string $name, string $pattern, ?string $default = null): string {
    $v = (string)($_GET[$name] ?? $default ?? '');
    if (!preg_match($pattern, $v)) fail(400, "Parâmetro $name inválido");
    return $v;
}

const ID = '/^[a-z0-9][a-z0-9\-\.]{0,80}$/';
const ADDR = '/^[1-9A-HJ-NP-Za-km-z]{32,44}$/';

$ep = (string)($_GET['ep'] ?? '');
switch ($ep) {
    case 'simple_price': // preços ao vivo do amistoso
        $path = '/simple/price';
        $q = ['ids' => list_param('ids', 60, ID), 'vs_currencies' => 'usd', 'include_24hr_change' => 'true', 'precision' => 'full'];
        $ttl = 10;
        break;
    case 'markets': // universo da rodada: Top 100 / categorias (ações tokenizadas, AI, DePIN, RWA...)
        $path = '/coins/markets';
        $q = ['vs_currency' => 'usd', 'per_page' => one_param('per_page', '/^(50|100|250)$/', '100'),
              'page' => one_param('page', '/^[1-4]$/', '1'), 'price_change_percentage' => '24h,7d', 'sparkline' => 'true'];
        if (isset($_GET['category'])) $q['category'] = one_param('category', ID);
        if (isset($_GET['ids'])) $q['ids'] = list_param('ids', 100, ID);
        $ttl = 120;
        break;
    case 'ohlc': // velas diárias reais para o simulador e a sparkline do scout
        $id = one_param('id', ID);
        $path = "/coins/$id/ohlc";
        $q = ['vs_currency' => 'usd', 'days' => one_param('days', '/^(1|7|14|30|90|180)$/', '90'), 'interval' => one_param('interval', '/^(daily|hourly)$/', 'daily')];
        $ttl = 3600;
        break;
    case 'market_chart': // série de 5 min das últimas 24h: replay do Amistoso Turbo
        $id = one_param('id', ID);
        $path = "/coins/$id/market_chart";
        $q = ['vs_currency' => 'usd', 'days' => '1'];
        $ttl = 300;
        break;
    case 'trending_pools':
        $path = '/onchain/networks/solana/trending_pools';
        $q = ['page' => one_param('page', '/^[1-5]$/', '1'), 'include' => 'base_token'];
        $ttl = 120;
        break;
    case 'new_pools':
        $path = '/onchain/networks/solana/new_pools';
        $q = ['page' => one_param('page', '/^[1-5]$/', '1'), 'include' => 'base_token'];
        $ttl = 120;
        break;
    case 'token_price': // preço ao vivo dos tokens da cauda longa (por endereço)
        $addrs = list_param('addresses', 30, ADDR);
        $path = "/onchain/simple/networks/solana/token_price/$addrs";
        $q = ['include_24hr_price_change' => 'true'];
        $ttl = 10;
        break;
    case 'pool_ohlcv':
        $pool = one_param('pool', ADDR);
        $tf = one_param('timeframe', '/^(day|hour|minute)$/', 'day');
        $path = "/onchain/networks/solana/pools/$pool/ohlcv/$tf";
        $q = ['limit' => one_param('limit', '/^([1-9]|[1-9][0-9]|1[0-9][0-9]|200)$/', '60'), 'currency' => 'usd'];
        $ttl = $tf === 'day' ? 3600 : 60;
        break;
    default:
        fail(404, 'Endpoint não suportado');
}

$url = $base . $path . '?' . http_build_query($q);
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0700, true);
$cacheFile = $cacheDir . '/' . sha1($url) . '.json';

if (is_file($cacheFile) && time() - filemtime($cacheFile) < $ttl) {
    header('X-Cache: HIT');
    header("Cache-Control: public, max-age=$ttl");
    readfile($cacheFile);
    exit;
}

if ($key === '') fail(500, 'Chave da CoinGecko não configurada');

$lock = fopen($cacheFile . '.lock', 'c');
if ($lock) flock($lock, LOCK_EX);
// Outro processo pode ter preenchido o cache enquanto esperávamos o lock.
clearstatcache(true, $cacheFile);
if (is_file($cacheFile) && time() - filemtime($cacheFile) < $ttl) {
    header('X-Cache: HIT');
    readfile($cacheFile);
    exit;
}

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 20,
    CURLOPT_HTTPHEADER => ["x-cg-pro-api-key: $key", 'accept: application/json'],
]);
$body = curl_exec($ch);
$status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
curl_close($ch);

if ($body === false || $status !== 200) {
    // Rate limit ou falha: serve o último cache, mesmo vencido, para a demo não parar.
    if (is_file($cacheFile)) {
        header('X-Cache: STALE');
        readfile($cacheFile);
        exit;
    }
    fail($status === 429 ? 429 : 502, "CoinGecko respondeu $status");
}

file_put_contents($cacheFile, $body, LOCK_EX);
header('X-Cache: MISS');
header("Cache-Control: public, max-age=$ttl");
echo $body;
