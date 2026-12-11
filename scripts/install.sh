#!/usr/bin/env bash
# =============================================================================
# STARTUP SIMULATOR – Erstinstallation auf einem VPS
# Zielsystem: Debian 13 (Trixie), Netcup VPS, CloudPanel, Nginx, MySQL 8.4
#
# Aufruf (als root):
#   curl -fsSL https://raw.githubusercontent.com/<OWNER>/<REPO>/HEAD/scripts/install.sh -o install.sh
#   sudo bash install.sh
#
# Optionen (auch als Umgebungsvariablen nutzbar):
#   --repo URL          Git-Repository     (REPO_URL,  Standard: siehe unten)
#   --branch NAME       Branch oder Tag    (BRANCH,    Standard: Standard-Branch des Repos)
#   --dir PFAD          Installationsziel  (APP_DIR,   Standard: /opt/startup-simulator)
#   --user NAME         Systembenutzer     (APP_USER,  Standard: startupsim)
#   --port PORT         Interner App-Port  (APP_PORT,  Standard: 3100)
#   --yes               vollautomatisch: jede Rückfrage mit ihrer sicheren
#                       Voreinstellung beantworten (bestehende Konfigurationen
#                       werden dabei nicht überschrieben;
#                       Datenbankwerte optional per DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD)
#
# Datenbank: Das Skript legt Datenbank und Benutzer selbst auf dem lokalen
# MySQL/MariaDB an (Zugang über root-Socket oder CloudPanel-Master-Zugang).
# Nur wenn das nicht möglich ist, werden die Zugangsdaten abgefragt.
#
# Grundsätze:
#   * Bestehende Konfigurationen (.env, systemd-Unit, Nginx/CloudPanel-Vhosts)
#     werden NIE ungefragt überschrieben.
#   * Nginx/CloudPanel wird nicht verändert – das Skript gibt die nötigen
#     Schritte aus (CloudPanel verwaltet seine Vhosts selbst).
#   * Zugangsdaten landen nur in backend/.env (Rechte 600), nie im Git.
# =============================================================================
set -Eeuo pipefail

REPO_URL="${REPO_URL:-https://github.com/mosi-pro/startup-game.git}"
BRANCH="${BRANCH:-}"
APP_DIR="${APP_DIR:-/opt/startup-simulator}"
APP_USER="${APP_USER:-startupsim}"
APP_PORT="${APP_PORT:-3100}"
# Öffentliche Adresse des offiziellen Spielservers (fest im Desktop-Client hinterlegt)
SERVER_IP="${SERVER_IP:-62.83.118.174}"
SERVICE_NAME="startup-simulator"
REQUIRED_NODE_MAJOR=22
ASSUME_YES="${ASSUME_YES:-0}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo) REPO_URL="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --dir) APP_DIR="$2"; shift 2 ;;
    --user) APP_USER="$2"; shift 2 ;;
    --port) APP_PORT="$2"; shift 2 ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    -h|--help) sed -n '2,27p' "$0"; exit 0 ;;
    *) echo "Unbekannte Option: $1" >&2; exit 2 ;;
  esac
done

