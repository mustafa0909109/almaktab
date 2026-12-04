const { app, BrowserWindow, ipcMain, dialog, nativeImage, shell, Notification, Menu, clipboard, Tray, globalShortcut, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { resolveClaude, runClaude, killTree, claudeVersion, claudeProbe, describeTool } = require('./claude');
const R = require('./review');
const { safeStorage } = require('electron');

const WAIT_MARK = '[ينتظر_ردك]';
let win;
let dataFile;
let state;
const procs = new Map(); // id -> child

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const now = () => Date.now();
const today = () => new Date().toISOString().slice(0, 10);

function defaultState() {
  const a = (id, name, role, model, personality, color) => ({
    id, name, role, model, personality, color, avatar: null,
    workspace: { type: 'local', folder: '', repo: '', branch: 'agent/' + id },
    safe: true, chat: { sessionId: null, messages: [] }
  });
  return {
    v: 1,
    settings: { maxConcurrent: 2, claudePath: '', ownerName: 'مصطفى' },
    agents: [
      a('medmax-dev', 'مبرمج medmax', 'مطوّر منصة medmax: البرمجة والتصميم وكل تفاصيل المنصة', 'opus', 'دقيق وهادئ، يحاجيني بالعراقي ويختصر، يسألني قبل أي تغيير كبير.', 'blue'),
      a('medmax-editor', 'مونتير medmax', 'محرر بوسترات وفيديوات منصة medmax', 'sonnet', 'مبدع وسريع، يطلع أكثر من نسخة حتى أختار.', 'amber'),
      a('assistant', 'المساعد الشخصي', 'الملازم وتصميمها والملفات والمساعدة العامة', 'sonnet', 'مرتب ومختصر، يستخدم خط القاهرة العريض بالملفات العربية ويضيف "إعداد: مصطفى عبد".', 'green'),
      a('my-dev', 'مبرمجي الشخصي', 'يبرمج مشاريع خاصة', 'opus', 'عملي ويشرح خطواته باختصار.', 'gray')
    ],
    tasks: [],
    chains: [],
    events: [],
    usage: {}
  };
}

// تنظيف البيانات القديمة حتى يبقى التطبيق خفيف
function pruneState() {
  if (!state || !Array.isArray(state.tasks)) return;
  const done = state.tasks.filter((t) => t.status === 'done').sort((a, b) => (b.doneAt || b.createdAt || 0) - (a.doneAt || a.createdAt || 0));
  const keep = new Set(done.slice(0, 300).map((t) => t.id));
  const chainTasks = new Set((state.chains || []).flatMap((c) => c.steps.map((x) => x.taskId)).filter(Boolean));
  state.tasks = state.tasks.filter((t) => t.status !== 'done' || keep.has(t.id) || chainTasks.has(t.id));
  for (const t of state.tasks) if (t.log && t.log.length > 300) t.log = t.log.slice(-300);
  for (const a of state.agents || []) if (a.chat && a.chat.messages && a.chat.messages.length > 400) a.chat.messages = a.chat.messages.slice(-400);
  if (state.events && state.events.length > 150) state.events = state.events.slice(0, 150);
}
function load() {
  dataFile = path.join(app.getPath('userData'), 'almaktab.json');
  try { state = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch { state = defaultState(); }
  pruneState();
  // أي شي كان يشتغل من قبل لا يتسكر التطبيق: يرجع يكمل وحده
  state.updateWhenIdle = false;
  for (const t of state.tasks) {
    if (t.status === 'running') {
      t.status = 'queued'; t.queuedAt = Date.now(); t.pendingMessage = R.sessionOf(t) ? 'انقطع شغلك لأن التطبيق رجع اشتغل. كمّل من وين ما وكفت.' : null;
      t.resumed = true;
    }
  }
  resumeChats = [];
  for (const ag of state.agents) {
    if (ag.chat.running && ag.chat.sessionId) resumeChats.push(ag.id);
    ag.chat.running = false; ag.chat.queue = []; for (const m of ag.chat.messages) m.streaming = false;
  }
}

let saveTimer = null, sendTimer = null;
let resumeChats = [];
let restarting = false;
let saving = false, saveAgain = false;
function saveNow() {
  if (saving) { saveAgain = true; return; }
  saving = true;
  let data;
  try { data = JSON.stringify(state); } catch (e) { saving = false; return; }
  fs.promises.writeFile(dataFile + '.tmp', data).then(() => fs.promises.rename(dataFile + '.tmp', dataFile)).catch((e) => console.error('save', e)).finally(() => { saving = false; if (saveAgain) { saveAgain = false; saveNow(); } });
}
function changed() {
  if (typeof trayLater === 'function' && tray) trayLater();
  if (state && state.updateWhenIdle && !restarting) setTimeout(maybeIdleUpdate, 0);
  // الحفظ للقرص بعد ما يهدأ الشغل، بدل كل ١٢٠ ملي ثانية
  if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 1500);
  if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = null; push(); }, 150);
}
const UPD = (global.__almaktab && global.__almaktab.updater) || null;
if (UPD) UPD.onChange = () => { if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = null; push(); }, 120); };
let exeCache = { at: 0, path: null, found: false };
function exeFound() {
  if (now() - exeCache.at > 30000 || exeCache.path !== state.settings.claudePath) exeCache = { at: now(), path: state.settings.claudePath, found: !!resolveClaude(state.settings.claudePath) };
  return exeCache.found;
}
let kbStatsCache = { key: '', val: [] };
function kbStatsCached() {
  if (!state.kb) return [];
  const key = (state.kb.ver || 0) + '|' + state.agents.map((a) => a.id).join(',');
  if (kbStatsCache.key !== key) kbStatsCache = { key, val: kbStats() };
  return kbStatsCache.val;
}
let sdCache = { at: 0, val: false };
function selfDevReadyCached() { if (now() - sdCache.at > 10000) sdCache = { at: now(), val: selfDevReady() }; return sdCache.val; }
const avatarKey = (a) => (a.avatar ? a.avatar.length + ':' + a.avatar.slice(-24) : '');
let focusTaskId = null;
function snapshot() {
  const k = onKey();
  const settings = { ...state.settings, apiKeys: (state.settings.apiKeys || []).map(({ enc: _e, ...r }) => ({ ...r, exhausted: r.exhaustedUntil > now() })) };
  // نرسل للواجهة نسخة خفيفة: بدون الصور الثقيلة، وآخر الرسائل والسجلات بس
  const agents = state.agents.map((a) => ({ ...a, avatar: undefined, avatarKey: avatarKey(a), chat: { ...a.chat, messages: a.chat.messages.slice(-150), total: a.chat.messages.length } }));
  const tasks = state.tasks.map((t) => (t.id === focusTaskId ? t : { ...t, log: (t.log || []).slice(-4), logCount: (t.log || []).length }));
  return { ...state, agents, tasks, settings, authNow: k ? { key: k.name, until: auth().limitUntil, mode: state.settings.keyMode || 'auto' } : null, hotkeyActive: typeof hotkeyOn !== 'undefined' ? hotkeyOn : null, kbStats: kbStatsCached(), selfDevReady: selfDevReadyCached(), hasVoiceKey: (state.settings.apiKeys || []).some((x) => x.provider === 'groq' || x.provider === 'openai'), running: [...procs.keys()], exeFound: exeFound(), app: UPD ? { version: UPD.version, update: UPD.status } : { version: app.getVersion(), update: { state: 'idle' } } };
}
let pushPending = false;
function push() {
  if (!win || win.isDestroyed()) return;
  // النافذة مخفية أو مصغّرة: لا نرسم شي، ونحدّث أول ما ترجع
  if (!win.isVisible() || win.isMinimized()) { pushPending = true; return; }
  pushPending = false;
  win.webContents.send('state', snapshot());
}

function event(text, agentId) {
  state.events.unshift({ id: uid(), ts: now(), text, agentId });
  state.events = state.events.slice(0, 150);
}
function notify(title, body) {
  try { if (Notification.isSupported() && (!win || !win.isFocused() || !win.isVisible())) { const n = new Notification({ title, body }); n.on('click', () => showWin()); n.show(); } } catch {}
}

// ---------- مفاتيح API الاحتياطية ----------
const LIMIT_RE = /usage limit|limit reached|reached your|rate[_ -]?limit|credit balance|insufficient|quota|out of (credits|usage)|429|billing/i;
function isLimitText(t) { return !!t && String(t).length < 600 && LIMIT_RE.test(String(t)) && !/overloaded/i.test(String(t)); }
function enc(key) {
  try { if (safeStorage.isEncryptionAvailable()) return { enc: safeStorage.encryptString(key).toString('base64'), safe: true }; } catch {}
  return { enc: Buffer.from(key, 'utf8').toString('base64'), safe: false };
}
function dec(k) {
  try { return k.safe ? safeStorage.decryptString(Buffer.from(k.enc, 'base64')) : Buffer.from(k.enc, 'base64').toString('utf8'); } catch { return ''; }
}
function auth() { if (!state.auth) state.auth = { limitUntil: 0, keyId: null }; return state.auth; }
function keysList() { return (state.settings.apiKeys || []).filter((k) => !k.disabled && !(PROVIDERS.find((p) => p.id === k.provider && p.ok === false) && !k.baseUrl)); }
function usableKey() {
  const ks = keysList().filter((k) => !k.exhaustedUntil || k.exhaustedUntil < now()).sort((a, b) => (a.lastTest && !a.lastTest.ok ? 1 : 0) - (b.lastTest && !b.lastTest.ok ? 1 : 0));
  const cur = ks.find((k) => k.id === auth().keyId);
  return cur || ks[0] || null;
}
function onKey() {
  const mode = state.settings.keyMode || 'auto';
  if (mode === 'off') return null;
  if (mode === 'always') return usableKey();
  return auth().limitUntil > now() ? usableKey() : null;
}
function authEnv() {
  const k = onKey();
  if (!k) return { env: {}, key: null };
  const key = dec(k);
  if (!key) return { env: {}, key: null };
  auth().keyId = k.id;
  if (k.baseUrl) return { env: { ANTHROPIC_BASE_URL: k.baseUrl, ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_API_KEY: '' }, key: k };
  return { env: { ANTHROPIC_API_KEY: key }, key: k };
}
function modelFor(ag, k) { return k && k.model ? k.model : ag.model; }
// يرجع true إذا تحولنا لمفتاح ونكدر نعيد المحاولة
function handleLimit(text, usedKey) {
  if (!isLimitText(text)) return false;
  const m = /\|(\d{10})/.exec(text);
  if (usedKey) {
    const k = (state.settings.apiKeys || []).find((x) => x.id === usedKey.id);
    if (k) { k.exhaustedUntil = now() + 60 * 60 * 1000; event(`المفتاح "${k.name}" خلص رصيده أو وصل حده`); }
    auth().keyId = null;
    const next = usableKey();
    if (!next) return false;
    for (const id of [...chatProcs.keys()]) killChat(id);
    event(`تحولت للمفتاح "${next.name}"`); changed(); return true;
  }
  if ((state.settings.keyMode || 'auto') === 'off' || !usableKey()) return false;
  auth().limitUntil = m ? Number(m[1]) * 1000 : now() + 5 * 60 * 60 * 1000;
  for (const id of [...chatProcs.keys()]) killChat(id);
  const k = usableKey();
  event(`خلص حد اشتراك Claude، تحولت لمفتاح API "${k.name}"`); notify('المكتب', 'خلص حد الاشتراك، صار يشتغل على مفتاح API');
  changed(); return true;
}

const PROVIDERS = [
  { re: /^sk-ant-/, id: 'anthropic', name: 'Anthropic', ok: true },
  { re: /^sk-or-/, id: 'openrouter', name: 'OpenRouter', ok: true, base: 'https://openrouter.ai/api' },
  { re: /^vck_/, id: 'vercel', name: 'Vercel AI Gateway', ok: true, base: 'https://ai-gateway.vercel.sh' },
  { re: /^gsk_/, id: 'groq', name: 'Groq', ok: false },
  { re: /^AIza/, id: 'gemini', name: 'Google Gemini', ok: false },
  { re: /^xai-/, id: 'xai', name: 'xAI (Grok)', ok: false },
  { re: /^(sk-proj-|sk-svcacct-|sk-[A-Za-z0-9]{32,}$)/, id: 'openai', name: 'OpenAI', ok: false }
];
function detectProvider(key) { return PROVIDERS.find((p) => p.re.test(String(key || '').trim())) || { id: 'unknown', name: 'غير معروف', ok: null }; }

