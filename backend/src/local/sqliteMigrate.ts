/**
 * Migrationen für SQLite-Spielstände (Offline-Modus).
 * Wendet prisma/sqlite/migrations/<name>/migration.sql in alphabetischer Reihenfolge an und
 * merkt sich erledigte Migrationen in der Tabelle _app_migrations. Jede Migration läuft in
 * einer Transaktion – ein Spielstand ist nie halb migriert.
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function applySqliteMigrations(dbFile: string, migrationsDir: string): string[] {
  if (!existsSync(migrationsDir)) throw new Error(`Migrationsordner fehlt: ${migrationsDir}`);
  const db = new DatabaseSync(dbFile);
  const applied: string[] = [];
  try {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('CREATE TABLE IF NOT EXISTS _app_migrations (name TEXT PRIMARY KEY, appliedAt TEXT NOT NULL)');
    const done = new Set((db.prepare('SELECT name FROM _app_migrations').all() as { name: string }[]).map((r) => r.name));
    const names = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(migrationsDir, d.name, 'migration.sql')))
      .map((d) => d.name)
      .sort();
    for (const name of names) {
      if (done.has(name)) continue;
      const sql = readFileSync(join(migrationsDir, name, 'migration.sql'), 'utf8');
      // Fremdschlüssel während der Migration aus: Ein Tabellen-Neuaufbau (DROP TABLE) darf keine
      // ON-DELETE-CASCADE-Aktionen auslösen und so Spielstände löschen. Geht nur außerhalb einer Transaktion.
      db.exec('PRAGMA foreign_keys = OFF');
      db.exec('BEGIN');
      try {
        db.exec(sql);
        const broken = db.prepare('PRAGMA foreign_key_check').all();
        if (broken.length > 0) throw new Error(`Fremdschlüssel verletzt (${broken.length} Zeilen)`);
        db.prepare('INSERT INTO _app_migrations (name, appliedAt) VALUES (?, ?)').run(name, new Date().toISOString());
        db.exec('COMMIT');
        applied.push(name);
      } catch (e) {
        db.exec('ROLLBACK');
        throw new Error(`Migration ${name} fehlgeschlagen: ${(e as Error).message}`);
      } finally {
        db.exec('PRAGMA foreign_keys = ON');
      }
    }
  } finally {
    db.close();
  }
  return applied;
}

/** "file:/pfad/x.db" → "/pfad/x.db" */
export function sqlitePathFromUrl(url: string): string {
  return url.replace(/^file:/, '');
}
