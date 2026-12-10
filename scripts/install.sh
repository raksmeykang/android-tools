#!/usr/bin/env bash
# Install and launch Android Tools on Linux (fresh-clone safe, idempotent).
# Usage: ./scripts/install.sh [--help] [--no-build] [--no-launch] [--no-shortcut]
# Env overrides: PYTHON, VENV, ATOOLS_HOST (default 127.0.0.1), ATOOLS_PORT (default 8790),
#   SKIP_BUILD=1, NO_LAUNCH=1, SKIP_SHORTCUT=1
# Fresh clone source: https://github.com/raksmeykang/android-tools/
# Steps: venv setup, pip install backend requirements, npm UI build if node present,
#   verify artifacts (never deploy blind), desktop shortcut, launch backend on 8790 + health hint.
# No secrets are printed or stored by this script.
set -euo pipefail

REPO_URL="https://github.com/raksmeykang/android-tools/"
DEFAULT_HOST="127.0.0.1"
DEFAULT_PORT="8790"

NO_BUILD=0
NO_LAUNCH=0
NO_SHORTCUT=0

for arg in "$@"; do
  case "$arg" in
    -h|--help|-Help|/\?)
      sed -n '1,9p' "$0"
      echo ""
      echo "Usage: ./scripts/install.sh [--help] [--no-build] [--no-launch] [--no-shortcut]"
      echo "Env overrides: PYTHON, VENV, ATOOLS_HOST (default 127.0.0.1), ATOOLS_PORT (default 8790), SKIP_BUILD=1, NO_LAUNCH=1, SKIP_SHORTCUT=1"
      echo "Fresh clone: when backend/requirements.txt is missing next to this script, it clones $REPO_URL"
      echo "Health: after launch open http://127.0.0.1:8790 and http://127.0.0.1:8790/docs"
      exit 0
      ;;
    --no-build)
      NO_BUILD=1
      ;;
    --no-launch)
      NO_LAUNCH=1
      ;;
    --no-shortcut)
      NO_SHORTCUT=1
      ;;
    *)
      echo "[install] ERROR: unknown argument '$arg'. Use --help." >&2
      exit 1
      ;;
  esac
done

[ "${SKIP_BUILD:-0}" = "1" ] && NO_BUILD=1
[ "${NO_LAUNCH:-0}" = "1" ] && NO_LAUNCH=1
[ "${SKIP_SHORTCUT:-0}" = "1" ] && NO_SHORTCUT=1

# --- Resolve repo root (fresh-clone path) ---
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
if [ ! -f "$ROOT/backend/requirements.txt" ]; then
  echo "[install] Repo files not found next to this script; cloning a fresh copy from $REPO_URL ..."
  if ! command -v git >/dev/null 2>&1; then
    echo "[install] ERROR: fresh clone needs git, but git was not found on PATH. Install git, or run this script from a checkout of $REPO_URL" >&2
    exit 1
  fi
  DEST="$PWD/android-tools"
  if [ ! -f "$DEST/backend/requirements.txt" ]; then
    if [ -d "$DEST/.git" ]; then
      echo "[install] Existing checkout at $DEST; pulling latest ..."
      git -C "$DEST" pull --ff-only || {
        echo "[install] ERROR: git pull in $DEST failed (exit $?). See output above." >&2
        exit 1
      }
    else
      git clone "$REPO_URL" "$DEST" || {
        echo "[install] ERROR: git clone $REPO_URL failed (exit $?). See output above." >&2
        exit 1
      }
    fi
  fi
  ROOT="$(cd "$DEST" && pwd)"
fi
echo "[install] Repo root: $ROOT"
cd "$ROOT"

# --- Python resolution (failing step is explicit, never blind) ---
if [ -n "${PYTHON:-}" ]; then
  PY="$PYTHON"
else
  PY=""
  for c in python3 python; do
    if command -v "$c" >/dev/null 2>&1; then PY="$c"; break; fi
  done
fi
if [ -z "$PY" ]; then
  echo "[install] ERROR: Python 3.11+ was not found on PATH. Install it (e.g. sudo apt install python3 python3-venv) and rerun." >&2
  exit 1
fi
echo "[install] Python: $PY"

# --- Venv setup (idempotent: reuse when present) ---
VENV="${VENV:-.venv}"
VENV_PY="$ROOT/$VENV/bin/python"
if [ ! -x "$VENV_PY" ]; then
  echo "[install] Creating venv at $VENV ..."
  "$PY" -m venv "$VENV" || {
    echo "[install] ERROR: python -m venv failed (exit $?). See output above." >&2
    exit 1
  }
else
  echo "[install] Reusing existing venv at $VENV."
fi

# --- Backend requirements (idempotent reinstall/upgrade) ---
echo "[install] Installing backend requirements ..."
"$VENV_PY" -m pip install -q --upgrade pip || {
  echo "[install] ERROR: pip upgrade failed (exit $?). See output above." >&2
  exit 1
}
"$VENV_PY" -m pip install -q -r "$ROOT/backend/requirements.txt" || {
  echo "[install] ERROR: pip install -r backend/requirements.txt failed (exit $?). See output above." >&2
  exit 1
}

# --- UI build (only when node is present; never fatal when absent) ---
if [ "$NO_BUILD" = "1" ]; then
  echo "[install] Skipping UI build (--no-build / SKIP_BUILD=1)."