async function checkKey(k, deep) {
  const { net } = require('electron');
  const key = dec(k);
  { const pv = detectProvider(key); if (pv.base && !k.baseUrl) k.baseUrl = pv.base; }
  const base = (k.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '').replace(/\/v1$/, '');
  const headers = k.baseUrl ? { Authorization: 'Bearer ' + key, 'content-type': 'application/json', 'anthropic-version': '2023-06-01' } : { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
  const lines = []; let ok = true;
  const add = (good, text) => { lines.push({ ok: good, text }); if (!good) ok = false; };
  const why = (status, body) => {
    const msg = (body && body.error && (body.error.message || body.error.type)) || '';
    if (status === 401) return 'المفتاح غلط أو منحذف';
    if (status === 403) return 'المفتاح ما عنده صلاحية' + (msg ? ': ' + msg : '');
    if (status === 429) return 'وصل حد الطلبات هسه، جرّب بعد شوية';
    if (status === 529 || status === 503) return 'الخادم مضغوط هسه، مو مشكلة بالمفتاح';
    if (/credit|balance|billing/i.test(msg)) return 'الرصيد خلص أو ما مفعّل الدفع';
    return 'خطأ ' + status + (msg ? ': ' + msg : '');
  };
  if (!key) { add(false, 'ما گدرت أفك تشفير المفتاح، احذفه وضيفه من جديد'); return { at: now(), ok: false, lines }; }
  const prov = detectProvider(key);
  k.provider = prov.id; k.providerName = prov.name;
  if (prov.ok === false && !k.baseUrl) {
    add(true, 'نوع المفتاح: ' + prov.name);
    add(false, `هذا مفتاح ${prov.name} وممكن يكون صحيح، بس Claude Code ما يشتغل وياه مباشرة. يحتاج مفتاح Anthropic (يبدي بـ sk-ant-)، أو مزوّد متوافق ويا Claude مثل OpenRouter (يبدي بـ sk-or-).`);
    return { at: now(), ok: false, lines };
  }
  if (prov.base && !k.baseUrl) { k.baseUrl = prov.base; }
  if (prov.id !== 'unknown') add(true, 'نوع المفتاح: ' + prov.name);
  // 1) الاتصال + صحة المفتاح + الموديلات (بدون كلفة)
  let models = [];
  const t0 = now();
  try {
    const r = await net.fetch(base + '/v1/models?limit=100', { headers });
    const ms = now() - t0;
    let body = null; try { body = await r.json(); } catch {}
    if (!r.ok) { add(true, `الاتصال بالخادم شغّال (${ms}ms)`); add(false, why(r.status, body)); return { at: now(), ok: false, lines }; }
    add(true, `الاتصال بالخادم شغّال (${ms}ms)`);
    add(true, 'المفتاح صحيح');
    models = ((body && body.data) || []).map((m) => m.id);
  } catch (e) { add(false, 'ما يوصل للخادم: ' + (e.message || e)); return { at: now(), ok: false, lines }; }
  if (models.length) {
    const fam = ['opus', 'sonnet', 'haiku'].map((f) => [f, models.some((m) => m.toLowerCase().includes(f))]);
    add(fam.some((x) => x[1]), 'الموديلات المتاحة: ' + fam.map(([f, has]) => (has ? '✓ ' : '✗ ') + f[0].toUpperCase() + f.slice(1)).join('  ') + ` (${models.length} موديل)`);
  }
  // 2) الرصيد: طلب صغير جداً (توكن واحد)
  const testModel = k.model || models.find((m) => /haiku/i.test(m)) || models.find((m) => /sonnet/i.test(m)) || models[0] || 'claude-haiku-4-5';
  try {
    const t1 = now();
    const r = await net.fetch(base + '/v1/messages', { method: 'POST', headers, body: JSON.stringify({ model: testModel, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }) });
    let body = null; try { body = await r.json(); } catch {}
    if (r.ok) add(true, `الرصيد يكفي، والرد اشتغل على ${testModel} (${now() - t1}ms)`);
    else add(false, why(r.status, body));
    const rem = r.headers.get('anthropic-ratelimit-requests-remaining'), lim = r.headers.get('anthropic-ratelimit-requests-limit');
    const trem = r.headers.get('anthropic-ratelimit-tokens-remaining') || r.headers.get('anthropic-ratelimit-input-tokens-remaining');
    if (rem && lim) add(true, `حد الطلبات: باقي ${rem} من ${lim} بالدقيقة` + (trem ? ` · باقي ${Number(trem).toLocaleString('en')} توكن` : ''));
  } catch (e) { add(false, 'فشل طلب التجربة: ' + (e.message || e)); }
  // 3) اختياري: تجربة حقيقية داخل Claude Code
  if (deep && ok) {
    const exe = resolveClaude(state.settings.claudePath);
    if (!exe) add(false, 'ما لگيت Claude Code حتى أجرّب بيه');
    else {
      const env = k.baseUrl ? { ANTHROPIC_BASE_URL: k.baseUrl, ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_API_KEY: '' } : { ANTHROPIC_API_KEY: key };
      const t2 = now();
      const r = await new Promise((res) => claudeProbe(exe, env, k.model || 'haiku', (good, text) => res({ good, text })));
      add(r.good, r.good ? `Claude Code اشتغل بالمفتاح (${((now() - t2) / 1000).toFixed(1)}ث)` : 'Claude Code ما اشتغل بالمفتاح: ' + r.text);
    }
  }
  return { at: now(), ok, lines };
}

const agentById = (id) => state.agents.find((a) => a.id === id);
const taskById = (id) => state.tasks.find((t) => t.id === id);

// ---------- مكان الشغل ----------
function git(args, cwd) {
  return new Promise((res, rej) => execFile('git', args, { cwd, windowsHide: true, maxBuffer: 1 << 24 }, (e, out, err) => (e ? rej(new Error((err || e.message).trim())) : res(out))));
}
const wsCache = new Map();
function slug(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(-40) || 'repo'; }
function attachDir(agId) { const d = path.join(app.getPath('userData'), 'attachments', agId); fs.mkdirSync(d, { recursive: true }); return d; }
function addDirsFor(ag) { return [attachDir(ag.id), ...kbDirsFor(ag), ...(isSelfDevAgent(ag) ? [selfDevDir()] : []), ...((ag.extraDirs || []).filter((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }))]; }
function filesNote(files) { return files && files.length ? '\n\n[ملفات مرفقة، اقراها من هالمسارات]\n' + files.map((f) => '- ' + f.path).join('\n') : ''; }
async function prepareWorkspace(ag, fast) {
  const key = ag.id + '|' + JSON.stringify(ag.workspace);
  const hit = wsCache.get(key);
  if (fast && hit && now() - hit.at < 15 * 60 * 1000) return hit.info;
  const info = await prepareWorkspaceRaw(ag);
  wsCache.set(key, { at: now(), info });
  return info;
}
async function prepareWorkspaceRaw(ag) {
  const ws = ag.workspace;
  if (ws.type === 'cloud') {
    if (!ws.repo) throw new Error('ما محدد مستودع لهذا الـ agent');
    const dir = path.join(app.getPath('userData'), 'workspaces', ag.id);
    let url = ws.repo.trim();
    if (!/^(https?:|git@)/.test(url)) url = 'https://' + url.replace(/^\/+/, '');
    if (!fs.existsSync(path.join(dir, '.git'))) {
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      await git(['clone', url, dir]);
    }
    const branch = ws.branch || 'agent/' + ag.id;
    await git(['fetch', 'origin'], dir).catch(() => {});
    try { await git(['checkout', branch], dir); }
    catch { try { await git(['checkout', '-b', branch, 'origin/' + branch], dir); } catch { await git(['checkout', '-b', branch], dir); } }
    await git(['pull', '--ff-only', 'origin', branch], dir).catch(() => {});
    return { cwd: dir, branch };
  }
  let folder = ws.folder;
  if (!folder) { folder = path.join(app.getPath('documents'), 'Almaktab', ag.id); ws.folder = folder; }
  fs.mkdirSync(folder, { recursive: true });
  return { cwd: folder };
}

function canPush(ag, wsAg) { return ag.allowPush != null ? !!ag.allowPush : wsAg.workspace.type === 'cloud'; }
function gitNotes(ag, wsInfo) {
  const out = [];
  const push = canPush(ag, ag) || !!wsInfo.branch;
  if (push && !wsInfo.branch) out.push('مسموحلك تسوي git pull وgit push بهذا الفولدر إذا كان مستودع Git. لا تسوي force push أبد، ولا ترفع على الفرع الأساسي (main/master) إلا إذا طلبت منك بالاسم.');
  if (ag.autoPR && (wsInfo.branch || push)) out.push('من تخلص وترفع الفرع، افتح Pull Request على الفرع الأساسي بأمر gh pr create (عنوان واضح ووصف قصير بالعربي لشنو تغيّر). إذا gh مو موجود أو مو مسجّل دخول، كلّي بدل ما تتجاهل. وحط رابط الـ PR بملخصك.');
  return out.join('\n');
}
function instructions(ag, wsInfo) {
  const owner = state.settings.ownerName || 'صاحب المكتب';
  return [
    '[تعليماتك الثابتة]',
    `انت "${ag.name}". دورك: ${ag.role}.`,
    ag.personality ? `طابعك وأسلوبك: ${ag.personality}` : '',
    `تشتغل لـ ${owner} داخل الفولدر: ${wsInfo.cwd}`,
    wsInfo.branch ? `هذا مستودع Git. اشتغل على الفرع ${wsInfo.branch} فقط، ومن تخلص سوّي commit وpush لنفس الفرع (git push origin ${wsInfo.branch}). لا تلمس الفرع الأساسي.` : '',
    gitNotes(ag, wsInfo),
    'قسّم شغلك لخطوات بأداة TodoWrite وحدّثها أول بأول حتى يبين تقدمك بغرفة العمليات.',
    `إذا احتجت قرار أو موافقة، اكتب سؤالك بوضوح وخلّي آخر سطر بردك بالضبط: ${WAIT_MARK}`,
    'ردودك بالعربي ومختصرة. بنهاية الشغل اكتب ملخص قصير لشنو سويت ووين الملفات.',
    kbForAgent(ag),
    selfDevBlock(ag),
    ''
  ].filter(Boolean).join('\n');
}

// ---------- تشغيل التاسكات ----------
function runningCount() { return state.tasks.filter((t) => t.status === 'running').length; }

function schedule() {
  if (restarting) return;
  const max = Math.max(1, Number(state.settings.maxConcurrent) || 1);
  for (const t of state.tasks.filter((x) => x.status === 'queued').sort((a, b) => a.queuedAt - b.queuedAt)) {
    if (runningCount() >= max) break;
    if (procs.has('t:' + t.id)) continue; // العملية السابقة بعدها دتسكر
    const busy = state.tasks.some((x) => x.status === 'running' && R.activeAgentId(x) === R.activeAgentId(t));
    if (busy) continue;
    start(t, t.pendingMessage || null, t.pendingBypass);
  }
}

async function start(t, message, bypassOnce) {
  const reviewing = R.isReviewing(t);
  const ag = agentById(R.activeAgentId(t));
  if (reviewing && (!ag || t.reviewerId === t.agentId)) {
    t.status = 'waiting'; t.waitReason = 'review'; t.result = (ag ? 'المراجع هو نفسه المنفذ' : 'المراجع انحذف') + '، فالشغل ما انراجع.\n\n' + t.review.work;
    event(`"${t.title}" ينتظرك: ماكو مراجع`, t.agentId); notify('المكتب', 'تاسك ما انراجع: ' + t.title); return changed();
  }
  if (!ag) { t.status = 'error'; t.error = 'الـ agent انحذف'; return changed(); }
  const exe = resolveClaude(state.settings.claudePath);
  if (!exe) { t.status = 'error'; t.error = 'ما لگيت Claude Code. افتح الإعدادات وحدد مكانه.'; return changed(); }
  t.status = 'running'; t.error = null; t.startedAt = t.startedAt || now(); t.lastEventAt = now(); t.pendingMessage = null; t.pendingBypass = false; t.waitReason = null; t.denials = [];
  changed();
  let wsInfo;
  const wsAgent = !reviewing && t.workspace ? { ...ag, id: ag.id + '-' + (t.workspace.type === 'cloud' ? slug(t.workspace.repo) : 'x'), workspace: { ...ag.workspace, ...t.workspace } } : ag;
  // المراجع يشتغل بنفس فولدر المنفذ، بدون ما يجهز فولدر جديد
  try { if (reviewing) { if (!t.cwd) throw new Error('ماكو فولدر شغل للمنفذ'); wsInfo = { cwd: t.cwd }; } else wsInfo = await prepareWorkspace(wsAgent); } catch (e) { t.status = 'error'; t.error = 'مشكلة بمكان الشغل: ' + e.message; event(`${ag.name}: ما گدر يجهز مكان الشغل`, ag.id); return changed(); }
  t.cwd = wsInfo.cwd;
  if (!reviewing && !t.sessionId) { t.baseHead = await git(['rev-parse', 'HEAD'], wsInfo.cwd).then((x) => x.trim()).catch(() => null); t.touched = []; }
  let prompt;
  const session = R.sessionOf(t);
  if (reviewing) {
    const ownerNote = message ? '\n\n[من صاحب المكتب]\n' + message : '';
    if (message) addLog(t, 'me', message);
    if (session) prompt = (message || 'كمّل من وين ما وكفت.') + '\n\n' + R.verdictRule();
    else {
      prompt = R.reviewPrompt({ t, reviewer: ag, cwd: wsInfo.cwd, owner: state.settings.ownerName || 'صاحب المكتب', waitMark: WAIT_MARK, extra: kbForAgent(ag) }) + ownerNote + filesNote(t.files);
      event(`${ag.name} دا يراجع: ${t.title}`, ag.id);
    }
  } else {
    if (t.review && t.review.phase === 'fix' && t.review.pendingNotes) addLog(t, 'tool', 'ملاحظات المراجع راحت للمنفذ');
    else if (session && message) addLog(t, 'me', message);
    message = R.startMessage(t, message);
    if (session) prompt = message || 'كمّل من وين ما وكفت.';
    else {
    prompt = instructions(ag, wsInfo) + '\n[التاسك]\n' + t.prompt + filesNote(t.files) + (t.context ? '\n\n[شغل الخطوات اللي قبلك]\n' + t.context : '');
    event(`${ag.name} بدأ: ${t.title}`, ag.id);
    }
  }
  let gotResult = false;
  const A = authEnv(); t.usedKey = A.key ? A.key.id : null;
  const runId = logRun('task ' + t.title + (A.key ? ' [key: ' + A.key.name + ']' : ''), exe, wsInfo.cwd);
  const child = runClaude({
    exe, cwd: wsInfo.cwd, prompt, model: modelFor(ag, A.key), resume: session, safe: ag.safe, env: A.env,
    allowPush: !reviewing && canPush(ag, wsAgent), readOnly: reviewing, bypassOnce, mcpConfig: ag.mcp ? null : emptyMcp(), addDirs: reviewing ? [...new Set([...addDirsFor(ag), ...addDirsFor(agentById(t.agentId) || ag)])] : addDirsFor(ag), onLine: (l) => logLine(runId, l),
    onEvent: (ev) => { if (ev.type === 'result') gotResult = true; onTaskEvent(t, ev); },
    onExit: (code, stderr) => {
      logLine(runId, 'exit ' + code + (stderr ? '\nstderr: ' + stderr : ''));
      procs.delete('t:' + t.id);
      if (t.status === 'running') {
        if (t.stopped) { t.status = 'stopped'; t.stopped = false; }
        else if (!gotResult && isLimitText(stderr) && handleLimit(stderr, t.usedKey ? { id: t.usedKey } : null) && (t.limitRetry = (t.limitRetry || 0) + 1) <= 4) { t.status = 'queued'; t.queuedAt = now(); t.pendingMessage = R.sessionOf(t) ? 'كمّل من وين ما وكفت.' : null; }
        else if (!gotResult) { t.status = 'error'; t.error = (stderr || 'وكف بدون سبب واضح').trim().slice(-600); event(`${ag.name}: صار خطأ بـ "${t.title}"`, ag.id); notify(ag.name, 'صار خطأ: ' + t.title); }
      }
      t.stopped = false;
      changed(); schedule(); afterTask(t);
    }
  });
  procs.set('t:' + t.id, child);
  changed();
}

function addLog(t, kind, text) {
  t.log = t.log || [];
  t.log.push({ ts: now(), kind, text: String(text).slice(0, 4000) });
  if (t.log.length > 400) t.log = t.log.slice(-400);
}

function addUsage(u) {
  if (!u) return;
  const d = today();
  const cur = state.usage[d] || { input: 0, output: 0, runs: 0 };
  cur.input += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  cur.output += u.output_tokens || 0;
  cur.runs += 1;
  state.usage[d] = cur;
  const keys = Object.keys(state.usage).sort();
  while (keys.length > 31) delete state.usage[keys.shift()];
}

function onTaskEvent(t, ev) {
  t.lastEventAt = now();
  const reviewing = R.isReviewing(t);
  const ag = agentById(R.activeAgentId(t)) || { id: null, name: 'agent محذوف', chat: { messages: [] } };
  if (ev.type === 'system' && ev.subtype === 'init') {
    R.setSession(t, ev.session_id); if (ev.model) t.model = ev.model;
    if (!reviewing) R.delivered(t);
  } else if (ev.type === 'assistant' && ev.message && Array.isArray(ev.message.content)) {
    for (const c of ev.message.content) {
      if (c.type === 'text' && c.text.trim()) addLog(t, 'text', c.text.trim());
      else if (c.type === 'tool_use') {
        if (c.name === 'TodoWrite' && c.input && Array.isArray(c.input.todos)) {
          t.todos = c.input.todos.map((x) => ({ text: x.content, active: x.activeForm, status: x.status }));
        } else {
          addLog(t, 'tool', describeTool(c.name, c.input));
          const fp = c.input && (c.input.file_path || c.input.notebook_path);
          if (fp && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(c.name)) { t.touched = t.touched || []; if (!t.touched.includes(fp)) t.touched.push(fp); }
        }
      }
    }
  } else if (ev.type === 'result') {
    R.setSession(t, ev.session_id);
    addUsage(ev.usage);
    let res = String(ev.result || '').trim();
    checkLogin(res, ev.is_error);
    if (isLimitText(res) && handleLimit(res, t.usedKey ? { id: t.usedKey } : null)) {
      t.status = 'queued'; t.queuedAt = now(); t.pendingMessage = R.sessionOf(t) ? 'كمّل من وين ما وكفت.' : null; t.limitRetry = (t.limitRetry || 0) + 1;
      addLog(t, 'tool', 'وصل حد الاستخدام، رجع يكمل على مفتاح API');
      if (t.limitRetry > 4) { t.status = 'error'; t.error = res; }
      changed(); return;
    }
    const denials = Array.isArray(ev.permission_denials) ? ev.permission_denials : [];
    if (ev.is_error || (ev.subtype && ev.subtype !== 'success')) {
      t.status = 'error'; t.error = res || ev.subtype || 'خطأ';
      event(`${ag.name}: صار خطأ بـ "${t.title}"`, ag.id); notify(ag.name, 'صار خطأ: ' + t.title);
    } else if (denials.length) {
      t.status = 'waiting'; t.waitReason = 'permission';
      t.denials = denials.map((d) => describeTool(d.tool_name, d.tool_input));
      t.result = res;
      event(`${ag.name} يحتاج موافقتك بـ "${t.title}"`, ag.id); notify(ag.name, 'يحتاج موافقتك');
    } else if (res.includes(WAIT_MARK)) {
      t.status = 'waiting'; t.waitReason = 'question'; t.result = res.replace(WAIT_MARK, '').trim();
      event(`${ag.name} يسألك بـ "${t.title}"`, ag.id); notify(ag.name, 'عنده سؤال إلك');
    } else if (reviewing) {
      res = extractLearn(res, ag.id);
      onReview(t, ag, res);
    } else if (t.reviewerId) {
      res = extractLearn(res, t.agentId);
      // طلب تحديث المكتب يتأجل لحد ما يوافق المراجع
      const mk = SELF_MARK_RE.exec(res);
      if (mk) res = res.replace(SELF_MARK_RE, '').trim();
      R.workDone(t, res);
      if (mk) t.review.mark = mk[0].trim();
      event(`${ag.name} خلص التنفيذ، والمراجعة بالدور: ${t.title}`, ag.id);
    } else {
      res = extractLearn(res, t.agentId);
      res = extractSelfDev(res, t.agentId);
      markDone(t, res);
      event(`${ag.name} خلص: ${t.title}`, ag.id); notify(ag.name, 'خلص: ' + t.title);
    }
    if (res) addLog(t, 'result', res.replace(WAIT_MARK, '').trim());
    if (t.replyToChat && ag) { ag.chat.messages.push({ role: 'agent', text: res.replace(WAIT_MARK, '').trim() || '…', ts: now() }); t.replyToChat = false; }
  }
  changed();
}

function stopTask(t) {
  const c = procs.get('t:' + t.id);
  if (t.status === 'queued') t.status = 'new';
  else if (c) { t.stopped = true; killTree(c); }
  changed();
}

function markDone(t, res) {
  t.status = 'done'; t.result = res; t.doneAt = now();
  if (t.todos) t.todos = t.todos.map((x) => ({ ...x, status: 'completed' }));
}
function releaseMark(t) {
  if (t.review && t.review.mark) { extractSelfDev(t.review.mark, t.agentId); t.review.mark = null; }
}
function onReview(t, reviewer, res) {
  const out = R.reviewDone(t, res);
  const notes = R.parseVerdict(res).notes;
  if (out === 'done') {
    markDone(t, t.review.work + '\n\n— مراجعة ' + reviewer.name + ': موافق' + (notes ? '\n' + notes : ''));
    releaseMark(t);
    event(`${reviewer.name} وافق على: ${t.title}`, reviewer.id); notify('المكتب', 'خلص وانراجع: ' + t.title);
  } else if (out === 'fix') {
    event(`${reviewer.name} طلب تعديل (${t.review.round} من ${R.MAX_FIX}): ${t.title}`, reviewer.id);
  } else {
    t.status = 'waiting'; t.waitReason = 'review';
    t.result = out === 'rounds' ? 'بقت ملاحظات بعد جولات التعديل:\n' + notes : 'المراجع ما أعطى قرار واضح:\n' + res;
    event(`"${t.title}" ينتظر قرارك بعد المراجعة`, reviewer.id); notify('المكتب', 'ينتظر قرارك: ' + t.title);
  }
}

function enqueue(t, message, bypass) {
  t.status = 'queued'; t.queuedAt = now(); t.pendingMessage = message || null; t.pendingBypass = !!bypass;
  changed(); schedule();
}

// ---------- السلاسل ----------
function groupsOf(chain) {
  const groups = [];
  for (const s of chain.steps) {
    if (s.mode === 'with' && groups.length) groups[groups.length - 1].push(s);
    else groups.push([s]);
  }
  return groups;
}

function startGroup(chain) {
  const groups = groupsOf(chain);
  const g = groups[chain.current];
  if (!g) { chain.status = 'done'; event(`السلسلة "${chain.name}" خلصت`); notify('المكتب', `السلسلة "${chain.name}" خلصت`); return changed(); }
  const prev = chain.current > 0 ? groups[chain.current - 1] : [];
  const context = prev.map((s) => {
    const t = taskById(s.taskId); if (!t) return '';
    const who = s.agentId === 'me' ? state.settings.ownerName : (agentById(s.agentId) || {}).name;
    return `— ${who}${t.cwd ? ' (فولدره: ' + t.cwd + ')' : ''}:\n${t.result || t.note || 'خلص'}`;
  }).filter(Boolean).join('\n\n');
  for (const s of g) {
    const t = {
      id: uid(), title: s.title || s.prompt.slice(0, 60), prompt: s.prompt, agentId: s.agentId,
      project: chain.name, chainId: chain.id, stepId: s.id, createdAt: now(), log: [],
      context: s.takesPrev !== false ? context : ''
    };
    state.tasks.push(t);
    s.taskId = t.id;
    if (s.agentId === 'me') { t.status = 'waiting'; t.waitReason = 'approval'; notify('المكتب', 'سلسلة "' + chain.name + '" تنتظر موافقتك'); }
    else enqueue(t);
  }
  changed();
}

function afterTask(t) {
  if (!t.chainId) return;
  const chain = state.chains.find((c) => c.id === t.chainId);
  if (!chain || chain.status !== 'running') return;
  const g = groupsOf(chain)[chain.current] || [];
  const tasks = g.map((s) => taskById(s.taskId));
  const step = chain.steps.find((s) => s.id === t.stepId);
  if (t.status === 'error' && step && step.stopOnError !== false) { chain.status = 'paused'; event(`السلسلة "${chain.name}" وكفت تنتظرك`); changed(); return; }
  if (tasks.every((x) => x && (x.status === 'done' || (x.status === 'error' && chain.steps.find((s) => s.id === x.stepId).stopOnError === false)))) {
    chain.current += 1; startGroup(chain);
  }
}

// ---------- المحادثة ----------
const chatProcs = new Map(); // agentId -> { child, idleT, gotEvent }
let persistentBroken = false;

function killChat(id) {
  if (process.env.ALM_DEBUG) console.log('killChat', id, new Error().stack.split('\n').slice(1,4).join(' | '));
  const cp = chatProcs.get(id);
  if (cp) { clearTimeout(cp.idleT); try { cp.child.stdin.end(); } catch {} killTree(cp.child); chatProcs.delete(id); }
}

function chatMsg(ag) { return ag.chat.messages[ag.chat.messages.length - 1]; }
function streamText(ag, delta) {
  let m = chatMsg(ag);
  if (!m || m.role !== 'agent' || !m.streaming) { m = { role: 'agent', text: '', ts: now(), streaming: true }; ag.chat.messages.push(m); }
  m.text += delta;
}
function endStream(ag, finalText) {
  const m = chatMsg(ag);
  if (m && m.role === 'agent' && m.streaming) { m.streaming = false; if (finalText != null) m.text = finalText; return true; }
  return false;
}

function onChatEvent(ag, ev, cp) {
  cp.gotEvent = true;
  if (ev.type === 'system' && ev.subtype === 'init') { ag.chat.sessionId = ev.session_id; if (ev.model) ag.chat.model = ev.model; }
  else if (ev.type === 'stream_event' && ev.event) {
    const e = ev.event;
    if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta') { markFirst(ag, cp); streamText(ag, e.delta.text); }
  } else if (ev.type === 'assistant' && ev.message) {
    for (const c of ev.message.content || []) {
      if (c.type === 'text' && c.text.trim()) {
        const txt = extractSelfDev(extractLearn(c.text.replace(WAIT_MARK, '').trim(), ag.id), ag.id);
        if (!endStream(ag, txt)) ag.chat.messages.push({ role: 'agent', text: txt, ts: now() });
        cp.lastText = txt;
      } else if (c.type === 'tool_use' && c.name !== 'TodoWrite') {
        markFirst(ag, cp); endStream(ag);
        ag.chat.messages.push({ role: 'tool', text: describeTool(c.name, c.input), ts: now() });
      }
    }
  } else if (ev.type === 'result') {
    endStream(ag);
    ag.chat.sessionId = ev.session_id || ag.chat.sessionId; addUsage(ev.usage);
    const res = extractSelfDev(String(ev.result || '').replace(WAIT_MARK, '').replace(LEARN_RE, '').trim(), ag.id);
    checkLogin(res, ev.is_error);
    clearTimeout(cp.watchdog);
    if (isLimitText(res) && (cp.limitRetry || 0) < 3) {
      const resend = cp.lastSent;
      if (handleLimit(res, cp.usedKey ? { id: cp.usedKey } : null) && resend) {
        endStream(ag); const last = chatMsg(ag); if (last && last.role === 'agent' && isLimitText(last.text)) ag.chat.messages.pop();
        ag.chat.messages.push({ role: 'tool', text: 'وصل حد الاستخدام، يكمل على مفتاح API', ts: now() });
        ag.chat.running = false; changed();
        setTimeout(() => { sendChat(ag, resend, true); const n = chatProcs.get(ag.id); if (n) n.limitRetry = (cp.limitRetry || 0) + 1; }, 300);
        return;
      }
    }
    if (ev.is_error) ag.chat.messages.push({ role: 'sys', text: res || 'صار خطأ', ts: now(), retry: true });
    else if (res && res !== cp.lastText) ag.chat.messages.push({ role: 'agent', text: res, ts: now() });
    cp.lastText = '';
    ag.chat.running = false;
    if (ag.chat.messages.length > 300) ag.chat.messages = ag.chat.messages.slice(-300);
    const q = ag.chat.queue || []; ag.chat.queue = [];
    if (q.length) setImmediate(() => sendChat(ag, q.join('\n'), true));
    else armIdle(ag);
  }
  changed();
}

function markFirst(ag, cp) {
  if (cp.firstToken || !cp.turnStart) return;
  cp.firstToken = true; clearTimeout(cp.watchdog);
  ag.chat.lastLatency = now() - cp.turnStart;
  logLine(cp.runId, 'first token after ' + ag.chat.lastLatency + 'ms');
}
function armIdle(ag) {
  const cp = chatProcs.get(ag.id); if (!cp) return;
  clearTimeout(cp.idleT);
  cp.idleT = setTimeout(() => killChat(ag.id), 20 * 60 * 1000);
}

const IMG = /\.(png|jpe?g|webp|gif|bmp)$/i;
function fileInfo(f) {
  const st = fs.statSync(f);
  const info = { name: path.basename(f).replace(/^\d{13}-/, ''), path: f, size: st.size, image: IMG.test(f) };
  if (info.image) { try { const im = nativeImage.createFromPath(f); if (!im.isEmpty()) info.thumb = im.resize({ height: 120, quality: 'good' }).toDataURL(); } catch {} }
  return info;
}
function saveAttachments(id, paths) {
  const out = [];
  for (const p of paths || []) {
    try {
      const st = fs.statSync(p);
      if (st.isDirectory() || st.size > 150 * 1024 * 1024) {
        const dir = st.isDirectory() ? p : path.dirname(p);
        const ag = agentById(id);
        if (ag && !(ag.extraDirs || []).includes(dir)) { ag.extraDirs = [...(ag.extraDirs || []), dir]; if (!ag.chat.running) killChat(id); changed(); }
        out.push(st.isDirectory() ? { name: path.basename(p), path: p, size: 0, dir: true } : { ...fileInfo(p), big: true });
        continue;
      }
      const dest = path.join(attachDir(id), Date.now() + '-' + path.basename(p));
      fs.copyFileSync(p, dest);
      out.push(fileInfo(dest));
    } catch {}
  }
  return out;
}

function emptyMcp() {
  const f = path.join(app.getPath('userData'), 'empty-mcp.json');
  if (!fs.existsSync(f)) fs.writeFileSync(f, '{"mcpServers":{}}');
  return f;
}

// يشغّل Claude Code ويخليه جاهز ينتظر رسائل (بدون ما يدز شي)
async function spawnChat(ag) {
  const exe = resolveClaude(state.settings.claudePath);
  if (!exe) throw new Error('ما لگيت Claude Code على الحاسبة. حدد مكانه من الإعدادات.');
  const wsInfo = await prepareWorkspace(ag, true);
  const existing = chatProcs.get(ag.id);
  if (existing && existing.child.exitCode === null) return existing;
  const persistent = !persistentBroken;
  const A = authEnv();
  const runId = logRun('chat ' + ag.name + (persistent ? ' (live)' : '') + (A.key ? ' [key: ' + A.key.name + ']' : ''), exe, wsInfo.cwd);
  const cp = { gotEvent: false, lastText: '', startedAt: now(), wsInfo, persistent, runId, pending: [], usedKey: A.key ? A.key.id : null };
  const child = runClaude({
    exe, cwd: wsInfo.cwd, prompt: null, model: modelFor(ag, A.key), resume: ag.chat.sessionId, safe: ag.safe, env: A.env,
    allowPush: canPush(ag, ag), persistent, mcpConfig: ag.mcp ? null : emptyMcp(), addDirs: addDirsFor(ag),
    onLine: (l) => logLine(runId, l),
    onEvent: (ev) => onChatEvent(ag, ev, cp),
    onExit: (code, stderr) => {
      clearTimeout(cp.watchdog);
      logLine(runId, 'exit ' + code + (stderr ? '\nstderr: ' + stderr : ''));
      if (chatProcs.get(ag.id) === cp) chatProcs.delete(ag.id);
      procs.delete('c:' + ag.id);
      const wasRunning = ag.chat.running;
      ag.chat.running = false; endStream(ag);
      if (persistent && !cp.gotEvent && code !== 0 && code !== null && cp.lastSent) {
        persistentBroken = true; logLine(runId, 'live mode not supported, falling back');
        changed(); sendChat(ag, cp.lastSent, true); return;
      }
      if (wasRunning && code && code !== 0) ag.chat.messages.push({ role: 'sys', text: (stderr || 'Claude Code وكف بخطأ (' + code + ')').trim().slice(-500), ts: now(), retry: true });
      const q = ag.chat.queue || []; ag.chat.queue = [];
      changed();
      if (q.length) sendChat(ag, q.join('\n'), true);
    }
  });
  cp.child = child;
  if (persistent) chatProcs.set(ag.id, cp);
  procs.set('c:' + ag.id, child);
  armIdle(ag);
  return cp;
}

async function warmChat(ag) {
  if (persistentBroken || ag.chat.running) return;
  const cp = chatProcs.get(ag.id);
  if (cp && cp.child.exitCode === null) { armIdle(ag); return; }
  try { await spawnChat(ag); } catch {}
}

async function sendChat(ag, text, queued, files) {
  const fullText = text + filesNote(files);
  const waiting = state.tasks.find((t) => R.activeAgentId(t) === ag.id && t.status === 'waiting' && R.sessionOf(t));
  if (!queued && waiting) { ag.chat.messages.push({ role: 'me', text, files, ts: now() }); waiting.replyToChat = true; enqueue(waiting, R.userResume(waiting, fullText), false); return; }
  if (!queued) ag.chat.messages.push({ role: 'me', text, files, ts: now() });
  if (ag.chat.running) { ag.chat.queue = (ag.chat.queue || []).concat(fullText); return changed(); }
  ag.chat.running = true; ag.chat.turnStartedAt = now(); changed();
  let cp;
  try { cp = await spawnChat(ag); }
  catch (e) { ag.chat.running = false; ag.chat.messages.push({ role: 'sys', text: e.message, ts: now() }); return changed(); }
  clearTimeout(cp.idleT);
  const kbv = ensureKb().ver;
  let prompt;
  if (ag.chat.sessionId || cp.introduced) {
    prompt = ag.chat.kbVer !== kbv && ag.chat.kbVer != null ? '[تحديث بالمعرفة المشتركة، اعتمد هالنسخة بدل القديمة]\n' + kbForAgent(ag) + '\n\n[رسالتي]\n' + fullText : fullText;
  } else prompt = instructions(ag, cp.wsInfo) + '\n[محادثة]\n' + fullText;
  ag.chat.kbVer = kbv;
  cp.introduced = true;
  cp.lastSent = fullText;
  cp.turnStart = now(); cp.firstToken = false;
  clearTimeout(cp.watchdog);
  cp.watchdog = setTimeout(() => {
    if (ag.chat.running && !cp.firstToken) { ag.chat.messages.push({ role: 'sys', text: 'صارت دقيقة وما بدأ يرد. إذا بقى هيج اضغط إيقاف وجرّب مرة ثانية، أو افتح سجل التشغيل من الإعدادات.', ts: now() }); changed(); }
  }, 60000);
  if (cp.persistent) cp.child.send(prompt);
  else { try { cp.child.stdin.end(prompt, 'utf8'); } catch {} }
}

function checkLogin(text, isErr) {
  if (/not logged in|\/login|invalid api key|authentication/i.test(text || '')) { state.needsLogin = true; }
  else if (!isErr) state.needsLogin = false;
}
function openLogin() {
  const exe = resolveClaude(state.settings.claudePath);
  if (!exe) return false;
  const cmdline = [exe.cmd, ...exe.pre].map((a) => '"' + a + '"').join(' ');
  if (process.platform === 'win32') {
    const { spawn } = require('child_process');
    spawn('cmd.exe', ['/c', 'start "Claude Code" ' + cmdline], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
  }
  return true;
}

// ---------- سجل التشغيل ----------
let logPath = null;
function logFile() { if (!logPath) { const d = path.join(app.getPath('userData'), 'logs'); fs.mkdirSync(d, { recursive: true }); logPath = path.join(d, 'runs.log'); } return logPath; }
function logRun(label, exe, cwd) {
  const id = uid();
  try {
    const f = logFile();
    try { if (fs.statSync(f).size > 2e6) fs.renameSync(f, f + '.old'); } catch {}
    fs.appendFileSync(f, `\n=== ${new Date().toISOString()} [${id}] ${label}\nexe: ${exe.cmd} ${exe.pre.join(' ')}\ncwd: ${cwd}\n`);
  } catch {}
  return id;
}
function logLine(id, line) { try { fs.appendFileSync(logFile(), `[${id}] ${String(line).slice(0, 2000)}\n`); } catch {} }

// ---------- الأوامر من الواجهة ----------
const actions = {
  getState: () => snapshot(),
  checkUpdate: () => { if (UPD) UPD.check(); },
  applyUpdate: ({ when }) => {
    if (!UPD) return;
    if (when === 'idle' && isBusy()) { state.updateWhenIdle = true; event('التحديث ينتظر لحد ما يخلص الشغل'); changed(); return; }
    restartForUpdate();
  },
  cancelIdleUpdate: () => { state.updateWhenIdle = false; changed(); },
  addTask: ({ title, agentId, project, run, files, workspace, reviewerId }) => {
    const t = { id: uid(), title: title.split('\n')[0].slice(0, 120), prompt: title, agentId, project: project || '', status: 'new', createdAt: now(), log: [], files: files && files.length ? files : undefined, workspace: workspace || undefined };
    if (reviewerId && agentId !== 'me' && reviewerId !== agentId && agentById(reviewerId)) { t.reviewerId = reviewerId; R.init(t); }
    state.tasks.push(t);
    if (run && agentId !== 'me') enqueue(t); else changed();
    return t.id;
  },
  updateTask: ({ id, patch }) => { const t = taskById(id); if (t) Object.assign(t, patch); changed(); },
  runTask: ({ id }) => { const t = taskById(id); if (t && t.agentId !== 'me') enqueue(t, R.userResume(t, null) || null); },
  stopTask: ({ id }) => { const t = taskById(id); if (t) stopTask(t); },
  resumeTask: ({ id, message }) => { const t = taskById(id); if (t) enqueue(t, R.userResume(t, message || null), false); },
  allowTask: ({ id }) => { const t = taskById(id); if (t) enqueue(t, 'سمحتلك. كمّل الشغل.', true); },
  finishTask: ({ id }) => { const t = taskById(id); if (!t) return; t.status = 'done'; t.doneAt = now(); R.finish(t); releaseMark(t); changed(); afterTask(t); },
  reopenTask: ({ id }) => { const t = taskById(id); if (t) { t.status = 'new'; changed(); } },
  deleteTask: ({ id }) => { const t = taskById(id); if (t) { stopTask(t); state.tasks = state.tasks.filter((x) => x.id !== id); changed(); } },
  getAvatars: () => Object.fromEntries(state.agents.map((a) => [a.id, a.avatar || null])),
  focusTask: ({ id }) => { focusTaskId = id || null; changed(); },
  saveAgent: ({ agent }) => {
    const i = state.agents.findIndex((a) => a.id === agent.id);
    if (i >= 0) { const prev = state.agents[i]; const upd = { ...agent }; if (!('avatar' in agent) || agent.avatar === undefined) delete upd.avatar; delete upd.avatarKey; state.agents[i] = { ...prev, ...upd, chat: prev.chat }; killChat(agent.id); } changed();
  },
  addAgent: () => {
    const id = 'agent-' + uid();
    state.agents.push({ id, name: 'agent جديد', role: '', model: 'sonnet', personality: '', color: 'gray', avatar: null, workspace: { type: 'local', folder: '', repo: '', branch: 'agent/' + id }, safe: true, chat: { sessionId: null, messages: [] } });
    changed(); return id;
  },
  deleteAgent: ({ id }) => { state.agents = state.agents.filter((a) => a.id !== id); changed(); },
  pickAvatar: async ({ id }) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'صور', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] });
    if (r.canceled || !r.filePaths[0]) return;
    let img = nativeImage.createFromPath(r.filePaths[0]);
    if (img.isEmpty()) return;
    const { width, height } = img.getSize(); const s = Math.min(width, height);
    img = img.crop({ x: Math.floor((width - s) / 2), y: Math.floor((height - s) / 2), width: s, height: s }).resize({ width: 160, height: 160, quality: 'best' });
    const ag = agentById(id); if (ag) { ag.avatar = img.toDataURL(); changed(); }
  },
  pickFolder: async ({ id }) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return;
    const ag = agentById(id); if (ag) { ag.workspace.folder = r.filePaths[0]; ag.workspace.type = 'local'; ag.chat.sessionId = null; killChat(id); changed(); }
  },
  addKey: ({ name, key, baseUrl, model }) => {
    key = String(key || '').trim(); if (!key) return { ok: false, text: 'اكتب المفتاح' };
    const e = enc(key);
    const prov = detectProvider(key);
    const nk = { id: uid(), name: (name || '').trim() || prov.name, enc: e.enc, safe: e.safe, last4: key.slice(-4), baseUrl: (baseUrl || '').trim() || prov.base || '', model: (model || '').trim(), provider: prov.id, providerName: prov.name };
    if (prov.ok === false && !nk.baseUrl) nk.disabled = true;
    state.settings.apiKeys = [...(state.settings.apiKeys || []), nk];
    changed();
    if (prov.ok === false && !nk.baseUrl) return { ok: false, text: `انحفظ، بس هذا مفتاح ${prov.name}، وClaude Code ما يشتغل وياه مباشرة، فوقّفته. تحتاج مفتاح Anthropic (sk-ant-) أو OpenRouter (sk-or-).` };
    return { ok: true, text: (prov.id !== 'unknown' ? 'مفتاح ' + prov.name + '. ' : '') + (e.safe ? 'انحفظ مشفّر على حاسبتك' : 'انحفظ (التشفير مو متوفر بهاي الحاسبة)') };
  },
  removeKey: ({ id }) => { state.settings.apiKeys = (state.settings.apiKeys || []).filter((k) => k.id !== id); if (auth().keyId === id) auth().keyId = null; changed(); },
  toggleKey: ({ id }) => { const k = (state.settings.apiKeys || []).find((x) => x.id === id); if (k) { k.disabled = !k.disabled; k.exhaustedUntil = 0; } changed(); },
  testKey: async ({ id, deep }) => {
    const k = (state.settings.apiKeys || []).find((x) => x.id === id);
    if (!k) return null;
    const r = await checkKey(k, deep);
    k.lastTest = r; changed();
    return r;
  },
  setKeyMode: ({ mode }) => { state.settings.keyMode = mode; for (const id of [...chatProcs.keys()]) killChat(id); changed(); },
  backToSub: () => { auth().limitUntil = 0; auth().keyId = null; for (const id of [...chatProcs.keys()]) killChat(id); event('رجع يشتغل على اشتراك Claude'); changed(); },
  selfDevSetup: () => selfDevSetup(),
  selfDevApply: () => selfDevApply(),
  selfDevDiscard: () => selfDevDiscard(),
  selfDevDiff: async () => {
    if (!selfDevReady()) return { files: [] };
    const d = selfDevDir();
    let txt = await git(['diff', '--no-color'], d).catch(() => '');
    const un = (await git(['ls-files', '--others', '--exclude-standard'], d).catch(() => '')).split('\n').filter(Boolean);
    for (const f of un.slice(0, 20)) { try { txt += `\ndiff --git a/${f} b/${f}\nnew file mode 100644\n` + fs.readFileSync(path.join(d, f), 'utf8').split('\n').map((l) => '+' + l).join('\n'); } catch {} }
    return { git: true, files: parseDiff(txt) };
  },
  versions: () => installedVersions(),
  useVersion: ({ v }) => useVersion(v),
  kbSave: ({ entry }) => {
    const kb = ensureKb();
    const e = { id: entry.id || uid(), title: String(entry.title || '').trim().slice(0, 120) || 'بدون عنوان', body: String(entry.body || '').trim(), tags: (entry.tags || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8), scope: entry.scope === 'all' || !Array.isArray(entry.scope) || !entry.scope.length ? 'all' : entry.scope, mode: entry.mode === 'ref' ? 'ref' : 'always', pinned: !!entry.pinned, source: entry.source || 'manual', updatedAt: now() };
    const i = kb.entries.findIndex((x) => x.id === e.id);
    if (i >= 0) kb.entries[i] = { ...kb.entries[i], ...e }; else kb.entries.push(e);
    if (entry.fromSuggestion) kb.suggestions = kb.suggestions.filter((x) => x.id !== entry.fromSuggestion);
    bumpKb(); return { ok: true, id: e.id, secret: SECRET_RE.test(e.body) };
  },
  kbDelete: ({ id }) => { const kb = ensureKb(); kb.entries = kb.entries.filter((e) => e.id !== id); bumpKb(); },
  kbReject: ({ id }) => { const kb = ensureKb(); kb.suggestions = kb.suggestions.filter((e) => e.id !== id); changed(); },
  kbApproveAll: () => { const kb = ensureKb(); for (const sg of kb.suggestions) kb.entries.push({ id: uid(), title: sg.title, body: sg.body, tags: [], scope: 'all', mode: 'always', pinned: false, source: 'agent', updatedAt: now() }); kb.suggestions = []; bumpKb(); },
  kbAddRef: async ({ kind }) => {
    const r = await dialog.showOpenDialog(win, { properties: kind === 'dir' ? ['openDirectory'] : ['openFile', 'multiSelections'] });
    if (r.canceled) return; const kb = ensureKb();
    for (const p of r.filePaths) if (!kb.refs.some((x) => x.path === p)) kb.refs.push({ id: uid(), path: p, note: '', scope: 'all' });
    for (const id of [...chatProcs.keys()]) killChat(id);
    bumpKb();
  },
  kbUpdateRef: ({ ref }) => { const kb = ensureKb(); const r = kb.refs.find((x) => x.id === ref.id); if (r) { r.note = String(ref.note || ''); r.scope = ref.scope === 'all' || !Array.isArray(ref.scope) || !ref.scope.length ? 'all' : ref.scope; for (const id of [...chatProcs.keys()]) killChat(id); bumpKb(); } },
  kbDeleteRef: ({ id }) => { const kb = ensureKb(); kb.refs = kb.refs.filter((x) => x.id !== id); for (const cid of [...chatProcs.keys()]) killChat(cid); bumpKb(); },
  kbExport: async () => {
    const kb = ensureKb();
    const r = await dialog.showSaveDialog(win, { defaultPath: 'المعرفة-المشتركة.md', filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, kb.entries.map((e) => '# ' + e.title + '\n' + e.body + '\n').join('\n'));
    return r.filePath;
  },
  kbImport: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Markdown / نص', extensions: ['md', 'txt'] }] });
    if (r.canceled || !r.filePaths[0]) return 0;
    const items = parseKbMarkdown(fs.readFileSync(r.filePaths[0], 'utf8'));
    const kb = ensureKb();
    for (const it of items) kb.entries.push({ id: uid(), title: it.title, body: it.body, tags: [], scope: 'all', mode: 'always', pinned: false, source: 'import', updatedAt: now() });
    bumpKb(); return items.length;
  },
  saveKnowledge: ({ text }) => { state.knowledge = String(text || ''); state.knowledgeVer = (state.knowledgeVer || 0) + 1; changed(); },
  addSchedule: (sc) => {
    const item = { id: uid(), title: String(sc.title || '').trim(), agentId: sc.agentId, project: sc.project || '', workspace: sc.workspace || null, kind: sc.kind, time: sc.time || '09:00', days: sc.days || [], at: sc.at || null, enabled: true, createdAt: now() };
    if (!item.title) return null;
    item.nextAt = nextRun(item, now());
    state.schedules = [...(state.schedules || []), item]; changed(); return item.id;
  },
  toggleSchedule: ({ id }) => { const sc = (state.schedules || []).find((x) => x.id === id); if (sc) { sc.enabled = !sc.enabled; sc.nextAt = sc.enabled ? nextRun(sc, now()) : null; changed(); } },
  deleteSchedule: ({ id }) => { state.schedules = (state.schedules || []).filter((x) => x.id !== id); changed(); },
  runScheduleNow: ({ id }) => { const sc = (state.schedules || []).find((x) => x.id === id); if (sc) runSchedule(sc); },
  taskDiff: async ({ id }) => { const t = taskById(id); return t ? taskDiff(t) : null; },
  revertTask: async ({ id, files }) => { const t = taskById(id); return t ? revertTask(t, files) : null; },
  transcribe: ({ data, mime }) => transcribe(data, mime),
  summaryNow: () => { const sm = buildSummary(dayKey(now())); state.summaries = [sm, ...(state.summaries || []).filter((x) => x.day !== sm.day)].slice(0, 14); changed(); return sm; },
  applyPrefs: () => { setupHotkey(); return { hotkey: hotkeyOn }; },
  warmChat: ({ id }) => { const ag = agentById(id); if (ag) warmChat(ag); },
  retryChat: ({ id }) => { const ag = agentById(id); if (!ag) return; const last = [...ag.chat.messages].reverse().find((m) => m.role === 'me'); ag.chat.messages = ag.chat.messages.filter((m) => !(m.role === 'sys' && m.retry)); if (last) sendChat(ag, last.text, true); changed(); },
  pickFiles: async () => { const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] }); return r.canceled ? [] : r.filePaths; },
  copyText: ({ text }) => { require('electron').clipboard.writeText(String(text || '')); },
  makeShortcut: () => makeShortcuts(true),
  sendChat: ({ id, text, files }) => { const ag = agentById(id); if (ag && (text.trim() || (files && files.length))) sendChat(ag, text.trim() || 'شوف الملفات المرفقة.', false, files); },
  saveAttachments: async ({ id, paths }) => saveAttachments(id, paths),
  savePasted: ({ id, dataUrl, name }) => {
    const m = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/.exec(dataUrl || ''); if (!m) return null;
    const f = path.join(attachDir(id), Date.now() + '-' + (name || 'صورة') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]));
    fs.writeFileSync(f, Buffer.from(m[2], 'base64'));
    return fileInfo(f);
  },
  pickAndAttach: async ({ id }) => { const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] }); return r.canceled ? [] : saveAttachments(id, r.filePaths); },
  pickDir: async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
  addExtraDir: async ({ id }) => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] }); if (r.canceled || !r.filePaths[0]) return; const ag = agentById(id); if (!ag) return; ag.extraDirs = [...new Set([...(ag.extraDirs || []), r.filePaths[0]])]; killChat(id); changed(); },
  removeExtraDir: ({ id, dir }) => { const ag = agentById(id); if (!ag) return; ag.extraDirs = (ag.extraDirs || []).filter((d) => d !== dir); killChat(id); changed(); },
  stopChat: ({ id }) => { const ag = agentById(id); killChat(id); const c = procs.get('c:' + id); if (c) killTree(c); if (ag) { ag.chat.running = false; ag.chat.queue = []; endStream(ag); changed(); } },
  newChat: ({ id }) => { killChat(id); const ag = agentById(id); if (ag) { ag.chat = { sessionId: null, messages: [] }; changed(); } },
  saveChain: ({ chain }) => {
    const old = state.chains.find((c) => c.id === chain.id);
    const steps = (chain.steps || []).map((s) => {
      const o = old && old.steps.find((x) => x.id === s.id);
      return { id: s.id, title: s.title || '', prompt: s.prompt || '', agentId: s.agentId, mode: s.mode === 'with' ? 'with' : 'after', takesPrev: s.takesPrev !== false, stopOnError: s.stopOnError !== false, taskId: o ? o.taskId : null };
    });
    if (old) { if (old.status === 'running') return; old.name = chain.name; old.steps = steps; }
    else state.chains.push({ id: chain.id, name: chain.name || 'سلسلة جديدة', steps, status: 'idle', current: 0, createdAt: now() });
    changed();
  },
  deleteChain: ({ id }) => { state.chains = state.chains.filter((c) => c.id !== id); changed(); },
  runChain: ({ id }) => {
    const c = state.chains.find((x) => x.id === id); if (!c || !c.steps.length) return;
    if (c.status === 'paused') {
      c.status = 'running';
      const g = groupsOf(c)[c.current] || [];
      for (const s of g) { const t = taskById(s.taskId); if (t && t.status === 'error') enqueue(t); }
      return changed();
    }
    for (const s of c.steps) s.taskId = null;
    c.status = 'running'; c.current = 0; c.startedAt = now();
    event(`بدت السلسلة "${c.name}"`); startGroup(c);
  },
  stopChain: ({ id }) => {
    const c = state.chains.find((x) => x.id === id); if (!c) return;
    c.status = 'idle';
    for (const s of c.steps) { const t = s.taskId && taskById(s.taskId); if (t && (t.status === 'running' || t.status === 'queued')) stopTask(t); }
    changed();
  },
  saveSettings: ({ settings }) => { exeCache.at = 0; const { apiKeys: _k, ...rest } = settings || {}; state.settings = { ...state.settings, ...rest }; changed(); schedule(); },
  testClaude: () => new Promise((res) => claudeVersion(resolveClaude(state.settings.claudePath), (err, out) => res(err ? { ok: false, text: err } : { ok: true, text: out }))),
  pickClaude: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'] });
    if (!r.canceled && r.filePaths[0]) { state.settings.claudePath = r.filePaths[0]; changed(); }
  },
  openPath: ({ p }) => { if (p) shell.openPath(p); },
  openLogin: () => openLogin(),
  loginDone: () => { state.needsLogin = false; changed(); },
  openLog: () => { const f = logFile(); if (!fs.existsSync(f)) fs.writeFileSync(f, ''); shell.openPath(f); },
  openUrl: ({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); }
};

