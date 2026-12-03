// تشغيل Claude Code بوضع headless وقراءة تقدمه (stream-json)
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const isWin = process.platform === 'win32';

function exists(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }

function cliFromCmd(cmdPath) {
  const dir = path.dirname(cmdPath);
  const cli = path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js');
  if (exists(cli)) return { cmd: 'node', pre: [cli] };
  return null;
}

// يلگه Claude Code المنصّب على الحاسبة بدون ما نحتاج shell
function resolveClaude(override) {
  if (override && override.trim()) {
    const o = override.trim();
    if (isWin && /\.cmd$/i.test(o)) return cliFromCmd(o) || { cmd: o, pre: [], shell: true };
    if (/\.js$/i.test(o)) return { cmd: 'node', pre: [o] };
    return { cmd: o, pre: [] };
  }
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const home = os.homedir();
  if (isWin) {
    const extra = [path.join(home, '.local', 'bin'), path.join(process.env.APPDATA || '', 'npm')];
    for (const d of [...extra, ...dirs]) {
      const exe = path.join(d, 'claude.exe');
      if (exists(exe)) return { cmd: exe, pre: [] };
    }
    for (const d of [...extra, ...dirs]) {
      const cmd = path.join(d, 'claude.cmd');
      if (exists(cmd)) { const r = cliFromCmd(cmd); if (r) return r; return { cmd, pre: [], shell: true }; }
    }
    return null;
  }
  for (const d of [path.join(home, '.local', 'bin'), ...dirs]) {
    const p = path.join(d, 'claude');
    if (exists(p)) return { cmd: p, pre: [] };
  }
  return null;
}

function quoteWin(a) { return /[\s"()&|<>^]/.test(a) ? '"' + a.replace(/"/g, '\\"') + '"' : a; }

function killTree(child) {
  if (process.env.ALM_DEBUG) console.log('killTree', child.pid, new Error().stack.split('\n').slice(2,5).join(' | '));
  if (!child || child.exitCode !== null) return;
  if (isWin) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
  else { try { child.kill('SIGTERM'); } catch {} }
}

const DANGER = [
  'Bash(rm:*)', 'Bash(rmdir:*)', 'Bash(del:*)', 'Bash(rd:*)', 'Bash(Remove-Item:*)',
  'Bash(git reset --hard:*)', 'Bash(git clean:*)', 'Bash(npm publish:*)', 'Bash(eas submit:*)',
  'Bash(vercel --prod:*)', 'Bash(git push --force:*)', 'Bash(git push -f:*)'
];

/**
 * opts: { exe, cwd, prompt, model, resume, safe, allowPush, bypassOnce, onEvent, onExit }
 */
function runClaude(opts) {
  const args = ['-p', '--output-format', 'stream-json', '--verbose'];
  if (opts.persistent) args.push('--input-format', 'stream-json', '--include-partial-messages');
  if (opts.model) args.push('--model', opts.model);
  if (opts.mcpConfig) args.push('--strict-mcp-config', '--mcp-config', opts.mcpConfig);
  if (opts.addDirs && opts.addDirs.length) args.push('--add-dir', ...opts.addDirs);
  if (opts.resume) args.push('--resume', opts.resume);
  const noEdit = opts.readOnly ? ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'] : [];
  if (opts.bypassOnce || !opts.safe) {
    args.push('--permission-mode', 'bypassPermissions');
    if (noEdit.length) args.push('--disallowedTools', ...noEdit, 'Bash(git push:*)');
  } else {
    args.push('--permission-mode', 'acceptEdits');
    args.push('--allowedTools', 'Bash', 'WebFetch', 'WebSearch', 'TodoWrite', 'Task');
    const dis = [...DANGER, ...noEdit];
    if (!opts.allowPush) dis.push('Bash(git push:*)');
    args.push('--disallowedTools', ...dis);
  }
  const exe = opts.exe;
  const fullArgs = [...exe.pre, ...args];
  if (opts.onLine) opts.onLine('args: ' + args.join(' '));
  const child = spawn(exe.shell ? exe.cmd : exe.cmd, exe.shell ? fullArgs.map(quoteWin) : fullArgs, {
    cwd: opts.cwd,
    env: { ...process.env, FORCE_COLOR: '0', ...(opts.env || {}) },
    shell: !!exe.shell,
    windowsHide: true
  });
  let buf = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      if (opts.onLine) { try { const o = JSON.parse(line); opts.onLine(o.type + (o.subtype ? '/' + o.subtype : '')); } catch { opts.onLine('raw: ' + line); } }
      let ev; try { ev = JSON.parse(line); } catch { continue; }
      try { opts.onEvent(ev); } catch (e) { console.error('onEvent error', e); if (opts.onLine) opts.onLine('handler error: ' + (e && e.stack || e)); }
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  child.on('error', (e) => { stderr += '\n' + e.message; });
  child.on('close', (code, sig) => {
    if (process.env.ALM_DEBUG) console.log('child close', code, sig, opts.persistent, new Error().stack.split('\n')[2]);
    if (buf.trim()) { try { opts.onEvent(JSON.parse(buf.trim())); } catch {} }
    opts.onExit(code, stderr);
  });
  child.stdin.on('error', () => {});
  if (opts.persistent) {
    child.send = (text) => {
      if (!child.stdin.writable) return false;
      child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: '' }) + '\n', 'utf8');
      return true;
    };
    if (opts.prompt) child.send(opts.prompt);
  } else if (opts.prompt != null) child.stdin.end(opts.prompt, 'utf8');
  return child;
}

function claudeProbe(exe, env, model, cb) {
  const child = spawn(exe.cmd, [...exe.pre, '-p', '--output-format', 'json', '--model', model || 'haiku', '--strict-mcp-config'], { env: { ...process.env, ...env }, windowsHide: true });
  let out = '', err = '';
  child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (err += d));
  child.on('error', (e) => cb(false, e.message));
  child.on('close', () => { try { const j = JSON.parse(out); cb(!j.is_error, String(j.result || '').slice(0, 300)); } catch { cb(false, (err || out).trim().slice(-300)); } });
  child.stdin.end('رد بكلمة وحدة: تمام');
}

function claudeVersion(exe, cb) {
  if (!exe) return cb('ما لگيت Claude Code على الحاسبة');
  const child = spawn(exe.cmd, [...exe.pre, '--version'], { shell: !!exe.shell, windowsHide: true });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.on('error', (e) => cb(e.message));
  child.on('close', (code) => cb(code === 0 ? null : out.trim() || 'خطأ', out.trim()));
}

function describeTool(name, input) {
  input = input || {};
  const base = (p) => (p ? path.basename(String(p)) : '');
  switch (name) {
    case 'Edit': case 'MultiEdit': return 'يعدّل ' + base(input.file_path);
    case 'Write': return 'يكتب ' + base(input.file_path);
    case 'Read': return 'يقرا ' + base(input.file_path);
    case 'NotebookEdit': return 'يعدّل ' + base(input.notebook_path);
    case 'Bash': return 'ينفّذ: ' + String(input.command || '').slice(0, 90);
    case 'Grep': return 'يدوّر عن: ' + String(input.pattern || '').slice(0, 60);
    case 'Glob': return 'يدوّر ملفات: ' + String(input.pattern || '').slice(0, 60);
    case 'WebSearch': return 'يبحث بالنت: ' + String(input.query || '').slice(0, 60);
    case 'WebFetch': return 'يفتح رابط';
    case 'Task': return 'يشغّل مساعد فرعي';
    default: return name;
  }
}

module.exports = { resolveClaude, runClaude, killTree, claudeVersion, claudeProbe, describeTool };
