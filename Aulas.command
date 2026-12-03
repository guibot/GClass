#!/bin/zsh
cd "$(dirname "$0")"
NODE=$(command -v node || ls /opt/homebrew/bin/node /usr/local/bin/node 2>/dev/null | head -1)
if [ -z "$NODE" ]; then echo "Node.js não encontrado. Instala em https://nodejs.org"; read -k1; exit 1; fi
# se já estiver a correr, só abre o browser
if lsof -iTCP:4747 -sTCP:LISTEN >/dev/null 2>&1; then open http://localhost:4747; exit 0; fi
(sleep 1; open http://localhost:4747) &
echo "Aulas a correr em http://localhost:4747  (fecha esta janela para parar)"
exec "$NODE" server.js
