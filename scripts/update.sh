#!/usr/bin/env bash
# =============================================================================
# STARTUP SIMULATOR – Update einer bestehenden Serverinstallation
#
# Aufruf (als root):
#   sudo bash /opt/startup-simulator/scripts/update.sh [Optionen]
#
# Optionen:
#   --ref REF         Ziel-Version: Tag (z. B. v0.2.0) oder Branch. Standard: aktueller Branch
#   --dir PFAD        Installationsordner (APP_DIR, Standard: /opt/startup-simulator)
#   --skip-backup     Kein Datenbank-Backup (NICHT empfohlen)
#   --rollback        Code auf den Stand vor dem letzten Update zurücksetzen
#   --yes             Rückfragen automatisch bestätigen
#
# Ablauf: Stand prüfen → DB-Backup → Code holen → npm ci → Migrationen prüfen
#         und ausführen → Build → Dienst neu starten → Healthcheck.
# Bei Fehlern bricht das Skript mit klarer Meldung ab; der Dienst läuft bis
# zum Neustart-Schritt mit der alten Version weiter.
# =============================================================================
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/startup-simulator}"
SERVICE_NAME="startup-simulator"
REF=""
SKIP_BACKUP=0
ROLLBACK=0
ASSUME_YES="${ASSUME_YES:-0}"
KEEP_BACKUPS="${KEEP_BACKUPS:-14}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ref) REF="$2"; shift 2 ;;
    --dir) APP_DIR="$2"; shift 2 ;;
    --skip-backup) SKIP_BACKUP=1; shift ;;
    --rollback) ROLLBACK=1; shift ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "Unbekannte Option: $1" >&2; exit 2 ;;
  esac
done

C_RESET=$'\e[0m'; C_BOLD=$'\e[1m'; C_GREEN=$'\e[32m'; C_YELLOW=$'\e[33m'; C_RED=$'\e[31m'; C_CYAN=$'\e[36m'
CURRENT_STEP="Vorbereitung"
RESTARTED=0
step() { CURRENT_STEP="$1"; echo; echo "${C_BOLD}${C_CYAN}==> $1${C_RESET}"; }
ok()   { echo "  ${C_GREEN}✔${C_RESET} $*"; }
warn() { echo "  ${C_YELLOW}!${C_RESET} $*"; }
fail() { echo "  ${C_RED}✖ $*${C_RESET}" >&2; exit 1; }
confirm() {
  local a; [[ "$ASSUME_YES" == "1" ]] && return 0
  read -r -p "  ? $1 [j/N] " a || true; [[ "$a" =~ ^[JjYy] ]]
}

[[ $EUID -eq 0 ]] || fail "Bitte als root ausführen."
[[ -d "$APP_DIR/.git" ]] || fail "Keine Installation in $APP_DIR gefunden (zuerst install.sh ausführen)."
APP_USER=$(stat -c '%U' "$APP_DIR")
STATE_DIR="$APP_DIR/.update-state"
BACKUP_DIR="$APP_DIR/backups"
as_app() { runuser -u "$APP_USER" -- env HOME="$APP_DIR" npm_config_cache="$APP_DIR/.npm" "$@"; }
git_app() { runuser -u "$APP_USER" -- git -C "$APP_DIR" "$@"; }
PORT=$(grep -E '^PORT=' "$APP_DIR/backend/.env" | cut -d= -f2 | tr -d '"' || true); PORT="${PORT:-3100}"