else
  if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
    echo "[install] Node detected ($(node --version)); building UI ..."
    (
      cd "$ROOT/frontend"
      npm install || {
        echo "[install] ERROR: npm install failed (exit $?). See output above." >&2
        exit 1
      }
      npm run build || {
        echo "[install] ERROR: npm run build failed (exit $?). See output above." >&2
        exit 1
      }
    )
  else
    echo "[install] WARNING: node/npm not found on PATH; skipping UI build. The backend API still runs; install Node.js 20+ and rerun to build frontend/out."
  fi
fi

# --- Verify build artifact before launch (never deploy blind) ---
if [ ! -x "$VENV_PY" ]; then
  echo "[install] ERROR: build artifact missing: $VENV/bin/python was not created." >&2
  exit 1
fi
if [ -f "$ROOT/frontend/out/index.html" ]; then
  echo "[install] UI artifact OK: frontend/out/index.html"
else
  echo "[install] WARNING: UI artifact missing: frontend/out/index.html not found (backend will serve the API without the bundled UI)."
fi

# --- Desktop entry + launch helper for backend on 8790 (idempotent, never fatal, no secrets) ---
# Installs the repo-tracked assets/android-tools.desktop template (Exec runs the
# backend on 8790 via the generated launcher; @@EXEC@@/@@PATH@@ are substituted
# at install time so the template stays portable). Safe to rerun: launcher and
# desktop file are overwritten deterministically, never appended.
if [ "$NO_SHORTCUT" = "1" ]; then
  echo "[install] Skipping desktop shortcut (--no-shortcut / SKIP_SHORTCUT=1)."
else
  if (
    set -e
    LAUNCHER="$ROOT/start-android-tools.sh"
    cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
# Launch Android Tools backend on 8790 (generated by scripts/install.sh; idempotent, safe to rerun). No secrets stored here.
set -euo pipefail
: "\${ATOOLS_HOST:=127.0.0.1}"
: "\${ATOOLS_PORT:=8790}"
cd "\$(dirname "\$0")/backend"
echo "[launch] Starting Android Tools backend on \$ATOOLS_HOST:\$ATOOLS_PORT ..."
echo "[launch] Health: open http://\$ATOOLS_HOST:\$ATOOLS_PORT and http://\$ATOOLS_HOST:\$ATOOLS_PORT/docs"
exec "\$(dirname "\$0")/$VENV/bin/python" run.py
EOF
    chmod +x "$LAUNCHER"
    echo "[install] Launch helper OK: $LAUNCHER (run it to start backend on 8790)"
    if [ -n "${HOME:-}" ] && [ -d "$HOME" ]; then
      APPS_DIR="$HOME/.local/share/applications"
      mkdir -p "$APPS_DIR"
      TEMPLATE="$ROOT/assets/android-tools.desktop"
      DESKTOP_FILE="$APPS_DIR/android-tools.desktop"
      if [ ! -f "$TEMPLATE" ]; then
        echo "[install] WARNING: desktop entry template missing: $TEMPLATE (non-fatal). Launch manually with: $VENV/bin/python backend/run.py"
      else
        ESC_LAUNCHER="$(printf '%s' "$LAUNCHER" | sed -e 's/[\\/&|]/\\&/g')"
        ESC_BACKEND="$(printf '%s' "$ROOT/backend" | sed -e 's/[\\/&|]/\\&/g')"
        sed -e "s|@@EXEC@@|$ESC_LAUNCHER|g" -e "s|@@PATH@@|$ESC_BACKEND|g" "$TEMPLATE" > "$DESKTOP_FILE"
        if ! grep -Fq "Exec=$LAUNCHER" "$DESKTOP_FILE"; then
          echo "[install] WARNING: desktop entry Exec check failed in $DESKTOP_FILE (non-fatal). Launch manually with: $VENV/bin/python backend/run.py"
        else
          # Drop the legacy filename so reruns never leave duplicate launchers.
          rm -f "$APPS_DIR/android-tools-backend.desktop"
          echo "[install] Desktop shortcut OK: $DESKTOP_FILE"
          echo "[install] Health: open http://127.0.0.1:8790 and http://127.0.0.1:8790/docs"
        fi
      fi
    else
      echo "[install] WARNING: HOME is unset; desktop shortcut skipped (non-fatal). Launch manually with: $VENV/bin/python backend/run.py"
    fi
  ); then
    true
  else
    echo "[install] WARNING: desktop shortcut skipped (non-fatal). Launch manually with: $VENV/bin/python backend/run.py"
  fi
fi

# --- Launch backend on 8790 + health hint ---
: "${ATOOLS_HOST:=$DEFAULT_HOST}"
: "${ATOOLS_PORT:=$DEFAULT_PORT}"
if [ "$NO_LAUNCH" = "1" ]; then
  echo "[install] Install complete (launch skipped). Start later with: $VENV/bin/python backend/run.py"
  echo "[install] Health: open http://127.0.0.1:8790 and http://127.0.0.1:8790/docs"
else
  echo "[install] Starting backend on $ATOOLS_HOST:$ATOOLS_PORT ..."
  echo "[install] Health: open http://$ATOOLS_HOST:$ATOOLS_PORT and http://$ATOOLS_HOST:$ATOOLS_PORT/docs"
  cd "$ROOT/backend"
  exec "$VENV_PY" run.py
fi
