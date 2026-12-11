#!/usr/bin/env bash
# Publica o Anti-Bet em https://antibet.jornadio.com (Hostinger). Uso (Git Bash): ./deploy.sh
#   web/dist   -> public_html          (app estático)
#   proxy/     -> public_html/api      (proxy da CoinGecko + assinador da demo)
# A chave fica em antibet-config.php, fora do public_html, e nunca é sobrescrita aqui.
set -euo pipefail

HOST=45.152.44.32   # usuário, porta e chave vêm do ~/.ssh/config
DOMAIN=antibet.jornadio.com
BASE="domains/$DOMAIN"

cd "$(dirname "$0")"

echo "==> Build"
(cd web && npm run build >/dev/null)

echo "==> Enviando app"
ssh "$HOST" "cd $BASE/public_html && find . -mindepth 1 -maxdepth 1 ! -name api -exec rm -rf {} +"
tar czf - -C web/dist . | ssh "$HOST" "tar xzf - -C $BASE/public_html"

echo "==> Enviando proxy"
tar czf - -C proxy cg.php demo.php ed25519.php league.php | ssh "$HOST" "mkdir -p $BASE/public_html/api && tar xzf - -C $BASE/public_html/api"
ssh "$HOST" "chmod 755 $BASE/public_html $BASE/public_html/api $BASE/public_html/assets && find $BASE/public_html -type f -exec chmod 644 {} +"

echo "==> Verificando"
curl -s -o /dev/null -w "https://$DOMAIN/ -> HTTP %{http_code}" "https://$DOMAIN/"; echo
curl -s -o /dev/null -w "https://$DOMAIN/api/cg.php -> HTTP %{http_code}" "https://$DOMAIN/api/cg.php?ep=simple_price&ids=bitcoin"; echo
curl -s -o /dev/null -w "https://$DOMAIN/api/demo.php -> HTTP %{http_code}" "https://$DOMAIN/api/demo.php?op=info"; echo