ipcMain.handle('act', async (_e, name, payload) => {
  const fn = actions[name];
  if (!fn) throw new Error('unknown action ' + name);
  return fn(payload || {});
});

function isBusy() {
  return state.tasks.some((t) => t.status === 'running') || state.agents.some((a) => a.chat.running);
}
function maybeIdleUpdate() {
  if (state.updateWhenIdle && !restarting && !isBusy() && UPD && UPD.status.state === 'ready') restartForUpdate();
}
function restartForUpdate() {
  restarting = true;
  // نحفظ الشغل حتى يكمل بعد الرجوع
  for (const t of state.tasks) if (t.status === 'running') { t.status = 'running'; }
  for (const id of [...chatProcs.keys()]) killChat(id);
  for (const c of procs.values()) killTree(c);
  try { fs.writeFileSync(dataFile, JSON.stringify(state)); } catch {}
  UPD.restart();
}

// ---------- فحص تحديث سريع (بدون انتظار كاش GitHub) ----------
const REPO = 'mustafa0909109/almaktab';
function vcmp(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; }
  return 0;
}
async function getRepoFile(rel) {
  const { net } = require('electron');
  const h = { 'User-Agent': 'Almaktab', Accept: 'application/vnd.github.raw' };
  try {
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/contents/updates/${rel}?ref=main&t=${Date.now()}`, { headers: h, cache: 'no-store' });
    if (r.ok) return await r.text();
    if (r.status === 404) return null;
  } catch {}
  const r2 = await net.fetch(`https://raw.githubusercontent.com/${REPO}/main/updates/${rel}?t=${Date.now()}`, { headers: { 'User-Agent': 'Almaktab' }, cache: 'no-store' });
  if (r2.status === 404) return null;
  if (!r2.ok) throw new Error('GitHub ' + r2.status);
  return await r2.text();
}
async function fastCheck() {
  const U = UPD;
  if (U.status.state === 'checking' || U.status.state === 'downloading') return;
  U.set({ state: 'checking' });
  try {
    const shell = U.shellVersion || app.getVersion();
    const root = path.join(app.getPath('userData'), 'app-update');
    const pointer = path.join(root, 'current.json');
    const txt = await getRepoFile('latest.json');
    if (!txt) return U.set({ state: 'latest', checkedAt: Date.now() });
    const rel = JSON.parse(txt);
    const latest = String(rel.version || '');
    if (!latest || vcmp(latest, U.version) <= 0) return U.set({ state: 'latest', checkedAt: Date.now() });
    let ready = null; try { ready = JSON.parse(fs.readFileSync(pointer, 'utf8')); } catch {}
    if (ready && ready.version === latest && !ready.bad && fs.existsSync(path.join(root, latest, 'main.js'))) return U.set({ state: 'ready', version: latest, notes: rel.notes || '' });
    if (rel.minShell && vcmp(rel.minShell, shell) > 0) return U.set({ state: 'installer', version: latest, url: `https://github.com/${REPO}` });
    U.set({ state: 'downloading', version: latest });
    const bundle = JSON.parse(await getRepoFile(rel.file || 'almaktab-bundle.json'));
    if (bundle.version !== latest || !bundle.files || !bundle.files['main.js']) throw new Error('ملف التحديث مو سليم');
    const dir = path.join(root, latest);
    fs.rmSync(dir, { recursive: true, force: true });
    for (const [rel2, b64] of Object.entries(bundle.files)) {
      const norm = path.normalize(rel2);
      if (norm.startsWith('..') || path.isAbsolute(norm)) continue;
      const f = path.join(dir, norm);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, Buffer.from(b64, 'base64'));
    }
    fs.writeFileSync(pointer, JSON.stringify({ version: latest, at: Date.now() }));
    U.set({ state: 'ready', version: latest, notes: rel.notes || '' });
    notify('المكتب', 'نزل تحديث جديد ' + latest);
    maybeIdleUpdate();
  } catch (e) {
    U.set({ state: 'error', error: String(e.message || e) });
  }
}
if (UPD) UPD.check = fastCheck;
let lastFocusCheck = 0;

