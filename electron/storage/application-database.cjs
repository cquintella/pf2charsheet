const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');

const CATALOG_TABLES = ['items', 'ancestries', 'heritages', 'backgrounds', 'classes',
  'feats', 'spells', 'equipment', 'actions', 'conditions', 'deities', 'animals', 'familiar_abilities', 'sources'];

/** User tables are writable; temporary views overlay a read-only attached catalog. */
class ApplicationDatabase {
  constructor({ dbPath, userDbPath = path.join(path.dirname(dbPath), 'user.db') }) {
    fs.mkdirSync(path.dirname(userDbPath), { recursive: true });
    this.connection = new DatabaseSync(userDbPath);
    this.depth = 0;
    this.tables = new Set();
    try {
      this.connection.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
      const catalogUrl = pathToFileURL(path.resolve(dbPath));
      catalogUrl.searchParams.set('mode', 'ro');
      this.connection.prepare('ATTACH DATABASE ? AS catalog').run(catalogUrl.href);
      this.initialize(userDbPath);
    } catch (error) { this.connection.close(); throw error; }
  }

  initialize(userDbPath) {
    const version = this.connection.prepare('PRAGMA user_version').get().user_version;
    if (version > 2) throw new Error('This user database requires a newer application');
    if (version === 1 && !fs.existsSync(`${userDbPath}.pre-overlay.bak`)) {
      this.connection.prepare('VACUUM INTO ?').run(`${userDbPath}.pre-overlay.bak`);
    }
    this.transaction(() => {
      for (const table of [...CATALOG_TABLES, 'characters', 'spellbooks']) {
        const schema = this.connection.prepare("SELECT sql FROM catalog.sqlite_master WHERE type='table' AND name=?").get(table);
        if (!schema) continue;
        this.connection.exec(schema.sql.replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?/i, 'CREATE TABLE IF NOT EXISTS main.'));
        if (CATALOG_TABLES.includes(table)) this.tables.add(table);
      }
      this.connection.exec(`CREATE TABLE IF NOT EXISTS main.sources (name TEXT PRIMARY KEY COLLATE NOCASE, edition TEXT NOT NULL DEFAULT '');
        CREATE TABLE IF NOT EXISTS main.catalog_deletions (table_name TEXT NOT NULL, entity_key TEXT NOT NULL, PRIMARY KEY(table_name,entity_key));
        CREATE TABLE IF NOT EXISTS main.preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
      if (!this.connection.prepare('PRAGMA main.table_info(sources)').all().some(column => column.name === 'edition')) {
        this.connection.exec("ALTER TABLE main.sources ADD COLUMN edition TEXT NOT NULL DEFAULT ''");
      }
      if (version < 2) this.migrateLegacy(version);
      this.connection.exec('PRAGMA user_version=2');
    });
    for (const table of this.tables) {
      const key = table === 'sources' ? 'name' : 'id';
      const columns = this.connection.prepare(`PRAGMA main.table_info(${table})`).all().map(column => column.name);
      const catalogColumns = new Set(this.connection.prepare(`PRAGMA catalog.table_info(${table})`).all().map(column => column.name));
      const projection = columns.map(column => catalogColumns.has(column) ? `c."${column}"` : `'' AS "${column}"`).join(',');
      const deletionKey = table === 'sources' ? `lower(c.${key})` : `c.${key}`;
      this.connection.exec(`CREATE TEMP VIEW "${table}" AS
        SELECT * FROM main."${table}"
        UNION ALL SELECT ${projection} FROM catalog."${table}" c
        WHERE NOT EXISTS (SELECT 1 FROM main."${table}" u WHERE u."${key}"=c."${key}")
          AND NOT EXISTS (SELECT 1 FROM main.catalog_deletions d WHERE d.table_name='${table}' AND d.entity_key=${deletionKey});`);
    }
  }

  migrateLegacy(version) {
    for (const table of ['characters', 'spellbooks']) {
      const columns = this.connection.prepare(`PRAGMA main.table_info(${table})`).all().map(column => column.name);
      if (!columns.length) continue;
      const update = columns.filter(column => column !== 'id' && column !== 'created_at').map(column => `"${column}"=excluded."${column}"`).join(',');
      // Also reconcile saves made by the old Vite backend after the v1 migration.
      this.connection.exec(`INSERT INTO main.${table} SELECT * FROM catalog.${table} WHERE true
        ON CONFLICT(id) DO UPDATE SET ${update} WHERE excluded.updated_at > ${table}.updated_at`);
    }
    for (const table of this.tables) {
      const key = table === 'sources' ? 'name' : 'id';
      const columns = this.connection.prepare(`PRAGMA catalog.table_info(${table})`).all().map(column => column.name);
      const list = columns.map(column => `"${column}"`).join(',');
      // Foundry IDs are 16 alphanumeric characters. Existing custom/imported IDs
      // use descriptive prefixes, including Dark Sun and Alluria supplements.
      const where = key === 'name' ? '1' : "length(id) != 16 OR id GLOB '*[^A-Za-z0-9]*'";
      this.connection.exec(`INSERT OR IGNORE INTO main.${table} (${list}) SELECT ${list} FROM catalog.${table} WHERE ${where}`);
    }
    // TODO: Old edits to official IDs cannot be distinguished without their original
    // catalog revision. The legacy catalog is retained and backed up on replacement.
  }

  prepare(sql) {
    // SELECTs see the overlay views. Explicit mutations always target user tables.
    const target = sql.replace(/^(\s*(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+)([a-z_]+)\b/i,
      (match, prefix, table) => this.tables.has(table) ? `${prefix}main.${table}` : match);
    const statement = this.connection.prepare(target);
    return {
      get: (...params) => statement.get(...params.map(value => value === undefined ? null : value)),
      all: (...params) => statement.all(...params.map(value => value === undefined ? null : value)),
      run: (...params) => statement.run(...params.map(value => value === undefined ? null : value)),
    };
  }

  edit(table, key) {
    this.assertTable(table);
    const column = table === 'sources' ? 'name' : 'id';
    this.connection.prepare(`INSERT OR IGNORE INTO main.${table} SELECT * FROM temp.${table} WHERE ${column}=?`).run(key);
  }

  remove(table, key) {
    this.assertTable(table);
    const column = table === 'sources' ? 'name' : 'id';
    this.transaction(() => {
      this.connection.prepare('INSERT OR IGNORE INTO main.catalog_deletions VALUES (?,?)').run(table, table === 'sources' ? key.toLowerCase() : key);
      this.connection.prepare(`DELETE FROM main.${table} WHERE ${column}=?`).run(key);
    });
  }

  assertTable(table) {
    if (!this.tables.has(table)) throw new Error('Unsupported catalog table');
  }

  transaction(callback) {
    const savepoint = `application_${this.depth++}`;
    this.connection.exec(`SAVEPOINT ${savepoint}`);
    try {
      const result = callback();
      this.connection.exec(`RELEASE ${savepoint}`);
      return result;
    } catch (error) {
      this.connection.exec(`ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
      throw error;
    } finally { this.depth--; }
  }

  close() { this.connection.close(); }
}

module.exports = { ApplicationDatabase, CATALOG_TABLES };