# ---------- Hilfsfunktionen ---------------------------------------------------
C_RESET=$'\e[0m'; C_BOLD=$'\e[1m'; C_GREEN=$'\e[32m'; C_YELLOW=$'\e[33m'; C_RED=$'\e[31m'; C_CYAN=$'\e[36m'
CURRENT_STEP="Vorbereitung"
step()  { CURRENT_STEP="$1"; echo; echo "${C_BOLD}${C_CYAN}==> $1${C_RESET}"; }
ok()    { echo "  ${C_GREEN}✔${C_RESET} $*"; }
warn()  { echo "  ${C_YELLOW}!${C_RESET} $*"; }
fail()  { echo "  ${C_RED}✖ $*${C_RESET}" >&2; exit 1; }
confirm() {
  local q="$1" def="${2:-n}" a
  # --yes: jede Frage mit ihrer (sicheren) Voreinstellung beantworten
  if [[ "$ASSUME_YES" == "1" ]]; then echo "  ? $q → $( [[ $def == y ]] && echo Ja || echo Nein) (automatisch)"; [[ $def == y ]]; return; fi
  read -r -p "  ? $q [$( [[ $def == y ]] && echo 'J/n' || echo 'j/N')] " a || true
  a="${a:-$def}"; [[ "$a" =~ ^[JjYy] ]]
}
ask() { # ask VAR "Frage" "Standard" [secret]
  local __var="$1" q="$2" def="${3:-}" secret="${4:-}" a
  if [[ -n "${!__var:-}" ]]; then return 0; fi
  if [[ "$ASSUME_YES" == "1" ]]; then printf -v "$__var" '%s' "$def"; return 0; fi
  if [[ -n "$secret" ]]; then read -r -s -p "  ? $q: " a; echo; else read -r -p "  ? $q${def:+ [$def]}: " a; fi
  printf -v "$__var" '%s' "${a:-$def}"
}
as_app() { runuser -u "$APP_USER" -- env HOME="$APP_DIR" npm_config_cache="$APP_DIR/.npm" "$@"; }
on_error() {
  local code=$?
  echo
  echo "${C_RED}${C_BOLD}Installation abgebrochen im Schritt: ${CURRENT_STEP} (Exit-Code ${code}).${C_RESET}" >&2
  echo "Bereits erledigte Schritte bleiben erhalten. Nach Behebung des Fehlers kann das Skript erneut ausgeführt werden." >&2
  exit "$code"
}
trap on_error ERR

[[ $EUID -eq 0 ]] || fail "Bitte als root ausführen (sudo bash install.sh)."

echo "${C_BOLD}STARTUP SIMULATOR – Serverinstallation${C_RESET}"
echo "  Repository: $REPO_URL ($BRANCH)"
echo "  Zielordner: $APP_DIR   Benutzer: $APP_USER   Port: $APP_PORT"

# ---------- 1. Debian-Version -------------------------------------------------
step "1/15 Betriebssystem prüfen"
. /etc/os-release
if [[ "${ID:-}" == "debian" && "${VERSION_ID:-}" == "13" ]]; then
  ok "Debian 13 (${VERSION_CODENAME:-trixie}) erkannt"
else
  warn "Erkannt: ${PRETTY_NAME:-unbekannt}. Getestet ist Debian 13."
  confirm "Trotzdem fortfahren?" n || fail "Abgebrochen."
fi
if [[ -d /home/clp || -x /usr/bin/clpctl ]]; then ok "CloudPanel erkannt"; CLOUDPANEL=1; else warn "CloudPanel nicht gefunden – Nginx-Konfiguration bitte manuell (siehe docs/INSTALLATION.md)"; CLOUDPANEL=0; fi

