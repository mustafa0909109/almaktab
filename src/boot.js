// نقطة البداية: تشغّل آخر تحديث منزّل، وتفحص التحديثات من GitHub
const { app, net } = require('electron');
const path = require('path');
const fs = require('fs');

const REPO = 'mustafa0909109/almaktab';
const ASSET = 'almaktab-bundle.json';
const SHELL_VERSION = require('../package.json').version;

const cmp = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; }
  return 0;
};

const updRoot = path.join(app.getPath('userData'), 'app-update');
const pointer = path.join(updRoot, 'current.json');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

let base = __dirname;
let version = SHELL_VERSION;
const cur = readJson(pointer);
if (cur && cur.version && cmp(cur.version, SHELL_VERSION) > 0 && !cur.bad && fs.existsSync(path.join(updRoot, cur.version, 'main.js'))) {
  base = path.join(updRoot, cur.version);
  version = cur.version;
}

const updater = {
  version,
  shellVersion: SHELL_VERSION,
  status: { state: 'idle' },
  onChange: null,
  set(s) { this.status = s; if (this.onChange) this.onChange(); },
  async check() {
    if (this.status.state === 'checking' || this.status.state === 'downloading') return;
    this.set({ state: 'checking' });
    try {
      const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'Almaktab', Accept: 'application/vnd.github+json' } });
      if (r.status === 404) return this.set({ state: 'latest', checkedAt: Date.now() });
      if (!r.ok) throw new Error('GitHub ' + r.status);
      const rel = await r.json();
      const latest = String(rel.tag_name || '').replace(/^v/, '');
      const ready = readJson(pointer);
      if (!latest || cmp(latest, version) <= 0) return this.set({ state: 'latest', checkedAt: Date.now() });
      if (ready && ready.version === latest && !ready.bad) return this.set({ state: 'ready', version: latest, notes: rel.body || '' });
      const asset = (rel.assets || []).find((a) => a.name === ASSET);
      if (!asset) return this.set({ state: 'latest', checkedAt: Date.now() });
      this.set({ state: 'downloading', version: latest });
      const d = await net.fetch(asset.browser_download_url, { headers: { 'User-Agent': 'Almaktab' } });
      if (!d.ok) throw new Error('تنزيل ' + d.status);
      const bundle = JSON.parse(await d.text());
      if (bundle.version !== latest || !bundle.files || !bundle.files['main.js']) throw new Error('ملف التحديث مو سليم');
      if (bundle.minShell && cmp(bundle.minShell, SHELL_VERSION) > 0) return this.set({ state: 'installer', version: latest, url: rel.html_url });
      const dir = path.join(updRoot, latest);
      fs.rmSync(dir, { recursive: true, force: true });
      for (const [rel2, b64] of Object.entries(bundle.files)) {
        const norm = path.normalize(rel2);
        if (norm.startsWith('..') || path.isAbsolute(norm)) continue;
        const f = path.join(dir, norm);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, Buffer.from(b64, 'base64'));
      }
      fs.mkdirSync(updRoot, { recursive: true });
      fs.writeFileSync(pointer, JSON.stringify({ version: latest, at: Date.now() }));
      this.set({ state: 'ready', version: latest, notes: rel.body || '' });
    } catch (e) {
      this.set({ state: 'error', error: String(e.message || e) });
    }
  },
  restart() { app.relaunch(); app.exit(0); }
};

global.__almaktab = { updater };

app.whenReady().then(() => {
  setTimeout(() => updater.check(), 4000);
  setInterval(() => updater.check(), 4 * 60 * 60 * 1000);
});

try {
  require(path.join(base, 'main.js'));
} catch (e) {
  console.error('update failed to load', e);
  if (base !== __dirname) {
    try { fs.writeFileSync(pointer, JSON.stringify({ ...(cur || {}), bad: true })); } catch {}
    updater.version = SHELL_VERSION;
    require('./main.js');
  } else throw e;
}
