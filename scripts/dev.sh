#!/usr/bin/env bash
# Start the FastAPI backend (and optionally the Next.js dev server) for local development.
set -euo pipefail

cd "$(dirname "$0")/.."

PYTHON="${PYTHON:-python3}"
VENV="${VENV:-.venv}"

if [ ! -d "$VENV" ]; then
  "$PYTHON" -m venv "$VENV"
fi

# shellcheck disable=SC1091
source "$VENV/bin/activate"
pip install -q -r backend/requirements.txt

cd backend
exec python run.py
