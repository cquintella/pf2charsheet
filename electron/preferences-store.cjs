const fs = require('node:fs');
const path = require('node:path');

const KEYS = new Set([
  'pf2e_theme', 'pf2e_locale', 'pf2e_hp_mode', 'pf2e_free_archetype',
  'pf2e_extra_attributes', 'pf2e_pdf_template', 'pf2e_wallpaper_image',
  'pf2e_wallpaper_mode', 'pf2e_sidebar_width', 'pf2e_sidebar_collapsed',
  'pf2e_favorite_spells', 'pf2e_favorite_feats', 'pf2e_favorite_equipment',
  'pf2e_portrait_db', 'pf2e_custom_portraits', 'pf2e_locked_sheets',
]);

class PreferencesStore {
  constructor(database, legacyDirectory) {
    this.database = database;
    if (legacyDirectory) {
      const file = path.join(legacyDirectory, 'preferences.json');
      if (fs.existsSync(file)) this.save(JSON.parse(fs.readFileSync(file, 'utf8')), true);
    }
  }

  validate(key, value) {
    if (!KEYS.has(key)) throw new Error('Unknown preference key');
    if (typeof value !== 'string') throw new Error('Preference values must be strings');
    if (Buffer.byteLength(value) > 5 * 1024 * 1024) throw new Error('Preference exceeds 5 MB');
  }

  all() {
    return Object.fromEntries(this.database.prepare('SELECT key,value FROM main.preferences').all().map(row => [row.key,row.value]));
  }

  getItem(key) {
    if (!KEYS.has(key)) throw new Error('Unknown preference key');
    return this.database.prepare('SELECT value FROM main.preferences WHERE key=?').get(key)?.value ?? null;
  }

  setItem(key, value) { this.save({ [key]: value }); }

  save(values, onlyMissing = false) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Invalid preferences');
    const entries = Object.entries(values);
    for (const [key, value] of entries) this.validate(key, value);
    this.database.transaction(() => {
      for (const [key, value] of entries) {
        this.database.prepare(`INSERT INTO main.preferences (key,value) VALUES (?,?) ON CONFLICT(key) ${onlyMissing ? 'DO NOTHING' : 'DO UPDATE SET value=excluded.value'}`).run(key,value);
      }
    });
  }
}

module.exports = { PreferencesStore };
