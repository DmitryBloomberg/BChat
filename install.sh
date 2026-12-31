#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  echo "Нужен Node.js 18 или новее: https://nodejs.org"; exit 1
fi
if [ ! -f .env ]; then
  read -rsp "Токен SmartAPI (smartapi.pro/api-keys): " KEY; echo
  (umask 077; printf 'SMARTAPI_KEY=%s\nSMARTAPI_URL=https://smartapi.pro/v1\nPORT=3000\nALLOW_REGISTRATION=1\n' "$KEY" > .env)
fi
(cd web/app && npm install && npm run build)
echo "Готово. Запуск: ./start.sh"
