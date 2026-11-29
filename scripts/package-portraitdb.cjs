#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { loadBuiltInFromPlugin } = require('../electron/portrait-store.cjs');
const { PortraitPackage } = require('../electron/portrait-package.cjs');

const args = process.argv.slice(2);
if (args.includes('--help') || args.length !== 4) {
  console.log('Package a portraitdb content plugin. Requires Python 3.\n\nUsage: node scripts/package-portraitdb.cjs <source-folder> <version> <LICENSE-file> <output.zip>\n\nSource: portraits.json (or legacy builtInPortraits.ts) and portraits/.\nThe supplied LICENSE must describe your rights to distribute these images.\nExisting output files are never overwritten. Personal portraits are excluded.\n\nExample: node scripts/package-portraitdb.cjs ../portraitdb 1.0.0 ../portraitdb/LICENSE /tmp/portraitdb-1.0.0.zip');
  process.exit(args.includes('--help') ? 0 : 1);
}
const [sourceArg, version, licenseArg, outputArg] = args;
const source = path.resolve(sourceArg), output = path.resolve(outputArg);
const manifest = { id: 'portraitdb', formatVersion: 1, version };
let stage;
try {
  if (fs.existsSync(output)) throw new Error('Output already exists');
  let entries;
  if (fs.existsSync(path.join(source, 'portraits.json'))) entries = JSON.parse(fs.readFileSync(path.join(source, 'portraits.json'), 'utf8'));
  else {
    entries = loadBuiltInFromPlugin(source).map(entry => ({ ...entry, path: entry.path.slice(1) }));
  }
  new PortraitPackage(os.tmpdir()).validateIndex(manifest, entries);
  for (const entry of entries) if (!fs.statSync(path.join(source, entry.path)).isFile()) throw new Error(`Missing image: ${entry.path}`);
  if (!stage) stage = fs.mkdtempSync(path.join(os.tmpdir(), 'portraitdb-package-'));
  fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(stage, 'portraits.json'), JSON.stringify(entries, null, 2));
  const python = 'import sys,json,zipfile,pathlib\nsrc,stage,license,out=sys.argv[1:]\nwith zipfile.ZipFile(out,"x",zipfile.ZIP_DEFLATED) as z:\n z.write(pathlib.Path(stage)/"manifest.json","manifest.json")\n z.write(pathlib.Path(stage)/"portraits.json","portraits.json")\n z.write(license,"LICENSE")\n for entry in json.loads((pathlib.Path(stage)/"portraits.json").read_text()): z.write(pathlib.Path(src)/entry["path"],entry["path"])';
  const result = spawnSync('python3', ['-c', python, source, stage, path.resolve(licenseArg), output], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Packaging failed');
  console.log(`Created ${output} (${entries.length} portraits, version ${version})`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { if (stage) fs.rmSync(stage, { recursive: true, force: true }); }
