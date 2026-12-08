#!/usr/bin/env bash
# Spins up a throw-away PostgreSQL cluster, applies the Supabase platform stub, all
# migrations and the seed, then runs the RLS / business-logic test suite.
# Usage: bash scripts/test-db.sh            (requires PostgreSQL 15+ server binaries)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="${PGTEST_DIR:-$ROOT/.pgtest}"
PORT="${PGTEST_PORT:-55432}"
RUN_AS=""

if [ "$(id -u)" = "0" ]; then
  id postgres >/dev/null 2>&1 || useradd -m postgres
  RUN_AS="runuser -u postgres --"
fi

cleanup() { $RUN_AS "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT

rm -rf "$DATA" && mkdir -p "$DATA"
[ -n "$RUN_AS" ] && chown postgres "$DATA"
$RUN_AS "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
$RUN_AS "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses=''" -w start >/dev/null

PSQL=(psql -h /tmp -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

echo "→ applying Supabase stub"
"${PSQL[@]}" -f "$ROOT/supabase/tests/00_supabase_stub.sql"

for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ migration $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

echo "→ seed"
"${PSQL[@]}" -f "$ROOT/supabase/seed/seed.sql"

for f in "$ROOT"/supabase/tests/[1-9]*.sql; do
  echo "→ test $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

if [ "${GEN_TYPES:-0}" = "1" ]; then
  echo "→ generating TypeScript types"
  node "$ROOT/scripts/gen-db-types.mjs" "postgresql://postgres@localhost:$PORT/postgres?host=/tmp" > "$ROOT/packages/shared/src/types/database.ts"
fi

echo "✓ database tests passed"
