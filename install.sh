#!/usr/bin/env bash
# Установка BChat на сервер (Ubuntu/Debian): bash install.sh
# Повторный запуск обновляет сайт, пользователи и переписки сохраняются.
set -euo pipefail
SELF="$(readlink -f "$0")"
[ "$(id -u)" = 0 ] || exec sudo bash "$SELF" "$@"
APP=/opt/bchat
REPO=https://github.com/DmitryBloomberg/BChat.git
SRC="$(dirname "$SELF")"
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
die() { echo "Ошибка: $*" >&2; exit 1; }
command -v apt-get >/dev/null || die "нужен сервер на Ubuntu или Debian"

# ---------- вопросы ----------
OLD_DOMAIN="$(cat "$APP/.domain" 2>/dev/null || true)"
OLD_KEY="$(sed -n 's/^SMARTAPI_KEY=//p' "$APP/.env" 2>/dev/null || true)"
read -rsp "Токен SmartAPI (не отображается${OLD_KEY:+, Enter = оставить прежний}): " KEY; echo
KEY="$(printf '%s' "${KEY:-$OLD_KEY}" | tr -d '[:space:]')"
[ -n "$KEY" ] || die "токен пустой"
read -rp "Домен сайта${OLD_DOMAIN:+ [$OLD_DOMAIN]} (например ai.butovsky.xyz): " DOMAIN
DOMAIN="$(printf '%s' "${DOMAIN:-$OLD_DOMAIN}" | tr -d '[:space:]' | tr 'A-Z' 'a-z' | sed -E 's#^https?://##; s#/.*##')"
[[ "$DOMAIN" =~ ^([a-z0-9-]+\.)+[a-z0-9-]+$ ]] || die "неверный домен: $DOMAIN"

# ---------- программы ----------
if command -v ss >/dev/null && ss -ltnp | grep -E ':(80|443)\s' | grep -qv nginx; then
  ss -ltnp | grep -E ':(80|443)\s'
  die "порт 80 или 443 занят не системным nginx (Apache или Docker)"
fi
apt-get update
apt-get install -y curl git ca-certificates iproute2 nginx certbot python3-certbot-nginx
major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
if [ "$(major)" -lt 20 ]; then
  if command -v node >/dev/null; then
    read -rp "На сервере старый Node.js $(node -v). Обновить до 22? Это может задеть другие проекты на Node [y/N]: " a
    [ "$a" = y ] || die "нужен Node.js 20 или новее"
  fi
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
[ "$(major)" -ge 20 ] || die "не удалось установить Node.js 20+"
NODE="$(command -v node)"

# ---------- сборка ----------
if [ ! -f "$SRC/web/web.js" ]; then
  SRC=/opt/bchat-src
  if [ -d "$SRC/.git" ]; then git -C "$SRC" pull --ff-only; else git clone "$REPO" "$SRC"; fi
fi
(cd "$SRC/web" && npm ci --no-audit --no-fund && node supertonic/download-model.cjs)
(cd "$SRC/web/app" && npm install --no-audit --no-fund && GENERATE_SOURCEMAP=false npm run build)

id bchat >/dev/null 2>&1 || useradd --system --home-dir "$APP" --shell /usr/sbin/nologin bchat
mkdir -p "$APP/data"
rm -rf "$APP/web"
cp -a "$SRC/web" "$APP/web"
[ -f "$APP/data/db.json" ] || [ ! -d "$SRC/data" ] || cp -a "$SRC/data/." "$APP/data/"

# сервер слушает только изнутри, cookie по HTTPS получает флаг Secure
sed -i \
  -e 's/}).listen(PORT, () =>/}).listen(PORT, process.env.HOST, () =>/' \
  -e "s/Path=\/; Max-Age=2592000\`/Path=\/; Max-Age=2592000\${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}\`/" \
  "$APP/web/web.js"

