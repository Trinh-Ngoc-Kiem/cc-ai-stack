#!/usr/bin/env bash
# C-TF-01..07: checks the Terraform of a generated project without an AWS account.
# Usage: ci/terraform-check.sh <generated-project-dir> <terraform|tofu>
# Needs the chosen tool, tflint and trivy on the PATH. The network is only used to download providers.
set -euo pipefail

project=${1:?usage: terraform-check.sh <generated-project-dir> <terraform|tofu>}
tool=${2:?usage: terraform-check.sh <generated-project-dir> <terraform|tofu>}
root=$(cd "$project/infra/terraform" && pwd)

# The AWS provider is large: one download serves every directory.
if [ -z "${TF_PLUGIN_CACHE_DIR:-}" ]; then
  TF_PLUGIN_CACHE_DIR=$(mktemp -d)
  trap 'rm -rf "$TF_PLUGIN_CACHE_DIR"' EXIT
fi
export TF_PLUGIN_CACHE_DIR

say() { printf '\n==> %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

dirs=("$root/bootstrap" "$root/modules/app")
for env in "$root"/envs/*/; do dirs+=("${env%/}"); done
[ "${#dirs[@]}" -ge 3 ] || fail "no environment directory under $root/envs"

say "$tool fmt"
"$tool" fmt -check -recursive -diff "$root"

for dir in "${dirs[@]}"; do
  say "$tool validate ${dir#"$root"/}"
  "$tool" -chdir="$dir" init -backend=false -input=false > /dev/null
  "$tool" -chdir="$dir" validate
done

say "$tool test (mock provider)"
(cd "$root/modules/app" && "$tool" test)
# OpenTofu leaves the state of a run whose teardown the prevent_destroy guard refuses; it holds mock values only.
rm -f "$root"/modules/app/errored_test.tfstate

# The linter and the scanner do not depend on the tool, so one run is enough.
if [ "$tool" = terraform ]; then
  say "tflint"
  (cd "$root" && tflint --recursive --config "$root/.tflint.hcl")

  say "trivy config (HIGH and CRITICAL)"
  trivy config --severity HIGH,CRITICAL --exit-code 1 --quiet "$root"
fi

say "ok"
