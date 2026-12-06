#!/usr/bin/env bash
#
# Install the Stockfish build GML is calibrated against (pinned 17.1).
#
# The binary is not vendored: this downloads the official release asset,
# checks its SHA-256, installs it as "$STOCKFISH_INSTALL_DIR/stockfish" and
# smoke-tests the UCI handshake. Re-running is safe and does not re-download.
#
#   bash scripts/install-stockfish.sh        # or: npm run engine:install
#   STOCKFISH_INSTALL_DIR=/opt/gml/bin bash scripts/install-stockfish.sh
#
# Then point the API at it (backend/.env):
#   STOCKFISH_PATH=/home/you/.local/bin/stockfish
#
# The default asset needs AVX2. For older x86-64 CPUs, pass another official
# asset together with its own digest:
#   STOCKFISH_ASSET=stockfish-ubuntu-x86-64-sse41-popcnt.tar \
#   STOCKFISH_ASSET_SHA256=<sha256 of that .tar> bash scripts/install-stockfish.sh
#
# Bumping the engine: update VERSION, DEFAULT_ASSET and DEFAULT_ASSET_SHA256.

set -euo pipefail

VERSION=17.1
DEFAULT_ASSET="stockfish-ubuntu-x86-64-avx2.tar"
# sha256 of stockfish-ubuntu-x86-64-avx2.tar (80,087,040 bytes)
DEFAULT_ASSET_SHA256="09e953222dbe80aaea5c33dab265413b295cb8376418445c877708c61e31987d"

ASSET="${STOCKFISH_ASSET:-$DEFAULT_ASSET}"
ASSET_SHA256="${STOCKFISH_ASSET_SHA256:-$DEFAULT_ASSET_SHA256}"
INSTALL_DIR="${STOCKFISH_INSTALL_DIR:-$HOME/.local/bin}"
TARGET="${INSTALL_DIR}/stockfish"
URL="https://github.com/official-stockfish/Stockfish/releases/download/sf_${VERSION}/${ASSET}"

for cmd in curl sha256sum tar install; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "error: ${cmd} is required on PATH" >&2
    exit 1
  }
done

if [[ -n "${STOCKFISH_ASSET:-}" && -z "${STOCKFISH_ASSET_SHA256:-}" ]]; then
  echo "error: STOCKFISH_ASSET also requires STOCKFISH_ASSET_SHA256" >&2
  exit 1
fi

if [[ "$ASSET" == *avx2* ]] && ! grep -q avx2 /proc/cpuinfo; then
  echo "error: this CPU has no AVX2 — re-run with the sse41-popcnt asset (see this script's header)" >&2
  exit 1
fi

# "id name" line from a UCI handshake, or empty when the binary cannot run.
engine_name() {
  local out
  out="$(printf 'uci\nquit\n' | "$1" 2>/dev/null)" || true
  grep -m1 '^id name' <<<"$out" | cut -d' ' -f3- || true
}

expected="Stockfish ${VERSION}"
if [[ -x "$TARGET" && "$(engine_name "$TARGET")" == "$expected" ]]; then
  echo "Stockfish ${VERSION} already installed at ${TARGET}"
  echo "STOCKFISH_PATH=\"${TARGET}\""
  exit 0
fi

mkdir -p "$INSTALL_DIR"
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

echo "Downloading ${URL}"
curl -fsSL --retry 3 -o "${workdir}/${ASSET}" "$URL"

actual="$(sha256sum "${workdir}/${ASSET}" | cut -d' ' -f1)"
if [[ "$actual" != "$ASSET_SHA256" ]]; then
  echo "error: checksum mismatch for ${ASSET}" >&2
  echo "  expected: ${ASSET_SHA256}" >&2
  echo "  actual:   ${actual}" >&2
  exit 1
fi

tar -xf "${workdir}/${ASSET}" -C "$workdir" "stockfish/${ASSET%.tar}"
install -m 0755 "${workdir}/stockfish/${ASSET%.tar}" "$TARGET"

if [[ "$(engine_name "$TARGET")" != "$expected" ]]; then
  echo "error: ${TARGET} did not report 'id name ${expected}'" >&2
  exit 1
fi

echo "Installed Stockfish ${VERSION} to ${TARGET}"
echo "STOCKFISH_PATH=\"${TARGET}\""