on_error() {
  local code=$?
  echo
  echo "${C_RED}${C_BOLD}Update fehlgeschlagen im Schritt: ${CURRENT_STEP} (Exit-Code ${code}).${C_RESET}" >&2
  if [[ "$RESTARTED" == "0" ]]; then
    echo "Der laufende Dienst wurde NICHT neu gestartet und läuft mit der bisherigen Version weiter." >&2
    echo "Achtung: Der Code im Ordner ist ggf. bereits auf der neuen Version. Vor dem nächsten Neustart:" >&2
  fi
  echo "  Code zurücksetzen:    sudo bash $APP_DIR/scripts/update.sh --rollback" >&2
  [[ -n "${BACKUP_FILE:-}" ]] && echo "  Datenbank-Backup:     $BACKUP_FILE" >&2
  echo "  Logs:                 journalctl -u $SERVICE_NAME -n 100" >&2
  exit "$code"
}
trap on_error ERR

health() {
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:${PORT}/api/health" 2>/dev/null; then echo; return 0; fi
    sleep 2
  done
  return 1
}

rebuild_and_restart() {
  step "Abhängigkeiten installieren"
  ( cd "$APP_DIR" && as_app env ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund )
  step "Datenbankmigrationen prüfen und ausführen"
  ( cd "$APP_DIR/backend" && as_app npx prisma generate >/dev/null )
  ( cd "$APP_DIR/backend" && as_app npx prisma migrate status ) || warn "Ausstehende Migrationen gefunden – werden jetzt angewendet."
  ( cd "$APP_DIR/backend" && as_app npx prisma migrate deploy )
  ok "Migrationen angewendet"
  step "Frontend und Backend bauen"
  ( cd "$APP_DIR" && as_app npm run build )
  ( cd "$APP_DIR/backend" && as_app npm run db:seed:prod )
  ok "Build abgeschlossen"
  step "Dienst neu starten"
  RESTARTED=1
  systemctl restart "$SERVICE_NAME"
  ok "Dienst neu gestartet (Spielzeit wird gesichert und nach dem Start fortgesetzt)"
  step "Healthcheck"
  if ! health; then
    journalctl -u "$SERVICE_NAME" -n 50 --no-pager || true
    fail "Healthcheck fehlgeschlagen – der Server antwortet nicht."
  fi
  ok "Server antwortet"
}

# ---------- Rollback ----------------------------------------------------------------
if [[ "$ROLLBACK" == "1" ]]; then
  [[ -f "$STATE_DIR/previous_commit" ]] || fail "Kein vorheriger Stand gespeichert."
  PREV=$(cat "$STATE_DIR/previous_commit")
  warn "Code wird auf $PREV zurückgesetzt. Datenbankmigrationen werden NICHT automatisch zurückgerollt."
  warn "Bei Schemaänderungen ggf. das Backup einspielen: gunzip -c <backup.sql.gz> | mysql ..."
  confirm "Fortfahren?" || exit 0
  git_app checkout --quiet "$PREV"
  rebuild_and_restart
  ok "Rollback auf $PREV abgeschlossen."
  exit 0
fi

# ---------- 1. Aktuellen Stand prüfen ------------------------------------------------
step "1/9 Aktuellen Stand prüfen"
CURRENT=$(git_app rev-parse HEAD)
CURRENT_DESC=$(git_app describe --tags --always)
ok "Installiert: $CURRENT_DESC ($CURRENT)"
if [[ -n "$(git_app status --porcelain --untracked-files=no)" ]]; then
  git_app status --short --untracked-files=no
  fail "Lokale Änderungen an versionierten Dateien gefunden. Bitte sichern/zurücksetzen – das Update überschreibt sie nicht."
fi
systemctl is-active --quiet "$SERVICE_NAME" && ok "Dienst läuft" || warn "Dienst läuft derzeit nicht"
command -v node >/dev/null || fail "Node.js fehlt."

# ---------- 2. Datenbank-Backup -------------------------------------------------------
step "2/9 Datenbank-Backup erstellen"
if [[ "$SKIP_BACKUP" == "1" ]]; then
  warn "Backup übersprungen (--skip-backup)"
