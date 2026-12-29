#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE_HOST="${DEPLOY_HOST:-kolda2}"
REMOTE_WEB_DIR="/var/www/theholybible.site"
REMOTE_NGINX_CONF="/home/max/mygit/nginx-conf.d/theholybible.site.conf"

if [ ! -f "$ROOT_DIR/public/data/languages.json" ] || [ ! -d "$ROOT_DIR/public/data/ru/books" ]; then
  echo "Генерация данных для 110 языков..."
  python3 "$ROOT_DIR/scripts/build_data.py" --gzip
fi

echo "Синхронизация файлов сайта на $REMOTE_HOST:$REMOTE_WEB_DIR ..."
rsync -az --delete --exclude=/j2me/ --exclude=/pdf/ --stats \
  "$ROOT_DIR/public/" \
  "$REMOTE_HOST:$REMOTE_WEB_DIR/"

echo "Обновление конфигурации Nginx на $REMOTE_HOST ..."
scp -q "$ROOT_DIR/nginx/theholybible.site.conf" "$REMOTE_HOST:$REMOTE_NGINX_CONF"
ssh "$REMOTE_HOST" "docker exec nginx nginx -t && docker exec nginx nginx -s reload"

echo "Проверка доступности ..."
curl -fsSI "https://theholybible.site/" | head -n 5
curl -fsSI "https://theholybible.site/privacy.html" | head -n 5
curl -fsSI "https://theholybible.site/ru/43/3" | head -n 5
echo "Деплой завершён успешно!"
