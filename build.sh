#!/bin/sh
set -eu

if [ "$#" -gt 1 ]; then
  echo "Usage: $0 [git-ref]" >&2
  exit 2
fi

cd "$(dirname "$0")"
commit=$(git rev-parse --verify --end-of-options "${1-HEAD}^{commit}")
if ! version=$(git show "$commit:manifest.json" | jq -er '
  .version | select(type == "string") | select(test("\\A[0-9]+[.][0-9]+[.][0-9]+\\z"))
'); then
  echo "Expected an x.y.z version in manifest.json." >&2
  exit 1
fi

mkdir -p dist
archive="dist/spot-tab-$version.zip"
tmp=$(mktemp "dist/.spot-tab.XXXXXX")
trap 'rm -f "$tmp"' EXIT
git archive --format=zip --output="$tmp" "$commit" manifest.json src LICENSE README.md CHANGELOG.md
unzip -tqq "$tmp"
mv "$tmp" "$archive"
printf '%s\n' "$archive"