else
  command -v mysqldump >/dev/null || fail "mysqldump fehlt (apt install default-mysql-client). Alternativ --skip-backup (nicht empfohlen)."
  mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
  # Zugangsdaten sicher aus DATABASE_URL lesen (ohne sie im Prozesslisting zu zeigen)
  eval "$(cd "$APP_DIR/backend" && node -e '
    require("dotenv").config({ quiet: true });
    const u = new URL(process.env.DATABASE_URL);
    const q = (s) => "\x27" + String(s).replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
    console.log("DB_HOST=" + q(u.hostname));
    console.log("DB_PORT=" + q(u.port || "3306"));
    console.log("DB_USER=" + q(decodeURIComponent(u.username)));
    console.log("DB_PASS=" + q(decodeURIComponent(u.password)));
    console.log("DB_NAME=" + q(u.pathname.slice(1)));
  ')"
  BACKUP_FILE="$BACKUP_DIR/${DB_NAME}-$(date +%Y%m%d-%H%M%S)-${CURRENT:0:8}.sql.gz"
  MYSQL_PWD="$DB_PASS" mysqldump --host="$DB_HOST" --port="$DB_PORT" --user="$DB_USER" \
    --single-transaction --routines --triggers --no-tablespaces "$DB_NAME" | gzip > "$BACKUP_FILE"
  [[ -s "$BACKUP_FILE" ]] || fail "Backup-Datei ist leer."
  chmod 600 "$BACKUP_FILE"
  ok "Backup: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"
  # Alte Backups aufräumen
  ls -1t "$BACKUP_DIR"/*.sql.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
  unset DB_PASS
fi

# ---------- 3. Neue Version abrufen -------------------------------------------------------
step "3/9 Neue Version von GitHub abrufen"
mkdir -p "$STATE_DIR"; chown "$APP_USER:$APP_USER" "$STATE_DIR"
git_app fetch --tags --prune origin
if [[ -z "$REF" ]]; then
  BRANCH=$(git_app rev-parse --abbrev-ref HEAD)
  [[ "$BRANCH" != "HEAD" ]] || fail "Installation ist auf einem Tag fixiert. Bitte --ref <tag|branch> angeben."
  git_app merge --ff-only "origin/$BRANCH" || fail "Fast-Forward nicht möglich (lokaler Branch weicht ab)."
else
  git_app checkout --quiet "$REF"
  if git_app show-ref --verify --quiet "refs/remotes/origin/$REF"; then git_app merge --ff-only "origin/$REF"; fi
fi
NEW=$(git_app rev-parse HEAD)
if [[ "$NEW" == "$CURRENT" ]]; then
  ok "Bereits aktuell ($CURRENT_DESC). Nichts zu tun."
  exit 0
fi
# Rücksprungpunkt erst speichern, wenn sich der Code tatsächlich ändert
echo "$CURRENT" > "$STATE_DIR/previous_commit"
ok "Aktualisiere $CURRENT_DESC → $(git_app describe --tags --always)"
git_app log --oneline "$CURRENT..$NEW" | head -20 | sed 's/^/    /'

# ---------- 4.–9. Installation, Migration, Build, Neustart, Healthcheck -----------------------
rebuild_and_restart

# ---------- Windows-Client aktualisieren (nicht kritisch) ---------------------------------
step "Windows-Client auf dem Server aktualisieren"
FETCH_ARGS=(--dir "$APP_DIR")
if git_app describe --tags --exact-match >/dev/null 2>&1; then FETCH_ARGS+=(--tag "$(git_app describe --tags --exact-match)"); fi
bash "$APP_DIR/scripts/fetch-client.sh" "${FETCH_ARGS[@]}" || warn "Client-Downloads nicht aktualisiert (der Spielserver läuft trotzdem)."

echo
echo "${C_BOLD}${C_GREEN}Update erfolgreich: $(git_app describe --tags --always)${C_RESET}"
[[ -n "${BACKUP_FILE:-}" ]] && echo "Backup der vorherigen Datenbank: $BACKUP_FILE"