function makeShortcuts(force) {
  if (process.platform !== 'win32' || !app.isPackaged) return { ok: false, text: 'بس على الوندوز' };
  try {
    const exe = process.execPath;
    const ico = path.join(path.dirname(exe), 'icon.ico');
    const opts = { target: exe, cwd: path.dirname(exe), description: 'المكتب', appUserModelId: 'com.mustafa.almaktab', icon: fs.existsSync(ico) ? ico : exe, iconIndex: 0 };
    const places = [path.join(app.getPath('desktop'), 'المكتب.lnk'), path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'المكتب.lnk')];
    let made = 0;
    for (const p of places) {
      if (force || !fs.existsSync(p)) { if (shell.writeShortcutLink(p, fs.existsSync(p) ? 'replace' : 'create', opts)) made++; }
    }
    state.settings.shortcutsDone = true; changed();
    return { ok: true, text: made ? 'سويت الاختصار على سطح المكتب وبقائمة Start' : 'الاختصار موجود' };
  } catch (e) { return { ok: false, text: e.message }; }
}

function setAppMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'تعديل', submenu: [{ role: 'undo', label: 'تراجع' }, { role: 'redo', label: 'إعادة' }, { type: 'separator' }, { role: 'cut', label: 'قص' }, { role: 'copy', label: 'نسخ' }, { role: 'paste', label: 'لصق' }, { role: 'selectAll', label: 'تحديد الكل' }] },
    { label: 'عرض', submenu: [{ role: 'reload', label: 'إعادة تحميل' }, { role: 'zoomIn', label: 'تكبير' }, { role: 'zoomOut', label: 'تصغير' }, { role: 'resetZoom', label: 'الحجم الأصلي' }, { role: 'togglefullscreen', label: 'ملء الشاشة' }] }
  ]));
}




