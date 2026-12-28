#!/usr/bin/env bash
set -euo pipefail
name=spdnote-ci; volume=spdnote-ci-data; base=http://127.0.0.1:18080
CURL=(curl -H "Host: notes.example.test")
cleanup(){ docker logs "$name" 2>/dev/null || true; docker rm -f "$name" 2>/dev/null || true; docker volume rm "$volume" 2>/dev/null || true; }
trap cleanup EXIT
docker volume create "$volume" >/dev/null
start(){ docker run -d --name "$name" --hostname spdnote -p 127.0.0.1:18080:8080 -e BASE_URL=https://notes.example.test -v "$volume:/data" spdnote:ci >/dev/null; for i in {1..60}; do if "${CURL[@]}" -fsS "$base/api/v1/health" >/dev/null; then return; fi; sleep 2; done; return 1; }
start
docker exec "$name" tesseract --list-langs | grep -Fx pol
docker exec "$name" tesseract --list-langs | grep -Fx eng
docker exec "$name" pdftoppm -v
"${CURL[@]}" -fsS "$base/" | grep -q SPDnote
"${CURL[@]}" -fsS "$base/api/v1/bootstrap" | grep -q '0.9.5-beta.1'
body='{"email":"ci@example.test","name":"CI","password":"ci-test-password-123"}'
code=$("${CURL[@]}" -sS -o /tmp/spdnote-ci-setup.json -w '%{http_code}' -H 'Content-Type: application/json' -H 'Origin: https://untrusted.example' -d "$body" "$base/api/v1/setup"); test "$code" = 403
code=$("${CURL[@]}" -sS -D /tmp/spdnote-ci-headers -o /tmp/spdnote-ci-setup.json -w '%{http_code}' -H 'Content-Type: application/json' -H 'Origin: https://notes.example.test' -d "$body" "$base/api/v1/setup"); test "$code" = 201; grep -i '^set-cookie:.*Secure' /tmp/spdnote-ci-headers
code=$("${CURL[@]}" -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -H 'Origin: https://notes.example.test' -d "$body" "$base/api/v1/setup"); test "$code" = 409
docker rm -f "$name" >/dev/null
start
"${CURL[@]}" -fsS "$base/api/v1/bootstrap" | grep -q '"setup":false'
code=$("${CURL[@]}" -sS -o /tmp/spdnote-ci-login.json -w '%{http_code}' -H 'Content-Type: application/json' -H 'Origin: https://notes.example.test' -d "$body" "$base/api/v1/login"); test "$code" = 200
