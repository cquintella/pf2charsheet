const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ApplicationDatabase } = require('../electron/storage/application-database.cjs');
const { PreferencesStore } = require('../electron/preferences-store.cjs');
const { tempCatalog, skipNoCatalog } = require('./helpers.cjs');

test('preferences migrate from JSON, survive restart and support concurrent connections', { skip: skipNoCatalog }, () => {
  const tmp = tempCatalog();
  let first; let second;
  try {
    const legacy = path.join(tmp.dir, 'preferences.json');
    fs.writeFileSync(legacy, JSON.stringify({ pf2e_theme: 'dark', pf2e_locale: 'pt-BR' }));
    first = new ApplicationDatabase({dbPath:tmp.dbPath});
    const initial = new PreferencesStore(first,tmp.dir);
    assert.equal(initial.getItem('pf2e_theme'),'dark');
    initial.setItem('pf2e_theme','light');
    second = new ApplicationDatabase({dbPath:tmp.dbPath});
    const concurrent = new PreferencesStore(second,tmp.dir);
    assert.equal(concurrent.getItem('pf2e_theme'),'light');
    concurrent.setItem('pf2e_locale','en');
    assert.equal(initial.getItem('pf2e_locale'),'en');
    first.close(); first = null;
    second.close(); second = new ApplicationDatabase({dbPath:tmp.dbPath});
    const restarted = new PreferencesStore(second,tmp.dir);
    assert.equal(restarted.getItem('pf2e_theme'),'light');
    assert.equal(restarted.getItem('pf2e_locale'),'en');
    assert.equal(JSON.parse(fs.readFileSync(legacy,'utf8')).pf2e_theme,'dark');
  } finally { first?.close(); second?.close(); tmp.cleanup(); }
});

test('invalid preference batches leave existing values untouched', {skip:skipNoCatalog}, () => {
  const tmp = tempCatalog(); let db;
  try {
    db = new ApplicationDatabase({dbPath:tmp.dbPath});
    const preferences = new PreferencesStore(db);
    preferences.setItem('pf2e_theme','dark');
    assert.throws(() => preferences.save({pf2e_theme:'light',constructor:'invalid'}), /Unknown preference/);
    assert.throws(() => preferences.setItem('pf2e_theme',null), /must be strings/);
    assert.equal(preferences.getItem('pf2e_theme'),'dark');
  } finally { db?.close(); tmp.cleanup(); }
});
