// better-sqlite3-kompatible Brücke auf node:sqlite (Node >= 22.16 / Electron >= 37).
// Implementiert genau die Schnittstelle, die @prisma/adapter-better-sqlite3 verwendet:
//   new Database(pfad, optionen), db.prepare(sql).bind(args).run()/.raw().all()/.columns()/.reader,
//   db.exec(sql), db.close(), db.defaultSafeIntegers(bool)
// So braucht der Offline-Modus der EXE keinen nativen Datenbanktreiber.
import { DatabaseSync } from 'node:sqlite';

// Erweiterte SQLite-Fehlercodes → Namen wie bei better-sqlite3 (der Prisma-Adapter wertet sie aus)
const CODE_NAMES = {
  1: 'SQLITE_ERROR',
  5: 'SQLITE_BUSY',
  6: 'SQLITE_LOCKED',
  19: 'SQLITE_CONSTRAINT',
  275: 'SQLITE_CONSTRAINT_CHECK',
  787: 'SQLITE_CONSTRAINT_FOREIGNKEY',
  1299: 'SQLITE_CONSTRAINT_NOTNULL',
  1555: 'SQLITE_CONSTRAINT_PRIMARYKEY',
  1811: 'SQLITE_CONSTRAINT_TRIGGER',
  2067: 'SQLITE_CONSTRAINT_UNIQUE',
};

class SqliteError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'SqliteError';
    this.code = code;
  }
}

function wrap(fn) {
  try {
    return fn();
  } catch (e) {
    if (e && typeof e.errcode === 'number') {
      const name = CODE_NAMES[e.errcode] ?? `UNKNOWN_SQLITE_ERROR_${e.errcode}`;
      // better-sqlite3 meldet z. B. „UNIQUE constraint failed: t.a“ ohne Präfix
      const msg = String(e.message).replace(/^constraint failed\s*/, '');
      throw new SqliteError(msg, name);
    }
    throw e;
  }
}

class Statement {
  #stmt;
  #args = [];
  #safeIntegers;
  #raw = false;
  constructor(stmt, safeIntegers) {
    this.#stmt = stmt;
    this.#safeIntegers = safeIntegers;
    stmt.setReadBigInts(safeIntegers);
  }
  get reader() {
    return this.#stmt.columns().length > 0;
  }
  bind(...args) {
    this.#args = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    return this;
  }
  safeIntegers(on = true) {
    this.#safeIntegers = on;
    this.#stmt.setReadBigInts(on);
    return this;
  }
  raw(on = true) {
    this.#raw = on;
    this.#stmt.setReturnArrays(on);
    return this;
  }
  columns() {
    return this.#stmt.columns().map((c) => ({ name: c.name, column: c.column, table: c.table, database: c.database, type: c.type }));
  }
  run(...args) {
    const params = args.length ? args : this.#args;
    const r = wrap(() => this.#stmt.run(...params));
    return { changes: Number(r.changes), lastInsertRowid: r.lastInsertRowid };
  }
  all(...args) {
    const params = args.length ? args : this.#args;
    return wrap(() => this.#stmt.all(...params));
  }
  get(...args) {
    const params = args.length ? args : this.#args;
    return wrap(() => this.#stmt.get(...params));
  }
}

export default class Database {
  #db;
  #safeIntegers = false;
  constructor(filename = ':memory:', options = {}) {
    this.#db = wrap(() => new DatabaseSync(filename, { readOnly: !!options.readonly, enableForeignKeyConstraints: true }));
    this.name = filename;
    this.open = true;
    const timeout = options.timeout ?? 5000;
    this.#db.exec(`PRAGMA busy_timeout = ${Number(timeout) | 0}`);
  }
  defaultSafeIntegers(on = true) {
    this.#safeIntegers = on;
    return this;
  }
  prepare(sql) {
    return new Statement(wrap(() => this.#db.prepare(sql)), this.#safeIntegers);
  }
  exec(sql) {
    wrap(() => this.#db.exec(sql));
    return this;
  }
  pragma(source) {
    return wrap(() => this.#db.prepare(`PRAGMA ${source}`).all());
  }
  close() {
    if (this.open) this.#db.close();
    this.open = false;
    return this;
  }
}
export { Database, SqliteError };
