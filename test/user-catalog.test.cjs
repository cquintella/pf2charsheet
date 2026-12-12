const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const { spawnSync } = require('node:child_process');
const {DatabaseSync}=require('node:sqlite');
const {ApplicationDatabase}=require('../electron/storage/application-database.cjs');
const {startLocalServer}=require('../electron/apiServer.cjs');
const {upgradeCatalog}=require('../electron/catalog-upgrade.cjs');
const {ROOT,skipNoCatalog,tempCatalog,client,loadTsUtil}=require('./helpers.cjs');
const {OriginDraft}=loadTsUtil('../domain/Origin');

test('the schema-only CLI creates an empty user database and preserves existing files', { skip: skipNoCatalog }, () => {
  const temp = tempCatalog();
  const output = path.join(temp.dir, 'empty-user.db');
  const run = () => spawnSync(process.execPath, [path.join(ROOT, 'scripts/create-user-db.cjs'), '--output', output], { encoding: 'utf8' });
  let application;
  try {
    const created = run();
    assert.equal(created.status, 0, created.stderr);
    const original = fs.readFileSync(output);
    const second = run();
    assert.equal(second.status, 1);
    assert.match(second.stderr, /already exists/);
    assert.deepEqual(fs.readFileSync(output), original);

    application = new ApplicationDatabase({ dbPath: temp.dbPath, userDbPath: output });
    const tables = application.connection.prepare('SELECT name FROM main.sqlite_schema WHERE type = ?').all('table');
    for (const { name } of tables) {
      assert.equal(application.connection.prepare(`SELECT COUNT(*) AS total FROM main."${name}"`).get().total, 0, name);
    }
    assert.ok(application.prepare('SELECT id FROM items LIMIT 1').get());
  } finally {
    application?.close();
    temp.cleanup();
  }
});

test('real origins can be cloned, overridden and deleted without changing the official catalog', {skip:skipNoCatalog}, async () => {
  const tmp=tempCatalog(); const replacement=tempCatalog(); let server;
  try {
    const hash=createHash('sha256').update(fs.readFileSync(tmp.dbPath)).digest('hex');
    const options={dbPath:tmp.dbPath,distDir:path.join(ROOT,'dist'),iconsDir:null};
    server=await startLocalServer(options); let api=client(server.port);
    const created=[];
    for(const kind of ['ancestry','heritage','background']) {
      const records=await api(`/api/origins/${kind}`);
      assert.equal(records.status,200,records.text);
      const original=records.json.find(row => /^[a-zA-Z0-9]{16}$/.test(row.id));
      assert.ok(original);
      const payload=new OriginDraft(original).input();
      const clone=await api(`/api/origins/${kind}`,{method:'POST',body:payload});
      assert.equal(clone.status,201,clone.text);
      created.push({kind,id:clone.json.id});
      const override=await api(`/api/origins/${kind}/${original.id}`,{method:'PUT',body:{...payload,rarity:payload.rarity==='rare'?'common':'rare'}});
      assert.equal(override.status,200,override.text);
      const rows=(await api(`/api/origins/${kind}`)).json;
      assert.equal(rows.filter(row=>row.id===original.id).length,1);
      assert.notEqual(rows.find(row=>row.id===original.id).rarity,original.rarity);
      assert.equal((await api(`/api/origins/${kind}/${original.id}`,{method:'DELETE'})).status,200);
      created.push({kind,deleted:original.id});
    }
    const sourceDb=new DatabaseSync(path.join(tmp.dir,'user.db'),{readOnly:true});
    try { assert.ok(sourceDb.prepare('SELECT count(*) AS n FROM ancestries').get().n>0); }
    finally{sourceDb.close();}
    assert.equal(createHash('sha256').update(fs.readFileSync(tmp.dbPath)).digest('hex'),hash);
    server.close(); server=null;
    upgradeCatalog(tmp.dbPath,replacement.dbPath);
    server=await startLocalServer(options); api=client(server.port);
    for(const {kind,id,deleted} of created) {
      const rows=(await api(`/api/origins/${kind}`)).json;
      if(id) assert.ok(rows.some(row=>row.id===id));
      if(deleted) assert.ok(!rows.some(row=>row.id===deleted));
    }
  } finally {server?.close();tmp.cleanup();replacement.cleanup();}
});

test('official edits, deletions and source changes persist as atomic user overlays', {skip:skipNoCatalog}, () => {
  const tmp=tempCatalog(); let database;
  try {
    database=new ApplicationDatabase({dbPath:tmp.dbPath});
    assert.throws(()=>database.connection.exec('CREATE TABLE catalog.read_only_check(id)'),/readonly/);
    const item=database.prepare('SELECT * FROM items WHERE source IS NOT NULL AND source != ? LIMIT 1').get('');
    assert.ok(item);
    assert.throws(()=>database.transaction(()=>{
      database.edit('items',item.id);
      database.prepare('UPDATE items SET name=? WHERE id=?').run(item.slug,item.id);
      throw new Error('cancel edit');
    }),/cancel edit/);
    assert.equal(database.prepare('SELECT name FROM items WHERE id=?').get(item.id).name,item.name);
    const {changeSource}=require('../electron/source-store.cjs');
    const result=changeSource(database,item.source,'');
    assert.ok(result.updated>0);
    assert.equal(database.prepare('SELECT source FROM items WHERE id=?').get(item.id).source,'');
    assert.equal(database.prepare('SELECT source FROM catalog.items WHERE id=?').get(item.id).source,item.source);
    database.close();database=new ApplicationDatabase({dbPath:tmp.dbPath});
    assert.equal(database.prepare('SELECT source FROM items WHERE id=?').get(item.id).source,'');
  } finally {database?.close();tmp.cleanup();}
});
