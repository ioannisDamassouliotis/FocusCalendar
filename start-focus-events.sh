#!/usr/bin/env bash
# Focus Events — start on Linux (and macOS)
# Serves this folder at http://localhost:8765/ so the app can be installed (PWA).
# Only reachable from this computer. Press Ctrl+C (or close the terminal) to stop.
#
# Run it with:   bash start-focus-events.sh
# Or once:       chmod +x start-focus-events.sh   then   ./start-focus-events.sh
# Needs Python 3 (already installed on almost every Linux and on macOS).

cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://localhost:$PORT/"

# Find Python 3
PY=""
for c in python3 python; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info[0] >= 3 else 1)' 2>/dev/null; then
    PY="$c"; break
  fi
done
if [ -z "$PY" ]; then
  echo "Python 3 is needed. Install it (e.g. 'sudo apt install python3') and run this again."
  echo "Without it you can still open index.html directly — everything works except installing as an app."
  exit 1
fi

# Open the browser a moment after the server starts
(
  sleep 1
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
  elif command -v open >/dev/null 2>&1; then open "$URL"
  fi
) >/dev/null 2>&1 &

echo "Focus Events is running at $URL  (press Ctrl+C to stop)"

exec "$PY" - "$PORT" <<'PYEOF'
import http.server, socketserver, sys

class Handler(http.server.SimpleHTTPRequestHandler):
    # correct file types (a service worker must be served as JavaScript)
    extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map, **{
        ".js": "text/javascript", ".webmanifest": "application/manifest+json",
        ".html": "text/html; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml",
        ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf",
    })

    def end_headers(self):
        # always re-check the page and service worker, so updates show up
        path = self.path.split("?")[0]
        if path.endswith((".html", ".js", ".webmanifest", "/")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass  # keep the terminal quiet

class Server(socketserver.TCPServer):
    allow_reuse_address = True

port = int(sys.argv[1])
try:
    with Server(("127.0.0.1", port), Handler) as srv:
        srv.serve_forever()
except OSError:
    print("Could not start on port %d (is Focus Events already running?)." % port)
    sys.exit(1)
except KeyboardInterrupt:
    print("\nStopped.")
PYEOF
