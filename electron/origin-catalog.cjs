const { randomUUID } = require('node:crypto');
const TABLES = { ancestry: 'ancestries', heritage: 'heritages', background: 'backgrounds' };
const ATTRIBUTES = new Set(['str','dex','con','int','wis','cha']);
const SKILLS = new Set(['acrobatics','arcana','athletics','crafting','deception','diplomacy','intimidation','medicine','nature','occultism','performance','religion','society','stealth','survival','thievery']);

class OriginCatalog {
  constructor(database) { this.database = database; }

  table(kind) {
    if (!Object.hasOwn(TABLES, kind)) throw new Error('Invalid origin kind');
    return TABLES[kind];
  }

  list(kind) {
    const table = this.table(kind);
    return this.database.prepare(`SELECT o.*,i.rarity,i.source,i.img,
      EXISTS(SELECT 1 FROM main.${table} u WHERE u.id=o.id) AS customized
      FROM ${table} o JOIN items i ON i.id=o.id ORDER BY o.name COLLATE NOCASE`).all();
  }

  save(kind, input, id) {
    const table = this.table(kind);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid origin');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 200) throw new Error('Invalid name');
    if (!['common','uncommon','rare','unique'].includes(input.rarity)) throw new Error('Invalid rarity');
    const existing = id ? this.database.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id) : null;
    if (id && !existing) return null;
    const system = JSON.parse(input.systemJson || '{}');
    if (!system || typeof system !== 'object' || Array.isArray(system)) throw new Error('Invalid system JSON');
    const boosts = input.boosts;
    if (!Array.isArray(boosts) || boosts.length > 3 || boosts.some(slot => !Array.isArray(slot) || slot.some(value => !ATTRIBUTES.has(value)))) throw new Error('Invalid boosts');
    const flaws = input.flaws || [];
    if (!Array.isArray(flaws) || flaws.some(value => !ATTRIBUTES.has(value))) throw new Error('Invalid flaws');
    const skills = input.skills || [];
    if (!Array.isArray(skills) || skills.some(value => !SKILLS.has(value))) throw new Error('Invalid skills');
    const languages = input.languages || [];
    if (!Array.isArray(languages) || languages.some(value => typeof value !== 'string')) throw new Error('Invalid languages');
    const description = typeof input.description === 'string' ? input.description : '';
    const source = typeof input.source === 'string' ? input.source.trim() : '';
    const img = typeof input.img === 'string' ? input.img : '';
    const idValue = id || `custom-${kind}-${randomUUID()}`;
    const slug = existing?.slug || name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || idValue;
    system.slug = slug;
    system.description = { ...system.description, value: description };
    system.publication = { ...system.publication, title: source };
    system.traits = { ...system.traits, rarity: input.rarity };
    if (kind !== 'heritage') system.boosts = Object.fromEntries(boosts.map((slot,index) => [String(index), { value: [...new Set(slot)] }]));
    if (kind === 'ancestry') {
      if (!Number.isInteger(input.hp) || input.hp < 1 || input.hp > 100 || !Number.isInteger(input.speed) || input.speed < 0 || input.speed > 200) throw new Error('Invalid HP or speed');
      if (!['tiny','sm','med','lg','huge','grg'].includes(input.size)) throw new Error('Invalid size');
      if (!Number.isInteger(input.additionalLanguages) || input.additionalLanguages < 0 || input.additionalLanguages > 100) throw new Error('Invalid additional languages');
      system.hp = input.hp;
      system.speed = input.speed;
      system.size = input.size;
      system.flaws = Object.fromEntries(flaws.map((value,index) => [String(index), { value: [value] }]));
      system.languages = { ...system.languages, value: languages.map(value => value.trim()).filter(Boolean) };
      system.additionalLanguages = { ...system.additionalLanguages, count: input.additionalLanguages };
    }
    if (kind === 'background') system.trainedSkills = { ...system.trainedSkills, value: skills };
    if (kind === 'heritage') {
      const ancestry = input.ancestrySlug ? this.database.prepare('SELECT id,name,slug FROM ancestries WHERE slug=?').get(input.ancestrySlug) : null;
      if (input.ancestrySlug && !ancestry) throw new Error('Unknown ancestry');
      system.ancestry = ancestry ? { ...system.ancestry, ...ancestry } : null;
    }
    const traits = JSON.stringify(Array.isArray(system.traits.value) ? system.traits.value : []);
    const json = JSON.stringify(system);
    return this.database.transaction(() => {
      this.database.prepare(`INSERT INTO items (id,name,slug,type,rarity,traits,source,img,description,system_json) VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,rarity=excluded.rarity,traits=excluded.traits,source=excluded.source,img=excluded.img,description=excluded.description,system_json=excluded.system_json`)
        .run(idValue,name,slug,kind,input.rarity,traits,source,img,description,json);
      const row = { id: idValue, name, slug, traits, description, system_json: json };
      if (kind === 'ancestry') Object.assign(row, { hp: system.hp, size: system.size, speed: system.speed, boosts: JSON.stringify(system.boosts), flaws: JSON.stringify(system.flaws), languages: JSON.stringify(system.languages) });
      if (kind === 'background') Object.assign(row, { boosts: JSON.stringify(system.boosts), skills: JSON.stringify(system.trainedSkills) });
      if (kind === 'heritage') Object.assign(row, { ancestry_name: system.ancestry?.name || null, ancestry_slug: system.ancestry?.slug || null });
      const columns = Object.keys(row);
      this.database.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${columns.filter(column => column !== 'id').map(column => `${column}=excluded.${column}`).join(',')}`).run(...Object.values(row));
      return idValue;
    });
  }

  remove(kind, id) {
    const table = this.table(kind);
    if (!this.database.prepare(`SELECT id FROM ${table} WHERE id=?`).get(id)) return false;
    this.database.transaction(() => { this.database.remove(table,id); this.database.remove('items',id); });
    return true;
  }
}

module.exports = { OriginCatalog };