// ================= المكتب يطوّر نفسه =================
const SELF_REPO = 'https://github.com/mustafa0909109/almaktab';
const SELF_MARK_RE = /^\s*\[تحديث_المكتب_جاهز\]\s*(.*)$/m;
function selfDevDir() { return path.join(app.getPath('userData'), 'selfdev', 'almaktab'); }
function selfDevReady() { return fs.existsSync(path.join(selfDevDir(), '.git')) && fs.existsSync(path.join(selfDevDir(), 'src', 'main.js')); }
function isSelfDevAgent(ag) { return ag && state.settings.selfDevOn && (state.settings.selfDevAgent || 'assistant') === ag.id && selfDevReady(); }
function selfDevBlock(ag) {
  if (!isSelfDevAgent(ag)) return '';
  const d = selfDevDir();
  return [
    '[تطوير تطبيق المكتب]',
    `انت مسؤول كذلك عن تطوير تطبيق "المكتب" نفسه (هذا التطبيق اللي تشتغل داخله). كوده بالفولدر: ${d}`,
    'تركيبه: src/boot.js نقطة البداية (لا تغيّره، النسخ المنصّبة ما تاخذ تعديلاته). src/main.js منطق التطبيق (Electron، العمليات، تشغيل Claude Code، الحفظ). src/claude.js تشغيل Claude Code. src/preload.js الجسر للواجهة. src/renderer/app.js الواجهة (JavaScript عادي بدون مكتبات، تنرسم بـ innerHTML)، src/renderer/styles.css التصميم، src/renderer/index.html.',
    'القواعد: الواجهة عربية من اليمين لليسار بخط Cairo. لا تضيف مكتبات npm (التحديث ينقل ملفات src بس). لا تلمس فولدر updates ولا package.json ولا boot.js، التطبيق يرفع الإصدار وينشر بنفسه. خلي التغيير صغير ومركّز على المطلوب، وحافظ على الميزات الموجودة. تأكد إن كل ملف JS سليم بعد التعديل.',
    'إذا طلب منك صاحب المكتب تعديل على التطبيق: عدّل الملفات بهذا الفولدر، وبعدها اكتب بآخر ردك سطر مستقل بالضبط: [تحديث_المكتب_جاهز] وصف قصير بالعربي لشنو تغيّر. بعدها صاحب المكتب يشوف التغييرات ويضغط "طبّق". لا تسوي commit ولا push بنفسك.'
  ].join('\n');
}
function extractSelfDev(text, agentId) {
  if (!text || !SELF_MARK_RE.test(text)) return text;
  const m = SELF_MARK_RE.exec(text);
  state.selfDevPending = { by: agentId, desc: (m[1] || '').trim().slice(0, 300) || 'تحسينات على المكتب', at: now() };
  event(`${(agentById(agentId) || {}).name || 'agent'} جهّز تحديث للمكتب: ${state.selfDevPending.desc}`, agentId);
  notify('تحديث للمكتب جاهز', state.selfDevPending.desc);
  return text.replace(SELF_MARK_RE, '').trim();
}
async function selfDevSetup() {
  const d = selfDevDir();
  try {
    if (!fs.existsSync(path.join(d, '.git'))) { fs.mkdirSync(path.dirname(d), { recursive: true }); await git(['clone', SELF_REPO, d]); }
    else await git(['pull', '--rebase', '--autostash'], d);
    state.settings.selfDevOn = true; changed();
    for (const id of [...chatProcs.keys()]) killChat(id);
    return { ok: true, text: 'جاهز. الكود بـ ' + d };
  } catch (e) { return { ok: false, text: 'ما گدرت أنزّل كود المكتب: ' + e.message + '. تأكد إن Git منصّب.' }; }
}
function checkJs(file) {
  const vm = require('vm');
  try { new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file }); return null; } catch (e) { return path.basename(file) + ': ' + e.message; }
}
function walkFiles(dir) { const out = []; for (const n of fs.readdirSync(dir)) { const f = path.join(dir, n); if (fs.statSync(f).isDirectory()) out.push(...walkFiles(f)); else out.push(f); } return out; }
function bumpPatch(v) { const p = String(v || '0.0.0').split('.').map(Number); p[2] = (p[2] || 0) + 1; return p.join('.'); }
async function selfDevApply() {
  const d = selfDevDir(); const lines = []; const add = (ok, text) => lines.push({ ok, text });
  if (!selfDevReady()) return { ok: false, lines: [{ ok: false, text: 'كود المكتب مو منزّل. اضغط "جهّز" أول.' }] };
  const status = (await git(['status', '--porcelain'], d).catch(() => '')).trim();
  if (!status) return { ok: false, lines: [{ ok: false, text: 'ماكو تغييرات بالكود حتى أطبّقها.' }] };
  // 1) فحص
  const src = path.join(d, 'src');
  const errs = walkFiles(src).filter((f) => f.endsWith('.js')).map(checkJs).filter(Boolean);
  if (errs.length) return { ok: false, lines: [{ ok: false, text: 'بالكود أخطاء، ما طبّقته:\n' + errs.join('\n') }] };
  if (/src\/boot\.js/.test(status)) add(false, 'انتبه: boot.js تغيّر، وتعديله ما يوصل للنسخ المنصّبة.');
  add(true, 'فحصت كل ملفات JS وكلها سليمة');
  // 2) نجيب آخر نسخة من المستودع
  try { await git(['pull', '--rebase', '--autostash'], d); add(true, 'جبت آخر نسخة من المستودع'); }
  catch (e) { add(false, 'ما گدرت أدمج ويا آخر نسخة بالمستودع: ' + e.message.split('\n')[0]); return { ok: false, lines }; }
  // 3) رقم الإصدار
  const pkgF = path.join(d, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgF, 'utf8'));
  let latest = pkg.version; try { latest = JSON.parse(fs.readFileSync(path.join(d, 'updates', 'latest.json'), 'utf8')).version || latest; } catch {}
  const cur = (global.__almaktab && global.__almaktab.updater && global.__almaktab.updater.version) || app.getVersion();
  const base = [latest, pkg.version, cur].sort((a, b) => vcmp(b, a))[0];
  const ver = bumpPatch(base);
  pkg.version = ver; fs.writeFileSync(pkgF, JSON.stringify(pkg, null, 2));
  // 4) نبني ملف التحديث
  const files = {};
  for (const f of walkFiles(src)) files[path.relative(src, f).split(path.sep).join('/')] = fs.readFileSync(f).toString('base64');
  const desc = (state.selfDevPending && state.selfDevPending.desc) || 'تحسينات من المساعد';
  const minShell = '0.1.3';
  fs.mkdirSync(path.join(d, 'updates'), { recursive: true });
  fs.writeFileSync(path.join(d, 'updates', 'almaktab-bundle.json'), JSON.stringify({ version: ver, minShell, files }));
  fs.writeFileSync(path.join(d, 'updates', 'latest.json'), JSON.stringify({ version: ver, minShell, file: 'almaktab-bundle.json', notes: desc }, null, 2));
  // 5) نطبّقه على هاي الحاسبة
  const root = path.join(app.getPath('userData'), 'app-update'); const dir = path.join(root, ver);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, b64] of Object.entries(files)) { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(b64, 'base64')); }
  fs.writeFileSync(path.join(root, 'current.json'), JSON.stringify({ version: ver, at: now(), local: true }));
  add(true, `جهّزت الإصدار ${ver} على حاسبتك`);
  // 6) ننشره بالمستودع
  try {
    await git(['add', '-A'], d);
    await git(['-c', 'user.name=Almaktab', '-c', 'user.email=almaktab@users.noreply.github.com', 'commit', '-m', `${ver}: ${desc}`], d);
    await git(['push', 'origin', 'HEAD'], d);
    add(true, 'نشرته على المستودع، فيوصل لأي حاسبة ثانية بيها المكتب');
  } catch (e) { add(false, 'انطبّق على حاسبتك، بس ما انرفع للمستودع: ' + e.message.split('\n')[0] + '. سجّل دخول Git (gh auth login) حتى ينرفع.'); }
  state.selfDevPending = null;
  if (UPD) UPD.set({ state: 'ready', version: ver, notes: desc });
  event(`تحديث المكتب ${ver} جاهز: ${desc}`); changed();
  return { ok: true, version: ver, lines };
}
async function selfDevDiscard() {
  const d = selfDevDir();
  try { await git(['checkout', '--', '.'], d); await git(['clean', '-fd', 'src'], d); state.selfDevPending = null; changed(); return { ok: true, text: 'رجّعت كود المكتب مثل ما كان' }; }
  catch (e) { return { ok: false, text: e.message }; }
}
function installedVersions() {
  const root = path.join(app.getPath('userData'), 'app-update');
  let cur = null; try { cur = JSON.parse(fs.readFileSync(path.join(root, 'current.json'), 'utf8')).version; } catch {}
  let vs = []; try { vs = fs.readdirSync(root).filter((n) => /^\d+\.\d+\.\d+$/.test(n) && fs.existsSync(path.join(root, n, 'main.js'))); } catch {}
  vs.sort((a, b) => vcmp(b, a));
  return { current: cur, running: UPD ? UPD.version : app.getVersion(), shell: UPD ? UPD.shellVersion : app.getVersion(), versions: vs.slice(0, 12) };
}
function useVersion(v) {
  const root = path.join(app.getPath('userData'), 'app-update');
  if (v === 'shell') { try { fs.rmSync(path.join(root, 'current.json'), { force: true }); } catch {} }
  else if (fs.existsSync(path.join(root, v, 'main.js'))) fs.writeFileSync(path.join(root, 'current.json'), JSON.stringify({ version: v, at: now(), pinned: true }));
  else return { ok: false };
  if (UPD) UPD.set({ state: 'ready', version: v === 'shell' ? (UPD.shellVersion || '') : v });
  return { ok: true };
}

