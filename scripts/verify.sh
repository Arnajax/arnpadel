#!/usr/bin/env bash
# verify.sh — repo-native verifier voor arnpadel (Next.js/TS).
# Deze in-repo kopie wordt door CI gebruikt (.github/workflows/verify.yml).
# Bron van waarheid voor de lokale loop-harness: ~/.claude/skills/loop-engineering/templates/verify.sh
# (de cheat-guard flagt elke diff aan dit bestand zodat de twee niet ongemerkt uiteenlopen).
#
# Harde gates: lint, build (type-gate), tests, e2e. npm audit = advisory (geen blocker, nooit auto-fix).
# Afwijking van de template: de e2e-gate (klik-test boeken, tests/e2e) en het naast elkaar draaien staan alleen in deze kopie.
# Gebruik: scripts/verify.sh [REPO_DIR]   (default: $PWD)
# Laatste stdout-regel is machine-leesbaar: "VERIFY: PASS" of "VERIFY: FAIL gate=<naam>".
set -uo pipefail

REPO="${1:-$PWD}"
cd "$REPO" || { echo "VERIFY: FAIL gate=cd"; exit 2; }

fail() { echo "VERIFY: FAIL gate=$1"; exit 1; }

# lint en unit-tests lopen naast de build; de klik-test wacht op de build. Elke stap blijft een harde gate.
LOG="$(mktemp -d)"
npm run lint --silent > "$LOG/lint" 2>&1 & LINT=$!
node --test tests/*.mjs > "$LOG/test" 2>&1 & TEST=$!
echo "▶ build"; npm run build || { wait; fail build; }
echo "▶ lint";  wait "$LINT"; R=$?; cat "$LOG/lint"; [ "$R" = 0 ] || { wait; fail lint; }
echo "▶ test";  wait "$TEST"; R=$?; cat "$LOG/test"; [ "$R" = 0 ] || fail test
echo "▶ e2e";   npm run test:e2e --silent -- --fully-parallel --workers="$([ -n "${CI:-}" ] && echo 2 || echo 4)" || fail e2e

echo "▶ audit (advisory)"
npm audit --omit=dev || echo "  ⚠ audit findings — handmatig beoordelen (geen blocker)"

echo "VERIFY: PASS"
