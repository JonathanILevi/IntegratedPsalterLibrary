#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <version>" >&2
  exit 1
fi

VERSION="$1"

if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([+-][0-9A-Za-z.-]+)?$ ]]; then
  echo "Error: '$VERSION' is not a valid semver version (e.g. 0.2.0 or 1.0.0-beta.1)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

PACKAGES=(
  "packages/data/package.json"
  "packages/selection/package.json"
  "packages/render-text/package.json"
  "packages/render-staff/package.json"
)

INTERNAL_NAMES=(
  "@integrated-psalter/data"
  "@integrated-psalter/selection"
  "@integrated-psalter/render-text"
  "@integrated-psalter/render-staff"
)

for rel_path in "${PACKAGES[@]}"; do
  pkg_path="$REPO_ROOT/$rel_path"
  if [[ ! -f "$pkg_path" ]]; then
    echo "Error: $pkg_path not found." >&2
    exit 1
  fi

  node -e '
    const fs = require("node:fs");
    const [filePath, version, ...internalNames] = process.argv.slice(1);
    const pkg = JSON.parse(fs.readFileSync(filePath, "utf8"));
    pkg.version = version;
    const internalSet = new Set(internalNames);
    for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      if (!pkg[field]) continue;
      for (const dep of Object.keys(pkg[field])) {
        if (internalSet.has(dep)) {
          pkg[field][dep] = version;
        }
      }
    }
    fs.writeFileSync(filePath, JSON.stringify(pkg, null, 2) + "\n");
  ' "$pkg_path" "$VERSION" "${INTERNAL_NAMES[@]}"

  echo "Updated $rel_path -> $VERSION"
done
