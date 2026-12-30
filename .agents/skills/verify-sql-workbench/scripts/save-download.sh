#!/bin/sh
# Save an agent-browser download into the artifact directory.
# Stages under /tmp because agent-browser's download fails to land on paths
# inside the repo filesystem in this environment.
# Usage: save-download.sh <element-ref> <destination-path> [staged-name]
set -eu

if [ "$#" -lt 2 ]; then
  echo "usage: $0 <element-ref> <destination-path> [staged-name]" >&2
  exit 2
fi

ref="$1"
dest="$2"
name="${3:-download.bin}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

if ! agent-browser download "$ref" "$stage/$name" >/dev/null; then
  echo "download failed for $ref" >&2
  exit 1
fi

mkdir -p "$(dirname "$dest")"
cp "$stage/$name" "$dest"
echo "saved $dest"
