#!/bin/sh
set -eu

docker build --file Dockerfile.test --tag spot-tab-tests .
docker run --rm --init --shm-size=1g spot-tab-tests
