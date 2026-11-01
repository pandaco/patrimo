#!/usr/bin/env bash
# Recrée la base `patrimo_e2e` (vide, migrée à jour) pour les tests E2E.
# Les E2E créent des dépôts, des opérations, etc. : ils ne doivent jamais écrire
# dans la base de développement (`patrimo`). Repartir de zéro à chaque run rend
# aussi les tests indépendants de leurs exécutions précédentes.
set -euo pipefail

cd "$(dirname "$0")/.."

E2E_DATABASE="patrimo_e2e"
POSTGRES_USER="${POSTGRES_USER:-patrimo}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-patrimo}"

psql_admin() {
  docker compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 "$@"
}

psql_admin -q -c "DROP DATABASE IF EXISTS ${E2E_DATABASE} WITH (FORCE)"
psql_admin -q -c "CREATE DATABASE ${E2E_DATABASE}"

DATABASE_URL="postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@localhost:5432/${E2E_DATABASE}" \
  npm run --silent db:migrate

echo "Base ${E2E_DATABASE} prête."
