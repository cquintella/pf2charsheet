const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { upgradeCatalog } = require('../electron/catalog-upgrade.cjs');
const { startLocalServer, resolveSqlJsWasmPath } = require('../electron/apiServer.cjs');
const { ROOT, skipNoCatalog, tempCatalog, client } = require('./helpers.cjs');

test('catalog upgrade keeps creatures created in the compendium editor', { skip: skipNoCatalog }, async () => {
  const user = tempCatalog();
  const bundled = tempCatalog();
  try {
    const server = await startLocalServer({ dbPath: user.dbPath, distDir: path.join(ROOT, 'dist'), iconsDir: null });
    let createdId;
    try {
      const api = client(server.port);
      const created = await api('/api/creatures', { method: 'POST', body: { name: 'Upgrade Survivor', level: -1, traits: '["animal"]', hp: 7 } });
      assert.equal(created.status, 200, created.text);
      createdId = created.json.id;
      assert.match(createdId, /^custom-creature-/);
    } finally { server.close(); }

    // A bundled creature edited by the user must come back from the new package.
    const userDb = new DatabaseSync(user.dbPath);
    const tigoneBefore = userDb.prepare("SELECT name FROM animals WHERE id = 'custom-tigone'").get();
    if (tigoneBefore) userDb.prepare("UPDATE animals SET name = 'Edited Tigone' WHERE id = 'custom-tigone'").run();
    userDb.close();

    const SQL = await require('sql.js')({ locateFile: () => resolveSqlJsWasmPath() });
    const carried = upgradeCatalog(SQL, user.dbPath, bundled.dbPath);
    assert.equal(carried.animals, 1);

    const upgraded = new DatabaseSync(user.dbPath, { readOnly: true });
    try {
      const creature = upgraded.prepare('SELECT name, level, hp FROM animals WHERE id = ?').get(createdId);
      assert.deepEqual({ ...creature }, { name: 'Upgrade Survivor', level: -1, hp: 7 });
      if (tigoneBefore) assert.equal(upgraded.prepare("SELECT name FROM animals WHERE id = 'custom-tigone'").get().name, tigoneBefore.name);
    } finally { upgraded.close(); }
  } finally {
    user.cleanup();
    bundled.cleanup();
  }
});
