const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { upgradeCatalog } = require('../electron/catalog-upgrade.cjs');
const { startLocalServer } = require('../electron/apiServer.cjs');
const { ROOT, skipNoCatalog, tempCatalog, client } = require('./helpers.cjs');

test('catalog replacement preserves created creatures and overrides of distributed creatures', { skip: skipNoCatalog }, async () => {
  const user = tempCatalog(); const bundled = tempCatalog();
  let server;
  try {
    const options = {dbPath:user.dbPath,distDir:path.join(ROOT,'dist'),iconsDir:null};
    server = await startLocalServer(options);
    const api = client(server.port);
    const creature = (await api('/api/creatures?limit=1')).json.creatures[0];
    const created = await api('/api/creatures',{method:'POST',body:creature});
    assert.equal(created.status,200,created.text);
    assert.match(created.json.id,/^custom-creature-/);
    const edited = {...creature, rarity:creature.rarity === 'rare' ? 'common' : 'rare'};
    assert.equal((await api('/api/creatures',{method:'PUT',body:edited})).status,200);
    server.close(); server=null;
    const carried = upgradeCatalog(user.dbPath,bundled.dbPath);
    assert.ok(carried.animals >= 2);
    const official = new DatabaseSync(user.dbPath,{readOnly:true});
    try {
      assert.equal(official.prepare('SELECT id FROM animals WHERE id=?').get(created.json.id),undefined);
      assert.equal(official.prepare('SELECT rarity FROM animals WHERE id=?').get(creature.id).rarity,creature.rarity);
    } finally {official.close();}
    server = await startLocalServer(options);
    const result = (await client(server.port)(`/api/creatures?search=${encodeURIComponent(creature.name)}&limit=200`)).json.creatures;
    assert.ok(result.some(row => row.id === created.json.id));
    assert.equal(result.find(row => row.id === creature.id).rarity,edited.rarity);
  } finally {server?.close(); user.cleanup(); bundled.cleanup();}
});
