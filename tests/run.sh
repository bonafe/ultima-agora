#!/usr/bin/env bash
# Runs the browser test suite headless and exits non-zero on any failure.
# Needs: python3 and Chrome/Chromium (override with CHROME=/path/to/browser).
#
# Unlike the UltimaJS runner this does not use --virtual-time-budget: the suite touches IndexedDB, whose
# real I/O virtual time does not wait for. Instead it polls the page title, which tests.js sets to
# "PASS n/n passed" or "FAIL k/n passed | test — message || test — message".
set -u
cd "$(dirname "$0")/.."

CHROME="${CHROME:-$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)}"
[ -n "$CHROME" ] || { echo "Chrome/Chromium not found (set CHROME=...)" >&2; exit 2; }

tools/gerar_precache.py --check || exit 1       # the offline app cache must list every runtime file
tools/verificar_acoplamento.py || exit 1        # no Yjs outside collaboration/, no domain terms in the core
tools/copiar_componentes.py --check || exit 1       # the shared components are an untouched, up-to-date copy of ../ultima-componentes
tools/verificar_publicacao.py || exit 1         # everything the app imports is published (Pages) and cached offline
tools/verificar_portas.py || exit 1             # docker compose: plain http never leaves this machine (R-SEG-8)
python3 -B tools/test_verificar_portas.py >/dev/null 2>&1 || { echo "the port checker itself is broken" >&2; exit 1; }
python3 -B tools/test_verificar_acoplamento.py >/dev/null 2>&1 || { echo "the coupling checker itself is broken" >&2; exit 1; }
python3 -B tools/test_verificar_publicacao.py >/dev/null 2>&1 || { echo "the publication checker itself is broken" >&2; exit 1; }

PORT="${PORT:-8791}"
DEBUG_PORT="${DEBUG_PORT:-9334}"
PROFILE=$(mktemp -d)
python3 -m http.server "$PORT" >/dev/null 2>&1 &
SERVER=$!
"$CHROME" --headless=new --no-sandbox --disable-gpu --autoplay-policy=no-user-gesture-required --user-data-dir="$PROFILE" \
    --remote-debugging-port="$DEBUG_PORT" "http://localhost:$PORT/tests/" >/dev/null 2>&1 &
BROWSER=$!
trap 'kill $SERVER $BROWSER 2>/dev/null; rm -rf "$PROFILE"' EXIT

TITLE=""
for _ in $(seq 1 240); do                  # up to two minutes
    TITLE=$(curl -s "http://localhost:$DEBUG_PORT/json" 2>/dev/null | python3 -c '
import sys, json
try:
    for t in json.load(sys.stdin):
        if t.get("url", "").endswith("/tests/") and t["title"].split(" ")[0] in ("PASS", "FAIL"):
            print(t["title"]); break
except Exception:
    pass')
    [ -n "$TITLE" ] && break
    sleep 0.5
done

[ -n "$TITLE" ] || { echo "Timed out: the suite never finished" >&2; exit 1; }
echo "$TITLE" | sed 's/ | /\n  failing: /;s/ || /\n  failing: /g'
[ "${TITLE%% *}" = "PASS" ]
