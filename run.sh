#!/usr/bin/env bash
# One-command local start: installs dependencies, builds the UI, serves on :8000.
set -euo pipefail
cd "$(dirname "$0")"

# (Re)create the virtualenv if it is missing or was copied from another folder.
if ! .venv/bin/python -c "import sys" >/dev/null 2>&1; then
  rm -rf .venv
  python3 -m venv .venv
fi
# shellcheck disable=SC1091
source .venv/bin/activate
pip install -q -r backend/requirements.txt

# Always rebuild the UI (about 2 s) so code changes are picked up.
(cd frontend && npm install --silent && npm run build)

cd backend
echo "PrepCast running at http://localhost:8000"
exec uvicorn prepcast.api:app --port 8000
