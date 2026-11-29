#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const HELP = `Register the Dark Sun Mul heritage (for the Human ancestry) and its 25 ancestry feats.

What it does:
  - Adds the "Mul" heritage under Human. It grants darkvision and the dwarf and mul
    traits, so the feat picker also offers dwarf and mul ancestry feats.
  - Adds 25 ancestry feats with the mul trait (levels 1, 5, 9, 13 and 17).
  - Registers the source in the sources table (created if missing).
  Content comes from data/dark-sun/mul.json. Re-running updates the same IDs in one
  transaction; nothing else in the catalog is changed.

Usage:
  node scripts/import-dark-sun-mul.cjs [--db=<path>]

Options:
  --db=<path>  Catalog database (default: SQLITE_DB_PATH or ./pf2e.db).
  -h, --help   Show this help.

Examples:
  node scripts/import-dark-sun-mul.cjs
  node scripts/import-dark-sun-mul.cjs --db=build-resources/pf2e.db

Notes:
  Action costs were not in the supplied text; each feat declares the official orc feat it
  re-skins (basedOn). When that feat is in the catalog, the import fails if the declared
  action type differs from it. Rules the application does not automate stay in descriptions.`;

class DarkSunMulImporter {
  constructor(databasePath, data) {
    this.databasePath = databasePath;
    this.data = data;
    this.db = new DatabaseSync(databasePath);
  }

  static escape(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  static slugify(name) {
    return name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  /** Paragraph text with `@spell[Name]{label}` links resolved against the catalog. */
  paragraph(text) {
    const linked = DarkSunMulImporter.escape(text).replace(/@spell\[([^\]]+)\]\{([^}]+)\}/g, (_, name, label) => {
      const spell = this.db.prepare('SELECT id FROM spells WHERE name = ? COLLATE NOCASE').get(name);
      return spell ? `@UUID[Compendium.pf2e.spells-srd.Item.${spell.id}]{${label}}` : `<em>${label}</em>`;
    });
    return `<p>${linked}</p>`;
  }

  static table({ headers, rows }) {
    const cells = (tag, values) => values.map(value => `<${tag}>${DarkSunMulImporter.escape(value)}</${tag}>`).join('');
    return `<table><thead><tr>${cells('th', headers)}</tr></thead><tbody>${rows.map(row => `<tr>${cells('td', row)}</tr>`).join('')}</tbody></table>`;
  }

  static labelled(label, text) {
    return `<p><strong>${label}</strong> ${DarkSunMulImporter.escape(text)}</p>`;
  }

  featDescription(feat) {
    const header = [
      feat.frequency ? DarkSunMulImporter.labelled('Frequency', feat.frequency.text) : '',
      feat.trigger ? DarkSunMulImporter.labelled('Trigger', feat.trigger) : '',
      feat.requirements ? DarkSunMulImporter.labelled('Requirements', feat.requirements) : '',
    ].join('');
    const body = feat.paragraphs.map(text => this.paragraph(text)).join('')
      + (feat.table ? DarkSunMulImporter.table(feat.table) : '')
      + (feat.special ? DarkSunMulImporter.labelled('Special', feat.special) : '');
    return header ? `${header}<hr />${body}` : body;
  }

  upsert(table, row) {
    const keys = Object.keys(row);
    const updates = keys.filter(key => key !== 'id').map(key => `${key}=excluded.${key}`).join(',');
    this.db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${updates}`)
      .run(...keys.map(key => row[key]));
  }

  /** Fails when the catalog's orc counterpart has a different action type than declared. */
  checkCounterpart(feat) {
    const counterpart = this.db.prepare("SELECT action_type FROM feats WHERE name = ? AND traits LIKE '%\"orc\"%' ORDER BY length(id) LIMIT 1").get(feat.basedOn);
    if (counterpart && counterpart.action_type !== feat.actionType) {
      throw new Error(`${feat.name}: declared ${feat.actionType}, but ${feat.basedOn} is ${counterpart.action_type}`);
    }
  }

  ensureSourcesTable() {
    this.db.exec("CREATE TABLE IF NOT EXISTS sources (name TEXT PRIMARY KEY COLLATE NOCASE, edition TEXT NOT NULL DEFAULT '')");
  }

  importHeritage(img) {
    const { heritage, source } = this.data;
    const id = 'dark-sun-heritage-mul';
    const slug = 'dark-sun-mul';
    const description = heritage.paragraphs.map(text => this.paragraph(text)).join('')
      + heritage.sections.map(section => `<h2>${DarkSunMulImporter.escape(section.title)}</h2>${section.paragraphs.map(text => this.paragraph(text)).join('')}`).join('');
    const system = {
      slug,
      ancestry: heritage.ancestry,
      traits: { rarity: 'common', value: [] },
      description: { value: description },
      publication: { title: source },
      rules: [
        { key: 'Sense', selector: heritage.vision },
        { key: 'ActorTraits', add: heritage.extraTraits },
      ],
    };
    this.upsert('items', { id, name: heritage.name, slug, type: 'heritage', level: 0, rarity: 'common', traits: '[]', category: '', source, img, description, system_json: JSON.stringify(system) });
    this.upsert('heritages', { id, name: heritage.name, slug, ancestry_name: heritage.ancestry.name, ancestry_slug: heritage.ancestry.slug, traits: '[]', description, system_json: JSON.stringify(system) });
  }

  importFeat(feat, img) {
    this.checkCounterpart(feat);
    const { source } = this.data;
    const featSlug = DarkSunMulImporter.slugify(feat.name);
    const id = `dark-sun-mul-feat-${featSlug}`;
    const slug = `dark-sun-${featSlug}`;
    const traits = [...(feat.traits || []), 'mul'];
    const prerequisites = (feat.prerequisites || []).map(value => ({ value }));
    const description = this.featDescription(feat);
    const system = {
      slug,
      level: { value: feat.level },
      category: 'ancestry',
      traits: { rarity: 'common', value: traits },
      prerequisites: { value: prerequisites },
      description: { value: description },
      actionType: { value: feat.actionType },
      actions: { value: null },
      ...(feat.frequency ? { frequency: { max: feat.frequency.max, per: feat.frequency.per } } : {}),
      publication: { title: source },
      rules: [],
      registrationNotes: [`Action cost follows the orc counterpart ${feat.basedOn}.`],
    };
    this.upsert('items', { id, name: feat.name, slug, type: 'feat', level: feat.level, rarity: 'common', traits: JSON.stringify(traits), category: 'ancestry', source, img, description, system_json: JSON.stringify(system) });
    this.upsert('feats', { id, name: feat.name, slug, category: 'ancestry', level: feat.level, action_type: feat.actionType, actions: '', prerequisites: JSON.stringify(prerequisites), traits: JSON.stringify(traits), rarity: 'common', description, system_json: JSON.stringify(system) });
  }

  run() {
    try {
      this.ensureSourcesTable();
      this.db.exec('BEGIN');
      const human = this.db.prepare("SELECT i.img FROM ancestries a JOIN items i ON a.id = i.id WHERE a.slug = 'human'").get();
      const img = human?.img || '';
      this.importHeritage(img);
      for (const feat of this.data.feats) this.importFeat(feat, img);
      this.db.prepare('INSERT OR IGNORE INTO sources (name, edition) VALUES (?, ?)').run(this.data.source, '');
      this.db.exec('COMMIT');
      return this.data.feats.length;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    } finally {
      this.db.close();
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(HELP);
    return;
  }
  const option = args.find(arg => arg.startsWith('--db='));
  const databasePath = option ? option.slice('--db='.length) : process.env.SQLITE_DB_PATH || path.resolve(__dirname, '../pf2e.db');
  if (!fs.existsSync(databasePath)) throw new Error(`Database not found: ${databasePath}`);
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/dark-sun/mul.json'), 'utf8'));
  const count = new DarkSunMulImporter(databasePath, data).run();
  console.log(`Registered the Mul heritage and ${count} feats in ${databasePath}`);
}

main();
