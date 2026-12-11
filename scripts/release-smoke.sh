#!/usr/bin/env bash
# Runs the released packages the way a user does and checks that the alias creates the same project as init.
#   scripts/release-smoke.sh tarballs <dir> <version>   the packed files, before publishing
#   scripts/release-smoke.sh registry <version>         what npm serves, after publishing
set -euo pipefail

mode=${1:?usage: release-smoke.sh tarballs <dir> <version> | registry <version>}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/install" "$work/init" "$work/create"
export GIT_AUTHOR_NAME=smoke GIT_AUTHOR_EMAIL=smoke@example.com
export GIT_COMMITTER_NAME=smoke GIT_COMMITTER_EMAIL=smoke@example.com
args=(my-app --preset nest-next-pg --yes)

case $mode in
  tarballs)
    dir=$(cd "${2:?tarball directory}" && pwd)
    version=${3:?version}
    (cd "$work/install" && npm init -y >/dev/null &&
      npm install --no-audit --no-fund "$dir/cc-ai-stack-$version.tgz" "$dir/create-cc-ai-stack-$version.tgz")
    bin="$work/install/node_modules/.bin"
    [ "$("$bin/cc-ai-stack" --version)" = "$version" ]
    "$bin/cc-ai-stack" --help >/dev/null
    (cd "$work/init" && "$bin/cc-ai-stack" init "${args[@]}")
    (cd "$work/create" && "$bin/create-cc-ai-stack" "${args[@]}")
    ;;
  registry)
    version=${2:?version}
    # The version list can be visible before the tarball is served everywhere.
    for attempt in 1 2 3 4 5 6; do
      [ "$(cd "$work/init" && npx -y "cc-ai-stack@$version" --version)" = "$version" ] && break
      [ "$attempt" -lt 6 ] || { echo "cc-ai-stack@$version cannot be run from the registry" >&2; exit 1; }
      sleep 20
    done
    (cd "$work/init" && npx -y "cc-ai-stack@$version" init "${args[@]}")
    (cd "$work/create" && npm create -y "cc-ai-stack@$version" -- "${args[@]}")
    # Fails when a signature or an attestation is wrong; the loop below fails when there is no provenance at all.
    (cd "$work/install" && npm init -y >/dev/null &&
      npm install --no-fund "cc-ai-stack@$version" "create-cc-ai-stack@$version" && npm audit signatures)
    for name in cc-ai-stack create-cc-ai-stack; do
      [ -n "$(npm view "$name@$version" dist.attestations.provenance.predicateType)" ] ||
        { echo "$name@$version has no provenance" >&2; exit 1; }
    done
    ;;
  *)
    echo "unknown mode: $mode" >&2
    exit 1
    ;;
esac

diff -r -x .git -x .claude-stack "$work/init/my-app" "$work/create/my-app"
echo "smoke test passed: $version"
