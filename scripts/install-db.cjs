#!/usr/bin/env node
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const init = spawnSync(process.execPath, [path.join(__dirname, 'init-db.cjs')], { stdio: 'inherit' });
if (init.status !== 0) process.exit(init.status || 1);
const dbPath = process.env.SQLITE_DB_PATH || path.resolve(__dirname, '../pf2e.db');
const db = new DatabaseSync(dbPath);
const existingItems = db.prepare('SELECT COUNT(*) AS count FROM items').get().count;
db.close();
if (existingItems === 0) {
  const args = [path.join(__dirname, 'import-foundry.cjs')];
  if (process.env.FOUNDRY_SOURCE_DIR) args.push(`--source=${process.env.FOUNDRY_SOURCE_DIR}`);
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.status !== 0) console.warn('Compêndio não importado. Execute npm run db:import-foundry quando a fonte estiver acessível.');
} else {
  console.log('Banco existente preservado; importação automática ignorada.');
}

const customCreatures = spawnSync(process.execPath, [path.join(__dirname, 'import-custom-creatures.cjs')], { stdio: 'inherit' });
if (customCreatures.status !== 0) {
  console.error('Falha ao importar criaturas locais.');
  process.exit(customCreatures.status || 1);
}

const satori = spawnSync(process.execPath, [path.join(__dirname, 'import-satori.cjs')], { stdio: 'inherit' });
if (satori.status !== 0) {
  console.error('Falha ao importar Satori.');
  process.exit(satori.status || 1);
}

const psionicHeritages = spawnSync(process.execPath, [path.join(__dirname, 'import-psionic-heritages.cjs')], { stdio: 'inherit' });
if (psionicHeritages.status !== 0) {
  console.error('Falha ao importar heranças psiônicas.');
  process.exit(psionicHeritages.status || 1);
}

const darkSunElf = spawnSync(process.execPath, [path.join(__dirname, 'import-dark-sun-elf.cjs')], { stdio: 'inherit' });
if (darkSunElf.status !== 0) process.exit(darkSunElf.status || 1);

const darkSunMul = spawnSync(process.execPath, [path.join(__dirname, 'import-dark-sun-mul.cjs')], { stdio: 'inherit' });
if (darkSunMul.status !== 0) process.exit(darkSunMul.status || 1);