// ================= المعرفة المشتركة (قاعدة معرفة) =================
const LEARN_RE = /^\s*\[احفظ_معرفة\]\s*(.+?)\s*::\s*([\s\S]+?)\s*$/gm;
function kbDir() { const d = path.join(app.getPath('userData'), 'kb'); fs.mkdirSync(d, { recursive: true }); return d; }
function ensureKb() {
  if (state.kb && Array.isArray(state.kb.entries)) return state.kb;
  const entries = [];
  const src = state.knowledge != null ? String(state.knowledge) : defaultKnowledge();
  let cur = null;
  for (const line of src.split('\n')) {
    const h = /^#{1,3}\s+(.+)$/.exec(line);
    if (h) { cur = { title: h[1].trim(), body: [] }; entries.push(cur); continue; }
    if (!cur) { cur = { title: 'عام', body: [] }; entries.push(cur); }
    cur.body.push(line);
  }
  state.kb = {
    ver: 1,
    entries: entries.filter((e) => e.body.join('').trim()).map((e) => ({ id: uid(), title: e.title, body: e.body.join('\n').trim(), tags: [], scope: 'all', mode: 'always', pinned: false, source: 'manual', updatedAt: now() })),
    suggestions: [], refs: []
  };
  return state.kb;
}
function inScope(item, ag) { return !item.scope || item.scope === 'all' || (Array.isArray(item.scope) && item.scope.includes(ag.id)); }
function kbFile(e) { return path.join(kbDir(), (e.title || 'entry').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) + '-' + e.id + '.md'); }
function syncKbFiles() {
  const kb = ensureKb(); const want = new Set();
  for (const e of kb.entries.filter((x) => x.mode === 'ref')) {
    const f = kbFile(e); want.add(path.basename(f));
    try { fs.writeFileSync(f, `# ${e.title}\n${e.tags && e.tags.length ? 'وسوم: ' + e.tags.join('، ') + '\n' : ''}\n${e.body}\n`); } catch {}
  }
  try { for (const n of fs.readdirSync(kbDir())) if (n.endsWith('.md') && !want.has(n)) fs.rmSync(path.join(kbDir(), n), { force: true }); } catch {}
}
function kbDirsFor(ag) {
  const kb = ensureKb(); const dirs = [kbDir()];
  for (const r of kb.refs || []) {
    if (!inScope(r, ag)) continue;
    try { const st = fs.statSync(r.path); dirs.push(st.isDirectory() ? r.path : path.dirname(r.path)); } catch {}
  }
  return [...new Set(dirs)];
}
function kbForAgent(ag) {
  const kb = ensureKb();
  const mine = kb.entries.filter((e) => inScope(e, ag));
  const always = mine.filter((e) => e.mode !== 'ref').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const refs = mine.filter((e) => e.mode === 'ref');
  const files = (kb.refs || []).filter((r) => inScope(r, ag));
  const out = [];
  if (always.length) {
    let txt = always.map((e) => `## ${e.title}${e.pinned ? ' (مهم)' : ''}\n${e.body}`).join('\n\n');
    if (txt.length > 14000) txt = txt.slice(0, 14000) + '\n…';
    out.push('[المعرفة المشتركة: معلومات ثابتة عن صاحب المكتب وشغله، التزم بيها]\n' + txt);
  }
  if (refs.length) out.push('[ملفات معرفة تفصيلية، اقرا الملف بس إذا يفيد الشغل]\n' + refs.map((e) => `- ${e.title}${e.tags && e.tags.length ? ' [' + e.tags.join('، ') + ']' : ''}: ${kbFile(e)}`).join('\n'));
  if (files.length) out.push('[مراجع على الحاسبة، ارجعلها وقت الحاجة]\n' + files.map((r) => `- ${r.path}${r.note ? ' — ' + r.note : ''}`).join('\n'));
  out.push('[التعلّم] إذا عرفت معلومة ثابتة راح تفيد بالمستقبل (تفضيل، قرار، قاعدة، معلومة عن مشروع) وما موجودة فوك، اكتبها بآخر ردك بسطر مستقل بهالشكل بالضبط: [احفظ_معرفة] العنوان :: المعلومة. لا تكتب أسرار أو كلمات سر أو مفاتيح. صاحب المكتب يوافق عليها قبل لا تنحفظ.');
  return out.join('\n\n');
}
function extractLearn(text, agentId) {
  if (!text || !/\[احفظ_معرفة\]/.test(text)) return text;
  const kb = ensureKb();
  let m; LEARN_RE.lastIndex = 0;
  while ((m = LEARN_RE.exec(text))) {
    const title = m[1].trim().slice(0, 100), body = m[2].trim().slice(0, 2000);
    if (!title || !body) continue;
    const dup = kb.entries.some((e) => e.title === title && e.body === body) || kb.suggestions.some((x) => x.title === title && x.body === body);
    if (!dup) { kb.suggestions.push({ id: uid(), title, body, agentId, ts: now() }); event(`${(agentById(agentId) || {}).name || 'agent'} اقترح معلومة للمعرفة: ${title}`, agentId); }
  }
  return text.replace(LEARN_RE, '').replace(/\n{3,}/g, '\n\n').trim();
}
function bumpKb() { const kb = ensureKb(); kb.ver = (kb.ver || 0) + 1; syncKbFiles(); changed(); }
const SECRET_RE = /(sk-ant-|sk-or-|sk-proj-|gsk_|ghp_|github_pat_|AIza[0-9A-Za-z_-]{20}|xox[bp]-|password\s*[:=]|كلمة\s*(السر|المرور)\s*[:=])/i;
function kbStats() {
  const kb = ensureKb();
  return state.agents.map((a) => ({ id: a.id, name: a.name, chars: kbForAgent(a).length, entries: kb.entries.filter((e) => inScope(e, a)).length }));
}
function parseKbMarkdown(md) {
  const out = []; let cur = null;
  for (const line of String(md).split('\n')) {
    const h = /^#{1,3}\s+(.+)$/.exec(line);
    if (h) { cur = { title: h[1].trim(), body: [] }; out.push(cur); continue; }
    if (cur) cur.body.push(line);
  }
  return out.filter((e) => e.body.join('').trim()).map((e) => ({ title: e.title, body: e.body.join('\n').trim() }));
}

