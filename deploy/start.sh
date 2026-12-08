#!/usr/bin/env bash
# Starts the RAG service (internal, 127.0.0.1:8001) and the backend, which also
# serves the built frontend on $PORT. If either process exits, the container stops.
set -euo pipefail

: "${GROQ_API_KEY:?Set GROQ_API_KEY (Space secret / docker -e)}"
: "${JWT_SECRET:?Set JWT_SECRET (at least 32 characters)}"

# Shared key between backend and RAG service; random per container unless provided.
SERVICE_API_KEY="${SERVICE_API_KEY:-$(python -c 'import secrets; print(secrets.token_urlsafe(32))')}"
mkdir -p "$DATA_ROOT/rag" "$DATA_ROOT/backend"

(
  cd /app/rag-service
  DATA_DIR="$DATA_ROOT/rag" SERVICE_API_KEY="$SERVICE_API_KEY" \
    exec uvicorn app.main:app --host 127.0.0.1 --port 8001
) &

echo "Waiting for the RAG service..."
for _ in $(seq 1 120); do
  python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/health', timeout=2)" 2>/dev/null && break
  sleep 1
done

(
  cd /app/backend
  DATA_DIR="$DATA_ROOT/backend" \
  RAG_SERVICE_URL="http://127.0.0.1:8001" \
  RAG_SERVICE_KEY="$SERVICE_API_KEY" \
  CORS_ORIGINS='[]' \
    exec uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
) &

wait -n
exit $?
