#!/usr/bin/env bash
# Validate plugin structure, manifests and secrets.
# REQUIRE_TOOLS=1 turns a missing optional tool into a failure (used in CI).
set -uo pipefail
cd "$(dirname "$0")/.."
status=0

missing() {
  if [[ "${REQUIRE_TOOLS:-0}" == 1 ]]; then echo "ERROR $1 is not installed"; status=1
  else echo "SKIP $1 is not installed"; fi
}

python3 scripts/validate.py || status=1

if command -v claude >/dev/null; then
  claude plugin validate --strict . || status=1
  claude plugin validate --strict plugins/cc || status=1
else
  missing claude
fi

if command -v gitleaks >/dev/null; then
  gitleaks detect --source . --no-banner --redact || status=1
  gitleaks detect --source . --no-git --no-banner --redact || status=1
else
  missing gitleaks
fi

exit "$status"
