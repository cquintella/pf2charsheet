const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve(__dirname, '..');
const catalog = path.join(root, 'pf2e.db');
const context = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'src/utils/foundryFormula.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
const format = context.exports.formatFoundryInlineTokens;

test('real Acrobatic Performer displays its action label in HTML and text', { skip: !fs.existsSync(catalog) }, () => {
  const db = new DatabaseSync(catalog, { readOnly: true });
  try {
    const feat = db.prepare("SELECT description FROM feats WHERE name='Acrobatic Performer'").get();
    assert(feat);
    const plain = format(feat.description, {}, false);
    assert(plain.includes('an Acrobatics check instead of a Performance check'));
    assert(!plain.includes('[[/act'));
    assert(format(feat.description).includes('>Acrobatics</strong>'));
    const rows = db.prepare("SELECT description FROM items WHERE description LIKE '%[[%'").all();
    let count = 0;
    for (const row of rows) {
      for (const token of row.description.matchAll(/\[\[(.*?)\]\](?:\{([^}]+)\})?/g)) {
        if (!/^\/(act|r|gmr|br)\b/.test(token[1])) continue;
        const rendered = format(token[0], {}, false);
        assert(!rendered.includes('[['), token[0]);
        if (token[2]) assert.equal(rendered, token[2]);
        count++;
      }
    }
    assert(count > 0);
  } finally { db.close(); }
});

test('real Psi Burst retains level-dependent damage after inline command rendering', { skip: !fs.existsSync(catalog) }, () => {
  const db = new DatabaseSync(catalog, { readOnly: true });
  try {
    const feat = db.prepare("SELECT description FROM feats WHERE name='Psi Burst'").get();
    assert(feat);
    for (let level = 1; level <= 20; level++) assert(format(feat.description, { actorLevel: level }, false).includes(`It takes ${Math.ceil(level / 2)}d4 bludgeoning damage`));
  } finally { db.close(); }
});
