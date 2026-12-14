#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

suite=${1:-all}
case "$suite" in
  all|unit|browser) ;;
  *) echo "Usage: $0 [all|unit|browser]" >&2; exit 2 ;;
esac

docker build --tag spot-tab-tests .

run_tests() {
  docker run --rm --init --shm-size=1g spot-tab-tests node --test "$@"
}

if [ "$suite" != browser ]; then
  run_tests --experimental-test-coverage --test-coverage-lines=80 --test-coverage-branches=85
fi
if [ "$suite" != unit ]; then
  run_tests e2e/browser.mjs
fi
