/* المكتب — الواجهة */
(function () {
  'use strict';
  const api = window.office;
  let S = null; // الحالة من main
  const ui = { diffs: {}, sched: { kind: 'now' }, search: '', attach: {}, qws: { type: 'default' }, opsMode: (function () { try { return localStorage.getItem('opsMode') || 'scene'; } catch { return 'scene'; } })(), pendingChain: null, chainVer: 0, view: 'ops', filter: 'all', drafts: {}, modal: null, chainId: null, stepId: null, settingsMsg: null, agentDraft: null };

  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal-root');

  // ---------- أدوات ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n));
  const time = (ts) => new Date(ts).toLocaleTimeString('ar-IQ', { hour: 'numeric', minute: '2-digit' });
  const act = (name, payload) => api.act(name, payload);
  const draft = (k, def) => (k in ui.drafts ? ui.drafts[k] : def);
  const MODELS = [['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];
  const MODEL_LABEL = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' };
  const prettyModel = (m) => { const r = /(opus|sonnet|haiku)-(\d+)(?:-(\d+))?/i.exec(m || ''); return r ? r[1][0].toUpperCase() + r[1].slice(1).toLowerCase() + ' ' + r[2] + (r[3] && r[3].length < 3 ? '.' + r[3] : '') : (MODEL_LABEL[m] || m || ''); };
  const COLORS = ['blue', 'amber', 'green', 'purple', 'teal', 'gray'];

  const icon = {
    copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
    book: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
    mic: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    clock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    folder: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    file: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
    cloud: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17.5 19a4.5 4.5 0 0 0 .5-9 6 6 0 0 0-11.6 1.5A4 4 0 0 0 7 19z"/></svg>',
    tasks: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/></svg>',
    ops: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
    chain: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 12h5l5-6M12 12l5 6"/></svg>',
    gear: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    cam: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>'
  };

  const agent = (id) => S.agents.find((a) => a.id === id);
  const agentKey = (x) => JSON.stringify([x.name, x.role, x.model, x.personality, x.color, !!x.safe, !!x.mcp, x.allowPush, !!x.autoPR, x.workspace.type, x.workspace.repo, x.workspace.branch]);
  const initials = (name) => {
    const w = String(name || '؟').replace(/[a-z0-9]+/gi, '').trim().split(/\s+/).filter(Boolean).map((x) => x.replace(/^ال(?=..)/, ''));
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '؟').slice(0, 2));
  };
  function avatar(a, cls) {
    if (!a) return `<span class="me-tag">${esc(S.settings.ownerName || 'أنا')}</span>`;
    if (a.avatar) return `<span class="av ${cls || ''}"><img src="${esc(a.avatar)}" alt=""></span>`;
    return `<span class="av c-${esc(a.color || 'gray')} ${cls || ''}" aria-hidden="true">${esc(initials(a.name))}</span>`;
  }
  const whoName = (id) => (id === 'me' ? 'أنا' : (agent(id) || {}).name || 'محذوف');

  const STATUS = {
    running: ['يشتغل', 'st-run'], queued: ['بالدور', 'st-idle'], waiting: ['ينتظرك', 'st-wait'],
    error: ['وكف بخطأ', 'st-err'], done: ['خلص', 'st-done'], new: ['جديد', 'st-idle'], stopped: ['موقوف', 'st-idle']
  };

  function agentState(a) {
    const ts = S.tasks.filter((t) => t.agentId === a.id);
    const pick = (st) => ts.filter((t) => t.status === st).sort((x, y) => (y.startedAt || y.createdAt) - (x.startedAt || x.createdAt))[0];
    const cur = pick('running') || pick('waiting') || pick('error') || pick('queued');
    if (cur) return { task: cur, status: cur.status };
    if (a.chat && a.chat.running) return { task: null, status: 'chat' };
    const last = ts.filter((t) => t.status === 'done').sort((x, y) => (y.doneAt || 0) - (x.doneAt || 0))[0];
    return { task: last || null, status: 'idle' };
  }


  // ---------- المكتب (المشهد) ----------
  const LOOKS = { 'medmax-dev': 'glasses', 'medmax-editor': 'headphones', assistant: 'bun', 'my-dev': 'cap' };
  const LOOK_ORDER = ['glasses', 'headphones', 'bun', 'cap', 'plain', 'curly'];
  const SHIRT = { blue: ['#2D5FC8', '#1E4FB8'], amber: ['#D97706', '#B45309'], green: ['#1F9450', '#15803D'], purple: ['#6B4FC8', '#5B3FB0'], teal: ['#0F6A66', '#0B5450'], gray: ['#2F3A3E', '#1F272A'] };
  const HAIR = ['#2A211C', '#3B2A20', '#1A1B1E', '#4A3426'];
  const W = 1200, H = 680;
  const Office = {
    root: null, els: {}, lastPos: {},
    mount(slot) {
      this.els = {}; this.lastPos = {};
      slot.innerHTML = `<div class="office" id="office"><div class="office-stage" id="office-stage">
        <div class="o-wall"></div>
        <div class="o-window" style="right:100px"></div><div class="o-window" style="right:380px"></div>
        <div class="o-sign">المكتب</div>
        <div class="o-clock"><i class="h"></i><i class="m"></i></div>
        <div class="o-floor"></div>
        <div class="o-beam" style="left:640px"></div><div class="o-beam" style="left:920px"></div>
        <div class="o-skirt"></div>
        <div class="o-rug"></div>
        <div class="o-lounge-label">الاستراحة</div>
        <div class="o-sofa"><i></i></div>
        <div class="o-coffee"><i></i><b></b><s></s></div>
        <div class="o-plant" style="left:30px;top:150px"></div>
        <div class="o-plant" style="right:24px;top:560px"></div>
        <div class="o-shelf"><i></i><i></i><i></i><i></i><i></i></div>
        <div id="o-layer"></div>
      </div></div>`;
      this.root = slot.querySelector('#office');
      const fit = () => { if (!this.root || !this.root.isConnected) return window.removeEventListener('resize', fit); const sc = this.root.clientWidth / W; this.root.style.height = H * sc + 'px'; this.root.querySelector('#office-stage').style.transform = `scale(${sc})`; };
      window.addEventListener('resize', fit); requestAnimationFrame(fit); setTimeout(fit, 50);
      this.fit = fit;
    },
    deskSlot(i, n) {
      const cols = n <= 4 ? 2 : 3, row = Math.floor(i / cols), col = i % cols;
      const areaRight = 60, areaW = 760, colW = areaW / cols;
      const x = W - areaRight - colW * col - colW / 2; // يمين لليسار
      const y = 300 + row * 200;
      return { x, y, row };
    },
    loungeSpot(k) {
      const spots = [{ x: 150, y: 330 }, { x: 250, y: 335 }, { x: 110, y: 470 }, { x: 290, y: 480 }, { x: 200, y: 560 }, { x: 330, y: 580 }];
      return spots[k % spots.length];
    },
    personHtml(a, i) {
      const look = LOOKS[a.id] || LOOK_ORDER[i % LOOK_ORDER.length];
      const sh = SHIRT[a.color] || SHIRT.gray, hair = HAIR[i % HAIR.length];
      return `<div class="p-shadow"></div><div class="p-chair" style="background:${sh[1]}"></div><div class="p-body" style="background-color:${sh[0]}"><i class="collar" style="border-top-color:${sh[1]}"></i><i class="arm l" style="background:${sh[0]}"></i><i class="arm r" style="background:${sh[0]}"></i></div>
        <div class="p-head"><i class="hair ${look}" style="background:${look === 'cap' ? sh[1] : hair}"></i>${look === 'bun' ? `<i class="bun" style="background:${hair}"></i>` : ''}<i class="eye l"></i><i class="eye r"></i><i class="mouth"></i>${look === 'glasses' || look === 'bun' ? '<i class="glasses"></i>' : ''}${look === 'headphones' ? '<i class="phones"></i>' : ''}${look === 'cap' ? `<i class="visor" style="background:${sh[1]}"></i>` : ''}</div>
        <div class="p-legs"><i></i><i></i></div>`;
    },
    update() {
      if (!this.root || !this.root.isConnected) return;
      const layer = this.root.querySelector('#o-layer');
      const n = S.agents.length; let lounge = 0;
      const seen = new Set();
      S.agents.forEach((a, i) => {
        seen.add(a.id);
        let e = this.els[a.id];
        if (!e) {
          const desk = document.createElement('button'); desk.className = 'o-desk'; desk.dataset.go = 'agent:' + a.id;
          const person = document.createElement('div'); person.className = 'o-person';
          person.dataset.go = 'agent:' + a.id;
          layer.appendChild(desk); layer.appendChild(person);
          e = this.els[a.id] = { desk, person, key: '' };
        }
        const { task: t, status } = agentState(a);
        const slot = this.deskSlot(i, n);
        e.desk.style.left = slot.x - 110 + 'px'; e.desk.style.top = slot.y + 'px';
        e.desk.setAttribute('aria-label', a.name);
        const sh = SHIRT[a.color] || SHIRT.gray;
        const screen = status === 'running' || status === 'chat' ? 'on' : status === 'waiting' ? 'wait' : status === 'error' ? 'err' : '';
        e.desk.innerHTML = `<div class="d-shadow"></div><div class="d-leg l"></div><div class="d-leg r"></div><div class="d-front"></div><div class="d-top"></div>
          <div class="d-laptop ${screen}"><i></i></div><div class="d-mug"></div>
          <div class="d-plate">${a.avatar ? `<img src="${esc(a.avatar)}" alt="">` : ''}<span>${esc(a.name)}</span></div>`;
        const atDesk = status !== 'idle';
        const pos = atDesk ? { x: slot.x, y: slot.y - 34 } : this.loungeSpot(lounge++);
        const posKey = pos.x + ',' + pos.y;
        const prev = this.lastPos[a.id];
        if (e.key !== a.id + i + a.color) { e.person.innerHTML = `<div class="p-wrap">${this.personHtml(a, i)}</div><div class="p-bubble"></div>`; e.key = a.id + i + a.color; }
        if (prev !== posKey) {
          if (prev) { e.person.classList.add('walking'); clearTimeout(e.walkT); e.walkT = setTimeout(() => e.person.classList.remove('walking'), 2600); }
          const [px] = (prev || posKey).split(',').map(Number);
          e.person.classList.toggle('face-left', pos.x < px);
          this.lastPos[a.id] = posKey;
        }
        e.person.style.transform = `translate(${pos.x - 40}px, ${pos.y - 60}px)`;
        e.person.style.zIndex = atDesk ? 2 + slot.row * 10 : 1000 + Math.round(pos.y);
        e.desk.style.zIndex = 3 + slot.row * 10;
        e.person.className = 'o-person ps-' + status + (atDesk ? ' seated' : ' standing') + (e.person.classList.contains('walking') ? ' walking' : '') + (e.person.classList.contains('face-left') ? ' face-left' : '');
        let bubble = '';
        if (status === 'running') {
          const cur = t.todos && t.todos.find((x) => x.status === 'in_progress');
          bubble = cur ? cur.active || cur.text : lastTool(t) || 'يشتغل…';
          const pct = t.todos && t.todos.length ? Math.round(100 * t.todos.filter((x) => x.status === 'completed').length / t.todos.length) : null;
          if (pct != null) bubble += ` · ${ar(pct)}٪`;
        } else if (status === 'waiting') bubble = t.waitReason === 'permission' ? 'يحتاج موافقتك!' : 'عندي سؤال!';
        else if (status === 'error') bubble = 'صار خطأ!';
        else if (status === 'queued') bubble = 'بالدور…';
        else if (status === 'chat') bubble = 'يكتبلك…';
        const b = e.person.querySelector('.p-bubble');
        b.textContent = bubble; b.style.display = bubble ? '' : 'none';
        e.person.title = a.name + (t ? ' — ' + t.title : '');
      });
      for (const id of Object.keys(this.els)) if (!seen.has(id)) { this.els[id].desk.remove(); this.els[id].person.remove(); delete this.els[id]; }
      if (this.fit) this.fit();
    }
  };

  // ---------- الرسم ----------
  function renderModalOnly() {
    const ae = document.activeElement; const id = ae && ae.id; const v = ae && ae.value; const ss = ae && ae.selectionStart;
    $modal.innerHTML = ui.modal ? modal() : '';
    if (id) { const el = document.getElementById(id); if (el) { if (v != null && 'value' in el) el.value = v; el.focus(); try { el.setSelectionRange(ss, ss); } catch {} } }
  }
  function render() {
    if (!S) return;
    // لا تعيد الرسم وقائمة منسدلة مفتوحة، حتى ما تتسكر بوجهك
    const fe = document.activeElement;
    if (fe && fe.tagName === 'SELECT' && !ui.forceRender) { ui.pendingRender = true; return; }
    // إذا دتحدد نص حتى تنسخه، لا تعيد الرسم لحد ما تخلص
    const selNow = window.getSelection();
    const typingNow = fe && (fe.tagName === 'TEXTAREA' || fe.tagName === 'INPUT');
    if (!ui.forceRender && !typingNow && selNow && !selNow.isCollapsed && selNow.toString().trim() && $app.contains(selNow.anchorNode)) { ui.pendingRender = true; return; }
    ui.forceRender = false; ui.pendingRender = false;
    const ae = document.activeElement;
    const typing = ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !['checkbox', 'radio'].includes(ae.type)));
    const focus = ae && ae.id ? { id: ae.id, s: typing ? ae.selectionStart : null, e: typing ? ae.selectionEnd : null, v: typing ? ae.value : null } : null;
    const scrollers = {};
    document.querySelectorAll('[data-keep-scroll]').forEach((el) => (scrollers[el.dataset.keepScroll] = { top: el.scrollTop, bottom: el.scrollHeight - el.scrollTop - el.clientHeight < 40 }));

    if (!document.getElementById('main')) $app.innerHTML = '<div class="shell"><nav id="nav"></nav><main id="main" class="main" data-keep-scroll="main"></main></div>';
    const navEl = document.getElementById('nav');
    navEl.outerHTML = nav();
    const mainEl = document.getElementById('main');
    const sceneMode = ui.view === 'ops' && ui.opsMode !== 'cards';
    if (sceneMode && mainEl.dataset.mode === 'scene') {
      document.getElementById('ops-top').innerHTML = opsTop();
      document.getElementById('ops-events').innerHTML = opsEvents();
      const osm = document.getElementById('ops-sum'); if (osm) osm.innerHTML = opsSummary();
    } else {
      mainEl.innerHTML = view();
      mainEl.dataset.mode = sceneMode ? 'scene' : '';
      if (sceneMode) Office.mount(document.getElementById('scene-slot'));
    }
    if (sceneMode) Office.update();
    $modal.innerHTML = ui.modal ? modal() : '';

    document.querySelectorAll('[data-keep-scroll]').forEach((el) => {
      const k = el.dataset.keepScroll, o = scrollers[k];
      if (el.dataset.stick === '1' && (!o || o.bottom)) el.scrollTop = el.scrollHeight;
      else if (o) el.scrollTop = o.top;
    });
    if (focus) {
      const el = document.getElementById(focus.id);
      if (el) { if (focus.v != null && 'value' in el) el.value = focus.v; el.focus(); try { if (focus.s != null) el.setSelectionRange(focus.s, focus.e); } catch {} }
    }
  }

  function nav() {
    const item = (v, label, ic) => `<button class="item ${ui.view === v ? 'on' : ''}" data-go="${v}">${ic}${label}</button>`;
    const waitingCount = S.tasks.filter((t) => t.status === 'waiting').length;
    const agents = S.agents.map((a) => {
      const st = agentState(a).status;
      const dot = st === 'running' || st === 'chat' ? 'var(--blue)' : st === 'waiting' ? '#D97706' : st === 'error' ? 'var(--red)' : 'transparent';
      return `<button class="item agent-link ${ui.view === 'agent:' + a.id ? 'on' : ''}" data-go="agent:${esc(a.id)}">${avatar(a)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.name)}</span><span class="dot" style="background:${dot}"></span></button>`;
    }).join('');
    return `<nav id="nav" class="nav" aria-label="القائمة">
      <div class="brand"><div class="logo">م</div><b>المكتب</b></div>
      <button class="item search-btn" data-act="openSearch">${icon.search}بحث<span class="kbd">Ctrl K</span></button>
      ${item('ops', 'غرفة العمليات' + (waitingCount ? ` <span class="pill st-wait" style="margin-inline-start:auto;padding:0 8px">${ar(waitingCount)}</span>` : ''), icon.ops)}
      ${item('tasks', 'التاسكات', icon.tasks)}
      ${item('chains', 'سلاسل الشغل', icon.chain)}
      ${item('knowledge', 'المعرفة المشتركة', icon.book)}
      <div class="sec">الفريق</div>
      ${agents}
      <button class="item" data-act="addAgent" style="color:var(--muted)">+ agent جديد</button>
      <div class="sec"></div>
      ${item('settings', 'الإعدادات', icon.gear)}
      ${updNav()}<div class="foot">إعداد: مصطفى عبد<br><span class="mono" style="font-size:11px">v${esc(S.app ? S.app.version : '')}</span></div>
    </nav>`;
  }

  function updText() {
    const u = S.app && S.app.update; if (!u) return '';
    return { checking: 'دا يفحص…', latest: 'عندك آخر إصدار', downloading: 'دا ينزّل ' + (u.version || ''), ready: 'التحديث جاهز، أعد التشغيل', error: 'ما گدر يفحص: ' + (u.error || ''), installer: 'يحتاج تنصيب جديد' }[u.state] || '';
  }
  function updNav() {
    const u = S.app && S.app.update; if (!u) return '';
    if (u.state === 'ready') {
      const busy = S.tasks.some((t) => t.status === 'running') || S.agents.some((a) => a.chat.running);
      if (S.updateWhenIdle) return `<div class="banner" style="margin:8px 4px 0;flex-direction:column;align-items:stretch"><span>التحديث ${esc(u.version)} ينتظر لحد ما يخلص الشغل</span><button class="btn sm dark" data-act="applyUpdate" data-when="now">حدّث هسه</button><button class="btn sm" data-act="cancelIdleUpdate">إلغاء</button></div>`;
      return `<div class="banner" style="margin:8px 4px 0;flex-direction:column;align-items:stretch"><span>نزل تحديث جديد ${esc(u.version)}</span>${busy ? `<button class="btn sm dark" data-act="applyUpdate" data-when="idle">حدّث من يخلصون</button><button class="btn sm" data-act="applyUpdate" data-when="now">حدّث هسه ويكملون بعدين</button>` : `<button class="btn sm dark" data-act="applyUpdate" data-when="now">أعد التشغيل وحدّث</button>`}</div>`;
    }
    if (u.state === 'downloading') return `<div class="help" style="padding:8px 12px">دا ينزّل تحديث ${esc(u.version)}…</div>`;
    if (u.state === 'installer') return `<div class="banner" style="margin:8px 4px 0;flex-direction:column;align-items:stretch"><span>التحديث ${esc(u.version)} يحتاج تنصيب جديد</span><button class="btn sm" data-act="openRelease">افتح صفحة التحديث</button></div>`;
    return '';
  }

  function view() {
    if (ui.view === 'tasks') return viewTasks();
    if (ui.view === 'chains') return viewChains();
    if (ui.view === 'settings') return viewSettings();
    if (ui.view === 'knowledge') return viewKnowledge();
    if (ui.view.startsWith('agent:')) return viewAgent(ui.view.slice(6));
    return viewOps();
  }

  const loginBanner = () => S.needsLogin ? `<div class="banner"><span>Claude Code على حاسبتك مو مسجّل دخول. اضغط "سجّل دخول"، تنفتح نافذة، اكتب بيها <b class="mono">/login</b> وكمّل تسجيل الدخول بحسابك، وبعدها سكّرها وارجع هنا.</span><span class="row"><button class="btn sm dark" data-act="openLogin">سجّل دخول</button><button class="btn sm" data-act="loginDone">سوّيتها</button></span></div>` : '';
  
  // ---------- غرفة العمليات ----------
  function opsTop() {
    const sts = S.agents.map(agentState);
    const c = (k) => sts.filter((x) => x.status === k).length;
    const parts = [];
    if (c('running')) parts.push(ar(c('running')) + ' يشتغلون');
    if (c('waiting')) parts.push(ar(c('waiting')) + ' ينتظرك');
    if (c('error')) parts.push(ar(c('error')) + ' وكف بخطأ');
    if (c('queued')) parts.push(ar(c('queued')) + ' بالدور');
    const u = S.usage[new Date().toISOString().slice(0, 10)] || { input: 0, output: 0, runs: 0 };
    const banner = !S.exeFound ? `<div class="banner"><span>ما لگيت Claude Code على هاي الحاسبة. لازم يكون منصّب وانت داخل بحسابك.</span><button class="btn sm" data-go="settings">الإعدادات</button></div>` : '';
    const mode = ui.opsMode === 'cards' ? 'cards' : 'scene';
    const keyBanner = S.authNow ? `<div class="banner"><span>${S.authNow.mode === 'auto' ? 'اشتراك Claude وصل حده، فهسه الشغل يمشي على' : 'الشغل يمشي على'} مفتاح API "${esc(S.authNow.key)}".</span>${S.authNow.mode === 'auto' ? '<button class="btn sm" data-act="backToSub">رجّع للاشتراك</button>' : ''}</div>` : '';
    return `${banner}${loginBanner()}${keyBanner}${selfDevBanner()}
    <header class="head">
      <div><h1>غرفة العمليات</h1><div class="sub">${parts.join(' · ') || 'الكل فاضي هسه'}</div></div>
      <div class="row">
        <div class="seg" style="grid-template-columns:1fr 1fr;width:200px"><button type="button" class="${mode === 'scene' ? 'on' : ''}" data-opsmode="scene">المكتب</button><button type="button" class="${mode === 'cards' ? 'on' : ''}" data-opsmode="cards">الكروت</button></div>
        <div class="card usage"><div class="t"><span>استهلاك اليوم</span><span class="mono">${fmtNum(u.input + u.output)} tokens</span></div>
          <div class="t" style="margin-top:4px"><span>عدد التشغيلات</span><span>${ar(u.runs)}</span></div></div>
        <button class="btn pri" data-act="quickAdd">+ تاسك جديد</button>
      </div>
    </header>`;
  }
  function opsSummary() {
    const sm = (S.summaries || [])[0];
    const today = new Date(); const key = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    if (!sm || sm.day !== key) return '';
    return `<div class="card" style="padding:16px 20px;display:flex;flex-direction:column;gap:10px"><div class="row" style="justify-content:space-between"><h2 style="margin:0;font-size:16px;font-weight:800">ملخص اليوم</h2><button class="btn sm" data-act="openSummaries">كل الملخصات</button></div>${summaryHtml(sm)}</div>`;
  }
  function opsEvents() {
    return `<h2>آخر الأحداث</h2>${S.events.slice(0, 12).map((e) => `<div class="ev"><time>${esc(time(e.ts))}</time><span>${esc(e.text)}</span></div>`).join('') || '<div class="empty">بعد ماكو أحداث</div>'}`;
  }
  function viewOps() {
    const middle = ui.opsMode === 'cards' ? `<section class="grid2">${S.agents.map(agentCard).join('')}</section>` : `<section class="card scene-card"><div id="scene-slot"></div></section>`;
    return `<div id="ops-top" style="display:flex;flex-direction:column;gap:16px">${opsTop()}</div>${middle}<section id="ops-sum">${opsSummary()}</section><section class="card events" id="ops-events">${opsEvents()}</section>`;
  }

  function stepsHtml(t, max) {
    if (!t || !t.todos || !t.todos.length) return '';
    const icons = { completed: '✓', in_progress: '◐', pending: '○' };
    const list = t.todos.slice(0, max || 6);
    const done = t.todos.filter((x) => x.status === 'completed').length;
    const pct = Math.round((done / t.todos.length) * 100);
    return `<div class="steps">${list.map((x) => `<div class="s-${esc(x.status)}">${icons[x.status] || '○'} ${esc(x.status === 'in_progress' ? x.active || x.text : x.text)}</div>`).join('')}${t.todos.length > list.length ? `<div class="muted">+ ${ar(t.todos.length - list.length)} خطوات</div>` : ''}</div>
      <div class="bar" role="img" aria-label="التقدم ${pct}%"><i style="width:${pct}%"></i></div>`;
  }
  const lastTool = (t) => { const l = (t.log || []).slice().reverse().find((x) => x.kind === 'tool'); return l ? l.text : ''; };

  function agentCard(a) {
    const { task: t, status } = agentState(a);
    let pill, body = '', btns = '';
    const talk = `<button class="btn" data-go="agent:${esc(a.id)}">حاجيه</button>`;
    if (status === 'running') {
      pill = STATUS.running;
      body = `<div class="task-title">${esc(t.title)}</div>${stepsHtml(t)}${lastTool(t) ? `<div class="logline">${esc(lastTool(t))}</div>` : ''}`;
      btns = `<button class="btn" data-act="stopTask" data-id="${t.id}">إيقاف</button><button class="btn" data-act="openTask" data-id="${t.id}">التفاصيل</button>${talk}`;
    } else if (status === 'waiting') {
      pill = STATUS.waiting;
      body = `<div class="task-title">${esc(t.title)}</div>`;
      if (t.waitReason === 'permission') {
        body += `<div class="note">يريد يسوي شي يحتاج موافقتك:\n${esc((t.denials || []).join('\n'))}</div>`;
        btns = `<button class="btn dark" data-act="allowTask" data-id="${t.id}">اسمحله وكمّل</button>${talk}`;
      } else {
        body += `<div class="note">${esc(t.result || '')}</div>`;
        btns = `<button class="btn dark" data-go="agent:${esc(a.id)}">رد عليه</button><button class="btn" data-act="openTask" data-id="${t.id}">التفاصيل</button>`;
      }
    } else if (status === 'error') {
      pill = STATUS.error;
      body = `<div class="task-title">${esc(t.title)}</div><div class="errbox">${esc(String(t.error || '').slice(0, 300))}</div>`;
      btns = `<button class="btn dark" data-act="resumeTask" data-id="${t.id}">كمّل</button><button class="btn" data-act="openTask" data-id="${t.id}">التفاصيل</button>${talk}`;
    } else if (status === 'queued') {
      pill = STATUS.queued;
      body = `<div class="task-title">${esc(t.title)}</div><div class="note">يبدي أول ما يفرغ مكان. الحد هسه ${ar(S.settings.maxConcurrent)} بنفس الوقت.</div>`;
      btns = `<button class="btn" data-act="stopTask" data-id="${t.id}">إلغاء</button>${talk}`;
    } else if (status === 'chat') {
      pill = ['يحاجيك', 'st-run'];
      body = `<div class="note">دا يرد على رسالتك…</div>`;
      btns = talk;
    } else {
      pill = ['فاضي', 'st-idle'];
      body = t ? `<div class="note">آخر شغل: ${esc(t.title)}</div>` : `<div class="note">ما عنده شغل هسه.</div>`;
      btns = `<button class="btn" data-act="quickAdd" data-agent="${esc(a.id)}">أعطه تاسك</button>${talk}`;
    }
    const cls = status === 'waiting' ? 'wait' : status === 'error' ? 'err' : '';
    return `<article class="card agent-card ${cls}">
      <div class="ac-top">${avatar(a)}
        <div class="who"><div class="n">${esc(a.name)}</div><div class="r">${esc(a.role)}</div>
          <div class="row" style="margin-top:4px;gap:6px"><span class="badge">${esc(prettyModel((t && t.status === 'running' && t.model) || a.model))}</span>${a.workspace.type === 'cloud' ? '<span class="badge">cloud</span>' : ''}</div></div>
        <span class="pill ${pill[1]}">${pill[0]}</span></div>
      ${body}
      <div class="row">${btns}</div>
    </article>`;
  }

  // ---------- التاسكات ----------
  function viewTasks() {
    const opts = S.agents.map((a) => `<option value="${esc(a.id)}" ${draft('newAgent', S.agents[0] && S.agents[0].id) === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('') + `<option value="me" ${draft('newAgent') === 'me' ? 'selected' : ''}>أنا</option>`;
    const chips = [['all', 'الكل'], ...S.agents.map((a) => [a.id, a.name]), ['me', 'أنا']]
      .map(([k, l]) => `<button class="chip ${ui.filter === k ? 'on' : ''}" data-filter="${esc(k)}">${esc(l)}</button>`).join('');
    const list = S.tasks.filter((t) => ui.filter === 'all' || t.agentId === ui.filter);
    const cols = [
      ['جديدة', (t) => ['new', 'queued', 'stopped'].includes(t.status)],
      ['بالشغل', (t) => t.status === 'running'],
      ['تنتظرك', (t) => t.status === 'waiting' || t.status === 'error'],
      ['خلصت', (t) => t.status === 'done']
    ];
    return `<header class="head"><h1>التاسكات</h1><button class="btn" data-go="chains">سلسلة شغل جديدة</button></header>
    <form class="card addbar" data-form="addTask">
      <label class="sr" for="newTitle">التاسك</label>
      <input id="newTitle" class="big" data-draft="newTitle" value="${esc(draft('newTitle', ''))}" placeholder="اكتب التاسك… مثلاً: سوّي صفحة تسجيل دخول بالكود" autocomplete="off">
      <label class="sr" for="newAgent">لمن</label>
      <select id="newAgent" data-draft="newAgent">${opts}</select>
      <label class="sr" for="newProject">المشروع</label>
      <input id="newProject" class="inp" style="width:150px" data-draft="newProject" value="${esc(draft('newProject', ''))}" placeholder="المشروع">
      <button class="btn" type="submit" data-run="0">أضف</button>
      <button class="btn pri" type="submit" data-run="1">أضف وشغّل</button>
    </form>
    ${schedulesHtml()}
    <div class="chips">${chips}</div>
    <section class="board">${cols.map(([name, f]) => {
      const items = list.filter(f).sort((a, b) => (b.doneAt || b.startedAt || b.createdAt) - (a.doneAt || a.startedAt || a.createdAt));
      return `<div class="col"><div class="ch"><span>${name}</span><span class="muted">${ar(items.length)}</span></div>${items.slice(0, 60).map(taskCard).join('')}</div>`;
    }).join('')}</section>`;
  }

  function schedulesHtml() {
    const list = S.schedules || [];
    if (!list.length) return '';
    const days = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
    const when = (sc) => sc.kind === 'once' ? 'مرة وحدة: ' + new Date(sc.at).toLocaleString('ar-IQ', { weekday: 'short', day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }) : sc.kind === 'daily' ? 'كل يوم ' + sc.time : 'كل ' + sc.days.map((d) => days[d]).join('، ') + ' ' + sc.time;
    return `<section class="card" style="padding:14px 18px;display:flex;flex-direction:column;gap:8px"><div class="row" style="justify-content:space-between"><b>التاسكات المجدولة</b><span class="muted" style="font-size:13px">${ar(list.filter((x) => x.enabled).length)} شغّالة</span></div>
      ${list.map((sc) => `<div class="row sched ${sc.enabled ? '' : 'off'}">${icon.clock}<span style="flex:1;min-width:200px">${esc(sc.title.split('\n')[0])}</span><span class="muted" style="font-size:12px">${esc(whoName(sc.agentId))} · ${esc(when(sc))}${sc.enabled && sc.nextAt ? ' · الجاي: ' + esc(new Date(sc.nextAt).toLocaleString('ar-IQ', { weekday: 'short', hour: 'numeric', minute: '2-digit' })) : ''}</span>
        <button class="btn sm" data-act="runScheduleNow" data-id="${sc.id}">شغّله هسه</button><button class="btn sm" data-act="toggleSchedule" data-id="${sc.id}">${sc.enabled ? 'وقّف' : 'فعّل'}</button><button class="btn sm danger" data-act="deleteSchedule" data-id="${sc.id}">حذف</button></div>`).join('')}</section>`;
  }

  function taskCard(t) {
    const a = t.agentId === 'me' ? null : agent(t.agentId);
    const st = STATUS[t.status] || STATUS.new;
    const done = t.todos && t.todos.length ? t.todos.filter((x) => x.status === 'completed').length / t.todos.length : null;
    const sub = t.status === 'waiting' ? (t.waitReason === 'approval' ? 'تنتظر موافقتك' : t.waitReason === 'permission' ? 'يحتاج موافقتك' : 'عنده سؤال') : t.status === 'error' ? 'وكف بخطأ' : t.status === 'queued' ? 'بالدور' : t.status === 'stopped' ? 'موقوف' : '';
    return `<button class="tcard ${t.status === 'waiting' ? 'wait' : t.status === 'error' ? 'err' : t.status === 'done' ? 'done' : ''}" data-act="openTask" data-id="${t.id}">
      <div class="tt">${esc(t.title)}</div>
      ${t.status === 'running' && done != null ? `<div class="bar" style="height:4px"><i style="width:${Math.round(done * 100)}%"></i></div>` : ''}
      ${sub ? `<div style="font-size:12px" class="${st[1] === 'st-err' ? '' : ''}"><span class="pill ${st[1]}" style="font-size:11px;padding:2px 8px">${sub}</span></div>` : ''}
      <div class="meta"><span>${esc([t.project, t.chainId ? 'ضمن سلسلة' : ''].filter(Boolean).join(' · '))}</span>${avatar(a)}</div>
    </button>`;
  }

  // ---------- نافذة التاسك ----------
  function modal() {
    if (ui.modal.type === 'task') {
      const t = S.tasks.find((x) => x.id === ui.modal.id);
      if (!t) { ui.modal = null; return ''; }
      const a = t.agentId === 'me' ? null : agent(t.agentId);
      const st = STATUS[t.status] || STATUS.new;
      const me = t.agentId === 'me';
      let btns = [];
      if (me) {
        btns.push(t.status === 'done' ? `<button class="btn" data-act="reopenTask" data-id="${t.id}">رجّعها</button>` : `<button class="btn pri" data-act="finishTask" data-id="${t.id}">${t.waitReason === 'approval' ? 'موافق، كمّل السلسلة' : 'خلصت'}</button>`);
      } else {
        if (['new', 'stopped'].includes(t.status) && !t.sessionId) btns.push(`<button class="btn pri" data-act="runTask" data-id="${t.id}">شغّل</button>`);
        if (['stopped', 'error'].includes(t.status) && t.sessionId) btns.push(`<button class="btn pri" data-act="resumeTask" data-id="${t.id}">كمّل</button>`);
        if (t.status === 'error' && !t.sessionId) btns.push(`<button class="btn pri" data-act="runTask" data-id="${t.id}">أعد المحاولة</button>`);
        if (['running', 'queued'].includes(t.status)) btns.push(`<button class="btn" data-act="stopTask" data-id="${t.id}">إيقاف</button>`);
        if (t.status === 'waiting' && t.waitReason === 'permission') btns.push(`<button class="btn dark" data-act="allowTask" data-id="${t.id}">اسمحله وكمّل</button>`);
        if (t.status !== 'done' && t.status !== 'running') btns.push(`<button class="btn" data-act="finishTask" data-id="${t.id}">علّمها خالصة</button>`);
        if (t.cwd) btns.push(`<button class="btn" data-act="openPath" data-p="${esc(t.cwd)}">افتح الفولدر</button>`);
      }
      btns.push(`<button class="btn danger" data-act="deleteTask" data-id="${t.id}">حذف</button>`);
      const canReply = !me && t.sessionId && ['waiting', 'done', 'stopped', 'error'].includes(t.status);
      const editable = t.status === 'new' && !t.sessionId;
      return `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(t.title)}" data-stop="1">
        <div class="row" style="justify-content:space-between"><h2>${esc(t.title)}</h2><button class="btn sm" data-act="closeModal" aria-label="سكّر">✕</button></div>
        <div class="row">${avatar(a)}<span>${esc(whoName(t.agentId))}</span><span class="pill ${st[1]}">${st[0]}</span>${t.model ? `<span class="badge">${esc(prettyModel(t.model))}</span>` : ''}${t.project ? `<span class="muted" style="font-size:13px">${esc(t.project)}</span>` : ''}</div>
        ${editable ? `<label class="fld" for="editPrompt">الطلب<textarea id="editPrompt" class="inp" rows="4" data-task-edit="${t.id}">${esc(t.prompt)}</textarea></label>
          ${!me ? `<label class="fld" for="editAgent">لمن<select id="editAgent" data-task-agent="${t.id}">${S.agents.map((x) => `<option value="${esc(x.id)}" ${x.id === t.agentId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}`
          : `<div class="note" style="max-height:none">${esc(t.prompt)}</div>`}
        ${t.files && t.files.length ? msgFiles(t.files) : ''}
        ${!me && t.cwd ? `<div class="fld"><div class="row" style="justify-content:space-between"><b style="font-size:14px">التغييرات بالملفات</b><div class="row">${ui.diffs[t.id] && !ui.diffs[t.id].loading ? `<button class="btn sm" data-act="loadDiff" data-id="${t.id}">حدّث</button>${ui.diffs[t.id].git && ui.diffs[t.id].files.length ? `<button class="btn sm danger" data-act="revertAll" data-id="${t.id}">رجّع كل التغييرات</button>` : ''}` : `<button class="btn sm" data-act="loadDiff" data-id="${t.id}">اعرض التغييرات${t.touched && t.touched.length ? ' (' + ar(t.touched.length) + ' ملف)' : ''}</button>`}</div></div>${diffHtml(t)}</div>` : ''}
        ${t.workspace ? `<div class="help">مكان الشغل لهاي التاسك: ${esc(t.workspace.type === 'cloud' ? t.workspace.repo + ' · ' + t.workspace.branch : t.workspace.folder)}</div>` : ''}
        ${stepsHtml(t, 20)}
        ${t.error ? `<div class="errbox">${esc(t.error)}</div>` : ''}
        ${t.status === 'waiting' && t.waitReason === 'permission' ? `<div class="banner">يريد: ${esc((t.denials || []).join('، '))}</div>` : ''}
        ${(t.log || []).length ? `<div class="log" data-keep-scroll="log" data-stick="1">${t.log.map((l) => `<div class="l ${esc(l.kind)}">${l.kind === 'me' ? 'انت: ' : ''}${esc(l.text)}</div>`).join('')}</div>` : ''}
        ${canReply ? `<form class="row" data-form="taskReply" data-id="${t.id}" style="flex-wrap:nowrap"><label class="sr" for="reply-${t.id}">ردك</label><input id="reply-${t.id}" class="inp" style="flex:1" data-draft="reply-${t.id}" value="${esc(draft('reply-' + t.id, ''))}" placeholder="رد عليه أو أعطه تعديل…" autocomplete="off"><button class="btn dark" type="submit">إرسال</button></form>` : ''}
        <div class="row">${btns.join('')}</div>
      </div></div>`;
    }
    if (ui.modal.type === 'selfdev') {
      const d = ui.sdDiff, r = ui.sdResult;
      return `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-label="تحديث المكتب" data-stop="1" style="width:min(900px,100%)">
        <div class="row" style="justify-content:space-between"><h2>تحديث للمكتب</h2><button class="btn sm" data-act="closeModal" aria-label="سكّر">✕</button></div>
        ${S.selfDevPending ? `<div class="note" style="max-height:none">${esc(S.selfDevPending.desc)}</div>` : ''}
        ${r ? `<div class="key-test">${r.lines.map((l) => `<div class="${l.ok ? 'kt-ok' : 'kt-bad'}" style="white-space:pre-wrap">${l.ok ? '✓' : '✗'} ${esc(l.text)}</div>`).join('')}</div>` : ''}
        ${r && r.ok ? '<div class="row"><button class="btn pri" data-act="applyUpdate" data-when="now">أعد التشغيل وجرّبه</button><span class="help">إذا ما عجبك، ترجع للنسخة السابقة من الإعدادات.</span></div>' : ''}
        ${!r || !r.ok ? `${!d ? '<div class="help">دا أجيب التغييرات…</div>' : d.files.length ? `<div class="diff">${d.files.map((f) => `<details class="df" ${d.files.length <= 3 ? 'open' : ''}><summary><span class="mono">${esc(f.path)}</span>${f.status === 'new' ? '<span class="pill st-done" style="font-size:11px;padding:1px 8px">جديد</span>' : ''}<span class="df-n"><b class="add">+${f.add}</b> <b class="del">−${f.del}</b></span></summary><pre class="dl">${f.lines.map((l) => `<span class="${l.startsWith('+') ? 'a' : l.startsWith('-') ? 'd' : l.startsWith('@@') ? 'h' : ''}">${esc(l)}</span>`).join('')}</pre></details>`).join('')}</div>` : '<div class="help">ماكو تغييرات بالكود.</div>'}
        <div class="row"><button class="btn pri" data-act="selfDevApply" ${ui.sdBusy ? 'disabled' : ''}>${ui.sdBusy ? 'دا أطبّق…' : 'طبّق التحديث'}</button><button class="btn danger" data-act="selfDevDiscard">ارفضه وارجع الكود</button></div>` : ''}
      </div></div>`;
    }
    if (ui.modal.type === 'kb') return kbEditor();
    if (ui.modal.type === 'refscope') return `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-label="لمن المرجع" data-stop="1"><div class="row" style="justify-content:space-between"><h2>مين يوصل لهالمرجع؟</h2><button class="btn sm" data-act="closeModal" aria-label="سكّر">✕</button></div><div class="mono help">${esc(ui.refEdit.path)}</div>${kbScopeChips(ui.refEdit.scope, 'refscope')}<div class="row"><button class="btn pri" data-act="closeModal">تم</button></div></div></div>`;
    if (ui.modal.type === 'search') {
      const q = ui.search || '';
      const res = searchResults(q);
      return `<div class="modal-bg"><div class="modal search-modal" role="dialog" aria-modal="true" aria-label="بحث" data-stop="1">
        <div class="row" style="flex-wrap:nowrap">${icon.search}<label class="sr" for="searchQ">بحث</label><input id="searchQ" class="inp" style="flex:1;border:0;font-size:17px" data-search="1" value="${esc(q)}" placeholder="دوّر بالتاسكات والمحادثات والسلاسل…" autocomplete="off"><button class="btn sm" data-act="closeModal" aria-label="سكّر">Esc</button></div>
        <div class="sr-list">${q.trim().length < 2 ? '<div class="help">اكتب حرفين أو أكثر.</div>' : res.length ? res.map((r) => `<button class="sr-item" data-sr-kind="${r.kind}" data-sr-id="${esc(r.id)}"><div class="row"><b>${hl(r.title, q)}</b><span class="muted" style="font-size:12px">${esc(r.sub)}${r.ts ? ' · ' + esc(new Date(r.ts).toLocaleDateString('ar-IQ')) : ''}</span></div>${r.snip ? `<div class="sr-snip">${hl(r.snip, q)}</div>` : ''}</button>`).join('') : '<div class="help">ما لگيت شي.</div>'}</div>
      </div></div>`;
    }
    if (ui.modal.type === 'summaries') {
      const list = S.summaries || [];
      return `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-label="الملخصات" data-stop="1">
        <div class="row" style="justify-content:space-between"><h2>الملخصات اليومية</h2><div class="row"><button class="btn sm" data-act="summaryNow">ملخص هسه</button><button class="btn sm" data-act="closeModal" aria-label="سكّر">✕</button></div></div>
        ${list.map((sm) => `<details class="card" style="padding:12px 16px" ${sm === list[0] ? 'open' : ''}><summary style="cursor:pointer;font-weight:800">${esc(new Date(sm.day + 'T12:00:00').toLocaleDateString('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long' }))}</summary><div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">${summaryHtml(sm)}</div></details>`).join('') || '<div class="help">بعد ماكو ملخصات. يطلع أول ملخص بالوقت اللي حددته بالإعدادات، أو اضغط "ملخص هسه".</div>'}
      </div></div>`;
    }
    if (ui.modal.type === 'quick') {
      const sel = draft('qAgent', ui.modal.agentId || (S.agents[0] && S.agents[0].id));
      return `<div class="modal-bg"><form class="modal" role="dialog" aria-modal="true" aria-label="تاسك جديد" data-stop="1" data-form="quickAdd" data-drop="quick" data-agent="${esc(sel)}">
        <div class="row" style="justify-content:space-between"><h2>تاسك جديد</h2><button type="button" class="btn sm" data-act="closeModal" aria-label="سكّر">✕</button></div>
        <label class="fld" for="qTitle">شنو تريد ينسوّى؟<textarea id="qTitle" class="inp" rows="4" data-draft="qTitle">${esc(draft('qTitle', ''))}</textarea></label>
        <div class="row">
          <label class="fld" for="qAgent" style="flex:1">لمن<select id="qAgent" data-draft="qAgent">${S.agents.map((x) => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="me" ${sel === 'me' ? 'selected' : ''}>أنا</option></select></label>
          <label class="fld" for="qProject" style="flex:1">المشروع<input id="qProject" class="inp" data-draft="qProject" value="${esc(draft('qProject', ''))}"></label>
        </div>
        ${sel !== 'me' ? `<div class="fld">وين يشتغل؟<div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))"><button type="button" class="${ui.qws.type === 'default' ? 'on' : ''}" data-qws="default">مكانه الافتراضي</button><button type="button" class="${ui.qws.type === 'local' ? 'on' : ''}" data-qws="local">فولدر بحاسبتي</button><button type="button" class="${ui.qws.type === 'cloud' ? 'on' : ''}" data-qws="cloud">مستودع سحابي</button></div>
          ${ui.qws.type === 'local' ? `<div class="row" style="flex-wrap:nowrap"><span class="inp mono" style="flex:1;display:flex;align-items:center;overflow:hidden;white-space:nowrap;font-size:12px">${esc(ui.qws.folder || 'ما اخترت فولدر بعد')}</span><button type="button" class="btn" data-act="qPickDir">اختار</button></div>` : ''}
          ${ui.qws.type === 'cloud' ? `<div class="row"><input id="qRepo" class="inp mono" style="flex:2" data-draft="qRepo" value="${esc(draft('qRepo', ''))}" placeholder="github.com/user/repo"><input id="qBranch" class="inp mono" style="flex:1" data-draft="qBranch" value="${esc(draft('qBranch', ''))}" placeholder="الفرع (اختياري)"></div>` : ''}
          ${ui.qws.type === 'default' ? `<span class="help">${esc(wsLabel(agent(sel)))}</span>` : ''}</div>` : ''}
        <div class="fld">متى؟<div class="seg" style="grid-template-columns:repeat(4,minmax(0,1fr))">${[['now', 'هسه'], ['once', 'بوقت معيّن'], ['daily', 'كل يوم'], ['weekly', 'كل أسبوع']].map(([v, l]) => `<button type="button" class="${ui.sched.kind === v ? 'on' : ''}" data-sched="${v}">${l}</button>`).join('')}</div>
          ${ui.sched.kind === 'once' ? `<input id="qAt" type="datetime-local" class="inp" data-draft="qAt" value="${esc(draft('qAt', ''))}">` : ''}
          ${ui.sched.kind === 'daily' || ui.sched.kind === 'weekly' ? `<div class="row"><label class="sr" for="qTime">الساعة</label><input id="qTime" type="time" class="inp" data-draft="qTime" value="${esc(draft('qTime', '09:00'))}" style="width:140px">${ui.sched.kind === 'weekly' ? `<div class="chips">${['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'].map((d, i) => `<button type="button" class="chip ${(ui.sched.days || []).includes(i) ? 'on' : ''}" data-day="${i}">${d}</button>`).join('')}</div>` : ''}</div>` : ''}
        </div>
        <div class="fld">ملفات وصور<div class="row">${fileChips(ui.attach.quick, 'quick')}<button type="button" class="btn sm" data-act="qAttach">+ ارفق</button></div><span class="help">أو اسحب الملفات وذبها هنا.</span></div>
        <div class="row">${ui.sched.kind === 'now' ? '<button class="btn pri" type="submit" data-run="1">أضف وشغّل</button><button class="btn" type="submit" data-run="0">أضف بس</button>' : '<button class="btn pri" type="submit" data-run="sched">جدوِلها</button>'}</div>
      </form></div>`;
    }
    return '';
  }

  // ---------- صفحة الـ agent ----------
  function viewAgent(id) {
    const a = agent(id);
    if (!a) { ui.view = 'ops'; return viewOps(); }
    if (!ui.agentDraft || ui.agentDraft.id !== id) ui.agentDraft = JSON.parse(JSON.stringify({ ...a, chat: undefined }));
    const d = ui.agentDraft;
    const { task: t, status } = agentState(a);
    const waiting = S.tasks.find((x) => x.agentId === a.id && x.status === 'waiting' && x.sessionId);
    const dirty = agentKey(d) !== agentKey(a);
    const seg = (key, items, val) => `<div class="seg" style="grid-template-columns:repeat(${items.length},minmax(0,1fr))">${items.map(([v, l]) => `<button type="button" class="${val === v ? 'on' : ''}" data-ad="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
    const msgs = chatHtml(a);
    const headLine = status === 'running' ? `● يشتغل على: ${esc(t.title)}` : status === 'waiting' ? `● ينتظرك بـ: ${esc(t.title)}` : status === 'error' ? `● وكف بخطأ بـ: ${esc(t.title)}` : status === 'chat' ? '● يكتب…' : '● فاضي';
    const headColor = status === 'waiting' ? 'var(--amber)' : status === 'error' ? 'var(--red)' : status === 'idle' ? 'var(--muted)' : 'var(--blue)';
    return `<div class="split">
      <aside class="side">
        <div class="bigav">${avatar(a)}<button class="cam" data-act="pickAvatar" data-id="${esc(a.id)}" aria-label="غيّر الصورة">${icon.cam}</button></div>
        ${a.avatar ? `<button class="btn sm" style="align-self:center" data-act="clearAvatar">شيل الصورة</button>` : ''}
        <label class="fld" for="adName">الاسم<input id="adName" class="inp" data-adf="name" value="${esc(d.name)}"></label>
        <label class="fld" for="adRole">الدور<input id="adRole" class="inp" data-adf="role" value="${esc(d.role)}"></label>
        <div class="fld">الموديل${seg('model', MODELS, d.model)}<div class="help">Opus أقوى للشغل الصعب بس يستهلك أكثر. Haiku أسرع وأخف للشغلات البسيطة.</div></div>
        <label class="fld" for="adPers">الطابع<textarea id="adPers" class="inp" rows="4" data-adf="personality">${esc(d.personality)}</textarea></label>
        <div class="fld">اللون<div class="colors">${COLORS.map((c) => `<button type="button" class="c-${c} ${d.color === c ? 'on' : ''}" data-ad="color" data-v="${c}" aria-label="${c}"></button>`).join('')}</div></div>
        <div class="fld">مكان الشغل${seg('wstype', [['local', 'محلي · فولدر'], ['cloud', 'سحابي · مستودع']], d.workspace.type)}</div>
        ${d.workspace.type === 'local' ? `
          <div class="fld">الفولدر<div class="row" style="flex-wrap:nowrap"><span class="inp mono" style="flex:1;display:flex;align-items:center;overflow:hidden;white-space:nowrap;font-size:12px">${esc(a.workspace.folder || 'Documents\\Almaktab\\' + a.id)}</span><button class="btn" data-act="pickFolder" data-id="${esc(a.id)}">اختار</button></div></div>`
        : `
          <label class="fld" for="adRepo">المستودع<input id="adRepo" class="inp mono" data-adw="repo" value="${esc(d.workspace.repo)}" placeholder="github.com/user/repo"></label>
          <label class="fld" for="adBranch">الفرع اللي يسلّم عليه<input id="adBranch" class="inp mono" data-adw="branch" value="${esc(d.workspace.branch)}"></label>
          <div class="help">ينزّل المستودع ويشتغل على هذا الفرع بس، ومن يخلص يرفع شغله عليه حتى تراجعه قبل الدمج. لازم يكون Git مسجّل دخول على حسابك.</div>`}
        <div class="fld">فولدرات إضافية يكدر يوصلها
          ${(a.extraDirs || []).map((d) => `<div class="row" style="flex-wrap:nowrap"><span class="inp mono" style="flex:1;display:flex;align-items:center;overflow:hidden;white-space:nowrap;font-size:12px">${esc(d)}</span><button class="btn sm" data-act="removeExtraDir" data-id="${esc(a.id)}" data-dir="${esc(d)}" aria-label="شيل">✕</button></div>`).join('')}
          <button class="btn sm" style="align-self:flex-start" data-act="addExtraDir" data-id="${esc(a.id)}">+ أضف فولدر</button>
          <span class="help">يقرا ويشتغل بيها جنب فولدره، مثلاً فولدر ملازم أو صور.</span></div>
        <label class="check" for="adSafe">يطلب موافقتي قبل الحذف أو النشر<input id="adSafe" type="checkbox" data-adf="safe" ${d.safe ? 'checked' : ''}></label>
        <div class="fld">صلاحيات Git
          <label class="check" for="adPush">يسوي pull وpush للمستودع<input id="adPush" type="checkbox" data-adf="allowPush" ${(d.allowPush != null ? d.allowPush : d.workspace.type === 'cloud') ? 'checked' : ''}></label>
          <label class="check" for="adPR">يفتح Pull Request من يخلص<input id="adPR" type="checkbox" data-adf="autoPR" ${d.autoPR ? 'checked' : ''}></label>
          <span class="help">الـ Pull Request يحتاج GitHub CLI (gh) منصّب ومسجّل دخول على حاسبتك. الرفع على الفرع الأساسي والـ force push ممنوعة إلا إذا طلبتها بالاسم.</span></div>
        <label class="check" for="adMcp">يستخدم أدوات MCP المنصّبة عندك<input id="adMcp" type="checkbox" data-adf="mcp" ${d.mcp ? 'checked' : ''}></label>
        <div class="help" style="margin-top:-12px">إذا مطفي يبدي أسرع. شغّله بس إذا يحتاج أدوات مثل Supabase أو Figma.</div>
        <div class="row"><button class="btn pri" data-act="saveAgent" ${dirty ? '' : 'disabled'}>حفظ</button><button class="btn danger" data-act="deleteAgent" data-id="${esc(a.id)}">حذف الـ agent</button></div>
      </aside>
      <section class="chat">
        <div class="chat-head">
          <div class="row">${avatar(a)}<div><div style="font-size:17px;font-weight:800">${esc(a.name)}</div><div style="font-size:13px;font-weight:600;color:${headColor}">${headLine}</div></div></div>
          <div class="row"><button class="ws-chip" data-act="${a.workspace.type === 'cloud' ? 'noop' : 'changeFolder'}" data-id="${esc(a.id)}" title="${esc(wsLabel(a))}">${a.workspace.type === 'cloud' ? icon.cloud + ' ' + esc((a.workspace.repo || '').split('/').pop() || 'مستودع') : icon.folder + ' ' + esc((a.workspace.folder || 'Almaktab\\' + a.id).split(/[\\/]/).pop())}${a.workspace.type === 'cloud' ? '' : ' · تغيير'}</button>${a.chat.lastLatency ? `<span class="help" title="الوقت لحد ما بدأ آخر رد">أول رد: ${(a.chat.lastLatency / 1000).toFixed(1)}ث</span>` : ''}<span class="badge">${esc(MODEL_LABEL[a.model] || a.model)}</span>${t && status !== 'idle' ? `<button class="btn sm" data-act="openTask" data-id="${t.id}">التاسك</button>` : ''}<button class="btn sm" data-act="newChat" data-id="${esc(a.id)}">محادثة جديدة</button></div>
        </div>
        ${S.needsLogin ? `<div style="padding:12px 28px 0">${loginBanner()}</div>` : ''}
        ${S.selfDevPending ? `<div style="padding:12px 28px 0">${selfDevBanner()}</div>` : ''}
        ${waiting ? `<div style="padding:12px 28px 0"><div class="banner"><span>${waiting.waitReason === 'permission' ? 'يحتاج موافقتك: ' + esc((waiting.denials || []).join('، ')) : 'سؤاله: ' + esc(String(waiting.result || '').slice(0, 300))}</span>${waiting.waitReason === 'permission' ? `<button class="btn sm dark" data-act="allowTask" data-id="${waiting.id}">اسمحله</button>` : ''}</div><div class="help" style="margin-top:6px">ردك هنا يروح للتاسك "${esc(waiting.title)}".</div></div>` : ''}
        <div class="msgs" data-keep-scroll="chat-${esc(a.id)}" data-stick="1"><div class="msgs-in">${msgs || `<div class="chat-empty">${avatar(a, 'xl')}<div class="ce-t">احجي ويا ${esc(a.name)}</div><div class="ce-s">يشتغل بفولدره ويشوف ملفاته، ويرد عليك مباشرة.</div><div class="chips" style="justify-content:center">${['شنو دتشتغل هسه؟', 'لخصلي آخر شغل سويته', 'شنو الملفات اللي بفولدرك؟'].map((q) => `<button class="chip" data-suggest="${esc(q)}" data-id="${esc(a.id)}">${esc(q)}</button>`).join('')}</div></div>`}${a.chat.running && !(a.chat.messages.length && a.chat.messages[a.chat.messages.length - 1].streaming) ? `<div class="m-row agent"><div class="m-av">${avatar(a)}</div><div class="bubble agent dots"><i></i><i></i><i></i><span class="think" data-since="${a.chat.turnStartedAt || Date.now()}">يفكر…</span></div></div>` : ''}</div></div>
        <form class="composer" data-form="chat" data-id="${esc(a.id)}" data-drop="chat-${esc(a.id)}" data-agent="${esc(a.id)}">${fileChips(ui.attach['chat-' + a.id], 'chat-' + a.id)}<div class="box">
          <label class="sr" for="chat-${esc(a.id)}">رسالة</label>
          <textarea id="chat-${esc(a.id)}" rows="1" data-draft="chat-${esc(a.id)}" placeholder="اكتب رسالة لـ ${esc(a.name)}…  (Enter للإرسال، Shift+Enter لسطر جديد)">${esc(draft('chat-' + a.id, ''))}</textarea>
          <button type="button" class="icon-btn" data-act="attach" data-id="${esc(a.id)}" aria-label="ارفق ملفات أو صور"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg></button>
          <button type="button" class="icon-btn mic ${ui.rec && ui.rec.key === 'chat-' + a.id ? 'rec' : ''} ${ui.transcribing === 'chat-' + a.id ? 'busy' : ''}" data-act="mic" data-key="chat-${esc(a.id)}" aria-label="${ui.rec ? 'وقّف التسجيل' : 'إملاء صوتي'}">${icon.mic}</button>
          ${a.chat.running ? `<button type="button" class="icon-btn" data-act="stopChat" data-id="${esc(a.id)}" aria-label="إيقاف"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg></button>` : ''}
          <button class="icon-btn send" type="submit" aria-label="إرسال"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button>
        </div></form>
      </section>
    </div>`;
  }

  function wsLabel(a) {
    if (!a) return '';
    return a.workspace.type === 'cloud' ? 'المستودع: ' + (a.workspace.repo || 'ما محدد') + ' · الفرع ' + a.workspace.branch : 'الفولدر: ' + (a.workspace.folder || 'Documents\\Almaktab\\' + a.id);
  }
  function fileChips(list, key) {
    if (!list || !list.length) return '';
    return `<div class="att-list">${list.map((f, i) => `<span class="att ${f.image ? 'img' : ''}" title="${esc(f.path)}">${f.thumb ? `<img src="${esc(f.thumb)}" alt="">` : `<i class="att-ic">${f.dir ? icon.folder : icon.file}</i>`}<span class="att-n">${esc(f.name)}</span>${key ? `<button type="button" class="att-x" data-unattach="${esc(key)}" data-i="${i}" aria-label="شيل">✕</button>` : ''}</span>`).join('')}</div>`;
  }
  function msgFiles(files) {
    if (!files || !files.length) return '';
    return `<div class="m-files">${files.map((f) => f.thumb ? `<button class="m-img" data-open="${esc(f.path)}"><img src="${esc(f.thumb)}" alt="${esc(f.name)}"></button>` : `<button class="m-file" data-open="${esc(f.path)}">${f.dir ? icon.folder : icon.file} ${esc(f.name)}</button>`).join('')}</div>`;
  }
  async function addFiles(key, agentId, paths) {
    const list = await act('saveAttachments', { id: agentId, paths });
    ui.attach[key] = (ui.attach[key] || []).concat(list || []);
    render();
  }

  function md(text) {
    let h = esc(text);
    h = h.replace(/\n?```([a-zA-Z0-9+#._-]*)[ \t]*\n?([\s\S]*?)```\n?/g, (m, lang, code) => `<div class="codewrap"><div class="code-bar"><span class="code-lang">${lang || 'code'}</span><button type="button" class="code-copy" data-copycode="1">${icon.copy} نسخ</button></div><pre class="code">${code.replace(/\n$/, '')}</pre></div>`);
    h = h.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    h = h.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
    h = h.replace(/^#{1,3} (.+)$/gm, '<b class="mh">$1</b>');
    h = h.replace(/^[-•*] (.+)$/gm, '<span class="li">$1</span>');
    h = h.replace(/^(\d+)[.)] (.+)$/gm, '<span class="oli"><b>$1.</b> $2</span>');
    h = h.replace(/(https:\/\/[^\s<)]+)/g, '<a href="#" data-url="$1">$1</a>');
    return h;
  }
  function chatHtml(a) {
    const out = []; let tools = [];
    const flush = () => { if (tools.length) { out.push(`<div class="m-tools">${tools.map((t) => `<span class="tchip">${esc(t)}</span>`).join('')}</div>`); tools = []; } };
    a.chat.messages.forEach((m, i) => {
      if (m.role === 'tool') { tools.push(m.text); return; }
      flush();
      const t = m.ts ? `<time>${esc(time(m.ts))}</time>` : '';
      if (m.role === 'me') out.push(`<div class="m-row me">${msgFiles(m.files)}${m.text ? `<div class="bubble me">${md(m.text)}</div>` : ''}<div class="m-meta">${t}${m.text ? `<button class="m-act" data-kbfrom="${i}" data-id="${esc(a.id)}">احفظ بالمعرفة</button>` : ''}</div></div>`);
      else if (m.role === 'agent') out.push(`<div class="m-row agent"><div class="m-av">${avatar(a)}</div><div class="m-col"><div class="bubble agent">${md(m.text)}${m.streaming ? '<span class="caret"></span>' : ''}</div><div class="m-meta">${t}${m.streaming ? '' : `<button class="m-act" data-copy="${i}" data-id="${esc(a.id)}">نسخ</button><button class="m-act" data-kbfrom="${i}" data-id="${esc(a.id)}">احفظ بالمعرفة</button>`}</div></div></div>`);
      else out.push(`<div class="m-sys">${esc(m.text)}${m.retry && i === a.chat.messages.length - 1 ? ` <button class="m-act" data-act="retryChat" data-id="${esc(a.id)}">أعد المحاولة</button>` : ''}</div>`);
    });
    flush();
    return out.join('');
  }

  // ---------- السلاسل ----------
  function chainGroups(steps) {
    const g = [];
    steps.forEach((s, i) => { if (s.mode === 'with' && g.length) g[g.length - 1].push({ s, i }); else g.push([{ s, i }]); });
    return g;
  }

  function viewChains() {
    if (!S.chains.length) {
      return `<header class="head"><h1>سلاسل الشغل</h1></header>
      <div class="card" style="padding:40px;text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
        <div style="font-size:17px">السلسلة تخلي الـ agents يشتغلون ورا بعض أو سوة، وكل واحد ياخذ شغل اللي قبله.</div>
        <button class="btn pri" data-act="newChain">+ سلسلة جديدة</button></div>`;
    }
    const sc = S.chains.find((x) => x.id === ui.chainId) || S.chains[0];
    if (ui.chainId !== sc.id) ui.pendingChain = null;
    ui.chainId = sc.id;
    const pc = ui.pendingChain && ui.pendingChain.id === sc.id ? ui.pendingChain : null;
    const c = pc ? { ...pc, status: sc.status, current: sc.current, steps: pc.steps.map((s) => ({ ...s, taskId: (sc.steps.find((x) => x.id === s.id) || {}).taskId })) } : sc;
    const locked = c.status === 'running';
    const sel = c.steps.find((s) => s.id === ui.stepId) || c.steps[0];
    if (sel) ui.stepId = sel.id;
    const groups = chainGroups(c.steps);
    const stepStatus = (s) => { const t = s.taskId && S.tasks.find((x) => x.id === s.taskId); return t ? t : null; };
    const stepCard = (s, i) => {
      const t = stepStatus(s);
      const a = s.agentId === 'me' ? null : agent(s.agentId);
      const st = t ? STATUS[t.status] || STATUS.new : null;
      return `<button class="step ${sel && sel.id === s.id ? 'sel' : ''} ${t && t.status === 'running' ? 'run' : ''}" data-step="${s.id}">
        <div class="k">${ar(i + 1)}${st ? ` · <span class="pill ${st[1]}" style="font-size:11px;padding:1px 8px">${st[0]}</span>` : ''}</div>
        <div class="who">${avatar(a)}${a ? `<span>${esc(a.name)}</span>` : ''}</div>
        <div class="p">${esc(s.title || s.prompt || 'بدون طلب بعد')}</div>
      </button>`;
    };
    const flow = groups.map((g, gi) => {
      const inner = g.length > 1 ? `<div class="group"><div class="gl">سوة بنفس الوقت</div>${g.map((x) => stepCard(x.s, x.i)).join('')}</div>` : stepCard(g[0].s, g[0].i);
      const next = groups[gi + 1];
      const link = next ? `<div class="link"><i></i><button class="btn sm" data-act="toggleMode" data-step="${next[0].s.id}" ${locked ? 'disabled' : ''}>ورا بعض</button></div>` : '';
      // داخل المجموعة: زر يفصل الخطوة
      return inner + link;
    }).join('');
    const statusLine = { idle: 'جاهزة', running: 'تشتغل · المرحلة ' + ar((c.current || 0) + 1) + ' من ' + ar(groups.length), paused: 'وكفت تنتظرك', done: 'خلصت' }[c.status] || '';
    const side = sel ? `<aside class="side" style="border-left:0;border-right:1px solid var(--line)">
      <div class="help">الخطوة المختارة</div>
      <label class="fld" for="stTitle">العنوان<input id="stTitle" class="inp" data-stf="title" value="${esc(sel.title)}" ${locked ? 'disabled' : ''}></label>
      <label class="fld" for="stAgent">منو يسويها<select id="stAgent" data-stf="agentId" ${locked ? 'disabled' : ''}>${S.agents.map((x) => `<option value="${esc(x.id)}" ${x.id === sel.agentId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="me" ${sel.agentId === 'me' ? 'selected' : ''}>أنا (محطة موافقة)</option></select></label>
      <label class="fld" for="stPrompt">${sel.agentId === 'me' ? 'شنو تراجع' : 'الطلب'}<textarea id="stPrompt" class="inp" rows="5" data-stf="prompt" ${locked ? 'disabled' : ''}>${esc(sel.prompt)}</textarea></label>
      ${c.steps.indexOf(sel) > 0 ? `<div class="fld">يبدي<div class="seg" style="grid-template-columns:1fr 1fr"><button type="button" class="${sel.mode !== 'with' ? 'on' : ''}" data-stm="after" ${locked ? 'disabled' : ''}>بعد اللي قبله</button><button type="button" class="${sel.mode === 'with' ? 'on' : ''}" data-stm="with" ${locked ? 'disabled' : ''}>ويا اللي قبله</button></div></div>
      <label class="check" for="stPrev">ياخذ شغل الخطوات اللي قبله<input id="stPrev" type="checkbox" data-stf="takesPrev" ${sel.takesPrev !== false ? 'checked' : ''} ${locked ? 'disabled' : ''}></label>` : ''}
      <label class="check" for="stStop">توكف السلسلة إذا صار خطأ<input id="stStop" type="checkbox" data-stf="stopOnError" ${sel.stopOnError !== false ? 'checked' : ''} ${locked ? 'disabled' : ''}></label>
      <div class="row"><button class="btn" data-act="moveStep" data-dir="-1" ${locked ? 'disabled' : ''}>← قدّمها</button><button class="btn" data-act="moveStep" data-dir="1" ${locked ? 'disabled' : ''}>أخّرها →</button><button class="btn danger" data-act="removeStep" ${locked ? 'disabled' : ''}>حذف الخطوة</button></div>
      ${sel.taskId ? `<button class="btn" data-act="openTask" data-id="${sel.taskId}">افتح تاسك هاي الخطوة</button>` : ''}
    </aside>` : '';
    return `<div class="split"><div style="flex:1;min-width:0;padding:28px 32px;display:flex;flex-direction:column;gap:20px;overflow-y:auto">
      <div class="tabs">${S.chains.map((x) => `<button class="chip ${x.id === c.id ? 'on' : ''}" data-chain="${x.id}">${esc(x.name)}</button>`).join('')}<button class="chip" data-act="newChain">+ جديدة</button></div>
      <header class="head">
        <div style="flex:1;min-width:260px"><label class="sr" for="chName">اسم السلسلة</label><input id="chName" class="inp" style="font-size:22px;font-weight:800;border-color:transparent;background:none;padding:0;width:100%" data-chname="1" value="${esc(c.name)}" ${locked ? 'disabled' : ''}>
          <div class="sub">${ar(c.steps.length)} خطوات · ${statusLine}</div></div>
        <div class="row">
          <button class="btn" data-act="addStep" ${locked ? 'disabled' : ''}>+ خطوة</button>
          ${c.status === 'running' ? `<button class="btn" data-act="stopChain">إيقاف السلسلة</button>` : `<button class="btn pri" data-act="runChain" ${c.steps.length && c.steps.every((s) => s.prompt.trim() || s.agentId === 'me') ? '' : 'disabled'}>${c.status === 'paused' ? 'كمّل السلسلة' : 'شغّل السلسلة'}</button>`}
          <button class="btn danger" data-act="deleteChain" ${locked ? 'disabled' : ''}>حذف</button>
        </div>
      </header>
      <div class="card"><div class="flow">${flow || '<div class="empty" style="width:100%">ضيف أول خطوة</div>'}</div></div>
      <div class="legend"><span>خط = الخطوة تبدي من تخلص اللي قبلها</span><span>الإطار المنقط = يشتغلون سوة</span><span>من الإعدادات على اليسار تختار "يبدي ويا اللي قبله" حتى تخليهم سوة</span></div>
    </div>${side}</div>`;
  }

  // ---------- المعرفة ----------
  function kbScopeChips(scope, attr) {
    const all = !Array.isArray(scope) || !scope.length || scope === 'all';
    return `<div class="chips"><button type="button" class="chip ${all ? 'on' : ''}" data-${attr}="all">الكل</button>${S.agents.map((a) => `<button type="button" class="chip ${!all && scope.includes(a.id) ? 'on' : ''}" data-${attr}="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div>`;
  }
  function scopeLabel(scope) {
    if (!Array.isArray(scope) || !scope.length || scope === 'all') return '<span class="kb-scope">كل الـ agents</span>';
    return scope.map((id) => { const a = agent(id); return a ? `<span class="kb-scope">${avatar(a)}${esc(a.name)}</span>` : ''; }).join('');
  }
  function viewKnowledge() {
    const kb = S.kb || { entries: [], suggestions: [], refs: [] };
    const q = (ui.kbq || '').trim().toLowerCase();
    const tags = [...new Set(kb.entries.flatMap((e) => e.tags || []))];
    const list = kb.entries.filter((e) => (!ui.kbTag || (e.tags || []).includes(ui.kbTag)) && (!ui.kbAgent || ui.kbAgent === 'all' || e.scope === 'all' || (Array.isArray(e.scope) && e.scope.includes(ui.kbAgent))) && (!q || (e.title + ' ' + e.body + ' ' + (e.tags || []).join(' ')).toLowerCase().includes(q)))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt);
    const stats = S.kbStats || [];
    return `<header class="head"><div><h1>المعرفة المشتركة</h1><div class="sub">كل معلومة تكتبها هنا يعرفها الـ agents اللي تختارهم، وما تحتاج تعيد الشرح. وهم يقترحون معلومات جديدة يتعلمونها من الشغل، وانت توافق عليها.</div></div>
      <div class="row"><button class="btn pri" data-act="kbNew">+ معلومة</button><button class="btn" data-act="kbAddRef" data-kind="file">+ ملف مرجعي</button><button class="btn" data-act="kbAddRef" data-kind="dir">+ فولدر مرجعي</button><button class="btn" data-act="kbImport">استيراد</button><button class="btn" data-act="kbExport">تصدير</button></div></header>

    ${kb.suggestions.length ? `<section class="card kb-sugg"><div class="row" style="justify-content:space-between"><b>${ar(kb.suggestions.length)} معلومات اقترحها الـ agents</b><button class="btn sm dark" data-act="kbApproveAll">وافق على الكل</button></div>
      ${kb.suggestions.map((sg) => `<div class="kb-sg">${avatar(agent(sg.agentId))}<div style="flex:1;min-width:0"><b>${esc(sg.title)}</b><div class="kb-body">${esc(sg.body)}</div></div><div class="row"><button class="btn sm pri" data-act="kbAccept" data-id="${sg.id}">احفظ</button><button class="btn sm" data-act="kbAcceptEdit" data-id="${sg.id}">عدّل</button><button class="btn sm" data-act="kbReject" data-id="${sg.id}">لا</button></div></div>`).join('')}</section>` : ''}

    <div class="row" style="gap:10px">
      <div class="kb-search">${icon.search}<label class="sr" for="kbq">بحث بالمعرفة</label><input id="kbq" data-kbq="1" value="${esc(ui.kbq || '')}" placeholder="دوّر بالمعرفة…" autocomplete="off"></div>
      <label class="sr" for="kbAgentF">لمن</label><select id="kbAgentF" data-kbagent="1"><option value="all">كل الـ agents</option>${S.agents.map((a) => `<option value="${esc(a.id)}" ${ui.kbAgent === a.id ? 'selected' : ''}>اللي يعرفها: ${esc(a.name)}</option>`).join('')}</select>
    </div>
    ${tags.length ? `<div class="chips"><button class="chip ${!ui.kbTag ? 'on' : ''}" data-kbtag="">كل الوسوم</button>${tags.map((t) => `<button class="chip ${ui.kbTag === t ? 'on' : ''}" data-kbtag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}

    <section class="kb-grid">${list.map((e) => `<article class="card kb-card ${e.pinned ? 'pinned' : ''}" data-act="kbEdit" data-id="${e.id}" tabindex="0" role="button" aria-label="${esc(e.title)}">
        <div class="row" style="justify-content:space-between;flex-wrap:nowrap"><b class="kb-t">${e.pinned ? '<span class="kb-pin">مهم</span>' : ''}${esc(e.title)}</b><span class="kb-mode ${e.mode === 'ref' ? 'ref' : ''}">${e.mode === 'ref' ? 'عند الحاجة' : 'دائماً'}</span></div>
        <div class="kb-body clamp">${esc(e.body)}</div>
        <div class="row" style="gap:6px">${(e.tags || []).map((t) => `<span class="kb-tag">#${esc(t)}</span>`).join('')}${scopeLabel(e.scope)}${e.source === 'agent' ? '<span class="kb-tag">من agent</span>' : ''}</div>
      </article>`).join('') || '<div class="empty" style="grid-column:1/-1">ماكو معلومات بعد. اضغط "+ معلومة".</div>'}</section>

    ${(kb.refs || []).length ? `<section class="card" style="padding:14px 18px;display:flex;flex-direction:column;gap:8px"><b>المراجع على حاسبتك</b><div class="help">الـ agents يوصلون لهالملفات والفولدرات ويرجعولها وقت الحاجة، بدون ما تنسخ محتواها هنا.</div>
      ${kb.refs.map((r) => `<div class="kb-ref"><span class="mono" title="${esc(r.path)}">${esc(r.path)}</span><input class="inp" style="flex:1;min-width:180px;height:36px" data-refnote="${r.id}" value="${esc(r.note || '')}" placeholder="شنو بيه؟ (مثلاً: دليل ألوان medmax)"><span>${scopeLabel(r.scope)}</span><button class="btn sm" data-act="kbRefScope" data-id="${r.id}">لمن؟</button><button class="btn sm danger" data-act="kbDeleteRef" data-id="${r.id}">شيل</button></div>`).join('')}</section>` : ''}

    <section class="card" style="padding:14px 18px"><b>شكد يوصل لكل agent</b><div class="kb-stats">${stats.map((x) => `<div class="kb-stat">${avatar(agent(x.id))}<span>${esc(x.name)}</span><span class="muted">${ar(x.entries)} معلومة · ~${ar(Math.round(x.chars / 4))} توكن</span><div class="bar" style="flex:1;min-width:80px"><i style="width:${Math.min(100, Math.round(x.chars / 160))}%;background:${x.chars > 14000 ? 'var(--red)' : 'var(--accent)'}"></i></div></div>`).join('')}</div>
      <div class="help" style="margin-top:6px">المعلومات "دائماً" تنقرا ويا كل شغل. خلي التفاصيل الطويلة "عند الحاجة" حتى تتحول لملفات يقراها الـ agent بس وقت ما يحتاجها، وهيج توفر توكنز وتسرّع الرد.</div></section>`;
  }
  function kbEditor() {
    const e = ui.kbEdit;
    const secret = /(sk-ant-|sk-or-|sk-proj-|gsk_|ghp_|github_pat_|AIza[0-9A-Za-z_-]{20}|password\s*[:=]|كلمة\s*(السر|المرور)\s*[:=])/i.test(e.body || '');
    return `<div class="modal-bg"><form class="modal" role="dialog" aria-modal="true" aria-label="معلومة" data-stop="1" data-form="kbSave">
      <div class="row" style="justify-content:space-between"><h2>${e.id ? 'تعديل معلومة' : 'معلومة جديدة'}</h2><button type="button" class="btn sm" data-act="closeModal" aria-label="سكّر">✕</button></div>
      <label class="fld" for="kbT">العنوان<input id="kbT" class="inp" data-kbf="title" value="${esc(e.title || '')}" placeholder="مثلاً: ألوان medmax"></label>
      <label class="fld" for="kbB">المعلومة<textarea id="kbB" class="inp" rows="8" data-kbf="body" placeholder="اكتب بوضوح وباختصار. مثلاً: اللون الأساسي #1E6FD9، والخط Cairo Bold.">${esc(e.body || '')}</textarea></label>
      ${secret ? '<div class="errbox">يبين بيها كلمة سر أو مفتاح. المعرفة تنرسل للـ agents كنص عادي، فلا تحط أسرار هنا. المفاتيح مكانها الإعدادات.</div>' : ''}
      <label class="fld" for="kbTags">وسوم (افصل بفاصلة)<input id="kbTags" class="inp" data-kbf="tags" value="${esc((e.tags || []).join('، '))}" placeholder="medmax، تصميم"></label>
      <div class="fld">مين يعرفها؟${kbScopeChips(e.scope, 'kbscope')}</div>
      <div class="fld">شلون توصلهم؟<div class="seg" style="grid-template-columns:1fr 1fr"><button type="button" class="${e.mode !== 'ref' ? 'on' : ''}" data-kbmode="always">دائماً (ويا كل شغل)</button><button type="button" class="${e.mode === 'ref' ? 'on' : ''}" data-kbmode="ref">عند الحاجة (ملف يقراه وقت يحتاجه)</button></div></div>
      <label class="check" for="kbPin">مهمة، تنقرا قبل غيرها<input id="kbPin" type="checkbox" data-kbf="pinned" ${e.pinned ? 'checked' : ''}></label>
      <div class="row"><button class="btn pri" type="submit">حفظ</button>${e.id ? `<button type="button" class="btn danger" data-act="kbDelete" data-id="${e.id}">حذف</button>` : ''}</div>
    </form></div>`;
  }

  // ---------- الملخص اليومي ----------
  function summaryHtml(sm) {
    const done = sm.agents.reduce((n, a) => n + a.done.length, 0) + sm.meDone.length;
    const wait = sm.agents.reduce((n, a) => n + a.waiting.length, 0);
    const errs = sm.agents.reduce((n, a) => n + a.errors.length, 0);
    const list = (arr) => arr.length ? `<ul class="sm-list">${arr.slice(0, 8).map((x) => `<li>${esc(x)}</li>`).join('')}${arr.length > 8 ? `<li class="muted">+ ${ar(arr.length - 8)}</li>` : ''}</ul>` : '';
    return `<div class="sm-head"><span class="pill st-done">${ar(done)} خلصت</span>${wait ? `<span class="pill st-wait">${ar(wait)} تنتظرك</span>` : ''}${errs ? `<span class="pill st-err">${ar(errs)} بيها خطأ</span>` : ''}<span class="muted" style="font-size:13px">${fmtNum(sm.tokens || 0)} tokens · ${ar(sm.runs || 0)} تشغيل</span></div>
      ${sm.agents.filter((a) => a.done.length || a.waiting.length || a.errors.length || a.chats).map((a) => `<div class="sm-agent"><div class="row">${avatar(agent(a.id) || null)}<b>${esc(a.name)}</b>${a.chats ? `<span class="muted" style="font-size:12px">${ar(a.chats)} رسالة</span>` : ''}</div>
        ${a.done.length ? `<div class="sm-k">خلص</div>${list(a.done)}` : ''}${a.waiting.length ? `<div class="sm-k" style="color:var(--amber)">ينتظرك</div>${list(a.waiting)}` : ''}${a.errors.length ? `<div class="sm-k" style="color:var(--red)">وكف بخطأ</div>${list(a.errors)}` : ''}</div>`).join('') || '<div class="help">ما صار شغل للـ agents هاليوم.</div>'}
      ${sm.meDone.length || sm.meOpen.length ? `<div class="sm-agent"><b>تاسكاتك</b>${sm.meDone.length ? `<div class="sm-k">خلصت</div>${list(sm.meDone)}` : ''}${sm.meOpen.length ? `<div class="sm-k">باقية</div>${list(sm.meOpen)}` : ''}</div>` : ''}`;
  }

  // ---------- البحث ----------
  function searchResults(q) {
    q = q.trim().toLowerCase(); if (q.length < 2) return [];
    const out = []; const hit = (t) => t && String(t).toLowerCase().includes(q);
    const snip = (t) => { t = String(t); const i = t.toLowerCase().indexOf(q); return (i > 40 ? '…' : '') + t.slice(Math.max(0, i - 40), i + 80); };
    for (const t of S.tasks) {
      const f = [t.title, t.prompt, t.result, t.error, ...(t.log || []).map((l) => l.text)].find(hit);
      if (f) out.push({ kind: 'task', id: t.id, title: t.title, sub: whoName(t.agentId), snip: snip(f), ts: t.doneAt || t.createdAt });
    }
    for (const a of S.agents) a.chat.messages.forEach((m) => { if ((m.role === 'me' || m.role === 'agent') && hit(m.text)) out.push({ kind: 'chat', id: a.id, title: a.name, sub: m.role === 'me' ? 'رسالتك' : 'رده', snip: snip(m.text), ts: m.ts }); });
    for (const c of S.chains) if (hit(c.name) || c.steps.some((x) => hit(x.prompt) || hit(x.title))) out.push({ kind: 'chain', id: c.id, title: c.name, sub: 'سلسلة', snip: '', ts: c.createdAt });
    for (const e of (S.kb && S.kb.entries) || []) { const f = [e.title, e.body].find(hit); if (f) out.push({ kind: 'kbentry', id: e.id, title: e.title, sub: 'المعرفة', snip: snip(f), ts: e.updatedAt }); }
    return out.sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 40);
  }
  function hl(text, q) { const e = esc(text); if (!q.trim()) return e; const qe = esc(q.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return e.replace(new RegExp(qe, 'gi'), (m) => `<mark>${m}</mark>`); }

  // ---------- التغييرات ----------
  function diffHtml(t) {
    const d = ui.diffs[t.id];
    if (!d) return '';
    if (d.loading) return '<div class="help">دا أجيب التغييرات…</div>';
    if (!d.files.length) return `<div class="help">${esc(d.note || 'ماكو تغييرات بالملفات.')}</div>`;
    return `<div class="diff">${d.note ? `<div class="help">${esc(d.note)}</div>` : ''}${d.commits && d.commits.length ? `<div class="help">سوّى ${ar(d.commits.length)} commit: ${esc(d.commits.slice(0, 3).join(' · '))}</div>` : ''}
      ${d.files.map((f, i) => `<details class="df" ${d.files.length <= 3 ? 'open' : ''}><summary><span class="mono">${esc(f.path)}</span>${f.status === 'new' ? '<span class="pill st-done" style="font-size:11px;padding:1px 8px">جديد</span>' : ''}<span class="df-n"><b class="add">+${f.add}</b> <b class="del">−${f.del}</b></span>${d.git ? `<button class="btn sm" data-act="revertFile" data-id="${t.id}" data-i="${i}">رجّع هذا الملف</button>` : ''}</summary>
        ${f.lines.length ? `<pre class="dl">${f.lines.map((l) => `<span class="${l.startsWith('+') ? 'a' : l.startsWith('-') ? 'd' : l.startsWith('@@') ? 'h' : ''}">${esc(l)}</span>`).join('')}</pre>` : ''}</details>`).join('')}</div>`;
  }

  // ---------- الإعدادات ----------
  function viewSettings() {
    const st = S.settings;
    const msg = ui.settingsMsg;
    return `<header class="head"><h1>الإعدادات</h1></header>
    <section class="card" style="padding:24px;display:flex;flex-direction:column;gap:18px;max-width:680px">
      <label class="fld" for="sOwner">اسمك (الـ agents يحاجوك بيه)<input id="sOwner" class="inp" data-set="ownerName" value="${esc(st.ownerName)}"></label>
      <label class="fld" for="sMax">كم agent يشتغلون بنفس الوقت<select id="sMax" data-set="maxConcurrent">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${Number(st.maxConcurrent) === n ? 'selected' : ''}>${ar(n)}</option>`).join('')}</select>
        <span class="help">كلهم يسحبون من نفس حدود اشتراكك، فكل ما كثّرت يخلص الحد أسرع. الزايد ينتظر بالدور.</span></label>
      <div class="fld">مكان Claude Code
        <div class="row" style="flex-wrap:nowrap"><input id="sPath" class="inp mono" style="flex:1" data-set="claudePath" value="${esc(st.claudePath)}" placeholder="تلقائي"><button class="btn" data-act="pickClaude">اختار</button></div>
        <span class="help">خليه فارغ حتى يلگاه التطبيق بنفسه. التطبيق يستخدم Claude Code اللي على حاسبتك ونفس اشتراكك.</span></div>
      <div class="row"><button class="btn dark" data-act="testClaude">افحص الاتصال</button><button class="btn" data-act="openLog">افتح سجل التشغيل</button><button class="btn" data-act="makeShortcut">اختصار على سطح المكتب</button>${S.exeFound ? '<span class="pill st-done">لگيته</span>' : '<span class="pill st-err">ما لگيته</span>'}</div>
      ${loginBanner()}
      <div style="border-top:1px solid var(--line2);padding-top:16px;display:flex;flex-direction:column;gap:12px">
        <div style="font-size:16px;font-weight:800">الشكل والتشغيل</div>
        <div class="fld">المظهر<div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['system', 'حسب الوندوز'], ['light', 'فاتح'], ['dark', 'ليلي']].map(([v, l]) => `<button type="button" class="${(st.theme || 'system') === v ? 'on' : ''}" data-theme-set="${v}">${l}</button>`).join('')}</div></div>
        <label class="check" for="sTray">من أسكّر النافذة يبقى شغّال بالخلفية (أيقونة جنب الساعة)<input id="sTray" type="checkbox" data-setb="keepInTray" ${st.keepInTray !== false ? 'checked' : ''}></label>
        <label class="check" for="sHot">اختصار Ctrl+Shift+Space يفتح تاسك سريع من أي مكان<input id="sHot" type="checkbox" data-setb="hotkeyOn" ${st.hotkeyOn !== false ? 'checked' : ''}></label>
        ${st.hotkeyOn !== false && !S.hotkeyActive ? '<div class="help" style="color:var(--amber)">الاختصار ماخذه برنامج ثاني، فما اشتغل.</div>' : ''}
        <div class="row"><label class="check" for="sSum" style="flex:1">ملخص يومي<input id="sSum" type="checkbox" data-setb="summaryOn" ${st.summaryOn !== false ? 'checked' : ''}></label><label class="sr" for="sSumT">وقت الملخص</label><input id="sSumT" type="time" class="inp" data-set="summaryTime" value="${esc(st.summaryTime || '21:00')}" style="width:130px"></div>
      </div>
      ${selfDevSection()}
      ${keysSection()}
      <div class="row" style="border-top:1px solid var(--line2);padding-top:16px"><span>الإصدار <span class="mono">${esc(S.app ? S.app.version : '')}</span></span><span class="muted" style="font-size:13px">${esc(updText())}</span><button class="btn sm" data-act="checkUpdate">افحص التحديثات</button></div>
      ${msg ? `<div class="${msg.ok ? 'okbox' : 'errbox'}">${esc(msg.text)}</div>` : ''}
    </section>`;
  }

  function selfDevSection() {
    const st = S.settings; const v = ui.versions;
    return `<div style="border-top:1px solid var(--line2);padding-top:16px;display:flex;flex-direction:column;gap:12px">
      <div><div style="font-size:16px;font-weight:800">المكتب يطوّر نفسه</div><div class="help">تطلب من agent تحسين أو ميزة بالمكتب بالمحادثة، هو يعدّل كود التطبيق، وانت تشوف التغييرات وتطبّقها بضغطة. وإذا صار شي، ترجع لأي نسخة سابقة.</div></div>
      <div class="row"><label class="sr" for="sdAgent">مين يطوّر المكتب</label><select id="sdAgent" data-set="selfDevAgent">${S.agents.map((a) => `<option value="${esc(a.id)}" ${(st.selfDevAgent || 'assistant') === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
        <button class="btn ${S.selfDevReady && st.selfDevOn ? '' : 'dark'}" data-act="selfDevSetup">${S.selfDevReady && st.selfDevOn ? 'حدّث الكود' : 'فعّل وجهّز'}</button>
        ${S.selfDevReady && st.selfDevOn ? `<span class="pill st-done">مفعّل</span><button class="btn sm" data-act="selfDevOff">وقّف</button>` : ''}</div>
      ${S.selfDevReady && st.selfDevOn ? `<div class="help">احجي ويا ${esc((agent(st.selfDevAgent || 'assistant') || {}).name || '')} واطلب شي مثل: "ضيف زر بالمكتب يسوي كذا". من يخلص يطلعلك تنبيه "تحديث للمكتب جاهز".</div>` : '<div class="help">يحتاج Git على حاسبتك. والنشر للمستودع يحتاج تسجيل دخول GitHub (gh auth login)، وبدونه التحديث ينطبق بس على هاي الحاسبة.</div>'}
      <div class="row"><button class="btn sm" data-act="loadVersions">النسخ المنصّبة</button>${v ? `<span class="help">الشغّالة هسه: ${esc(v.running)}</span>` : ''}</div>
      ${v ? `<div class="vers">${v.versions.map((x) => `<div class="row ver"><span class="mono">${esc(x)}</span>${x === v.running ? '<span class="pill st-done">شغّالة</span>' : `<button class="btn sm" data-act="useVersion" data-v="${esc(x)}">ارجع لها</button>`}</div>`).join('')}<div class="row ver"><span class="mono">${esc(v.shell)}</span><span class="muted" style="font-size:12px">النسخة المنصّبة الأصلية</span>${v.running === v.shell ? '<span class="pill st-done">شغّالة</span>' : '<button class="btn sm" data-act="useVersion" data-v="shell">ارجع لها</button>'}</div></div>` : ''}
    </div>`;
  }
  function selfDevBanner() {
    const p = S.selfDevPending; if (!p) return '';
    return `<div class="banner sd-banner"><span><b>تحديث للمكتب جاهز</b> من ${esc((agent(p.by) || {}).name || 'agent')}: ${esc(p.desc)}</span><span class="row"><button class="btn sm" data-act="selfDevOpen">شوف التغييرات</button><button class="btn sm dark" data-act="selfDevApply">طبّق</button></span></div>`;
  }
  function keysSection() {
    const st = S.settings, mode = st.keyMode || 'auto', keys = st.apiKeys || [];
    const km = ui.keyMsg;
    return `<div class="keys" style="border-top:1px solid var(--line2);padding-top:16px;display:flex;flex-direction:column;gap:12px">
      <div><div style="font-size:16px;font-weight:800">مفاتيح API الاحتياطية</div><div class="help">إذا خلص حد اشتراك Claude، يتحول وحده لهالمفاتيح ويكمل نفس الشغل بدون ما يوكف، ويرجع للاشتراك من يتجدد الحد.</div></div>
      <div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['off', 'مطفية'], ['auto', 'لما يخلص الاشتراك'], ['always', 'دائماً']].map(([v, l]) => `<button type="button" class="${mode === v ? 'on' : ''}" data-keymode="${v}">${l}</button>`).join('')}</div>
      ${S.authNow ? `<div class="banner"><span>هسه يشتغل على المفتاح "${esc(S.authNow.key)}"${S.authNow.until && mode === 'auto' ? ' لحد ' + esc(new Date(S.authNow.until).toLocaleTimeString('ar-IQ', { hour: 'numeric', minute: '2-digit' })) : ''}</span>${mode === 'auto' ? '<button class="btn sm" data-act="backToSub">رجّع للاشتراك</button>' : ''}</div>` : ''}
      ${keys.map((k) => `<div class="row key-row"><span class="mono" style="font-size:13px">••••${esc(k.last4)}</span><b style="font-size:14px">${esc(k.name)}</b><span class="badge">${esc(k.providerName && k.provider !== 'unknown' ? k.providerName : k.baseUrl ? k.baseUrl.replace(/^https?:\/\//, '').split('/')[0] : 'Anthropic؟')}</span>${k.model ? `<span class="badge">${esc(k.model)}</span>` : ''}${k.exhausted ? '<span class="pill st-err">خلص</span>' : ''}${k.disabled ? '<span class="pill st-idle">موقف</span>' : ''}${k.lastTest ? `<span class="pill ${k.lastTest.ok ? 'st-done' : 'st-err'}">${k.lastTest.ok ? 'شغّال' : 'بيه مشكلة'}</span>` : ''}<span style="flex:1"></span><button class="btn sm" data-act="testKey" data-id="${k.id}">افحص</button><button class="btn sm" data-act="testKey" data-deep="1" data-id="${k.id}" title="يجرّبه داخل Claude Code كمان (أبطأ)">فحص كامل</button><button class="btn sm" data-act="toggleKey" data-id="${k.id}">${k.disabled ? 'فعّل' : 'وقّف'}</button><button class="btn sm danger" data-act="removeKey" data-id="${k.id}">حذف</button>${ui.testing === k.id ? '<div class="key-test help">دا أفحص…</div>' : k.lastTest ? `<div class="key-test">${k.lastTest.lines.map((l) => `<div class="${l.ok ? 'kt-ok' : 'kt-bad'}">${l.ok ? '✓' : '✗'} ${esc(l.text)}</div>`).join('')}<div class="help">آخر فحص: ${esc(new Date(k.lastTest.at).toLocaleString('ar-IQ', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'numeric' }))}</div></div>` : ''}</div>`).join('') || '<div class="help">بعد ما ضايف أي مفتاح.</div>'}
      <form class="card" data-form="addKey" style="padding:12px;display:flex;flex-direction:column;gap:10px;background:var(--soft)">
        <div class="row"><input id="kName" class="inp" style="flex:1" data-draft="kName" value="${esc(draft('kName', ''))}" placeholder="اسم المفتاح (مثلاً: حساب API)"><input id="kKey" class="inp mono" type="password" style="flex:2" data-draft="kKey" value="${esc(draft('kKey', ''))}" placeholder="sk-ant-..." autocomplete="off"></div>
        <details><summary class="help" style="cursor:pointer">مزوّد ثاني متوافق ويا Claude (اختياري)</summary><div class="row" style="margin-top:8px"><input id="kBase" class="inp mono" style="flex:2" data-draft="kBase" value="${esc(draft('kBase', ''))}" placeholder="Base URL مثل https://openrouter.ai/api"><input id="kModel" class="inp mono" style="flex:1" data-draft="kModel" value="${esc(draft('kModel', ''))}" placeholder="الموديل (اختياري)"></div></details>
        <div class="row"><button class="btn dark" type="submit">أضف المفتاح</button><span class="help">ينحفظ مشفّر على حاسبتك، وما يطلع لأي مكان غير Claude Code.</span></div>
      </form>
      ${km ? `<div class="${km.ok ? 'okbox' : 'errbox'}">${esc(km.text)}</div>` : ''}
    </div>`;
  }

  // ---------- الأحداث ----------
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.search) { ui.search = el.value; renderModalOnly(); return; }
    if (el.dataset.kbq) { ui.kbq = el.value; render(); return; }
    if (el.dataset.kbf && ui.kbEdit) { const f = el.dataset.kbf; if (f === 'tags') ui.kbEdit.tags = el.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean); else if (f === 'pinned') ui.kbEdit.pinned = el.checked; else ui.kbEdit[f] = el.value; if (f === 'body') { const had = !!document.querySelector('.modal .errbox'); const has = /(sk-ant-|sk-or-|sk-proj-|gsk_|ghp_|github_pat_|password\s*[:=])/i.test(el.value); if (had !== has) renderModalOnly(); } return; }
    if (el.dataset.draft === 'knowledge') { ui.drafts.knowledge = el.value; const b = document.querySelector('[data-act="saveKnowledge"]'); if (b) b.disabled = el.value === (S.knowledge || ''); return; }
    if (el.closest && el.closest('.composer') && el.tagName === 'TEXTAREA') { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 180) + 'px'; }
    if (el.dataset.draft) ui.drafts[el.dataset.draft] = el.value;
    if (el.dataset.adf && ui.agentDraft) { ui.agentDraft[el.dataset.adf] = el.type === 'checkbox' ? el.checked : el.value; refreshSave(); }
    if (el.dataset.adw && ui.agentDraft) { ui.agentDraft.workspace[el.dataset.adw] = el.value; refreshSave(); }
    if (el.dataset.stf) editStep({ [el.dataset.stf]: el.type === 'checkbox' ? el.checked : el.value }, el.tagName === 'SELECT' || el.type === 'checkbox');
    if (el.dataset.chname) editChain({ name: el.value });
    if (el.dataset.taskEdit) debounce('te' + el.dataset.taskEdit, () => act('updateTask', { id: el.dataset.taskEdit, patch: { prompt: el.value, title: el.value.split('\n')[0].slice(0, 120) } }), 400);
  });
  document.addEventListener('selectionchange', () => { if (!ui.pendingRender) return; const sl = window.getSelection(); if (!sl || sl.isCollapsed) setTimeout(() => { const s2 = window.getSelection(); if (!s2 || s2.isCollapsed) render(); }, 150); });
  document.addEventListener('focusout', (e) => { if (e.target.tagName === 'SELECT' && ui.pendingRender) setTimeout(() => { if (!document.activeElement || document.activeElement.tagName !== 'SELECT') render(); }, 0); });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.kbagent) { ui.kbAgent = el.value; ui.forceRender = true; render(); return; }
    if (el.dataset.refnote) { const kb = S.kb; const r = kb.refs.find((x) => x.id === el.dataset.refnote); if (r) act('kbUpdateRef', { ref: { ...r, note: el.value } }); return; }
    if (el.dataset.setb) { act('saveSettings', { settings: { [el.dataset.setb]: el.checked } }).then(() => act('applyPrefs')); return; }
    if (el.dataset.set) act('saveSettings', { settings: { [el.dataset.set]: el.value } });
    if (el.dataset.taskAgent) act('updateTask', { id: el.dataset.taskAgent, patch: { agentId: el.value } });
    if (el.dataset.adf && el.type === 'checkbox') render();
    if (el.dataset.draft && el.tagName === 'SELECT') ui.drafts[el.dataset.draft] = el.value;
  });
  function refreshSave() {
    const b = document.querySelector('[data-act="saveAgent"]');
    const a = ui.agentDraft && agent(ui.agentDraft.id);
    if (b && a) b.disabled = agentKey(ui.agentDraft) === agentKey(a);
  }
  const timers = {};
  function debounce(k, fn, ms) { clearTimeout(timers[k]); timers[k] = setTimeout(fn, ms); }

  function cloneChain(c) { return JSON.parse(JSON.stringify(c)); }
  function editable() {
    if (ui.pendingChain && ui.pendingChain.id === ui.chainId) return ui.pendingChain;
    const sc = S.chains.find((x) => x.id === ui.chainId);
    ui.pendingChain = sc ? cloneChain(sc) : null;
    return ui.pendingChain;
  }
  function commitChain(now) {
    const ver = ++ui.chainVer;
    debounce('chain', () => {
      if (!ui.pendingChain) return;
      act('saveChain', { chain: cloneChain(ui.pendingChain) }).then(() => setTimeout(() => { if (ver === ui.chainVer) ui.pendingChain = null; }, 400));
    }, now ? 0 : 400);
  }
  function editChain(patch, now) {
    const c = editable(); if (!c) return;
    Object.assign(c, patch);
    commitChain(now);
  }
  function editStep(patch, rerender) {
    const c = editable(); if (!c) return;
    const s = c.steps.find((x) => x.id === ui.stepId); if (!s) return;
    Object.assign(s, patch);
    commitChain(rerender);
    if (rerender) { ui.forceRender = true; render(); }
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) { e.preventDefault(); openSearch(); return; }
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('kb-card')) { e.target.click(); return; }
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.search) { const first = document.querySelector('.sr-item'); if (first) first.click(); return; }
    if (e.key === 'Escape' && ui.modal) { ui.modal = null; render(); }
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'TEXTAREA' && e.target.closest('form[data-form="chat"]')) {
      e.preventDefault(); e.target.closest('form').requestSubmit();
    }
  });


  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, kind = f.dataset.form;
    const submitRun = e.submitter ? e.submitter.dataset.run : '0';
    const clearField = (id) => { const el = document.getElementById(id); if (el) { el.value = ''; if (el.tagName === 'TEXTAREA' && el.closest('.composer')) el.style.height = 'auto'; } };
    if (kind === 'addTask') {
      const title = (ui.drafts.newTitle || '').trim(); if (!title) return;
      const agentId = ui.drafts.newAgent || (S.agents[0] && S.agents[0].id);
      act('addTask', { title, agentId, project: ui.drafts.newProject || '', run: submitRun === '1' });
      ui.drafts.newTitle = ''; clearField('newTitle'); render();
    } else if (kind === 'quickAdd') {
      const title = (ui.drafts.qTitle || '').trim(); if (!title) return;
      const agentId = ui.drafts.qAgent || ui.modal.agentId || (S.agents[0] && S.agents[0].id);
      if (submitRun === 'sched') {
        const k = ui.sched.kind; const sc = { title, agentId, project: ui.drafts.qProject || '', kind: k, time: ui.drafts.qTime || '09:00', days: ui.sched.days || [] };
        if (k === 'once') { const at = ui.drafts.qAt ? new Date(ui.drafts.qAt).getTime() : 0; if (!at || at < Date.now()) { alert('اختار وقت بالمستقبل'); return; } sc.at = at; }
        if (k === 'weekly' && !sc.days.length) { alert('اختار يوم واحد على الأقل'); return; }
        act('addSchedule', sc); ui.drafts.qTitle = ''; ui.sched = { kind: 'now' }; clearField('qTitle'); ui.modal = null; ui.view = 'tasks'; const mm = document.getElementById('main'); if (mm) mm.dataset.mode = 'x'; render(); return;
      }
      const ws = ui.qws.type === 'local' && ui.qws.folder ? { type: 'local', folder: ui.qws.folder } : ui.qws.type === 'cloud' && (ui.drafts.qRepo || '').trim() ? { type: 'cloud', repo: ui.drafts.qRepo.trim(), branch: (ui.drafts.qBranch || '').trim() || 'agent/task-' + Date.now().toString(36) } : null;
      act('addTask', { title, agentId, project: ui.drafts.qProject || '', run: submitRun === '1', files: ui.attach.quick || [], workspace: ws });
      ui.drafts.qTitle = ''; ui.attach.quick = []; ui.qws = { type: 'default' }; clearField('qTitle'); ui.modal = null; render();
    } else if (kind === 'chat') {
      const id = f.dataset.id, k = 'chat-' + id, text = (ui.drafts[k] || '').trim(); const files = ui.attach[k] || [];
      if (!text && !files.length) return;
      act('sendChat', { id, text, files }); ui.drafts[k] = ''; ui.attach[k] = []; clearField(k); render();
    } else if (kind === 'kbSave') {
      const e = ui.kbEdit; if (!e || !(e.body || '').trim()) return;
      act('kbSave', { entry: e }).then(() => { ui.kbEdit = null; ui.modal = null; ui.forceRender = true; render(); });
    } else if (kind === 'addKey') {
      const key = (ui.drafts.kKey || '').trim(); if (!key) return;
      act('addKey', { name: ui.drafts.kName, key, baseUrl: ui.drafts.kBase, model: ui.drafts.kModel }).then((r) => { ui.keyMsg = r; ui.drafts.kKey = ''; ui.drafts.kName = ''; ui.drafts.kBase = ''; ui.drafts.kModel = ''; ['kKey', 'kName', 'kBase', 'kModel'].forEach(clearField); render(); });
    } else if (kind === 'taskReply') {
      const id = f.dataset.id, k = 'reply-' + id, text = (ui.drafts[k] || '').trim(); if (!text) return;
      act('resumeTask', { id, message: text }); ui.drafts[k] = ''; clearField(k); render();
    }
  });

  document.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.classList && t.classList.contains('modal-bg')) { ui.modal = null; return render(); }
    const go = t.closest('[data-go]');
    if (go) { document.getElementById('main') && (document.getElementById('main').dataset.mode = 'x'); ui.view = go.dataset.go; if (ui.view.startsWith('agent:')) act('warmChat', { id: ui.view.slice(6) }); ui.modal = null; ui.settingsMsg = null; if (!ui.view.startsWith('agent:')) ui.agentDraft = null; return render(); }
    const kbt = t.closest('[data-kbtag]'); if (kbt) { ui.kbTag = kbt.dataset.kbtag || null; return render(); }
    const kbm = t.closest('[data-kbmode]'); if (kbm && ui.kbEdit) { ui.kbEdit.mode = kbm.dataset.kbmode; return renderModalOnly(); }
    const kbs = t.closest('[data-kbscope]'); if (kbs && ui.kbEdit) { const v = kbs.dataset.kbscope; let sc = Array.isArray(ui.kbEdit.scope) ? ui.kbEdit.scope.slice() : []; if (v === 'all') sc = []; else sc = sc.includes(v) ? sc.filter((x) => x !== v) : [...sc, v]; ui.kbEdit.scope = sc.length ? sc : 'all'; return renderModalOnly(); }
    const kbr = t.closest('[data-refscope]'); if (kbr && ui.refEdit) { const v = kbr.dataset.refscope; let sc = Array.isArray(ui.refEdit.scope) ? ui.refEdit.scope.slice() : []; if (v === 'all') sc = []; else sc = sc.includes(v) ? sc.filter((x) => x !== v) : [...sc, v]; ui.refEdit.scope = sc.length ? sc : 'all'; act('kbUpdateRef', { ref: ui.refEdit }); return renderModalOnly(); }
    const kbf = t.closest('[data-kbfrom]'); if (kbf) { const a = agent(kbf.dataset.id); const m = a && a.chat.messages[Number(kbf.dataset.kbfrom)]; if (m) { const first = m.text.split('\n')[0].replace(/[#*`]/g, '').slice(0, 60); ui.kbEdit = { title: first, body: m.text, tags: [], scope: [a.id], mode: m.text.length > 1500 ? 'ref' : 'always', pinned: false, source: 'chat' }; ui.modal = { type: 'kb' }; render(); } return; }
    const thb = t.closest('[data-theme-set]'); if (thb) { act('saveSettings', { settings: { theme: thb.dataset.themeSet } }); return; }
    const scb = t.closest('[data-sched]'); if (scb) { ui.sched = { kind: scb.dataset.sched, days: ui.sched.days || [] }; return render(); }
    const dyb = t.closest('[data-day]'); if (dyb) { const d = Number(dyb.dataset.day); const ds = ui.sched.days || []; ui.sched.days = ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]; return render(); }
    const sri = t.closest('[data-sr-kind]'); if (sri) { const k = sri.dataset.srKind, id = sri.dataset.srId; ui.modal = null; const mm = document.getElementById('main'); if (mm) mm.dataset.mode = 'x'; if (k === 'task') ui.modal = { type: 'task', id }; else if (k === 'chat') { ui.view = 'agent:' + id; ui.agentDraft = null; act('warmChat', { id }); } else if (k === 'chain') { ui.view = 'chains'; ui.chainId = id; ui.pendingChain = null; } else if (k === 'knowledge') ui.view = 'knowledge'; else if (k === 'kbentry') { ui.view = 'knowledge'; const e = S.kb.entries.find((x) => x.id === id); if (e) { ui.kbEdit = JSON.parse(JSON.stringify(e)); ui.modal = { type: 'kb' }; } } return render(); }
    const kmb = t.closest('[data-keymode]'); if (kmb) { act('setKeyMode', { mode: kmb.dataset.keymode }); return; }
    const qw = t.closest('[data-qws]'); if (qw) { ui.qws = { type: qw.dataset.qws }; return render(); }
    const ua = t.closest('[data-unattach]'); if (ua) { (ui.attach[ua.dataset.unattach] || []).splice(Number(ua.dataset.i), 1); return render(); }
    const op = t.closest('[data-open]'); if (op) { act('openPath', { p: op.dataset.open }); return; }
    const cc = t.closest('[data-copycode]'); if (cc) { const pre = cc.closest('.codewrap').querySelector('pre'); act('copyText', { text: pre.textContent }); cc.classList.add('done'); cc.innerHTML = '✓ انتسخ'; setTimeout(() => { cc.classList.remove('done'); cc.innerHTML = icon.copy + ' نسخ'; }, 1500); return; }
    const cpy = t.closest('[data-copy]'); if (cpy) { const a = agent(cpy.dataset.id); const m = a && a.chat.messages[Number(cpy.dataset.copy)]; if (m) { act('copyText', { text: m.text }); cpy.textContent = 'انتسخ ✓'; setTimeout(() => { cpy.textContent = 'نسخ'; }, 1200); } return; }
    const lnk = t.closest('[data-url]'); if (lnk) { e.preventDefault(); act('openUrl', { url: lnk.dataset.url }); return; }
    const sg = t.closest('[data-suggest]'); if (sg) { act('sendChat', { id: sg.dataset.id, text: sg.dataset.suggest }); return; }
    const om = t.closest('[data-opsmode]'); if (om) { ui.opsMode = om.dataset.opsmode; try { localStorage.setItem('opsMode', ui.opsMode); } catch {} document.getElementById('main').dataset.mode = 'x'; return render(); }
    const fl = t.closest('[data-filter]'); if (fl) { ui.filter = fl.dataset.filter; return render(); }
    const ch = t.closest('[data-chain]'); if (ch) { ui.chainId = ch.dataset.chain; ui.stepId = null; ui.pendingChain = null; return render(); }
    const stp = t.closest('[data-step]:not([data-act])'); if (stp) { ui.stepId = stp.dataset.step; return render(); }
    const stm = t.closest('[data-stm]'); if (stm) return editStep({ mode: stm.dataset.stm }, true);
    const ad = t.closest('[data-ad]');
    if (ad && ui.agentDraft) {
      const v = ad.dataset.v;
      if (ad.dataset.ad === 'model') ui.agentDraft.model = v;
      if (ad.dataset.ad === 'color') ui.agentDraft.color = v;
      if (ad.dataset.ad === 'wstype') ui.agentDraft.workspace.type = v;
      return render();
    }
    const b = t.closest('[data-act]'); if (!b || b.disabled) return;
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case 'closeModal': ui.modal = null; return render();
      case 'openTask': ui.modal = { type: 'task', id }; return render();
      case 'quickAdd': ui.modal = { type: 'quick', agentId: b.dataset.agent }; if (b.dataset.agent) ui.drafts.qAgent = b.dataset.agent; render(); setTimeout(() => { const q = document.getElementById('qTitle'); if (q) q.focus(); }, 0); return;
      case 'runTask': case 'stopTask': case 'allowTask': case 'finishTask': case 'reopenTask': case 'resumeTask':
        return act(b.dataset.act, { id });
      case 'deleteTask': if (confirm('تحذف هاي التاسك؟')) { ui.modal = null; act('deleteTask', { id }); } return;
      case 'openPath': return act('openPath', { p: b.dataset.p });
      case 'addAgent': { const nid = await act('addAgent'); ui.view = 'agent:' + nid; ui.agentDraft = null; return; }
      case 'deleteAgent': if (confirm('تحذف هذا الـ agent؟ تاسكاته تبقى.')) { act('deleteAgent', { id }); ui.view = 'ops'; ui.agentDraft = null; } return;
      case 'pickAvatar': return act('pickAvatar', { id });
      case 'clearAvatar': { const a = agent(ui.agentDraft.id); act('saveAgent', { agent: { id: a.id, avatar: null } }); return; }
      case 'pickFolder': return act('pickFolder', { id });
      case 'saveAgent': { const d = ui.agentDraft; const a = agent(d.id); const payload = { ...d }; delete payload.chat; payload.avatar = a.avatar; if (d.workspace.type === 'local') payload.workspace = { ...d.workspace, folder: a.workspace.folder }; await act('saveAgent', { agent: payload }); ui.agentDraft = null; return render(); }
      case 'newChat': if (confirm('تبدي محادثة جديدة؟ القديمة تنمسح.')) act('newChat', { id }); return;
      case 'stopChat': return act('stopChat', { id });
      case 'pickClaude': return act('pickClaude');
      case 'openLog': return act('openLog');
      case 'retryChat': return act('retryChat', { id });
      case 'openSearch': return openSearch();
      case 'selfDevSetup': { ui.settingsMsg = { ok: true, text: 'دا أجهّز كود المكتب…' }; render(); ui.settingsMsg = await act('selfDevSetup'); return render(); }
      case 'selfDevOff': await act('saveSettings', { settings: { selfDevOn: false } }); return;
      case 'selfDevOpen': { ui.sdDiff = null; ui.sdResult = null; ui.modal = { type: 'selfdev' }; render(); ui.sdDiff = await act('selfDevDiff'); return render(); }
      case 'selfDevApply': { if (!ui.modal || ui.modal.type !== 'selfdev') { ui.sdDiff = { files: [] }; ui.modal = { type: 'selfdev' }; } ui.sdBusy = true; ui.sdResult = null; render(); ui.sdResult = await act('selfDevApply'); ui.sdBusy = false; return render(); }
      case 'selfDevDiscard': { if (!confirm('ترفض التحديث وترجّع كود المكتب مثل ما كان؟')) return; const r = await act('selfDevDiscard'); ui.modal = null; render(); if (r && !r.ok) alert(r.text); return; }
      case 'loadVersions': ui.versions = await act('versions'); return render();
      case 'useVersion': { if (!confirm('ترجع لهالنسخة؟ لازم تعيد تشغيل المكتب بعدها.')) return; await act('useVersion', { v: b.dataset.v }); ui.versions = await act('versions'); return render(); }
      case 'kbNew': ui.kbEdit = { title: '', body: '', tags: [], scope: 'all', mode: 'always', pinned: false }; ui.modal = { type: 'kb' }; render(); setTimeout(() => { const el = document.getElementById('kbT'); if (el) el.focus(); }, 0); return;
      case 'kbEdit': { const e = S.kb.entries.find((x) => x.id === id); if (e) { ui.kbEdit = JSON.parse(JSON.stringify(e)); ui.modal = { type: 'kb' }; render(); } return; }
      case 'kbDelete': if (confirm('تحذف هالمعلومة؟')) { await act('kbDelete', { id }); ui.modal = null; ui.kbEdit = null; render(); } return;
      case 'kbAccept': { const sg = S.kb.suggestions.find((x) => x.id === id); if (sg) act('kbSave', { entry: { title: sg.title, body: sg.body, scope: 'all', mode: 'always', source: 'agent', fromSuggestion: sg.id } }); return; }
      case 'kbAcceptEdit': { const sg = S.kb.suggestions.find((x) => x.id === id); if (sg) { ui.kbEdit = { title: sg.title, body: sg.body, tags: [], scope: sg.agentId ? [sg.agentId] : 'all', mode: 'always', pinned: false, source: 'agent', fromSuggestion: sg.id }; ui.modal = { type: 'kb' }; render(); } return; }
      case 'kbReject': return act('kbReject', { id });
      case 'kbApproveAll': return act('kbApproveAll');
      case 'kbAddRef': return act('kbAddRef', { kind: b.dataset.kind });
      case 'kbDeleteRef': if (confirm('تشيل هالمرجع؟ الملف نفسه يبقى بحاسبتك.')) act('kbDeleteRef', { id }); return;
      case 'kbRefScope': { const r = S.kb.refs.find((x) => x.id === id); if (r) { ui.refEdit = JSON.parse(JSON.stringify(r)); ui.modal = { type: 'refscope' }; render(); } return; }
      case 'kbExport': { const f = await act('kbExport'); if (f) alert('انحفظ: ' + f); return; }
      case 'kbImport': { const n = await act('kbImport'); if (n) alert('انضافت ' + n + ' معلومة'); return; }
      case 'saveKnowledge': { await act('saveKnowledge', { text: ui.drafts.knowledge != null ? ui.drafts.knowledge : S.knowledge }); delete ui.drafts.knowledge; return render(); }
      case 'toggleSchedule': case 'deleteSchedule': case 'runScheduleNow': if (b.dataset.act === 'deleteSchedule' && !confirm('تحذف هالجدولة؟')) return; return act(b.dataset.act, { id });
      case 'openSummaries': ui.modal = { type: 'summaries' }; return render();
      case 'summaryNow': await act('summaryNow'); return render();
      case 'loadDiff': { ui.diffs[id] = { loading: true }; render(); ui.diffs[id] = (await act('taskDiff', { id })) || { files: [] }; return render(); }
      case 'revertAll': { if (!confirm('ترجّع كل الملفات اللي غيّرها هالتاسك لحالتها قبله؟ الملفات الجديدة اللي سواها تنحذف، وما تكدر تتراجع.')) return; const r = await act('revertTask', { id }); alert(r ? r.text : 'صار خطأ'); ui.diffs[id] = (await act('taskDiff', { id })) || { files: [] }; return render(); }
      case 'revertFile': { const f = ui.diffs[id] && ui.diffs[id].files[Number(b.dataset.i)]; if (!f || !confirm('ترجّع ' + f.path + ' لحالته قبل التاسك؟')) return; const r = await act('revertTask', { id, files: [f.path] }); ui.diffs[id] = (await act('taskDiff', { id })) || { files: [] }; render(); if (r && !r.ok) alert(r.text); return; }
      case 'mic': return toggleMic(b.dataset.key);
      case 'testKey': { ui.testing = id; ui.keyMsg = null; render(); await act('testKey', { id, deep: !!b.dataset.deep }); ui.testing = null; return render(); }
      case 'toggleKey': return act('toggleKey', { id });
      case 'removeKey': if (confirm('تحذف هذا المفتاح؟')) act('removeKey', { id }); return;
      case 'backToSub': return act('backToSub');
      case 'attach': { const list = await act('pickAndAttach', { id }); const k = 'chat-' + id; ui.attach[k] = (ui.attach[k] || []).concat(list || []); render(); const el = document.getElementById(k); if (el) el.focus(); return; }
      case 'qAttach': { const ag = ui.drafts.qAgent || ui.modal.agentId || (S.agents[0] && S.agents[0].id); const list = await act('pickAndAttach', { id: ag === 'me' ? 'me' : ag }); ui.attach.quick = (ui.attach.quick || []).concat(list || []); return render(); }
      case 'qPickDir': { const d = await act('pickDir'); if (d) { ui.qws = { type: 'local', folder: d }; render(); } return; }
      case 'changeFolder': return act('pickFolder', { id });
      case 'addExtraDir': return act('addExtraDir', { id });
      case 'removeExtraDir': return act('removeExtraDir', { id, dir: b.dataset.dir });
      case 'makeShortcut': { const r = await act('makeShortcut'); ui.settingsMsg = r; return render(); }
      case 'checkUpdate': return act('checkUpdate');
      case 'applyUpdate': return act('applyUpdate', { when: b.dataset.when });
      case 'cancelIdleUpdate': return act('cancelIdleUpdate');
      case 'openRelease': return act('openUrl', { url: S.app.update.url });
      case 'openLogin': return act('openLogin');
      case 'loginDone': return act('loginDone');
      case 'testClaude': { ui.settingsMsg = { ok: true, text: 'دا أفحص…' }; render(); const r = await act('testClaude'); ui.settingsMsg = r.ok ? { ok: true, text: 'شغّال: ' + r.text } : { ok: false, text: r.text }; return render(); }
      case 'newChain': {
        const c = { id: uid(), name: 'سلسلة جديدة', steps: [{ id: uid(), title: '', prompt: '', agentId: S.agents[0] ? S.agents[0].id : 'me', mode: 'after', takesPrev: true, stopOnError: true }] };
        ui.pendingChain = null; await act('saveChain', { chain: c }); ui.chainId = c.id; ui.stepId = c.steps[0].id; return render();
      }
      case 'addStep': { const c = editable(); const s = { id: uid(), title: '', prompt: '', agentId: S.agents[0] ? S.agents[0].id : 'me', mode: 'after', takesPrev: true, stopOnError: true }; c.steps.push(s); ui.stepId = s.id; editChain({}, true); return render(); }
      case 'removeStep': { const c = editable(); c.steps = c.steps.filter((s) => s.id !== ui.stepId); if (c.steps[0]) c.steps[0].mode = 'after'; ui.stepId = null; editChain({}, true); return render(); }
      case 'moveStep': { const c = editable(); const i = c.steps.findIndex((s) => s.id === ui.stepId); const j = i + Number(b.dataset.dir); if (i < 0 || j < 0 || j >= c.steps.length) return; [c.steps[i], c.steps[j]] = [c.steps[j], c.steps[i]]; c.steps[0].mode = 'after'; editChain({}, true); return render(); }
      case 'toggleMode': { const c = editable(); const s = c.steps.find((x) => x.id === b.dataset.step); if (s) { s.mode = s.mode === 'with' ? 'after' : 'with'; editChain({}, true); render(); } return; }
      case 'runChain': if (ui.pendingChain) { clearTimeout(timers.chain); await act('saveChain', { chain: cloneChain(ui.pendingChain) }); ui.pendingChain = null; } return act('runChain', { id: ui.chainId });
      case 'stopChain': return act('stopChain', { id: ui.chainId });
      case 'deleteChain': if (confirm('تحذف السلسلة؟')) { act('deleteChain', { id: ui.chainId }); ui.chainId = null; ui.pendingChain = null; } return;
    }
  });

  setInterval(() => {
    document.querySelectorAll('.think[data-since]').forEach((el) => { const sec = Math.floor((Date.now() - Number(el.dataset.since)) / 1000); el.textContent = sec >= 2 ? `يفكر… ${ar(sec)}ث` : 'يفكر…'; });
  }, 500);

  document.addEventListener('dragover', (e) => { if (e.target.closest && e.target.closest('[data-drop]')) { e.preventDefault(); e.target.closest('[data-drop]').classList.add('dragging'); } });
  document.addEventListener('dragleave', (e) => { const z = e.target.closest && e.target.closest('[data-drop]'); if (z) z.classList.remove('dragging'); });
  document.addEventListener('drop', (e) => {
    const z = e.target.closest && e.target.closest('[data-drop]');
    e.preventDefault();
    if (!z) return;
    z.classList.remove('dragging');
    const paths = [...(e.dataTransfer.files || [])].map((f) => api.pathForFile(f)).filter(Boolean);
    if (paths.length) addFiles(z.dataset.drop, z.dataset.agent, paths);
  });
  document.addEventListener('paste', (e) => {
    const z = e.target.closest && e.target.closest('[data-drop]'); if (!z) return;
    const items = [...(e.clipboardData && e.clipboardData.items || [])].filter((it) => it.type.startsWith('image/'));
    if (!items.length) return;
    e.preventDefault();
    for (const it of items) {
      const f = it.getAsFile(); if (!f) continue;
      const r = new FileReader();
      r.onload = async () => { const info = await act('savePasted', { id: z.dataset.agent, dataUrl: r.result, name: 'صورة' }); if (info) { ui.attach[z.dataset.drop] = (ui.attach[z.dataset.drop] || []).concat([info]); render(); } };
      r.readAsDataURL(f);
    }
  });

  function openSearch() { ui.modal = { type: 'search' }; render(); setTimeout(() => { const el = document.getElementById('searchQ'); if (el) { el.focus(); el.select(); } }, 0); }

  // ---------- الإملاء الصوتي ----------
  async function toggleMic(key) {
    if (ui.rec) {
      const r = ui.rec; ui.rec = null; try { r.mr.stop(); } catch {} return;
    }
    if (!S.hasVoiceKey) { alert('الإملاء يحتاج مفتاح Groq أو OpenAI. أضفه من الإعدادات بقسم مفاتيح API (مفتاح Groq اللي عندك يشتغل).'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { alert('ما گدرت أوصل للمايك: ' + e.message); return; }
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    const mr = new MediaRecorder(stream, { mimeType: mime });
    const chunks = [];
    mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      ui.transcribing = key; render();
      const blob = new Blob(chunks, { type: mime });
      const b64 = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); });
      const r = await act('transcribe', { data: b64, mime: 'audio/webm' });
      ui.transcribing = null;
      if (r && r.ok && r.text) { ui.drafts[key] = ((ui.drafts[key] || '') + (ui.drafts[key] ? ' ' : '') + r.text).trim(); const el = document.getElementById(key); if (el) el.value = ui.drafts[key]; }
      else if (r) alert(r.text || 'ما طلع نص');
      render();
      const el = document.getElementById(key); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    };
    mr.start();
    ui.rec = { mr, key, started: Date.now() };
    render();
    setTimeout(() => { if (ui.rec && ui.rec.mr === mr) toggleMic(key); }, 120000);
  }

  // ---------- المظهر ----------
  let osDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  function applyTheme() {
    const t = (S && S.settings.theme) || 'system';
    document.documentElement.dataset.theme = t === 'dark' || (t === 'system' && osDark) ? 'dark' : 'light';
  }
  if (api.onUi) api.onUi((m) => {
    if (!m) return;
    if (m.cmd === 'quickAdd') { ui.modal = { type: 'quick' }; render(); setTimeout(() => { const q = document.getElementById('qTitle'); if (q) q.focus(); }, 50); }
    if (m.cmd === 'search') openSearch();
    if (m.cmd === 'osTheme') { osDark = !!m.dark; applyTheme(); }
  });

  // ---------- البداية ----------
  api.onState((s) => { S = s; applyTheme(); scheduleRender(); });
  let raf = null;
  function scheduleRender() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = null;
      // لا تعيد الرسم إذا المستخدم دا يكتب بخانة حرة بنفس اللحظة… نعيد بس نحافظ على المؤشر
      render();
    });
  }
  act('getState').then((s) => { S = s; applyTheme(); render(); });
})();
