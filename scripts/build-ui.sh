#!/usr/bin/env bash
# Build the static Next.js UI into frontend/out so the backend serves it.
set -euo pipefail

cd "$(dirname "$0")/../frontend"

if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required to build the UI. Install Node.js 20+ first." >&2
  exit 1
fi

npm install
npm run build
echo "UI built in frontend/out - restart the backend to serve it."