# ---------- 2. Abhängigkeiten ---------------------------------------------------
step "2/15 Abhängigkeiten prüfen"
MISSING=()
for bin in git curl openssl; do command -v "$bin" >/dev/null || MISSING+=("$bin"); done
if ((${#MISSING[@]})); then
  warn "Fehlende Pakete: ${MISSING[*]}"
  confirm "Mit apt installieren?" y || fail "Benötigte Pakete fehlen."
  apt-get update -qq && apt-get install -y -qq "${MISSING[@]}"
fi
ok "git, curl, openssl vorhanden"
if command -v mysqldump >/dev/null || command -v mariadb-dump >/dev/null; then ok "mysqldump vorhanden (für Backups in update.sh)"; else warn "mysqldump fehlt noch – wird bei Bedarf mit der Datenbank installiert"; fi

# ---------- 3. Node.js ----------------------------------------------------------
step "3/15 Node.js prüfen"
node_major() { node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/'; }
if ! command -v node >/dev/null || (( $(node_major) < REQUIRED_NODE_MAJOR )); then
  warn "Node.js >= ${REQUIRED_NODE_MAJOR} wird benötigt (gefunden: $(node -v 2>/dev/null || echo 'keins'))."
  if confirm "Node.js ${REQUIRED_NODE_MAJOR} LTS aus dem offiziellen NodeSource-Repository installieren?" y; then
    curl -fsSL "https://deb.nodesource.com/setup_${REQUIRED_NODE_MAJOR}.x" | bash -
    apt-get install -y -qq nodejs
  else
    fail "Bitte Node.js ${REQUIRED_NODE_MAJOR}+ installieren und erneut starten."
  fi
fi
ok "Node.js $(node -v), npm $(npm -v)"

# ---------- 4. Projektverzeichnis & Benutzer -------------------------------------
step "4/15 Projektverzeichnis und Systembenutzer"
if ! id "$APP_USER" >/dev/null 2>&1; then
  confirm "Systembenutzer '$APP_USER' anlegen?" y || fail "Benutzer wird benötigt."
  useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
  ok "Benutzer $APP_USER angelegt"
else
  ok "Benutzer $APP_USER existiert"
fi
RESUME=0
if [[ -d "$APP_DIR/.git" ]]; then
  if [[ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]]; then
    fail "$APP_DIR enthält bereits eine Installation. Für Aktualisierungen bitte scripts/update.sh verwenden."
  fi
  warn "In $APP_DIR liegt eine abgebrochene Installation (noch kein Dienst eingerichtet)."
  confirm "Installation fortsetzen? (backend/.env bleibt erhalten)" y || fail "Abgebrochen."
  RESUME=1
elif [[ -d "$APP_DIR" ]] && find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name .npm | grep -q .; then
  fail "$APP_DIR existiert und ist nicht leer. Bitte anderen Ordner wählen (--dir)."
fi
mkdir -p "$APP_DIR"
chown "$APP_USER:$APP_USER" "$APP_DIR"
ok "$APP_DIR bereit"

# ---------- 5. Repository klonen -----------------------------------------------
step "5/15 Repository klonen"
if [[ "$RESUME" == "1" ]]; then
  [[ -n "$BRANCH" ]] || BRANCH=$(runuser -u "$APP_USER" -- git -C "$APP_DIR" rev-parse --abbrev-ref HEAD)
  runuser -u "$APP_USER" -- git -C "$APP_DIR" fetch --depth 50 origin "$BRANCH"
  runuser -u "$APP_USER" -- git -C "$APP_DIR" reset --hard FETCH_HEAD
else
  runuser -u "$APP_USER" -- git clone ${BRANCH:+--branch "$BRANCH"} --depth 50 "$REPO_URL" "$APP_DIR"
fi
ok "Version: $(runuser -u "$APP_USER" -- git -C "$APP_DIR" describe --tags --always 2>/dev/null)"

# ---------- 6. Dependencies -----------------------------------------------------
step "6/15 Abhängigkeiten installieren (npm ci)"
cd "$APP_DIR"
# Nur Spielserver-Pakete (Backend + gemeinsame Spiellogik). Oberfläche und Electron
# werden auf dem Server nicht benötigt – spart ca. 400 MB Speicherplatz.
as_app env ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund -w shared -w backend
ok "npm-Pakete installiert"

# ---------- 7. Datenbank und Umgebungsvariablen ------------------------------------
step "7/15 Datenbank auf diesem Server einrichten (backend/.env)"
ENV_FILE="$APP_DIR/backend/.env"
DB_NAME="${DB_NAME:-startup_sim}"

write_env() {
  ENC_PW=$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DB_PASSWORD")
  ENC_USER=$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$DB_USER")
  JWT_SECRET=$(openssl rand -hex 48)
  umask 077
  cat > "$ENV_FILE" <<EOF
# Erzeugt von install.sh am $(date -Iseconds)
NODE_ENV=production
HOST=127.0.0.1
PORT=${APP_PORT}
DATABASE_URL="mysql://${ENC_USER}:${ENC_PW}@${DB_HOST}:${DB_PORT}/${DB_NAME}"
DATABASE_CONNECTION_LIMIT=4
JWT_ACCESS_SECRET="${JWT_SECRET}"
TRUST_PROXY=1
WORLD_EVENT_RETENTION=1000
CLOCK_MAX_CATCHUP_DAYS=30
LOG_LEVEL=info
EOF
  umask 022
  chown "$APP_USER:$APP_USER" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  ok "backend/.env geschrieben (Rechte 600)"
}

ask_db_manually() {
  echo "  Bitte die Zugangsdaten einer vorhandenen Datenbank angeben (CloudPanel → Databases)."
  unset DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD
  ask DB_HOST "MySQL-Host" "127.0.0.1"
  ask DB_PORT "MySQL-Port" "3306"
  ask DB_NAME "Datenbankname" "startup_sim"
  ask DB_USER "Datenbankbenutzer" "startup_sim"
  ask DB_PASSWORD "Datenbankpasswort" "" secret
  [[ -n "$DB_PASSWORD" ]] || fail "Ein Datenbankpasswort ist erforderlich."
}

# Verwaltungszugang zum lokalen MySQL/MariaDB finden: erst root über den Socket,
# dann der Master-Zugang von CloudPanel. Das Passwort steht nur in einer
# temporären Datei mit Rechten 600 und taucht nicht in der Prozessliste auf.
# Läuft auf diesem Server ein MySQL/MariaDB? Wenn nein: MariaDB aus Debian installieren
# (nach Rückfrage). Fehlt nur das Kommandozeilenprogramm, wird es nachinstalliert.
MYSQL_BIN=""
detect_mysql_bin() {
  if command -v mysql >/dev/null; then MYSQL_BIN=mysql
  elif command -v mariadb >/dev/null; then MYSQL_BIN=mariadb
  else MYSQL_BIN=""; fi
}
db_server_running() {
  local u
  for u in mysql mariadb mysqld; do systemctl is-active --quiet "$u" 2>/dev/null && return 0; done
  command -v ss >/dev/null && ss -ltn 2>/dev/null | grep -qE '[:.]3306[[:space:]]' && return 0
  return 1
}
ensure_db_server() {
  detect_mysql_bin
  if db_server_running; then
    ok "Datenbankserver läuft"
    if [[ -z "$MYSQL_BIN" ]]; then
      warn "Datenbankserver läuft, aber das Programm 'mysql' fehlt."
      if confirm "MySQL/MariaDB-Client mit apt installieren (default-mysql-client)?" y; then
        apt-get update -qq && apt-get install -y -qq default-mysql-client
        detect_mysql_bin
      fi
    fi
    return 0
  fi
  warn "Auf diesem Server läuft keine Datenbank (MySQL/MariaDB)."
  confirm "MariaDB (Datenbank aus Debian) installieren und starten? Sie ist nur lokal erreichbar." y \
    || return 1
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mariadb-server mariadb-client >/dev/null
  # Kompatibilitätsnamen (mysql, mysqldump) – in Debian 13 ein eigenes Paket
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mariadb-client-compat >/dev/null 2>&1 || true
  systemctl enable --now mariadb
  detect_mysql_bin
  ok "MariaDB installiert und gestartet ($($MYSQL_BIN --version 2>/dev/null | head -1))"
}

MYSQL_ADMIN_CNF=""
cleanup_admin_cnf() { if [[ -n "$MYSQL_ADMIN_CNF" ]]; then rm -f "$MYSQL_ADMIN_CNF"; fi; }
trap cleanup_admin_cnf EXIT
mysql_admin() { "$MYSQL_BIN" --defaults-extra-file="$MYSQL_ADMIN_CNF" --batch --skip-column-names "$@"; }
find_mysql_admin() {
  [[ -n "$MYSQL_BIN" ]] || return 1
  MYSQL_ADMIN_CNF=$(mktemp); chmod 600 "$MYSQL_ADMIN_CNF"
  printf '[client]\nuser=root\n' > "$MYSQL_ADMIN_CNF"
  if mysql_admin -e 'SELECT 1' >/dev/null 2>&1; then ok "Datenbankzugang: root über lokalen Socket"; return 0; fi
  if command -v clpctl >/dev/null; then
    local row h p u pw
    # Ausgabe ist eine Tabelle: | Host | Port | User | Password | – erste Datenzeile verwenden
    row=$(clpctl db:show:master-credentials 2>/dev/null | grep '^|' | sed -n '2p' || true)
    if [[ -n "$row" ]]; then
      IFS='|' read -r _ h p u pw _ <<<"$row"
      h=$(xargs <<<"$h"); p=$(xargs <<<"$p"); u=$(xargs <<<"$u"); pw=$(sed 's/^ *//;s/ *$//' <<<"$pw")
      printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword="%s"\n' "${h:-127.0.0.1}" "${p:-3306}" "$u" "$pw" > "$MYSQL_ADMIN_CNF"
      if mysql_admin -e 'SELECT 1' >/dev/null 2>&1; then ok "Datenbankzugang: CloudPanel-Master-Zugang"; return 0; fi
    fi
  fi
  return 1
}

provision_local_db() {
  DB_HOST=127.0.0.1
  DB_PORT=$(mysql_admin -e 'SELECT @@port' 2>/dev/null || echo 3306)
  DB_USER="${DB_USER:-startup_sim}"
  DB_PASSWORD=$(openssl rand -hex 24)
  mysql_admin <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASSWORD}';
CREATE USER IF NOT EXISTS '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PASSWORD}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASSWORD}';
ALTER USER '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PASSWORD}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL
  ok "Datenbank '${DB_NAME}' und Benutzer '${DB_USER}' auf diesem Server eingerichtet (Passwort zufällig erzeugt)"
}

db_check() { (cd "$APP_DIR/backend" && as_app npm run --silent db:check); }

as_app npm run build:backend
if [[ -f "$ENV_FILE" ]] && db_check; then
  ok "Vorhandene backend/.env funktioniert – bleibt unverändert."
else
  if [[ -f "$ENV_FILE" ]]; then
    warn "Die vorhandene backend/.env funktioniert nicht."
    confirm "Datenbank automatisch einrichten und backend/.env neu schreiben?" y || fail "Abgebrochen – backend/.env bitte manuell korrigieren."
  fi
  if [[ -n "${DB_PASSWORD:-}" ]]; then
    DB_HOST="${DB_HOST:-127.0.0.1}"; DB_PORT="${DB_PORT:-3306}"; DB_USER="${DB_USER:-startup_sim}"
    ok "Datenbankwerte aus Umgebungsvariablen übernommen"
  elif ensure_db_server && find_mysql_admin; then
    provision_local_db
  else
    warn "Kein automatischer Verwaltungszugang zur lokalen Datenbank möglich."
    ask_db_manually
  fi
  write_env
fi

# ---------- 8. Datenbankverbindung ----------------------------------------------
step "8/15 Datenbankverbindung prüfen"
cd "$APP_DIR/backend"
for attempt in 1 2 3; do
  if as_app npm run --silent db:check; then break; fi
  if [[ "$attempt" == "3" || "$ASSUME_YES" == "1" ]]; then
    fail "Keine Verbindung zur Datenbank. Ausgabe oben prüfen und install.sh erneut starten."
  fi
  confirm "Datenbank-Zugangsdaten von Hand eingeben (backend/.env wird ersetzt)?" y \
    || fail "Keine Verbindung zur Datenbank. Ausgabe oben prüfen und install.sh erneut starten."
  ask_db_manually
  write_env
done

# ---------- 9. Migrationen --------------------------------------------------------
step "9/15 Datenbankmigrationen ausführen"
as_app npx prisma migrate deploy
as_app npm run db:seed:prod
ok "Schema aktuell, Stammdaten geladen"

# ---------- 10./11. Aufräumen & Build prüfen ----------------------------------------
step "10/15 Speicherplatz sparen (npm-Cache leeren)"
as_app npm cache clean --force >/dev/null 2>&1 || true
ok "npm-Cache geleert"
step "11/15 Backend-Build prüfen"
[[ -f "$APP_DIR/backend/dist/src/server.js" ]] || fail "Backend-Build fehlt."
ok "backend/dist bereit"

# ---------- 12. Dienst starten ------------------------------------------------------
step "12/15 Anwendung als systemd-Dienst starten"
UNIT="/etc/systemd/system/${SERVICE_NAME}.service"
write_unit() {
  cat > "$UNIT" <<EOF
[Unit]
Description=STARTUP SIMULATOR Spielserver
After=network-online.target mysql.service mariadb.service
Wants=network-online.target

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${APP_DIR}/backend
Environment=NODE_ENV=production
# Server mit 3 GB RAM: Node begrenzt, MySQL/CloudPanel behalten genug Luft.
ExecStart=$(command -v node) --max-old-space-size=320 dist/src/server.js
MemoryHigh=450M
MemoryMax=600M
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=30
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
}
if [[ -f "$UNIT" ]]; then
  if confirm "$UNIT existiert bereits. Überschreiben?" n; then write_unit; ok "Unit aktualisiert"; else warn "Bestehende Unit bleibt unverändert"; fi
else
  write_unit; ok "Unit angelegt: $UNIT"
fi
systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME"
ok "Dienst gestartet"

# ---------- 13. Healthcheck --------------------------------------------------------
step "13/15 Healthcheck"
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${APP_PORT}/api/health" >/tmp/startup-sim-health.json 2>/dev/null; then
    ok "Server antwortet: $(cat /tmp/startup-sim-health.json)"
    rm -f /tmp/startup-sim-health.json
    HEALTH_OK=1; break
  fi
  sleep 2
done
if [[ "${HEALTH_OK:-0}" != "1" ]]; then
  journalctl -u "$SERVICE_NAME" -n 40 --no-pager || true
  fail "Healthcheck fehlgeschlagen. Logs siehe oben (journalctl -u $SERVICE_NAME)."
fi

# ---------- 14. Webserver (Nginx) ----------------------------------------------------
step "14/15 Webserver (Nginx) für http://${SERVER_IP} anbinden"
NGINX_CONF="/etc/nginx/sites-enabled/startup-simulator.conf"
NGINX_DONE=0
[[ "$CLOUDPANEL" == "1" ]] && echo "  CloudPanel erkannt: Der neue Block gilt nur für Anfragen an ${SERVER_IP}; CloudPanel-Sites bleiben unberührt."
if ! command -v nginx >/dev/null; then
  if command -v ss >/dev/null && ss -ltn 2>/dev/null | grep -qE '[:.]80[[:space:]]'; then
    warn "Port 80 ist von einem anderen Programm belegt – Nginx wird nicht installiert."
  elif confirm "Nginx ist nicht installiert. Jetzt installieren (für http://${SERVER_IP})?" y; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nginx >/dev/null || true
    # Ohne IPv6 startet die Debian-Standardseite nicht (listen [::]:80) – nur in der frisch installierten Datei anpassen
    [[ -e /proc/net/if_inet6 ]] || sed -i '/listen \[::\]/d' /etc/nginx/sites-available/default 2>/dev/null || true
    systemctl enable --now nginx
    ok "Nginx installiert"
  fi
fi
if ! command -v nginx >/dev/null; then
  warn "Nginx nicht verfügbar – bitte manuell einrichten (docs/nginx/startup-simulator-ip.conf)."
elif [[ -e "$NGINX_CONF" ]]; then
  warn "$NGINX_CONF existiert bereits – wird nicht verändert."
  NGINX_DONE=1
elif grep -rqsF -- "server_name ${SERVER_IP}" /etc/nginx/ 2>/dev/null; then
  warn "Für ${SERVER_IP} existiert bereits ein Nginx-Serverblock – wird nicht verändert."
  warn "Bitte dort auf 127.0.0.1:${APP_PORT} weiterleiten (inkl. WebSocket-Header, siehe docs/nginx/startup-simulator-ip.conf)."
elif confirm "Nginx-Serverblock für http://${SERVER_IP} → 127.0.0.1:${APP_PORT} anlegen ($NGINX_CONF)?" y; then
  sed -e "s/__SERVER_IP__/${SERVER_IP}/g" -e "s/__PORT__/${APP_PORT}/g" "$APP_DIR/docs/nginx/startup-simulator-ip.conf" > "$NGINX_CONF"
  [[ -e /proc/net/if_inet6 ]] || sed -i '/listen \[::\]/d' "$NGINX_CONF"
  if nginx -t 2>/tmp/startup-sim-nginx.log; then
    systemctl reload nginx
    ok "Nginx neu geladen – Spiel erreichbar unter http://${SERVER_IP}/"
    NGINX_DONE=1
  else
    cat /tmp/startup-sim-nginx.log >&2
    rm -f "$NGINX_CONF"
    warn "Nginx-Konfigurationstest fehlgeschlagen – Datei wieder entfernt, bestehende Konfiguration unverändert."
  fi
else
  warn "Übersprungen. Vorlage: $APP_DIR/docs/nginx/startup-simulator-ip.conf"
fi

# ---------- 15. Logs begrenzen ------------------------------------------------------------
step "15/15 Protokollgröße begrenzen (journald)"
JOURNAL_CONF="/etc/systemd/journald.conf.d/startup-simulator.conf"
if [[ -e "$JOURNAL_CONF" ]]; then
  ok "$JOURNAL_CONF existiert bereits"
elif grep -qsE '^\s*SystemMaxUse=' /etc/systemd/journald.conf /etc/systemd/journald.conf.d/*.conf; then
  ok "journald hat bereits eine Größenbegrenzung – unverändert"
elif confirm "Systemprotokolle (journald) auf 300 MB begrenzen?" y; then
  mkdir -p /etc/systemd/journald.conf.d
  printf '[Journal]\nSystemMaxUse=300M\n' > "$JOURNAL_CONF"
  systemctl restart systemd-journald || true
  ok "journald auf 300 MB begrenzt"
else
  warn "Übersprungen"
fi

# ---------- Abschluss ------------------------------------------------------------------
echo
ADMIN_INFO=""
if confirm "Jetzt ein Administratorkonto anlegen?" y; then
  ask ADMIN_EMAIL "Admin-E-Mail" "admin@startup-simulator.local"
  until [[ "$ADMIN_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; do
    warn "Keine gültige E-Mail-Adresse (Beispiel: name@beispiel.de)."
    unset ADMIN_EMAIL; ask ADMIN_EMAIL "Admin-E-Mail" "admin@startup-simulator.local"
  done
  ask ADMIN_NAME "Admin-Benutzername" "admin"
  if ADMIN_OUT=$(cd "$APP_DIR/backend" && as_app npm run --silent admin:create -- "$ADMIN_EMAIL" "$ADMIN_NAME" 2>&1); then
    echo "$ADMIN_OUT"
    ADMIN_INFO=$(grep -E "angelegt|Administrator|Passwort" <<<"$ADMIN_OUT" | sed 's/^ */    /' || true)
  else
    echo "$ADMIN_OUT" >&2
    warn "Administrator konnte nicht angelegt werden – später: cd $APP_DIR/backend && sudo -u $APP_USER npm run admin:create -- <email> <name>"
  fi
fi

NGINX_HINT=""
[[ "$NGINX_DONE" == "1" ]] || NGINX_HINT="(nach Einrichtung von Nginx)"
cat <<EOF

${C_BOLD}${C_GREEN}Installation abgeschlossen.${C_RESET}

  Spielserver:  http://${SERVER_IP}/ ${NGINX_HINT}
  Spieler starten die Windows-App – sie verbindet sich automatisch mit ${SERVER_IP}.

  Admin-Login (im Spiel):
${ADMIN_INFO:-    – kein neues Konto angelegt –}

  Dienst:   systemctl status ${SERVICE_NAME}
  Logs:     journalctl -u ${SERVICE_NAME} -f
  Update:   sudo bash ${APP_DIR}/scripts/update.sh
EOF
