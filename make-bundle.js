// يجمع ملفات src بملف تحديث واحد يرفع على GitHub Releases
const fs = require('fs'), path = require('path');
const pkg = require('./package.json');
const MIN_SHELL = '0.1.2';
const files = {};
(function walk(d) {
  for (const n of fs.readdirSync(d)) {
    const f = path.join(d, n);
    if (fs.statSync(f).isDirectory()) walk(f);
    else files[path.relative('src', f).split(path.sep).join('/')] = fs.readFileSync(f).toString('base64');
  }
})('src');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/almaktab-bundle.json', JSON.stringify({ version: pkg.version, minShell: MIN_SHELL, files }));
console.log('bundle', pkg.version, Object.keys(files).length, 'files');
