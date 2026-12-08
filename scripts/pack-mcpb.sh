#!/usr/bin/env bash
# Packs build/ into a Desktop Extension (.mcpb). Run `pnpm run build` first.
# Usage: scripts/pack-mcpb.sh [output-path]
set -euo pipefail

MCPB_VERSION="2.1.2"

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo_root"

version="$(node -p "require('./package.json').version")"
output="${1:-backlog-mcp-server-${version}.mcpb}"

if [[ ! -f build/index.js ]]; then
  echo "build/index.js not found. Run 'pnpm run build' first." >&2
  exit 1
fi

staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT

cp -R build manifest.json icon.png package.json pnpm-lock.yaml pnpm-workspace.yaml LICENSE README.md "$staging/"

# The bundle takes its version from package.json, so a local pack matches the
# build even when manifest.json has not been bumped.
node -e '
  const fs = require("fs");
  const path = process.argv[1] + "/manifest.json";
  const manifest = JSON.parse(fs.readFileSync(path, "utf8"));
  manifest.version = process.argv[2];
  fs.writeFileSync(path, JSON.stringify(manifest, null, 2) + "\n");
' "$staging" "$version"

# The bundle is a zip, so pnpm's symlinked layout would not survive packing.
# A hoisted install gives a plain node_modules tree.
(
  cd "$staging"
  CI=true pnpm install --prod --frozen-lockfile --ignore-scripts --config.node-linker=hoisted
  rm -f pnpm-lock.yaml pnpm-workspace.yaml
)

pnpm dlx "@anthropic-ai/mcpb@${MCPB_VERSION}" validate "$staging/manifest.json"
pnpm dlx "@anthropic-ai/mcpb@${MCPB_VERSION}" pack "$staging" "$output"
