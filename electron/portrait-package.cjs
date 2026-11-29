const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const unzipper = require('unzipper');

class PortraitPackage {
  constructor(dataDir) { this.root = path.join(dataDir, 'plugins', 'portraitdb'); this.personal = path.join(dataDir, 'personal-portraits'); }

  validateName(name) {
    if (!name || name.includes('\\') || name.startsWith('/') || name.split('/').some(part => part === '..' || part === '.') || name.includes(':') || name.includes('\0')) throw new Error('Invalid package path');
    return name;
  }

  validateIndex(manifest, entries) {
    if (manifest.id !== 'portraitdb' || manifest.formatVersion !== 1 || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error('Unsupported portraitdb package');
    if (!Array.isArray(entries) || !entries.length || entries.length > 20000) throw new Error('Invalid portrait catalog');
    const paths = new Set();
    for (const entry of entries) {
      this.validateName(entry.path);
      if (!/^portraits\/.+\.(png|jpe?g|webp)$/i.test(entry.path) || paths.has(entry.path.toLowerCase()) || typeof entry.species !== 'string' || !entry.species.trim() || typeof entry.sex !== 'string' || !entry.sex.trim() || typeof entry.className !== 'string') throw new Error('Invalid portrait entry');
      paths.add(entry.path.toLowerCase());
    }
  }

  current() {
    if (!fs.existsSync(path.join(this.root, 'manifest.json'))) return null;
    const manifest = JSON.parse(fs.readFileSync(path.join(this.root, 'manifest.json'), 'utf8'));
    const entries = JSON.parse(fs.readFileSync(path.join(this.root, 'portraits.json'), 'utf8'));
    this.validateIndex(manifest, entries);
    return { available: true, id: 'portraitdb', label: 'portraitdb', version: manifest.version, portraits: entries.map(entry => ({ ...entry, path: `/portrait-plugin/${entry.path}` })) };
  }

  async install(zipPath) {
    if (this.installing) throw new Error('Installation already running');
    this.installing = true;
    let stage;
    try {
      const archive = await unzipper.Open.file(zipPath);
      let total = 0;
      const names = new Set();
      for (const entry of archive.files) {
        this.validateName(entry.path);
        if (names.has(entry.path.toLowerCase())) throw new Error('Duplicate package path');
        names.add(entry.path.toLowerCase());
        if (entry.type === 'Directory') continue;
        if (!['manifest.json', 'portraits.json', 'LICENSE'].includes(entry.path) && !/^portraits\/.+\.(png|jpe?g|webp)$/i.test(entry.path)) throw new Error('Unexpected package file');
        if (((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000) throw new Error('Links are not allowed');
        total += entry.uncompressedSize;
        if (entry.uncompressedSize > 20 * 1024 * 1024 || total > 1024 * 1024 * 1024 || archive.files.length > 25000) throw new Error('Package exceeds size limit');
      }
      const readJson = async name => {
        const entry = archive.files.find(item => item.path === name && item.type === 'File');
        if (!entry || entry.uncompressedSize > 8 * 1024 * 1024) throw new Error(`Missing or oversized ${name}`);
        let bytes = 0; const chunks = [];
        for await (const chunk of entry.stream()) { bytes += chunk.length; if (bytes > 8 * 1024 * 1024) throw new Error('Metadata too large'); chunks.push(chunk); }
        return JSON.parse(Buffer.concat(chunks).toString('utf8'));
      };
      const manifest = await readJson('manifest.json');
      const entries = await readJson('portraits.json');
      this.validateIndex(manifest, entries);
      if (!names.has('license') || entries.some(entry => !archive.files.some(file => file.path === entry.path && file.type === 'File'))) throw new Error('Missing license or image');
      fs.mkdirSync(path.dirname(this.root), { recursive: true });
      stage = fs.mkdtempSync(path.join(path.dirname(this.root), '.portraitdb-stage-'));
      let extracted = 0;
      for (const entry of archive.files) {
        if (entry.type !== 'File') continue;
        const target = path.join(stage, entry.path);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        let bytes = 0;
        await pipeline(entry.stream(), new Transform({ transform(chunk, encoding, done) { bytes += chunk.length; extracted += chunk.length; done(bytes > 20 * 1024 * 1024 || extracted > 1024 * 1024 * 1024 ? new Error('Image exceeds size limit') : null, chunk); } }), fs.createWriteStream(target, { flags: 'wx' }));
      }
      const backup = `${this.root}-backup-${randomUUID()}`;
      const exists = fs.existsSync(this.root);
      if (exists) fs.renameSync(this.root, backup);
      try { fs.renameSync(stage, this.root); stage = null; }
      catch (error) { if (exists) fs.renameSync(backup, this.root); throw error; }
      return this.current();
    } finally {
      // Failed staging directories are retained for inspection; installed packages are never deleted.
      this.installing = false;
    }
  }

  async handle(req, res, pathname) {
    if (pathname === '/api/portraitdb/install' && req.method === 'POST') {
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'portraitdb-upload-'));
      try {
        let bytes = 0;
        const zip = path.join(temp, 'package.zip');
        await pipeline(req, new Transform({ transform(chunk, encoding, done) { bytes += chunk.length; done(bytes > 512 * 1024 * 1024 ? new Error('ZIP exceeds 512 MB') : null, chunk); } }), fs.createWriteStream(zip));
        const result = await this.install(zip);
        res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(result));
      } catch (error) { res.statusCode = 400; res.end(JSON.stringify({ error: error.message })); }
      finally { fs.rmSync(temp, { recursive: true, force: true }); }
      return true;
    }
    if (pathname.startsWith('/portrait-plugin/') || pathname.startsWith('/personal-portraits/')) {
      try {
        const personal = pathname.startsWith('/personal-portraits/');
        const relative = decodeURIComponent(pathname.slice(personal ? '/personal-portraits/'.length : '/portrait-plugin/'.length));
        this.validateName(relative);
        if (!/^portraits\/.+\.(png|jpe?g|webp)$/i.test(relative)) throw new Error('Invalid image');
        const target = path.join(personal ? this.personal : this.root, relative);
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new Error('Image not found');
        res.setHeader('Content-Type', /\.png$/i.test(target) ? 'image/png' : /\.webp$/i.test(target) ? 'image/webp' : 'image/jpeg');
        fs.createReadStream(target).pipe(res);
      } catch { res.statusCode = 404; res.end(); }
      return true;
    }
    return false;
  }
}
module.exports = { PortraitPackage };
