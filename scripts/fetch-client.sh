#!/usr/bin/env bash
# =============================================================================
# STARTUP SIMULATOR – Windows-Client auf dem Spielserver bereitstellen
#
# Legt STARTUP-SIMULATOR-Setup.exe und STARTUP-SIMULATOR-Portable.exe in
# <APP_DIR>/downloads ab. Spieler laden sie über die Startseite des Servers
# herunter (http://<server>/ → „Windows-App“). Der Client verbindet sich beim
# Start automatisch mit dem fest eingebauten Spielserver.
#
# Quellen:
#   (Standard)          GitHub-Release des Repositorys (neuestes oder --tag)
#   --from-dir ORDNER   lokal gebaute Dateien (z. B. per scp hochgeladen)
#
# Optionen:
#   --tag vX.Y.Z        bestimmtes Release statt des neuesten
#   --dir PFAD          Installationsordner (APP_DIR, Standard: /opt/startup-simulator)
#
# Privates Repository: Token mit Leserecht auf Releases als GITHUB_TOKEN
# übergeben oder in <APP_DIR>/.github-token (Rechte 600) ablegen.
# =============================================================================
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/startup-simulator}"
TAG=""
FROM_DIR=""
FILES=(STARTUP-SIMULATOR-Setup.exe STARTUP-SIMULATOR-Portable.exe)

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tag) TAG="$2"; shift 2 ;;
    --dir) APP_DIR="$2"; shift 2 ;;
    --from-dir) FROM_DIR="$2"; shift 2 ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    *) echo "Unbekannte Option: $1" >&2; exit 2 ;;
  esac
done

ok()   { echo "  ✔ $*"; }
warn() { echo "  ! $*"; }
fail() { echo "  ✖ $*" >&2; exit 1; }

DL_DIR="$APP_DIR/downloads"
TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
mkdir -p "$DL_DIR"

if [[ -n "$FROM_DIR" ]]; then
  for f in "${FILES[@]}"; do
    [[ -f "$FROM_DIR/$f" ]] && cp "$FROM_DIR/$f" "$TMP_DIR/$f" || warn "$f nicht in $FROM_DIR gefunden"
  done
  VERSION="${TAG:-$(node -p "require('$APP_DIR/package.json').version" 2>/dev/null || echo unbekannt)}"
else
  command -v curl >/dev/null || fail "curl fehlt."
  REMOTE=$(git -C "$APP_DIR" remote get-url origin 2>/dev/null || true)
  REPO=$(sed -E 's#(git@github\.com:|https://github\.com/)##; s#\.git$##' <<<"$REMOTE")
  [[ "$REPO" =~ ^[^/]+/[^/]+$ ]] || fail "GitHub-Repository konnte nicht aus '$REMOTE' ermittelt werden."
  TOKEN="${GITHUB_TOKEN:-}"
  [[ -z "$TOKEN" && -r "$APP_DIR/.github-token" ]] && TOKEN=$(tr -d '[:space:]' < "$APP_DIR/.github-token")
  AUTH=()
  [[ -n "$TOKEN" ]] && AUTH=(-H "Authorization: Bearer $TOKEN")
  API="https://api.github.com/repos/$REPO/releases/${TAG:+tags/$TAG}"
  [[ -z "$TAG" ]] && API="https://api.github.com/repos/$REPO/releases/latest"
  if ! curl -fsSL "${AUTH[@]}" -H "Accept: application/vnd.github+json" "$API" -o "$TMP_DIR/release.json"; then
    fail "Kein Release gefunden ($API). Erst ein Release erstellen (git tag vX.Y.Z && git push origin vX.Y.Z) – bei privatem Repository GITHUB_TOKEN setzen."
  fi
  VERSION=$(node -e 'const r=require(process.argv[1]); process.stdout.write(String(r.tag_name||"").replace(/^v/,""))' "$TMP_DIR/release.json")
  for f in "${FILES[@]}" SHA256SUMS-windows.txt; do
    URL=$(node -e 'const r=require(process.argv[1]); const a=(r.assets||[]).find(x=>x.name===process.argv[2]); process.stdout.write(a?a.url:"")' "$TMP_DIR/release.json" "$f")
    if [[ -z "$URL" ]]; then warn "$f ist im Release nicht enthalten"; continue; fi
    echo "  … lade $f"
    curl -fSL --retry 3 "${AUTH[@]}" -H "Accept: application/octet-stream" "$URL" -o "$TMP_DIR/$f"
  done
  if [[ -f "$TMP_DIR/SHA256SUMS-windows.txt" ]]; then
    (cd "$TMP_DIR" && grep -E "STARTUP-SIMULATOR-(Setup|Portable)\.exe" SHA256SUMS-windows.txt | sed 's/\r$//' | sha256sum -c --quiet -) \
      || fail "Prüfsumme stimmt nicht – Dateien werden nicht übernommen."
    ok "Prüfsummen korrekt"
  fi
fi

COUNT=0
for f in "${FILES[@]}"; do
  if [[ -s "$TMP_DIR/$f" ]]; then
    mv -f "$TMP_DIR/$f" "$DL_DIR/$f.new" && mv -f "$DL_DIR/$f.new" "$DL_DIR/$f"
    COUNT=$((COUNT + 1))
  fi
done
((COUNT > 0)) || fail "Keine Client-Dateien bereitgestellt."
printf '{ "version": "%s", "updatedAt": "%s" }\n' "$VERSION" "$(date -Iseconds)" > "$DL_DIR/version.json"
OWNER=$(stat -c '%U' "$APP_DIR")
chown -R "$OWNER:$OWNER" "$DL_DIR" 2>/dev/null || true
chmod 644 "$DL_DIR"/*
ok "Windows-Client $VERSION bereitgestellt in $DL_DIR ($COUNT Datei(en))"