// ================= المعرفة المشتركة (قديم) =================
function defaultKnowledge() {
  return [
    '# عني',
    '- اسمي مصطفى، تقني تخدير ومبرمج.',
    '',
    '# مشاريعي',
    '- medmax: منصة تعليم طبي لطلاب الجامعات (تطبيق، إنستغرام، بحث Google).',
    '',
    '# أسلوب الشغل',
    '- النصوص العربية بالملفات والتصاميم بخط القاهرة العريض (Cairo Bold).',
    '- أي ملف أو ملزمة تسويها حط بيها: "إعداد: مصطفى عبد" بالغلاف والفوتر.',
    '- احجي وياي بالعراقي واختصر.',
    ''
  ].join('\n');
}
function knowledgeBlock() {
  const k = String(state.knowledge || '').trim();
  return k ? '[ملف المعرفة المشتركة، اعتمد عليه]\n' + k.slice(0, 12000) : '';
}

// ================= الجدولة =================
const pad = (n) => String(n).padStart(2, '0');
function nextRun(sc, from) {
  const base = new Date(from || Date.now());
  if (sc.kind === 'once') return sc.at && sc.at > (from || 0) ? sc.at : null;
  const [hh, mm] = String(sc.time || '09:00').split(':').map(Number);
  for (let i = 0; i < 8; i++) {
    const d = new Date(base); d.setDate(d.getDate() + i); d.setHours(hh, mm, 0, 0);
    if (d.getTime() <= base.getTime()) continue;
    if (sc.kind === 'weekly' && !(sc.days || []).includes(d.getDay())) continue;
    return d.getTime();
  }
  return null;
}
function runSchedule(sc) {
  const t = { id: uid(), title: sc.title.split('\n')[0].slice(0, 120), prompt: sc.title, agentId: sc.agentId, project: sc.project || '', status: 'new', createdAt: now(), log: [], scheduleId: sc.id, workspace: sc.workspace || undefined };
  state.tasks.push(t);
  sc.lastRun = now();
  event('تاسك مجدول بدأ: ' + t.title, sc.agentId);
  if (sc.agentId === 'me') { notify('المكتب', 'تذكير: ' + t.title); changed(); }
  else enqueue(t);
}
function tickSchedules() {
  let dirty = false;
  for (const sc of state.schedules || []) {
    if (!sc.enabled) continue;
    if (!sc.nextAt) { sc.nextAt = nextRun(sc, now()); dirty = true; }
    if (sc.nextAt && sc.nextAt <= now()) {
      runSchedule(sc);
      sc.nextAt = nextRun(sc, now());
      if (!sc.nextAt) sc.enabled = false;
      dirty = true;
    }
  }
  if (dirty) changed();
}

