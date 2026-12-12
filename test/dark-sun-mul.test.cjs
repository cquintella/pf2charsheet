const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { startLocalServer } = require('../electron/apiServer.cjs');
const { ROOT, skipNoCatalog, tempCatalog, client, loadTsUtil } = require('./helpers.cjs');

const SCRIPT = path.join(ROOT, 'scripts/import-dark-sun-mul.cjs');
const importMul = (dbPath) => spawnSync(process.execPath, [SCRIPT, `--db=${dbPath}`], { encoding: 'utf8' });
const { getHeritageExtraTraits, resolveVisionWithHeritage } = loadTsUtil('heritage');

test('Mul is a Human heritage with darkvision and access to dwarf and mul feats', { skip: skipNoCatalog }, async () => {
  const catalog = tempCatalog();
  try {
    const result = importMul(catalog.dbPath);
    assert.equal(result.status, 0, result.stderr);
    const server = await startLocalServer({ dbPath: catalog.dbPath, distDir: path.join(ROOT, 'dist'), iconsDir: null });
    try {
      const api = client(server.port);
      const heritages = await api('/api/heritages?ancestry=human');
      assert.equal(heritages.status, 200, heritages.text);
      const mul = heritages.json.find((heritage) => heritage.name === 'Mul');
      assert.ok(mul, 'Mul listed under Human');
      assert.equal(mul.ancestry_slug, 'human');
      assert.deepEqual([...getHeritageExtraTraits(mul)].sort(), ['dwarf', 'mul']);
      assert.equal(resolveVisionWithHeritage('normal', mul), 'darkvision');
      assert.ok(!(await api('/api/heritages?ancestry=dwarf')).json.some((heritage) => heritage.name === 'Mul'));

      const feats = await api('/api/feats?category=ancestry&trait=mul&limit=100');
      assert.equal(feats.status, 200, feats.text);
      assert.equal(feats.json.total, 25);
      const byName = new Map(feats.json.feats.map((feat) => [feat.name, feat]));
      const levels = feats.json.feats.reduce((count, feat) => ({ ...count, [feat.level]: (count[feat.level] || 0) + 1 }), {});
      assert.deepEqual(levels, { 1: 8, 5: 7, 9: 4, 13: 5, 17: 1 });

      const ferocity = byName.get('Mul Ferocity');
      assert.equal(ferocity.action_type, 'reaction');
      assert.match(ferocity.description, /<p><strong>Frequency<\/strong> once per day<\/p><p><strong>Trigger<\/strong> You would be reduced to 0 Hit Points/);
      assert.deepEqual(JSON.parse(byName.get('Mul Superstition').traits), ['concentrate', 'mul']);
      assert.equal(byName.get('Mask of Fear').action_type, 'free');
      assert.deepEqual(JSON.parse(byName.get('Mask of Pain').prerequisites), [{ value: 'expert in Intimidation' }, { value: 'Mul Warmask' }]);
      assert.match(byName.get('Rampaging Ferocity').description, /activation of Mul Ferocity/);
      assert.match(byName.get('Hold Mark').description, /<td>Empty Hand<\/td><td>Intimidation<\/td><td>Occult<\/td>/);
      assert.match(byName.get('Mask of Power').description, /@UUID\[Compendium\.pf2e\.spells-srd\.Item\.[A-Za-z0-9]+\]\{sure strike\}/);
    } finally { server.close(); }

    // Re-running updates in place instead of duplicating rows.
    assert.equal(importMul(catalog.dbPath).status, 0);
    const db = new DatabaseSync(catalog.dbPath, { readOnly: true });
    try {
      assert.equal(db.prepare("SELECT count(*) AS n FROM feats WHERE id LIKE 'dark-sun-mul-feat-%'").get().n, 25);
      assert.equal(db.prepare("SELECT count(*) AS n FROM heritages WHERE id = 'dark-sun-heritage-mul'").get().n, 1);
    } finally { db.close(); }
  } finally { catalog.cleanup(); }
});

test('Mul import rejects an action cost that disagrees with its orc counterpart', { skip: skipNoCatalog }, () => {
  const catalog = tempCatalog();
  try {
    const db = new DatabaseSync(catalog.dbPath);
    const before = db.prepare("SELECT * FROM feats WHERE id LIKE 'dark-sun-mul-feat-%' ORDER BY id").all();
    db.prepare("UPDATE feats SET action_type = 'passive' WHERE name = 'Orc Ferocity'").run();
    db.close();
    const result = importMul(catalog.dbPath);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Mul Ferocity: declared reaction, but Orc Ferocity is passive/);
    const after = new DatabaseSync(catalog.dbPath, { readOnly: true });
    try {
      assert.deepEqual(after.prepare("SELECT * FROM feats WHERE id LIKE 'dark-sun-mul-feat-%' ORDER BY id").all(), before, 'transaction rolled back');
    } finally { after.close(); }
  } finally { catalog.cleanup(); }
});

test('Mul import works on a fresh database without Human or a sources table', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf2-mul-fresh-'));
  try {
    const dbPath = path.join(dir, 'pf2e.db');
    const init = spawnSync(process.execPath, [path.join(ROOT, 'scripts/init-db.cjs')], { env: { ...process.env, SQLITE_DB_PATH: dbPath }, encoding: 'utf8' });
    assert.equal(init.status, 0, init.stderr);
    const result = importMul(dbPath);
    assert.equal(result.status, 0, result.stderr);
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      assert.equal(db.prepare("SELECT count(*) AS n FROM sources WHERE name LIKE 'Dark Sun%Mul%'").get().n, 1);
      assert.match(db.prepare("SELECT description FROM feats WHERE name = 'Mask of Power'").get().description, /<em>sure strike<\/em>/);
    } finally { db.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
