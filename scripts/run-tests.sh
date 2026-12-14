#!/bin/sh
set -eu

case "$1" in
  all|unit)
    node --test --experimental-test-coverage --test-coverage-lines=80 --test-coverage-branches=85
    ;;
  browser) ;;
  *) echo "Expected all, unit or browser" >&2; exit 2 ;;
esac

if [ "$1" != unit ]; then
  node --test e2e/browser.mjs
fi
