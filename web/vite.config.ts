import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

/**
 * Em desenvolvimento, /api/cg.php é servido aqui mesmo, com a mesma interface do proxy PHP
 * da Hostinger (proxy/cg.php). A chave vem do .env da raiz e nunca vai para o bundle.
 */
function devCoinGecko(key: string): Plugin {
  const cache = new Map<string, { t: number; body: string }>();
  const routes: Record<string, (q: URLSearchParams) => [string, Record<string, string>, number]> = {
    simple_price: (q) => ['/simple/price', { ids: q.get('ids')!, vs_currencies: 'usd', include_24hr_change: 'true', precision: 'full' }, 10],
    markets: (q) => [
      '/coins/markets',
      {
        vs_currency: 'usd', per_page: q.get('per_page') ?? '100', page: q.get('page') ?? '1',
        price_change_percentage: '24h,7d', sparkline: 'true',
        ...(q.get('category') ? { category: q.get('category')! } : {}),
        ...(q.get('ids') ? { ids: q.get('ids')! } : {}),
      },
      120,
    ],
    ohlc: (q) => [`/coins/${q.get('id')}/ohlc`, { vs_currency: 'usd', days: q.get('days') ?? '90', interval: q.get('interval') ?? 'daily' }, 3600],
    market_chart: (q) => [`/coins/${q.get('id')}/market_chart`, { vs_currency: 'usd', days: '1' }, 300],
    trending_pools: (q) => ['/onchain/networks/solana/trending_pools', { page: q.get('page') ?? '1', include: 'base_token' }, 120],
    new_pools: (q) => ['/onchain/networks/solana/new_pools', { page: q.get('page') ?? '1', include: 'base_token' }, 120],
    token_price: (q) => [`/onchain/simple/networks/solana/token_price/${q.get('addresses')}`, { include_24hr_price_change: 'true' }, 10],
  };
  return {
    name: 'dev-coingecko',
    configureServer(server) {
      server.middlewares.use('/api/cg.php', async (req, res) => {
        const q = new URL(req.url ?? '', 'http://x').searchParams;
        const route = routes[q.get('ep') ?? ''];
        res.setHeader('Content-Type', 'application/json');
        if (!route) {
          res.statusCode = 404;
          res.end('{"error":"Endpoint não suportado"}');
          return;
        }
        const [path, params, ttl] = route(q);
        const url = `https://pro-api.coingecko.com/api/v3${path}?${new URLSearchParams(params)}`;
        const hit = cache.get(url);
        if (hit && Date.now() - hit.t < ttl * 1000) {
          res.end(hit.body);
          return;
        }
        const r = await fetch(url, { headers: { 'x-cg-pro-api-key': key } });
        const body = await r.text();
        if (r.ok) cache.set(url, { t: Date.now(), body });
        res.statusCode = r.status;
        res.end(body);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '');
  return {
    plugins: [react(), devCoinGecko(env.COINGECKO_API_KEY ?? '')],
    base: './',
    resolve: { alias: { '@engine': fileURLToPath(new URL('../engine/src/index.ts', import.meta.url)) } },
    define: { 'process.env': {} },
    // Assinador da demo: rode `php -S 127.0.0.1:8787 -t proxy` com DEMO_SPONSOR_SEED no ambiente.
    server: { host: true, port: 5173, proxy: { '/api/demo.php': { target: 'http://127.0.0.1:8787', rewrite: (p) => p.replace(/^\/api/, '') }, '/api/league.php': { target: 'http://127.0.0.1:8787', rewrite: (p) => p.replace(/^\/api/, '') } } },
    build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  };
});
