#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[ -f web/app/build/index.html ] && [ -f .env ] || { echo "Сначала выполните ./install.sh"; exit 1; }
exec node web/web.js
