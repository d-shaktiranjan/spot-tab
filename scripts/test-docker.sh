#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

docker build --tag spot-tab-tests .
exec docker run --rm --init --shm-size=1g spot-tab-tests "$@"
