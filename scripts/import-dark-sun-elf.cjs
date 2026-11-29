#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Register Dark Sun Elf, its five heritages and 34 ancestry feats without replacing standard Elf entries.
Usage: node scripts/import-dark-sun-elf.cjs [--db=<path>]
Options:
  --db=<path>  Database path (default: SQLITE_DB_PATH or ./pf2e.db).
  -h, --help   Show usage and examples.
Examples:
  node scripts/import-dark-sun-elf.cjs
  node scripts/import-dark-sun-elf.cjs --db=/tmp/catalog.db
Re-running updates the same IDs in one transaction. Rules not automated by the application remain in the descriptions. Missing action costs are marked TODO in system metadata.`);
  process.exit(0);
}
const option = process.argv.slice(2).find(arg => arg.startsWith('--db='));
const database = option ? option.slice(5) : process.env.SQLITE_DB_PATH || path.resolve(__dirname, '../pf2e.db');
if (!fs.existsSync(database)) throw new Error(`Database not found: ${database}`);
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/dark-sun/elf.json'), 'utf8'));
const db = new DatabaseSync(database);
const json = JSON.stringify;
const slugify = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const html = text => `<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;
const upsert = (table, row) => {
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?')}) ON CONFLICT(id) DO UPDATE SET ${keys.filter(key => key !== 'id').map(key => `${key}=excluded.${key}`).join(',')}`).run(...keys.map(key => row[key]));
};
try {
  db.exec('BEGIN');
  const ancestry = data.ancestry;
  const id = 'dark-sun-ancestry-elf';
  const elf = db.prepare('SELECT a.*, i.img FROM ancestries a JOIN items i ON a.id=i.id WHERE a.slug=?').get('elf');
  if (!elf) throw new Error('Import the base Elf ancestry first');
  const boosts = { '0': { value: ['dex'] }, '1': { value: ['int'] }, '2': { value: ['str','dex','con','int','wis','cha'] } };
  const flaws = { '0': { value: ['con'] } };
  const languages = { value: ['common','elven'], custom: '' };
  const description = html(ancestry.description) + (ancestry.sections || []).map(section => `<h2>${section.title}</h2>${html(section.description)}`).join('') + ancestry.features.map(feature => `<h2>${feature.name}</h2>${html(feature.description)}`).join('') + html('Additional languages equal to your Intelligence modifier (if positive). Choose common languages or other languages to which you have access.');
  const system = { slug: ancestry.slug, hp: ancestry.hp, size: ancestry.size, speed: ancestry.speed, vision: ancestry.vision, boosts, flaws, languages, additionalLanguages: { count: 0, value: [], custom: 'Choose common languages and any other languages to which you have access.' }, traits: { value: ancestry.traits, rarity: 'common' }, description: { value: description }, publication: { title: data.source }, rules: [], registrationNotes: data.notes };
  const item = (id, name, slug, type, description, traits, system, level = 0) => upsert('items', { id, name, slug, type, level, rarity: 'common', traits: json(traits), category: type === 'feat' ? 'ancestry' : '', source: data.source, img: elf.img || '', description, system_json: json(system) });
  item(id, ancestry.name, ancestry.slug, 'ancestry', description, ancestry.traits, system);
  upsert('ancestries', { id, name: ancestry.name, slug: ancestry.slug, hp: ancestry.hp, size: ancestry.size, speed: ancestry.speed, boosts: json(boosts), flaws: json(flaws), languages: json(languages), traits: json(ancestry.traits), description, system_json: json(system) });
  for (const heritage of data.heritages) {
    const slug = `dark-sun-${slugify(heritage.name)}`, heritageId = `dark-sun-heritage-${slugify(heritage.name)}`;
    const description = html(heritage.description);
    const system = { slug, ancestry: { name: ancestry.name, slug: ancestry.slug }, traits: { rarity: 'common', value: ['elf'] }, description: { value: description }, publication: { title: data.source }, rules: heritage.name === 'Moonless Elf' ? [{ key: 'Sense', selector: 'darkvision' }] : [] };
    item(heritageId, heritage.name, slug, 'heritage', description, ['elf'], system);
    upsert('heritages', { id: heritageId, name: heritage.name, slug, ancestry_name: ancestry.name, ancestry_slug: ancestry.slug, traits: json(['elf']), description, system_json: json(system) });
  }
  for (const feat of data.feats) {
    const slug = `dark-sun-elf-${slugify(feat.name)}`, featId = `dark-sun-feat-${slugify(feat.name)}`;
    const traits = [...feat.traits, ancestry.slug];
    const prerequisites = feat.prerequisites.map(value => ({ value }));
    const description = html(feat.description);
    const uncertainAction = ['Desert Stealth', 'Elf Step', 'Avenge Ally', 'Universal Knowledge', 'Greater Thri-Kreen Slayer'].includes(feat.name);
    const actionType = uncertainAction ? 'action' : 'passive';
    const system = { slug, level: { value: feat.level }, category: 'ancestry', traits: { rarity: 'common', value: traits }, prerequisites: { value: prerequisites }, description: { value: description }, actionType: { value: actionType }, actions: { value: null }, publication: { title: data.source }, rules: [], ...(uncertainAction ? { registrationNotes: ['TODO: Confirm action cost from the original action symbol.'] } : {}) };
    item(featId, feat.name, slug, 'feat', description, traits, system, feat.level);
    upsert('feats', { id: featId, name: feat.name, slug, category: 'ancestry', level: feat.level, action_type: actionType, actions: '', prerequisites: json(prerequisites), traits: json(traits), rarity: 'common', description, system_json: json(system) });
  }
  db.prepare('INSERT OR IGNORE INTO sources (name,edition) VALUES (?,?)').run(data.source, '');
  db.exec('COMMIT');
  console.log(`Registered ${ancestry.name}, ${data.heritages.length} heritages and ${data.feats.length} feats in ${database}`);
} catch (error) { db.exec('ROLLBACK'); throw error; }
finally { db.close(); }
