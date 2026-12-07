#!/bin/sh
# CABINA: подключить магазин ЮKassa к сервису оплаты «CABINA Плюс» (server/pay). Запускать от root на сервере.
#
# 1) Если ещё нет — создаёт ключ сервиса оплаты к нашей базе (PAY_DB_TOKEN, роль cabina_pay: может только отмечать
#    оплаты, к другим данным доступа нет). Подписывается JWT_SECRET прямо здесь; сам JWT_SECRET никуда не уходит.
# 2) Спрашивает shopId и секретный ключ ЮKassa и режим: off — выключено, test — тестовый магазин (платить может только
#    администратор), live — настоящие деньги. Ключ вводится здесь, на сервере, и на экране не виден; в чат и в git — никогда.
# Всё записывается в /opt/cabina/.env (только для root). Применить: cd /opt/cabina && docker compose up -d pay caddy
set -eu
umask 077
ENV=${CABINA_ENV:-/opt/cabina/.env}
[ -w "$ENV" ] || { echo "нет $ENV — сначала make-env.sh" >&2; exit 1; }

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
val() { grep "^$1=" "$ENV" | tail -n 1 | cut -d= -f2- | sed "s/^'//; s/'\$//"; }

token=$(val PAY_DB_TOKEN || true)
if [ -z "$token" ]; then
  secret=$(val JWT_SECRET)
  [ -n "$secret" ] || { echo "в $ENV нет JWT_SECRET" >&2; exit 1; }
  now=$(date +%s); exp=$((now + 5 * 365 * 24 * 3600))
  head=$(printf '%s' '{"alg":"HS256","typ":"JWT"}' | b64url)
  body=$(printf '{"role":"cabina_pay","iss":"cabina","iat":%s,"exp":%s}' "$now" "$exp" | b64url)
  sig=$(printf '%s' "$head.$body" | openssl dgst -sha256 -hmac "$secret" -binary | b64url)
  token="$head.$body.$sig"
  unset secret
  echo "ключ сервиса оплаты к базе создан"
fi

printf 'Режим: test — тестовый магазин, live — настоящие деньги, off — выключить [test]: '; read -r mode; mode=${mode:-test}
case "$mode" in test|live|off) ;; *) echo "режим — test, live или off" >&2; exit 1;; esac
shop=$(val YK_SHOP_ID || true); key=$(val YK_SECRET_KEY || true)
if [ "$mode" != off ]; then
  printf 'shopId (число из «Интеграция — Ключи API»): '; read -r shop
  printf 'Секретный ключ (не виден при вводе): '; stty -echo 2>/dev/null || true; read -r key; stty echo 2>/dev/null || true; echo
  case "$shop" in ""|*[!0-9]*) echo "shopId — только цифры" >&2; exit 1;; esac
  case "$key" in
    test_*) [ "$mode" = test ] || { echo "это ключ тестового магазина (test_…), а режим — $mode" >&2; exit 1; };;
    live_*) [ "$mode" = live ] || { echo "это боевой ключ (live_…), а режим — $mode" >&2; exit 1; };;
    *) echo "секретный ключ начинается с test_ или live_" >&2; exit 1;;
  esac
  case "$key" in *[!A-Za-z0-9_-]*) echo "в ключе лишние символы — скопируйте его ещё раз" >&2; exit 1;; esac
fi

tmp=$(mktemp "$ENV.XXXXXX")
grep -v -e '^PAY_MODE=' -e '^PAY_DB_TOKEN=' -e '^YK_SHOP_ID=' -e '^YK_SECRET_KEY=' "$ENV" > "$tmp" || true
{
  echo "PAY_MODE=$mode"
  echo "PAY_DB_TOKEN=$token"
  echo "YK_SHOP_ID=$shop"
  printf "YK_SECRET_KEY='%s'\n" "$key"
} >> "$tmp"
chmod 600 "$tmp"
mv "$tmp" "$ENV"
unset key token
echo "записано (режим $mode). Применить: cd /opt/cabina && docker compose up -d pay caddy"