# ---------- настройки ----------
PORT="$(sed -n 's/^PORT=//p' "$APP/.env" 2>/dev/null | tail -n1 || true)"
REG="$(sed -n 's/^ALLOW_REGISTRATION=//p' "$APP/.env" 2>/dev/null | tail -n1 || true)"
if [ -z "$PORT" ]; then
  PORT=3000
  while ss -ltn | grep -qE ":$PORT\s"; do PORT=$((PORT + 1)); done
fi
REG="${REG:-1}"
printf 'SMARTAPI_KEY=%s\nSMARTAPI_URL=https://smartapi.pro/v1\nPORT=%s\nALLOW_REGISTRATION=%s\n' "$KEY" "$PORT" "$REG" > "$APP/.env"
echo "$DOMAIN" > "$APP/.domain"
chown -R root:root "$APP"
chmod 755 "$APP"
chmod -R a+rX "$APP/web"
chown -R bchat:bchat "$APP/data"
chmod 700 "$APP/data"
chown root:bchat "$APP/.env"
chmod 640 "$APP/.env"

cat > /etc/systemd/system/bchat.service <<EOF
[Unit]
Description=BChat
After=network.target

[Service]
User=bchat
WorkingDirectory=$APP
Environment=HOST=127.0.0.1
ExecStart=$NODE $APP/web/web.js
Restart=always

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable bchat
systemctl restart bchat

# ---------- nginx: отдельный конфиг, чужие сайты не трогаем ----------
if [ -d /etc/nginx/sites-enabled ]; then
  DIR=/etc/nginx/sites-available; CONF="$DIR/zz-$DOMAIN"; LINK="/etc/nginx/sites-enabled/zz-$DOMAIN"
else
  DIR=/etc/nginx/conf.d; CONF="$DIR/zz-$DOMAIN.conf"; LINK=""
fi
# убираем свой конфиг от прежнего домена
for f in "$DIR"/zz-*; do
  [ -f "$f" ] && [ "$f" != "$CONF" ] && grep -q 'zone=bchat_auth' "$f" || continue
  rm -f "$f" "/etc/nginx/sites-enabled/$(basename "$f")"
done
if [ ! -f "$CONF" ]; then
  V6=""; [ ! -s /proc/net/if_inet6 ] || V6="listen [::]:80;"
  cat > "$CONF" <<EOF
limit_req_zone \$binary_remote_addr zone=bchat_auth:1m rate=10r/m;

server {
    listen 80;
    $V6
    server_name $DOMAIN;
    client_max_body_size 40m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 310s;
    }

    location ~ ^/api/(login|register)\$ {
        limit_req zone=bchat_auth burst=5 nodelay;
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
fi
[ -z "$LINK" ] || ln -sfn "$CONF" "$LINK"
if ! nginx -t; then
  if [ -n "$LINK" ]; then rm -f "$LINK"; else mv "$CONF" "$CONF.broken"; fi
  die "nginx не принял конфиг; он отключён, другие сайты не затронуты"
fi
systemctl enable --now nginx
systemctl reload nginx
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow 80/tcp; ufw allow 443/tcp; fi

# ---------- проверка и HTTPS ----------
sleep 2
curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" || die "сайт не запустился, смотрите: journalctl -u bchat -n 30"
if certbot --nginx -d "$DOMAIN" --redirect; then
  URL="https://$DOMAIN"
else
  echo "Сертификат не выпущен: A-запись домена должна указывать на этот сервер. Исправьте и запустите снова."
  exit 1
fi
echo
echo "Готово: $URL"

if [ "$REG" = 1 ]; then
  echo "Откройте сайт и зарегистрируйтесь."
  read -rp "Потом нажмите Enter, и регистрация для посторонних закроется (n = оставить открытой): " a || a=n
  if [ "$a" != n ]; then
    sed -i 's/^ALLOW_REGISTRATION=.*/ALLOW_REGISTRATION=0/' "$APP/.env"
    systemctl restart bchat
    echo "Регистрация закрыта."
  fi
fi