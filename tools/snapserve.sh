#!/bin/zsh
# tools/snapserve.sh : refresh the frozen copy and (re)start its server on 5191. Used for tours and measurements that must not be disturbed by edits.
cd "$(dirname "$0")/.."; D=/private/tmp/claude-501/s/450820836142/scratchpad/snap; for p in $(lsof -tiTCP:5191 -sTCP:LISTEN 2>/dev/null); do ps -o command= -p $p | grep -q "port 5191" && kill $p; done
tools/snap.sh $D >/dev/null; sed -i '' 's/server: { port: 5173/cacheDir: ".vc", server: { hmr: false, watch: null, fs: { strict: false }, port: 5173/' $D/vite.config.js; rm -rf $D/.vc; cd $D; nohup node node_modules/vite/bin/vite.js --port 5191 --strictPort > $D/serve.log 2>&1 & disown; sleep 1.5; curl -s -o /dev/null -w "frozen copy %{http_code}\n" http://localhost:5191/
