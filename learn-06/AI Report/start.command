#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e "require('node:sqlite')" >/dev/null 2>&1; then
  echo '当前未找到支持 SQLite 的 Node.js，先打开浏览器版。'
  open web/index.html
  exit
fi
exec node server.mjs --open
