#!/bin/sh
# Fails when the statement coverage of coverage.out is below the threshold of the manifest.
# main.go only wires the packages together and is not measured.
set -eu

minimum=${1:-__COVERAGE__}
profile=${2:-coverage.out}

grep -v '^api/main.go:' "$profile" >coverage.filtered.out
total=$(go tool cover -func=coverage.filtered.out | awk '/^total:/ { sub("%", "", $3); print $3 }')
awk -v total="$total" -v minimum="$minimum" 'BEGIN {
  printf "coverage %.1f%% (minimum %s%%)\n", total, minimum
  exit !(total + 0 >= minimum + 0)
}'