// ================= الملخص اليومي =================
const dayKey = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
function buildSummary(day) {
  const inDay = (ts) => ts && dayKey(ts) === day;
  const agents = state.agents.map((a) => {
    const ts = state.tasks.filter((t) => t.agentId === a.id);
    return {
      id: a.id, name: a.name,
      done: ts.filter((t) => t.status === 'done' && inDay(t.doneAt)).map((t) => t.title),
      waiting: ts.filter((t) => t.status === 'waiting').map((t) => t.title),
      errors: ts.filter((t) => t.status === 'error').map((t) => t.title),
      chats: a.chat.messages.filter((m) => m.role === 'me' && inDay(m.ts)).length
    };
  });
  const me = state.tasks.filter((t) => t.agentId === 'me');
  const u = state.usage[new Date(day + 'T12:00:00').toISOString().slice(0, 10)] || state.usage[day] || { input: 0, output: 0, runs: 0 };
  return { day, at: now(), agents, meDone: me.filter((t) => t.status === 'done' && inDay(t.doneAt)).map((t) => t.title), meOpen: me.filter((t) => t.status !== 'done').map((t) => t.title), tokens: u.input + u.output, runs: u.runs };
}
function tickSummary() {
  if (state.settings.summaryOn === false) return;
  const [hh, mm] = String(state.settings.summaryTime || '21:00').split(':').map(Number);
  const d = new Date(); const at = new Date(); at.setHours(hh, mm, 0, 0);
  const day = dayKey(d);
  if (d >= at && state.lastSummaryDay !== day) {
    state.lastSummaryDay = day;
    const sm = buildSummary(day);
    state.summaries = [sm, ...(state.summaries || []).filter((x) => x.day !== day)].slice(0, 14);
    const done = sm.agents.reduce((n, a) => n + a.done.length, 0) + sm.meDone.length;
    const wait = sm.agents.reduce((n, a) => n + a.waiting.length, 0);
    event(`ملخص اليوم جاهز: ${done} خلصت، ${wait} تنتظرك`);
    notify('ملخص اليوم', `${done} تاسك خلصت${wait ? `، و${wait} تنتظرك` : ''}`);
    changed();
  }
}

// ================= التغييرات (diff) =================
function parseDiff(txt) {
  const files = [];
  let cur = null;
  for (const line of txt.split('\n')) {
    if (line.startsWith('diff --git ')) { const m = / b\/(.*)$/.exec(line); cur = { path: m ? m[1] : line, lines: [], add: 0, del: 0 }; files.push(cur); continue; }
    if (!cur) continue;
    if (/^(index |--- |\+\+\+ |new file mode|deleted file mode|similarity|rename )/.test(line)) { if (line.startsWith('new file')) cur.status = 'new'; if (line.startsWith('deleted file')) cur.status = 'deleted'; continue; }
    if (line.startsWith('+')) cur.add++; else if (line.startsWith('-')) cur.del++;
    if (cur.lines.length < 800) cur.lines.push(line);
  }
  return files;
}
async function taskDiff(t) {
  if (!t.cwd) return { git: false, files: [], note: 'التاسك بعدها ما بدت' };
  const isGit = await git(['rev-parse', '--is-inside-work-tree'], t.cwd).then(() => true).catch(() => false);
  if (!isGit) return { git: false, files: (t.touched || []).map((p) => ({ path: p, lines: [], add: 0, del: 0, status: 'touched' })), note: 'الفولدر مو مستودع Git، فأكدر أبين بس أسماء الملفات اللي عدّلها.' };
  const base = t.baseHead || 'HEAD';
  let txt = await git(['diff', '--no-color', '--no-ext-diff', base], t.cwd).catch(() => '');
  const untracked = (await git(['ls-files', '--others', '--exclude-standard'], t.cwd).catch(() => '')).split('\n').filter(Boolean);
  for (const f of untracked.slice(0, 30)) {
    try {
      const full = path.join(t.cwd, f); const st = fs.statSync(full);
      if (st.size > 200000) { txt += `\ndiff --git a/${f} b/${f}\nnew file mode 100644\n+[ملف كبير ${Math.round(st.size / 1024)}KB]`; continue; }
      const body = fs.readFileSync(full, 'utf8');
      txt += `\ndiff --git a/${f} b/${f}\nnew file mode 100644\n` + body.split('\n').map((l) => '+' + l).join('\n');
    } catch {}
  }
  const commits = t.baseHead ? (await git(['log', '--oneline', t.baseHead + '..HEAD'], t.cwd).catch(() => '')).split('\n').filter(Boolean) : [];
  return { git: true, files: parseDiff(txt.slice(0, 600000)), commits, untracked };
}
async function revertTask(t, files) {
  if (!t.cwd) return { ok: false, text: 'ماكو شي أرجّعه' };
  const d = await taskDiff(t);
  if (!d.git) return { ok: false, text: 'الفولدر مو مستودع Git، فما أكدر أرجّع التغييرات بأمان.' };
  const pick = files && files.length ? d.files.filter((f) => files.includes(f.path)) : d.files;
  let n = 0;
  for (const f of pick) {
    try {
      if (f.status === 'new' && d.untracked.includes(f.path)) { fs.rmSync(path.join(t.cwd, f.path), { force: true }); n++; }
      else { await git(['checkout', t.baseHead || 'HEAD', '--', f.path], t.cwd); n++; }
    } catch {}
  }
  addLog(t, 'tool', `رجّعت ${n} ملف لحالته قبل التاسك`);
  event(`رجّعت تغييرات "${t.title}" (${n} ملف)`, t.agentId);
  changed();
  return { ok: true, text: `رجّعت ${n} ملف لحالته قبل التاسك` + (d.commits && d.commits.length ? '. انتبه: الـ commits اللي سواها تبقى بالسجل.' : '') };
}

// ================= الإملاء الصوتي =================
async function transcribe(b64, mime) {
  const keys = state.settings.apiKeys || [];
  const pickBy = (id) => keys.find((k) => k.provider === id && dec(k));
  const g = pickBy('groq'), o = pickBy('openai');
  if (!g && !o) return { ok: false, text: 'الإملاء يحتاج مفتاح Groq أو OpenAI. أضفه من الإعدادات بقسم مفاتيح API.' };
  const buf = Buffer.from(b64, 'base64');
  const ext = /ogg/.test(mime) ? 'ogg' : /mp4|m4a/.test(mime) ? 'm4a' : 'webm';
  const tries = g ? [['https://api.groq.com/openai/v1/audio/transcriptions', dec(g), 'whisper-large-v3'], ['https://api.groq.com/openai/v1/audio/transcriptions', dec(g), 'whisper-large-v3-turbo']] : [];
  if (o) tries.push(['https://api.openai.com/v1/audio/transcriptions', dec(o), 'whisper-1']);
  let last = '';
  for (const [url, key, model] of tries) {
    try {
      const fd = new FormData();
      fd.append('file', new Blob([buf], { type: mime || 'audio/webm' }), 'voice.' + ext);
      fd.append('model', model); fd.append('language', 'ar'); fd.append('response_format', 'json');
      const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.text != null) return { ok: true, text: String(j.text).trim() };
      last = (j.error && j.error.message) || ('خطأ ' + r.status);
    } catch (e) { last = e.message; }
  }
  return { ok: false, text: 'ما گدرت أحوّل الصوت لنص: ' + last };
}

// ================= الأيقونة جنب الساعة + الاختصار العام =================
let tray = null;
let quitting = false;
function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function trayMenu() {
  if (!tray) return;
  const running = state.tasks.filter((t) => t.status === 'running').length;
  const waiting = state.tasks.filter((t) => t.status === 'waiting').length;
  const line = (running ? running + ' يشتغلون' : 'الكل فاضي') + (waiting ? ` · ${waiting} تنتظرك` : '');
  tray.setToolTip('المكتب — ' + line);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: line, enabled: false },
    { type: 'separator' },
    { label: 'افتح المكتب', click: showWin },
    { label: 'تاسك سريع', click: () => { showWin(); win.webContents.send('ui', { cmd: 'quickAdd' }); } },
    { label: 'بحث', click: () => { showWin(); win.webContents.send('ui', { cmd: 'search' }); } },
    { type: 'separator' },
    { label: 'إنهاء (يوقف كل الـ agents)', click: () => { quitting = true; app.quit(); } }
  ]));
}
function setupTray() {
  if (tray) return;
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.on('click', showWin);
    trayMenu();
  } catch (e) { console.error('tray', e); }
}
let hotkeyOn = null;
function setupHotkey() {
  try { globalShortcut.unregisterAll(); } catch {}
  hotkeyOn = null;
  if (state.settings.hotkeyOn === false) return;
  const acc = state.settings.hotkey || 'CommandOrControl+Shift+Space';
  try {
    if (globalShortcut.register(acc, () => { showWin(); win.webContents.send('ui', { cmd: 'quickAdd' }); })) hotkeyOn = acc;
  } catch {}
}
let trayTimer = null;
function trayLater() { if (trayTimer) return; trayTimer = setTimeout(() => { trayTimer = null; trayMenu(); }, 1000); }

function createWindow() {
  setAppMenu();
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600,
    backgroundColor: '#F4F4F1', title: 'المكتب', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  for (const ev of ['show', 'restore', 'focus']) win.on(ev, () => { if (pushPending) push(); });
  win.on('close', (e) => {
    if (quitting || state.settings.keepInTray === false || !tray) return;
    e.preventDefault(); win.hide();
    if (!state.trayHintShown) { state.trayHintShown = true; notify('المكتب يبقى شغّال', 'الـ agents يكملون شغلهم. تلگاه بالأيقونة جنب الساعة.'); changed(); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // قائمة الكلك اليمين: نسخ ولصق
  win.webContents.on('context-menu', (_e, p) => {
    const items = [];
    const hasSel = !!(p.selectionText && p.selectionText.trim());
    if (p.isEditable) {
      items.push({ label: 'قص', role: 'cut', enabled: p.editFlags.canCut && hasSel });
      items.push({ label: 'نسخ', role: 'copy', enabled: p.editFlags.canCopy && hasSel });
      items.push({ label: 'لصق', role: 'paste', enabled: p.editFlags.canPaste });
      items.push({ type: 'separator' });
      items.push({ label: 'تحديد الكل', role: 'selectAll' });
      items.push({ type: 'separator' });
      items.push({ label: 'تراجع', role: 'undo', enabled: p.editFlags.canUndo });
      items.push({ label: 'إعادة', role: 'redo', enabled: p.editFlags.canRedo });
    } else if (hasSel) {
      items.push({ label: 'نسخ', role: 'copy' });
      items.push({ label: 'تحديد الكل', role: 'selectAll' });
    }
    if (p.linkURL && /^https:/.test(p.linkURL)) items.push({ label: 'نسخ الرابط', click: () => clipboard.writeText(p.linkURL) });
    if (p.mediaType === 'image' && p.srcURL && p.srcURL.startsWith('data:')) items.push({ label: 'نسخ الصورة', click: () => clipboard.writeImage(nativeImage.createFromDataURL(p.srcURL)) });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}

const single = app.requestSingleInstanceLock();
if (!single) app.quit();
else {
  app.on('second-instance', () => showWin());
  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.mustafa.almaktab');
    load(); createWindow(); schedule();
    if (!state.schedules) state.schedules = [];
    ensureKb(); syncKbFiles();
    setupTray(); setupHotkey();
    setInterval(() => { try { tickSchedules(); tickSummary(); } catch (e) { console.error(e); } }, 30000);
    setTimeout(() => { try { tickSchedules(); tickSummary(); } catch {} }, 3000);
    const sendTheme = () => { if (win) win.webContents.send('ui', { cmd: 'osTheme', dark: nativeTheme.shouldUseDarkColors }); };
    nativeTheme.on('updated', sendTheme); win.webContents.on('did-finish-load', sendTheme);
    if (!state.settings.shortcutsDone) makeShortcuts(false);
    if (UPD) {
      setInterval(() => UPD.check(), 30 * 60 * 1000);
      win.on('focus', () => { if (Date.now() - lastFocusCheck > 5 * 60 * 1000) { lastFocusCheck = Date.now(); UPD.check(); } });
    }
    if (state.tasks.some((t) => t.resumed && t.status === 'queued')) { event('رجع يكمل الشغل اللي انقطع'); for (const t of state.tasks) t.resumed = false; changed(); }
    for (const id of resumeChats) { const ag = agentById(id); if (ag) setTimeout(() => sendChat(ag, 'انقطع ردك لأن التطبيق رجع اشتغل. كمّل من وين ما وكفت.', true), 1500); }
    resumeChats = [];
  });
  app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} });
  app.on('before-quit', () => {
    quitting = true;
    for (const id of [...chatProcs.keys()]) killChat(id);
    for (const c of procs.values()) killTree(c);
    try { fs.writeFileSync(dataFile, JSON.stringify(state)); } catch {}
  });
  app.on('window-all-closed', () => { if (quitting || !tray || state.settings.keepInTray === false) app.quit(); });
}
