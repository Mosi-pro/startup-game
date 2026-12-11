/** Prüft die Datenbankverbindung (für install.sh / update.sh). Exit-Code 0 = OK. */
import { createConnection } from 'mariadb';
import { config } from '../src/config.js';
import { parseDatabaseUrl } from '../src/db.js';

// Bewusst eine Einzelverbindung statt des Pools: so wird der echte Fehler
// (z. B. „Access denied“, „Unknown database“) angezeigt statt „pool failed“.
const db = parseDatabaseUrl(config.DATABASE_URL);

function hint(code: string | undefined): string {
  switch (code) {
    case 'ER_ACCESS_DENIED_ERROR':
      return 'Benutzername oder Passwort falsch – oder der Benutzer darf sich nicht von diesem Host anmelden (in CloudPanel den Benutzer prüfen, ggf. Passwort neu setzen).';
    case 'ER_DBACCESS_DENIED_ERROR':
      return 'Der Benutzer hat keine Rechte auf diese Datenbank. In CloudPanel Datenbank und Benutzer zusammen anlegen.';
    case 'ER_BAD_DB_ERROR':
      return 'Die Datenbank existiert nicht. In CloudPanel unter „Databases“ anlegen oder den Namen in backend/.env korrigieren.';
    case 'ECONNREFUSED':
      return 'MySQL lauscht nicht auf diesem Host/Port. Host 127.0.0.1 und Port 3306 prüfen (systemctl status mysql).';
    default:
      return 'Zugangsdaten in backend/.env prüfen.';
  }
}

createConnection({ ...db, allowPublicKeyRetrieval: true, connectTimeout: 10_000 })
  .then(async (conn) => {
    const rows = await conn.query<{ v: string }[]>('SELECT VERSION() AS v');
    console.log(`✔ Datenbank erreichbar (MySQL ${rows[0]?.v ?? '?'}, ${db.user}@${db.host}:${db.port}/${db.database})`);
    await conn.end();
  })
  .catch((e: Error & { code?: string }) => {
    console.error(`✖ Datenbank nicht erreichbar (${db.user}@${db.host}:${db.port}/${db.database})`);
    console.error(`  Fehler: ${e.code ?? ''} ${e.message}`);
    console.error(`  Hinweis: ${hint(e.code)}`);
    process.exit(1);
  });
