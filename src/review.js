// منفذ ومراجع: منطق المراحل (بدون Electron حتى ينفحص لوحده)
const MAX_FIX = 2;
const OK = '[موافق]';
const FIX = '[يحتاج_تعديل]';

// القرار لازم يكون آخر سطر لوحده، وغير هذا ينحسب "مو واضح"
function parseVerdict(text) {
  const lines = String(text || '').trim().split('\n');
  const last = (lines.pop() || '').replace(/[*`_\s]+$/g, '').replace(/^[*`\s]+/g, '');
  const notes = lines.join('\n').trim();
  if (last === OK) return { verdict: 'ok', notes };
  if (last === FIX && notes) return { verdict: 'fix', notes };
  return { verdict: null, notes: String(text || '').trim() };
}

function init(t) { t.review = { phase: 'work', round: 0, held: false, sessionId: null, work: '', notes: '', pendingNotes: '', history: [] }; return t; }
const isReviewing = (t) => !!(t.review && t.review.phase === 'review' && !t.review.held);
const activeAgentId = (t) => (isReviewing(t) ? t.reviewerId : t.agentId);
const sessionOf = (t) => (isReviewing(t) ? t.review.sessionId : t.sessionId) || null;
function setSession(t, id) { if (!id) return; if (isReviewing(t)) t.review.sessionId = id; else t.sessionId = id; }

function queue(t) { t.status = 'queued'; t.queuedAt = Date.now(); t.pendingMessage = null; t.todos = null; }

function workDone(t, res) {
  if (!t.review) init(t);
  Object.assign(t.review, { phase: 'review', held: false, sessionId: null, work: res, pendingNotes: '' });
  queue(t);
}

// يرجّع: done | fix | rounds | unclear
function reviewDone(t, res) {
  const v = parseVerdict(res), r = t.review;
  if (!v.verdict) return 'unclear';
  r.notes = v.notes;
  r.history.push({ round: r.round, verdict: v.verdict, notes: v.notes.slice(0, 4000) });
  if (v.verdict === 'ok') { finish(t); return 'done'; }
  if (r.round >= MAX_FIX) { r.held = true; return 'rounds'; }
  r.round += 1; r.phase = 'fix'; r.pendingNotes = v.notes;
  queue(t);
  return 'fix';
}

function finish(t) { if (t.review) Object.assign(t.review, { phase: 'done', held: false, pendingNotes: '' }); }

// رد صاحب المكتب أو إعادة التشغيل
function userResume(t, message) {
  const r = t.review;
  if (r && r.phase === 'done') Object.assign(r, { phase: 'work', round: 0, history: [], notes: '' });
  else if (r && r.held) Object.assign(r, { phase: 'fix', held: false, pendingNotes: r.notes });
  return message;
}

const fixMessage = (notes) => '[ملاحظات المراجع]\nراجع المراجع شغلك وطلب هالتعديلات. صلّحها، وإذا شفت ملاحظة غلط وضّح ليش، وبالآخر اكتب ملخص كامل للشغل.\n\n' + notes;
function startMessage(t, message) {
  const r = t.review;
  if (!r || r.phase !== 'fix' || !r.pendingNotes) return message;
  return fixMessage(r.pendingNotes) + (message ? '\n\n[من صاحب المكتب]\n' + message : '');
}
// المنفذ استلم الملاحظات، فما نعيدها
function delivered(t) { if (t.review && t.review.phase === 'fix') t.review.pendingNotes = ''; }

const verdictRule = () => `بالآخر لازم يكون آخر سطر بردك بالضبط واحد من هذني: ${OK} إذا الشغل سليم، أو ${FIX} إذا يحتاج تعديل (واكتب قبله الملاحظات بنقاط محددة: وين الخلل وشلون يتصلح).`;

function reviewPrompt({ t, reviewer, cwd, owner, waitMark, extra }) {
  return [
    '[تعليماتك الثابتة]',
    `انت "${reviewer.name}". دورك: ${reviewer.role}.`,
    reviewer.personality ? `طابعك وأسلوبك: ${reviewer.personality}` : '',
    `تشتغل لـ ${owner}. بهذا التاسك انت المراجع، مو المنفذ. فولدر الشغل: ${cwd}`,
    'لا تعدّل ولا تنشئ ولا تحذف أي ملف، ولا تسوي commit أو push. شغلك تقرا وتفحص وتشغّل أوامر فحص بس.',
    'تأكد من الملفات نفسها ولا تعتمد على كلام المنفذ. اطلب تعديل بس على خلل حقيقي أو نقص بالمطلوب، مو على ذوق شخصي.',
    'قسّم شغلك لخطوات بأداة TodoWrite.',
    `إذا احتجت قرار من ${owner} قبل ما تحكم، اكتب سؤالك وخلّي آخر سطر: ${waitMark}`,
    verdictRule(),
    extra || '',
    '',
    '[التاسك المطلوب]',
    t.prompt,
    '',
    '[ملخص المنفذ]',
    t.review.work || '(ما كتب ملخص)',
    t.touched && t.touched.length ? '\n[ملفات عدّلها]\n' + t.touched.map((f) => '- ' + f).join('\n') : '',
    t.baseHead ? `\nالفولدر مستودع Git، وقبل التاسك كان على ${t.baseHead}. شوف التغييرات بـ git diff ${t.baseHead}` : '',
    t.review.round ? `\nهاي مراجعة بعد التعديل رقم ${t.review.round}. ملاحظاتك السابقة:\n${t.review.notes}` : ''
  ].filter((x) => x !== '').join('\n');
}

module.exports = { MAX_FIX, parseVerdict, init, isReviewing, activeAgentId, sessionOf, setSession, workDone, reviewDone, finish, userResume, startMessage, delivered, verdictRule, reviewPrompt };
