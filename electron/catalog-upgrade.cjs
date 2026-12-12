const fs = require('node:fs');
const path = require('node:path');
const { ApplicationDatabase, CATALOG_TABLES } = require('./storage/application-database.cjs');

/** Migrate legacy user content before replacing only the official catalog. */
function upgradeCatalog(userCatalogPath, bundledPath) {
  const userDbPath = path.join(path.dirname(userCatalogPath), 'user.db');
  const database = new ApplicationDatabase({ dbPath: userCatalogPath, userDbPath });
  const carried = {};
  try {
    for (const table of [...CATALOG_TABLES, 'characters', 'spellbooks']) {
      if (database.prepare("SELECT 1 FROM main.sqlite_master WHERE type='table' AND name=?").get(table)) {
        carried[table] = database.prepare(`SELECT count(*) AS n FROM main.${table}`).get().n;
      }
    }
  } finally { database.close(); }
  // Never overwrite the first legacy snapshot: it may contain unidentified old edits.
  const archive = `${userCatalogPath}.pre-user-overlay.bak`;
  if (!fs.existsSync(archive)) fs.copyFileSync(userCatalogPath, archive);
  fs.copyFileSync(userCatalogPath, `${userCatalogPath}.bak`);
  const temporary = `${userCatalogPath}.tmp`;
  fs.copyFileSync(bundledPath, temporary);
  fs.renameSync(temporary, userCatalogPath);
  return carried;
}

module.exports = { upgradeCatalog };
