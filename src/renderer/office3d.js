/* المكتب — المشهد الثلاثي الأبعاد (Three.js) */
(function () {
  'use strict';
  const T = window.THREE;

  const SHIRT = { blue: ['#2D5FC8', '#1E4FB8'], amber: ['#D97706', '#B45309'], green: ['#1F9450', '#15803D'], purple: ['#6B4FC8', '#5B3FB0'], teal: ['#0F6A66', '#0B5450'], gray: ['#4A565B', '#2F3A3E'] };
  const HAIR = ['#2A211C', '#3B2A20', '#1A1B1E', '#4A3426'];
  const LOOKS = { 'medmax-dev': 'glasses', 'medmax-editor': 'headphones', assistant: 'bun', 'my-dev': 'cap' };
  const LOOK_ORDER = ['glasses', 'headphones', 'bun', 'cap', 'plain', 'curly'];
  const SCREEN = { running: '#5B9BFF', chat: '#5B9BFF', waiting: '#F59E0B', error: '#EF4444' };
  const AISLE = -5.1, WALK_SPEED = 3.2, SEAT_BACK = 0.95, SIT_HIP = 0.62, STAND_HIP = 0.86;
  const HOME = { az: 0.2, pol: 0.92, dist: 31 };
  const LX = -5.4, LZ = 5; // إزاحة ركن الاستراحة
  // أماكن الاستراحة: أول اثنين على القنفة والباقين واگفين
  const LOUNGE = [
    { x: -6.9, z: -4.55, face: 0, sit: true }, { x: -5.3, z: -4.55, face: 0, sit: true },
    { x: -3.9, z: -2.3, face: -0.8 }, { x: -7.6, z: -0.6, face: 1.1 }, { x: -5.1, z: 0.4, face: -0.2 },
    { x: -6.8, z: 1.9, face: 0.6 }, { x: -3.9, z: 2.1, face: -0.3 }, { x: -8.1, z: 2.4, face: 0.9 }, { x: -5.4, z: 3.1, face: 0 }, { x: -3.2, z: 0.2, face: -0.9 }
  ].map((p) => Object.assign({}, p, { x: p.x + LX, z: p.z + LZ }));

  let wrap, labels, canvas, renderer, scene, camera, ray, resizeObs;
  let running = false, lastT = 0, failed = false;
  // أداء: نقيس سرعة الرسم ونخفف الجودة وحدها إذا الحاسبة تتعب
  let visible = true, frameNo = 0, slowFrames = 0, quality = 'high', size = { w: 0, h: 0 }, io = null;
  const QUAL = { high: { ratio: 1.5, shadows: true, fps: 30 }, mid: { ratio: 1, shadows: true, fps: 24 }, low: { ratio: 0.85, shadows: false, fps: 20 } };
  function setQuality(q) {
    if (!QUAL[q] || q === quality || !renderer) return;
    quality = q; const Q = QUAL[q];
    renderer.setPixelRatio(Math.min(Q.ratio, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = Q.shadows;
    scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => (m.needsUpdate = true)); } });
    renderer.shadowMap.needsUpdate = true;
    size = { w: 0, h: 0 }; resize();
  }
  const people = new Map(), desks = new Map(), mats = new Map();
  const cam = { az: HOME.az, pol: HOME.pol, dist: HOME.dist, taz: HOME.az, tpol: HOME.pol, tdist: HOME.dist };
  const decor = { steam: [], leds: [], clockH: null, clockM: null, board: null, boardKey: '', redraw: [] };

  // ---------- أدوات الرسم ----------
  function mat(color, extra) {
    const k = color + JSON.stringify(extra || {});
    if (!mats.has(k)) mats.set(k, new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.82, metalness: 0.02 }, extra)));
    return mats.get(k);
  }
  function mesh(geo, material, x, y, z, parent) {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }
  const box = (w, h, d, color, x, y, z, parent) => mesh(new T.BoxGeometry(w, h, d), mat(color), x, y, z, parent);
  const cyl = (rt, rb, h, color, x, y, z, parent) => mesh(new T.CylinderGeometry(rt, rb, h, 20), mat(color), x, y, z, parent);
  const ball = (r, color, x, y, z, parent) => mesh(new T.SphereGeometry(r, 22, 16), mat(color), x, y, z, parent);
  const capsule = (r, len, color, x, y, z, parent) => mesh(new T.CapsuleGeometry(r, len, 6, 14), mat(color), x, y, z, parent);
  // صندوق بحواف مدورة (من فوق)
  function slab(w, h, d, r, color, x, y, z, parent) {
    const s = new T.Shape(), a = w / 2 - r, b = d / 2 - r;
    s.absarc(a, b, r, 0, Math.PI / 2); s.absarc(-a, b, r, Math.PI / 2, Math.PI);
    s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5); s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
    const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); g.translate(0, -h / 2, 0);
    return mesh(g, mat(color), x, y, z, parent);
  }
  function texture(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  // ---------- الشركة ----------
  // نص عربي مرسوم على لوحة، ويعاد رسمه من يتحمل خط القاهرة
  function textPlane(text, w, h, x, y, z, parent, opt) {
    const o = Object.assign({ bg: '#1E2023', fg: '#FFFFFF' }, opt);
    const m = new T.MeshBasicMaterial({ transparent: true });
    const draw = () => {
      const cw = 512, ch = Math.round((512 * h) / w);
      if (m.map) m.map.dispose();
      m.map = texture(cw, ch, (g) => {
        g.fillStyle = o.bg; g.beginPath(); g.roundRect(0, 0, cw, ch, ch * 0.24); g.fill();
        let size = ch * 0.56; g.font = '800 ' + size + 'px Cairo, sans-serif';
        const tw = g.measureText(text).width; if (tw > cw * 0.9) g.font = '800 ' + (size * cw * 0.9) / tw + 'px Cairo, sans-serif';
        g.fillStyle = o.fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillText(text, cw / 2, ch / 2 + ch * 0.03);
      });
      m.needsUpdate = true;
    };
    draw(); decor.redraw.push(draw);
    const p = new T.Mesh(new T.PlaneGeometry(w, h), m); p.position.set(x, y, z); (parent || scene).add(p);
    return p;
  }
  // حاجز زجاجي من (x1,z1) إلى (x2,z2)
  function glass(x1, z1, x2, z2) {
    const len = Math.hypot(x2 - x1, z2 - z1), g = new T.Group();
    g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); g.rotation.y = Math.atan2(-(z2 - z1), x2 - x1); scene.add(g);
    const pane = mesh(new T.BoxGeometry(len, 2.3, 0.04), mat('#BFE3EA', { transparent: true, opacity: 0.16, depthWrite: false, roughness: 0.15 }), 0, 1.2, 0, g);
    pane.castShadow = false; pane.receiveShadow = false;
    [0.05, 2.38].forEach((y) => box(len, 0.08, 0.09, '#3A4448', 0, y, 0, g));
    const n = Math.max(1, Math.round(len / 1.6));
    for (let i = 0; i <= n; i++) box(0.07, 2.38, 0.09, '#3A4448', -len / 2 + (len / n) * i, 1.19, 0, g);
  }
  function carpet(x, z, w, d, color) { const c = slab(w, 0.03, d, 0.35, color, x, 0.016, z, scene); c.castShadow = false; }
  function officeChair(x, z, ry, color, parent) {
    const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = ry; (parent || scene).add(g);
    slab(0.62, 0.11, 0.58, 0.16, color, 0, 0.55, 0, g); slab(0.6, 0.7, 0.11, 0.05, color, 0, 1.0, -0.3, g);
    cyl(0.05, 0.05, 0.46, '#3A4044', 0, 0.3, 0, g); cyl(0.3, 0.3, 0.05, '#3A4044', 0, 0.06, 0, g);
  }

  function buildRoom() {
    const floorTex = texture(512, 512, (g, w) => {
      const tones = ['#D9BC93', '#D3B489', '#DEC29B', '#CFAF84'];
      for (let i = 0; i < 8; i++) {
        for (let j = -1; j < 3; j++) {
          const x = j * 256 + (i % 3) * 90;
          g.fillStyle = tones[(i * 3 + j + 4) % 4]; g.fillRect(x, i * 64, 256, 64);
          g.fillStyle = 'rgba(110,75,40,.26)'; g.fillRect(x, i * 64, 2, 64);
        }
        g.fillStyle = 'rgba(110,75,40,.26)'; g.fillRect(0, i * 64, w, 2);
      }
    });
    floorTex.wrapS = floorTex.wrapT = T.RepeatWrapping; floorTex.repeat.set(6, 4);
    const floor = mesh(new T.PlaneGeometry(30, 20), new T.MeshStandardMaterial({ map: floorTex, roughness: 0.72 }), 0, 0, 0, scene);
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    box(30.2, 0.5, 20.2, '#A98A66', 0, -0.27, 0, scene);

    // الحايط الخلفي والجانبي: وجه واحد حتى ما يحجب الرؤية من برّه
    const back = mesh(new T.PlaneGeometry(30, 5.6), mat('#F2ECE0'), 0, 2.8, -10, scene); back.castShadow = false;
    const side = mesh(new T.PlaneGeometry(20, 5.6), mat('#E9E0D0'), -15, 2.8, 0, scene); side.rotation.y = Math.PI / 2; side.castShadow = false;
    box(30, 0.24, 0.08, '#CDBFA8', 0, 0.12, -9.96, scene); box(0.08, 0.24, 20, '#CDBFA8', -14.96, 0.12, 0, scene);
    box(30, 0.16, 0.14, '#FBFAF7', 0, 5.62, -9.95, scene); box(0.14, 0.16, 20, '#FBFAF7', -14.95, 5.62, 0, scene);

    // شبابيك تطل على المدينة
    const sky = texture(256, 192, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#9FCDF0'); gr.addColorStop(0.65, '#DDEFFA'); gr.addColorStop(1, '#FBEFD6');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.85)';
      [[60, 45, 18], [82, 39, 24], [106, 47, 16], [188, 68, 14], [205, 64, 19]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
      for (let i = 0; i < 12; i++) {
        const bh = 34 + ((i * 29) % 58), x = i * 22;
        g.fillStyle = i % 2 ? '#9DB6C4' : '#B4C8BE'; g.fillRect(x, h - bh, 19, bh);
        g.fillStyle = 'rgba(255,245,200,.85)';
        for (let y = h - bh + 6; y < h - 6; y += 11) { g.fillRect(x + 4, y, 4, 5); g.fillRect(x + 11, y, 4, 5); }
      }
    });
    const win = (x) => {
      const p = new T.Mesh(new T.PlaneGeometry(3, 2.5), new T.MeshBasicMaterial({ map: sky })); p.position.set(x, 3, -9.97); scene.add(p);
      [[3.2, 0.12, x, 4.3], [3.2, 0.12, x, 1.7], [0.12, 2.7, x - 1.55, 3], [0.12, 2.7, x + 1.55, 3], [0.07, 2.5, x, 3]].forEach(([w, h, px, py]) => box(w, h, 0.12, '#FBFAF7', px, py, -9.93, scene));
      box(3.45, 0.1, 0.26, '#E2D9C9', x, 1.61, -9.87, scene);
    };
    [-5.6, 5.2, 10.4].forEach(win);

    // اسم الشركة والساعة وشاشة العمليات
    textPlane('المكتب', 3.4, 1.05, -1.9, 4.65, -9.94);
    const clock = new T.Group(); clock.position.set(1.9, 4.65, -9.9); scene.add(clock);
    const rim = cyl(0.52, 0.52, 0.08, '#24262A', 0, 0, 0, clock); rim.rotation.x = Math.PI / 2;
    const face = cyl(0.44, 0.44, 0.1, '#FBFAF7', 0, 0, 0, clock); face.rotation.x = Math.PI / 2;
    const hand = (len, w) => { const g = new T.Group(); g.position.z = 0.07; box(w, len, 0.02, '#24262A', 0, len / 2 - 0.03, 0, g); clock.add(g); return g; };
    decor.clockH = hand(0.25, 0.055); decor.clockM = hand(0.36, 0.035);
    box(5.5, 2.75, 0.12, '#1B1D20', 0, 2.4, -9.9, scene);
    const cv = document.createElement('canvas'); cv.width = 768; cv.height = 372;
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    const scr = new T.Mesh(new T.PlaneGeometry(5.3, 2.57), new T.MeshBasicMaterial({ map: tx })); scr.position.set(0, 2.4, -9.83); scene.add(scr);
    decor.board = { cv, tx, counts: [0, 0, 0] };
    drawBoard(); decor.redraw.push(drawBoard);

    buildLounge();
    buildMeeting();
    buildManager();
    buildServers();
    buildReception();
    buildWork();

    [[-14.2, -2.4, 1.1], [-7.2, -9.2, 1.2], [7.7, -9.2, 1], [-14.2, 9.1, 1.15], [14.2, 9.1, 1.1], [14.2, 4.6, 0.9], [-7.4, 9.2, 0.85], [9.4, 4.9, 0.8]].forEach(([x, z, sc]) => plant(x, z, sc));
    if (document.fonts && document.fonts.load) document.fonts.load('800 82px Cairo', 'المكتب').then(() => decor.redraw.forEach((f) => f())).catch(() => {});
  }

  function drawBoard() {
    const b = decor.board; if (!b) return;
    const g = b.cv.getContext('2d'), w = b.cv.width, h = b.cv.height;
    g.fillStyle = '#12161C'; g.fillRect(0, 0, w, h);
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#E8ECF2'; g.font = '800 46px Cairo, sans-serif'; g.fillText('غرفة العمليات', w / 2, 56);
    const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
    [['يشتغلون', '#5B9BFF'], ['ينتظرونك', '#F5A524'], ['بالاستراحة', '#4CC38A']].forEach(([label, color], i) => {
      const x = w - 140 - i * 244;
      g.fillStyle = '#1D232D'; g.beginPath(); g.roundRect(x - 106, 110, 212, 222, 22); g.fill();
      g.fillStyle = color; g.font = '800 112px Cairo, sans-serif'; g.fillText(ar(b.counts[i]), x, 198);
      g.fillStyle = '#C3CAD5'; g.font = '700 32px Cairo, sans-serif'; g.fillText(label, x, 292);
    });
    b.tx.needsUpdate = true;
  }

  function plant(x, z, s) {
    const g = new T.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g);
    cyl(0.34, 0.24, 0.55, '#C0661C', 0, 0.28, 0, g);
    cyl(0.3, 0.3, 0.05, '#5A4030', 0, 0.55, 0, g);
    const leaf = new T.IcosahedronGeometry(1, 1);
    [[0, 1.15, 0, 0.45, '#2B8451'], [-0.28, 0.9, 0.1, 0.32, '#34985F'], [0.3, 0.95, -0.05, 0.34, '#41AD71'], [0.05, 1.55, 0.05, 0.28, '#41AD71']].forEach(([px, py, pz, r, c]) => {
      mesh(leaf, mat(c, { flatShading: true }), px, py, pz, g).scale.setScalar(r);
    });
  }

  function buildMeeting() {
    carpet(-11.4, -6.9, 6.7, 5.5, '#C9D3E4');
    glass(-7.9, -10, -7.9, -3.9); glass(-15, -3.9, -10.9, -3.9); glass(-9.2, -3.9, -7.9, -3.9);
    textPlane('غرفة الاجتماعات', 2.9, 0.56, -12.9, 2.75, -3.85);
    slab(4.2, 0.12, 1.7, 0.8, '#8E6845', -11.4, 0.98, -6.9, scene);
    [-12.6, -10.2].forEach((x) => cyl(0.14, 0.3, 0.94, '#3A4044', x, 0.47, -6.9, scene));
    [-12.7, -11.4, -10.1].forEach((x) => { officeChair(x, -8.25, 0, '#3567CF'); officeChair(x, -5.55, Math.PI, '#3567CF'); });
    [-12.5, -11, -10].forEach((x, i) => box(0.42, 0.025, 0.3, i % 2 ? '#F7F5EF' : '#2F3A3E', x, 1.055, -6.9 + (i - 1) * 0.3, scene));
    // سبورة بيها مخطط
    const wb = new T.Mesh(new T.PlaneGeometry(2.8, 1.6), new T.MeshBasicMaterial({ map: texture(512, 292, (g, w, h) => {
      g.fillStyle = '#FDFDFB'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#2D5FC8'; g.lineWidth = 6; g.beginPath(); g.moveTo(40, 230); g.lineTo(140, 170); g.lineTo(230, 195); g.lineTo(350, 90); g.lineTo(470, 55); g.stroke();
      ['#D97706', '#1F9450', '#6B4FC8'].forEach((c, i) => { g.strokeStyle = c; g.strokeRect(46 + i * 150, 30, 100, 42); });
    }) }));
    wb.position.set(-14.93, 2.6, -6.9); wb.rotation.y = Math.PI / 2; scene.add(wb);
    box(0.06, 1.75, 2.95, '#9AA3A8', -14.98, 2.6, -6.9, scene);
  }

  function buildManager() {
    carpet(11.9, -7, 5.7, 5.3, '#E2CDB4');
    glass(8.8, -10, 8.8, -4.2); glass(8.8, -4.2, 11, -4.2); glass(12.8, -4.2, 15, -4.2);
    textPlane('مكتب المدير', 2.1, 0.52, 13.9, 2.75, -4.15);
    slab(2.9, 0.14, 1.3, 0.14, '#7A5638', 12, 1.04, -6.9, scene);
    box(2.6, 0.82, 0.08, '#664629', 12, 0.56, -6.35, scene);
    [-1.3, 1.3].forEach((dx) => box(0.1, 0.98, 1.1, '#664629', 12 + dx, 0.49, -6.9, scene));
    officeChair(12, -8.15, 0, '#2A2E33');
    const mon = new T.Group(); mon.position.set(12.7, 1.11, -7); mon.rotation.y = -0.7; scene.add(mon);
    box(0.95, 0.6, 0.06, '#24282C', 0, 0.5, 0, mon); box(0.07, 0.24, 0.06, '#3A4044', 0, 0.12, 0, mon);
    textPlane('المدير', 0.95, 0.3, 11.5, 1.27, -6.3, scene, { bg: '#C99D72', fg: '#2A1D10' });
    officeChair(11.2, -5.2, Math.PI + 0.25, '#B4533C'); officeChair(12.9, -5.2, Math.PI - 0.25, '#B4533C');
    // خزانة وكؤوس
    box(0.6, 1.2, 2.4, '#8E6845', 14.55, 0.6, -8.4, scene);
    [-9.1, -8.4, -7.7].forEach((z, i) => { cyl(0.05, 0.09, 0.14, '#D9A62E', 14.5, 1.28, z, scene); cyl(0.14 - i * 0.015, 0.05, 0.22, '#E8B93A', 14.5, 1.46, z, scene); });
  }

  function buildServers() {
    carpet(12.6, 0.2, 4.4, 6, '#AEB8BF');
    glass(10.4, -2.8, 10.4, 0.4); glass(10.4, 2.2, 10.4, 3.2); glass(10.4, 3.2, 15, 3.2); glass(10.4, -2.8, 15, -2.8);
    textPlane('السيرفرات', 1.9, 0.5, 12.7, 2.74, 3.26);
    const led = new T.SphereGeometry(0.036, 8, 6), colors = ['#37E27E', '#5B9BFF', '#37E27E', '#F5A524'];
    [-1.7, 0, 1.7].forEach((z, r) => {
      box(0.95, 2.05, 1.25, '#23272D', 13.6, 1.03, z, scene);
      for (let u = 0; u < 7; u++) {
        box(0.04, 0.19, 1.07, '#343B44', 13.11, 0.3 + u * 0.25, z, scene);
        for (let k = 0; k < 3; k++) {
          const m = new T.MeshBasicMaterial({ color: colors[(u + k + r) % colors.length] });
          const d = new T.Mesh(led, m); d.position.set(13.08, 0.3 + u * 0.25, z - 0.4 + k * 0.13); scene.add(d);
          decor.leds.push({ mesh: d, seed: u * 1.7 + k * 3.1 + r * 5.3 });
        }
      }
    });
  }

  function buildReception() {
    carpet(1.2, 8.2, 7.4, 3.1, '#D8C3C0');
    slab(3.8, 1.05, 0.85, 0.35, '#0F6A66', 1.2, 0.54, 8.1, scene);
    slab(4.05, 0.1, 1.05, 0.4, '#F0E6D4', 1.2, 1.12, 8.1, scene);
    textPlane('الاستقبال', 1.9, 0.52, 1.2, 0.62, 8.54, scene, { bg: '#FBF6EC', fg: '#0B5450' });
    officeChair(1.2, 7.15, 0, '#2F3A3E');
    box(0.7, 0.44, 0.05, '#24282C', 0.3, 1.4, 8, scene); cyl(0.12, 0.09, 0.22, '#C0661C', 2.5, 1.28, 8.15, scene);
    // كراسي انتظار
    [6.3, 7.4, 8.5].forEach((x) => { slab(0.9, 0.34, 0.85, 0.18, '#C97B5A', x, 0.34, 8.7, scene); box(0.9, 0.62, 0.18, '#B96A4B', x, 0.8, 9.1, scene); });
    cyl(0.42, 0.42, 0.07, '#C99D72', 5.1, 0.55, 8.6, scene); cyl(0.07, 0.12, 0.52, '#8E6845', 5.1, 0.27, 8.6, scene);
  }

  function buildWork() {
    carpet(2.1, 1.1, 13.4, 10.2, '#E7DFD0');
    // طابعة وبراد ماي
    box(1.15, 0.85, 0.85, '#D9DCE0', 12.7, 0.43, 6.5, scene); box(1, 0.3, 0.75, '#4A5258', 12.7, 1, 6.5, scene); box(0.6, 0.03, 0.45, '#FFFFFF', 12.7, 1.17, 6.55, scene);
    box(0.62, 1.1, 0.62, '#ECEFF1', 14.1, 0.55, 6.6, scene);
    mesh(new T.CylinderGeometry(0.27, 0.27, 0.65, 20), mat('#8FCBEA', { transparent: true, opacity: 0.75 }), 14.1, 1.44, 6.6, scene);
    // لمبات معلگة فوك المكاتب
    [-1.6, 2.4, 6.4].forEach((x) => {
      cyl(0.012, 0.012, 1.5, '#3A4044', x, 5.0, -4.6, scene).castShadow = false;
      mesh(new T.CylinderGeometry(0.12, 0.45, 0.34, 20, 1, true), mat('#2F3A3E', { side: T.DoubleSide }), x, 4.15, -4.6, scene).castShadow = false;
      ball(0.13, '#FFF2CC', x, 4.04, -4.6, scene).material = mat('#FFF2CC', { emissive: '#FFD98A', emissiveIntensity: 0.9 });
    });
  }

  function buildLounge() {
    const lounge = new T.Group(); lounge.position.set(LX, 0, LZ); scene.add(lounge);
    textPlane('الاستراحة', 1.9, 0.52, -14.93, 3.5, -0.4).rotation.y = Math.PI / 2;
    // رف كتب
    const shelf = new T.Group(); shelf.position.set(-14.75, 2.5, 6.2); shelf.rotation.y = Math.PI / 2; scene.add(shelf);
    const books = ['#3567CF', '#E08A1E', '#28A05C', '#14807A', '#7A7A74', '#B4533C', '#6B4FC8'];
    [0, -0.95].forEach((y, row) => {
      box(2.7, 0.09, 0.4, '#B98E65', 0, y, 0, shelf);
      let x = -1.2;
      for (let i = 0; i < 8; i++) { const w = 0.13 + ((i + row) % 3) * 0.035, h = 0.42 + ((i * 5 + row) % 4) * 0.07; box(w, h, 0.28, books[(i + row * 3) % books.length], x + w / 2, y + 0.045 + h / 2, 0, shelf); x += w + 0.035; }
    });
    const rug = cyl(2.9, 2.9, 0.03, '#CFE0D6', -5.8, 0.02, -1.2, lounge); rug.castShadow = false;
    const inner = cyl(2.4, 2.4, 0.032, '#E4EEE8', -5.8, 0.024, -1.2, lounge); inner.castShadow = false;
    // القنفة
    const s = new T.Group(); s.position.set(-6.1, 0, -4.9); lounge.add(s);
    slab(3.5, 0.34, 1.25, 0.2, '#6F897C', 0, 0.3, 0.05, s);
    [-0.8, 0.8].forEach((x) => slab(1.52, 0.16, 0.95, 0.14, '#94AD9F', x, 0.54, 0.18, s));
    box(3.5, 0.95, 0.3, '#7F988C', 0, 0.9, -0.55, s);
    [-1.83, 1.83].forEach((x) => slab(0.3, 0.62, 1.3, 0.12, '#6F897C', x, 0.52, 0.05, s));
    [[-1.7, -0.45], [1.7, -0.45], [-1.7, 0.55], [1.7, 0.55]].forEach(([x, z]) => cyl(0.06, 0.05, 0.14, '#4A3426', x, 0.07, z, s));
    // طاولة صغيرة
    cyl(0.75, 0.75, 0.09, '#C99D72', -6, 0.5, -2.4, lounge);
    cyl(0.1, 0.16, 0.45, '#8E6845', -6, 0.23, -2.4, lounge);
    cyl(0.1, 0.08, 0.17, '#FFFFFF', -5.75, 0.63, -2.25, lounge);
    box(0.46, 0.06, 0.34, '#2D5FC8', -6.25, 0.58, -2.5, lounge).rotation.y = 0.4;
    // ركن القهوة
    const c = new T.Group(); c.position.set(-8.85, 0, -2.7); c.rotation.y = Math.PI / 2; lounge.add(c);
    box(1.7, 0.95, 0.8, '#B98E65', 0, 0.48, 0, c);
    box(1.8, 0.09, 0.9, '#DDB68C', 0, 1, 0, c);
    box(0.62, 0.7, 0.5, '#2F3A3E', -0.35, 1.4, -0.1, c);
    box(0.4, 0.08, 0.28, '#14161A', -0.35, 1.25, 0.2, c);
    cyl(0.1, 0.08, 0.18, '#FFFFFF', -0.35, 1.14, 0.22, c);
    cyl(0.11, 0.09, 0.2, '#D97706', 0.35, 1.15, 0.1, c); cyl(0.11, 0.09, 0.2, '#1F9450', 0.62, 1.15, -0.05, c);
    for (let i = 0; i < 4; i++) {
      const puff = new T.Mesh(new T.SphereGeometry(0.07, 10, 8), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      puff.position.set(-0.35, 1.3, 0.22); c.add(puff); decor.steam.push(puff);
    }
    // لمبة أرضية
    cyl(0.28, 0.32, 0.07, '#24262A', -8.2, 0.04, -5.2, lounge);
    cyl(0.035, 0.035, 2.2, '#24262A', -8.2, 1.14, -5.2, lounge);
    mesh(new T.CylinderGeometry(0.28, 0.45, 0.46, 20, 1, true), mat('#F6E2B8', { emissive: '#F0C976', emissiveIntensity: 0.25, side: T.DoubleSide }), -8.2, 2.35, -5.2, lounge).castShadow = false;
    const glow = new T.PointLight('#FFD79A', 2.6, 5, 2); glow.position.set(-8.1, 2.2, -4.9); lounge.add(glow);
  }

  // ---------- المكاتب ----------
  function deskSlot(i, n) {
    const cols = n <= 4 ? 2 : n <= 9 ? 3 : 4, rows = Math.max(1, Math.ceil(n / cols));
    const row = Math.floor(i / cols), col = i % cols;
    const colW = 12.4 / cols, gap = Math.min(4.2, 7.6 / Math.max(1, rows - 1));
    return { x: 8.4 - colW * col - colW / 2, z: (rows === 1 ? 0.4 : -1.8) + row * gap, scale: Math.min(1.08, colW / 3.1) };
  }
  function makeDesk(color) {
    const g = new T.Group();
    slab(2.4, 0.12, 1.15, 0.12, '#DDB68C', 0, 1.02, 0, g);
    [[-1.05, -0.42], [1.05, -0.42], [-1.05, 0.42], [1.05, 0.42]].forEach(([x, z]) => cyl(0.06, 0.045, 0.96, '#8E6845', x, 0.48, z, g));
    box(2.05, 0.5, 0.06, '#B98E65', 0, 0.68, 0.46, g);
    // الشاشة بطرف المكتب ومايلة حتى تبين
    const mon = new T.Group(); mon.position.set(0.76, 1.08, -0.02); mon.rotation.y = -1.06; g.add(mon);
    cyl(0.2, 0.22, 0.04, '#3A4044', 0, 0.02, 0, mon);
    box(0.07, 0.28, 0.06, '#3A4044', 0, 0.17, 0, mon);
    box(1, 0.64, 0.07, '#24282C', 0, 0.6, 0, mon);
    const screenMat = new T.MeshStandardMaterial({ color: '#3A4248', emissive: '#000000', roughness: 0.4 });
    const scr = new T.Mesh(new T.PlaneGeometry(0.91, 0.55), screenMat); scr.position.set(0, 0.6, -0.037); scr.rotation.y = Math.PI; mon.add(scr);
    const lampMat = new T.MeshStandardMaterial({ color: '#B5B5AF', emissive: '#000000' });
    mesh(new T.SphereGeometry(0.065, 12, 10), lampMat, 0, 0.6, 0.05, mon);
    // الكيبورد والكوب
    box(0.62, 0.035, 0.24, '#E4E4DF', -0.05, 1.1, -0.3, g);
    cyl(0.095, 0.08, 0.19, color, -0.82, 1.17, -0.05, g);
    const handle = mesh(new T.TorusGeometry(0.058, 0.018, 8, 16), mat(color), -0.92, 1.17, -0.05, g); handle.castShadow = false;
    box(0.42, 0.02, 0.3, '#F7F5EF', -0.4, 1.09, 0.18, g).rotation.y = 0.25;
    // الكرسي
    const chair = new T.Group(); chair.position.set(0, 0, -SEAT_BACK - 0.08); g.add(chair);
    slab(0.72, 0.12, 0.66, 0.18, color, 0, 0.52, 0, chair);
    slab(0.7, 0.78, 0.12, 0.05, color, 0, 1.04, -0.34, chair);
    cyl(0.05, 0.05, 0.42, '#3A4044', 0, 0.28, 0, chair);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; box(0.07, 0.06, 0.36, '#3A4044', Math.sin(a) * 0.17, 0.07, Math.cos(a) * 0.17, chair).rotation.y = a; }
    scene.add(g);
    return { group: g, screenMat, lampMat };
  }

  // ---------- الشخصيات ----------
  function makePerson(a, i) {
    const look = LOOKS[a.id] || LOOK_ORDER[i % LOOK_ORDER.length];
    const sh = SHIRT[a.color] || SHIRT.gray, hairC = HAIR[i % HAIR.length], skin = '#E9B894', pants = '#3A464B';
    const root = new T.Group(), hips = new T.Group(); hips.position.y = STAND_HIP; root.add(hips);
    const torso = new T.Group(); hips.add(torso);
    capsule(0.27, 0.3, sh[0], 0, 0.36, 0, torso).scale.set(1.08, 1, 0.82);
    cyl(0.1, 0.11, 0.12, skin, 0, 0.77, 0, torso);
    const collar = mesh(new T.TorusGeometry(0.12, 0.035, 8, 20), mat(sh[1]), 0, 0.73, 0, torso); collar.rotation.x = Math.PI / 2;

    const head = new T.Group(); head.position.y = 1.06; torso.add(head);
    ball(0.31, skin, 0, 0, 0, head);
    const eyes = [-0.11, 0.11].map((x) => ball(0.036, '#1A1B1E', x, 0.01, 0.29, head));
    [-0.19, 0.19].forEach((x) => { ball(0.045, '#E89A8A', x, -0.08, 0.236, head).scale.z = 0.35; });
    const mouth = mesh(new T.TorusGeometry(0.062, 0.014, 6, 14, Math.PI), mat('#6B3A2A'), 0, -0.105, 0.29, head); mouth.rotation.z = Math.PI;
    [-0.31, 0.31].forEach((x) => ball(0.06, skin, x, -0.02, 0, head));

    const hairColor = look === 'cap' ? sh[1] : hairC;
    const dome = mesh(new T.SphereGeometry(0.335, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.46), mat(hairColor), 0, 0.012, -0.012, head);
    dome.rotation.x = -0.32;
    if (look === 'bun') ball(0.14, hairC, 0, 0.35, -0.1, head);
    if (look === 'curly') [[-0.2, 0.22, 0.08], [0, 0.3, 0.12], [0.2, 0.22, 0.08], [-0.24, 0.18, -0.14], [0.24, 0.18, -0.14], [0, 0.28, -0.16]].forEach(([x, y, z]) => ball(0.13, hairC, x, y, z, head));
    if (look === 'cap') { const v = slab(0.32, 0.035, 0.24, 0.1, sh[1], 0, 0.19, 0.34, head); v.rotation.x = 0.1; ball(0.04, sh[1], 0, 0.34, -0.05, head); }
    if (look === 'glasses' || look === 'bun') {
      [-0.11, 0.11].forEach((x) => mesh(new T.TorusGeometry(0.074, 0.012, 8, 20), mat('#1A1B1E'), x, 0.012, 0.315, head));
      box(0.07, 0.014, 0.014, '#1A1B1E', 0, 0.03, 0.32, head);
    }
    if (look === 'headphones') {
      mesh(new T.TorusGeometry(0.355, 0.032, 8, 28, Math.PI), mat('#1F2124'), 0, 0.01, 0, head);
      [-0.35, 0.35].forEach((x) => { cyl(0.11, 0.11, 0.1, '#1F2124', x, -0.01, 0, head).rotation.z = Math.PI / 2; });
    }

    const arm = (side) => {
      const shoulder = new T.Group(); shoulder.position.set(side * 0.35, 0.6, 0); torso.add(shoulder);
      capsule(0.085, 0.2, sh[1], 0, -0.15, 0, shoulder);
      const elbow = new T.Group(); elbow.position.y = -0.31; shoulder.add(elbow);
      capsule(0.072, 0.18, sh[1], 0, -0.13, 0, elbow);
      ball(0.082, skin, 0, -0.29, 0, elbow);
      return { shoulder, elbow, side };
    };
    const leg = (side) => {
      const hip = new T.Group(); hip.position.set(side * 0.15, 0.02, 0); hips.add(hip);
      capsule(0.11, 0.22, pants, 0, -0.2, 0, hip);
      const knee = new T.Group(); knee.position.y = -0.41; hip.add(knee);
      capsule(0.095, 0.2, pants, 0, -0.18, 0, knee);
      slab(0.19, 0.11, 0.32, 0.08, '#1A1B1E', 0, -0.39, 0.07, knee);
      return { hip, knee };
    };
    const arms = [arm(-1), arm(1)], legs = [leg(-1), leg(1)];
    const hit = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 2.4, 8), new T.MeshBasicMaterial({ visible: false }));
    hit.position.y = 1.1; hit.userData.agentId = a.id; root.add(hit);
    scene.add(root);
    return { root, hips, torso, head, eyes, arms, legs, hit, phase: i * 1.7, path: [], pos: null, home: null, status: 'idle' };
  }

  function makeLabel(id) {
    const el = document.createElement('div'); el.className = 'o3-label';
    el.innerHTML = '<div class="o3-bubble"></div><button type="button" class="o3-tag"><i></i><span></span></button>';
    el.querySelector('.o3-tag').dataset.go = 'agent:' + id;
    el.querySelector('.o3-bubble').dataset.go = 'agent:' + id;
    labels.appendChild(el);
    return el;
  }

  // مسار المشي: نطلع للممر وبعدها ندخل ورا المكاتب
  function route(from, to) {
    const pts = [];
    const lane = (p) => (p.x > AISLE ? p.z - 0.55 : p.z + (p.sit ? 0.75 : 0));
    pts.push({ x: from.x, z: lane(from) });
    if ((from.x > AISLE) !== (to.x > AISLE) || from.x > AISLE) pts.push({ x: AISLE, z: lane(from) }, { x: AISLE, z: lane(to) });
    pts.push({ x: to.x, z: lane(to) }, { x: to.x, z: to.z });
    return pts;
  }

  function sync(list) {
    const seen = new Set(); let lounge = 0;
    list.forEach((a, i) => {
      seen.add(a.id);
      const key = [i, a.color].join('|');
      let p = people.get(a.id), d = desks.get(a.id);
      if (p && p.key !== key) { remove(a.id); p = d = null; }
      if (!p) {
        d = makeDesk((SHIRT[a.color] || SHIRT.gray)[1]); desks.set(a.id, d);
        p = makePerson(a, i); p.key = key; p.label = makeLabel(a.id); people.set(a.id, p);
      }
      const slot = deskSlot(i, list.length);
      d.group.position.set(slot.x, 0, slot.z); d.group.scale.setScalar(slot.scale);
      const screen = SCREEN[a.status];
      d.screenMat.color.set(screen || '#3A4248'); d.screenMat.emissive.set(screen || '#000000'); d.screenMat.emissiveIntensity = 0.75;
      d.lampMat.color.set(screen || '#B5B5AF'); d.lampMat.emissive.set(screen || '#000000');
      d.screen = screen ? a.status : '';

      let goal;
      if (a.status === 'idle') {
        const k = lounge++, base = LOUNGE[k % LOUNGE.length], extra = Math.floor(k / LOUNGE.length) * 0.55;
        goal = { x: base.x + extra, z: base.z + extra, face: base.face, sit: !!base.sit && !extra };
      } else goal = { x: slot.x, z: slot.z - SEAT_BACK * slot.scale, face: 0, sit: true };
      p.status = a.status;
      if (!p.home) { p.home = goal; p.pos = { x: goal.x, z: goal.z }; p.heading = goal.face; p.root.position.set(goal.x, 0, goal.z); p.root.rotation.y = goal.face; }
      else if (Math.abs(p.home.x - goal.x) + Math.abs(p.home.z - goal.z) > 0.01) {
        const from = p.path.length ? { x: p.pos.x, z: p.pos.z } : p.home;
        p.path = route(from, goal); p.home = goal;
      } else p.home = goal;

      // نكتب على الصفحة بس إذا شي تغيّر
      const sig = [a.name, a.bubble, a.status, a.title, a.avatar ? a.avatar.length : 0, a.color].join('|');
      if (p.sig !== sig) {
        p.sig = sig; p.labelDirty = true;
        const tag = p.label.querySelector('.o3-tag');
        tag.querySelector('span').textContent = a.name;
        const ic = tag.querySelector('i');
        if (a.avatar) { ic.style.backgroundImage = 'url("' + String(a.avatar).replace(/["\\\n]/g, '') + '")'; ic.style.backgroundColor = ''; }
        else { ic.style.backgroundImage = ''; ic.style.backgroundColor = (SHIRT[a.color] || SHIRT.gray)[0]; }
        tag.setAttribute('aria-label', a.name + (a.bubble ? ' — ' + a.bubble : ''));
        p.label.title = a.name + (a.title ? ' — ' + a.title : '');
        const b = p.label.querySelector('.o3-bubble');
        b.textContent = a.bubble || ''; b.style.display = a.bubble ? '' : 'none';
        p.label.className = 'o3-label ps-' + a.status;
      }
    });
    for (const id of [...people.keys()]) if (!seen.has(id)) remove(id);
    const counts = [list.filter((a) => a.status === 'running' || a.status === 'chat').length, list.filter((a) => a.status === 'waiting' || a.status === 'error').length, list.filter((a) => a.status === 'idle').length];
    if (decor.boardKey !== counts.join()) { decor.boardKey = counts.join(); decor.board.counts = counts; drawBoard(); }
  }

  function dispose(obj) {
    scene.remove(obj);
    obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  function remove(id) {
    const p = people.get(id), d = desks.get(id);
    if (p) { dispose(p.root); p.label.remove(); people.delete(id); }
    if (d) { dispose(d.group); d.screenMat.dispose(); d.lampMat.dispose(); desks.delete(id); }
  }

  // ---------- الحركة ----------
  function pose(p, t, dt) {
    let walking = false;
    if (p.path.length) {
      let step = WALK_SPEED * dt;
      while (step > 0 && p.path.length) {
        const n = p.path[0], dx = n.x - p.pos.x, dz = n.z - p.pos.z, len = Math.hypot(dx, dz);
        if (len <= step) { p.pos.x = n.x; p.pos.z = n.z; step -= len; p.path.shift(); }
        else { p.pos.x += (dx / len) * step; p.pos.z += (dz / len) * step; p.heading = Math.atan2(dx, dz); step = 0; }
      }
      walking = p.path.length > 0;
    }
    if (!walking) p.heading = p.home.face;
    let turn = p.heading - p.root.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    p.root.rotation.y += turn * Math.min(1, dt * 10);
    p.root.position.set(p.pos.x, 0, p.pos.z);

    const w = t + p.phase, st = p.status, sit = !walking && p.home.sit;
    let hipY = sit ? SIT_HIP : STAND_HIP, lean = 0, headX = 0, headY = Math.sin(w * 0.5) * 0.12, headZ = 0;
    // لكل ذراع: [كتف x، كتف z، كوع x]
    const A = [[0.04, -0.1, -0.15], [0.04, 0.1, -0.15]];
    const L = sit ? [[-1.5, 1.45], [-1.5, 1.45]] : [[0, 0], [0, 0]];

    if (walking) {
      const s = Math.sin(w * 9);
      hipY += Math.abs(Math.cos(w * 9)) * 0.05;
      L[0] = [s * 0.65, Math.max(0, -s) * 0.9]; L[1] = [-s * 0.65, Math.max(0, s) * 0.9];
      A[0] = [-s * 0.55, -0.1, -0.35]; A[1] = [s * 0.55, 0.1, -0.35];
      lean = 0.07; headY = 0;
    } else if (st === 'running' || st === 'chat') {
      const speed = st === 'running' ? 17 : 10;
      A[0] = [-0.62, -0.06, -0.95 + Math.sin(w * speed) * 0.13];
      A[1] = [-0.62, 0.06, -0.95 + Math.sin(w * speed + 2.4) * 0.13];
      lean = 0.12; headX = 0.08 + Math.sin(w * 2.2) * 0.05; headY = Math.sin(w * 0.7) * 0.22;
    } else if (st === 'waiting') {
      A[1] = [0, 2.65 + Math.sin(w * 7) * 0.22, -0.2];
      A[0] = [-0.5, -0.08, -0.9];
      headX = -0.08; headY = 0; headZ = Math.sin(w * 3.5) * 0.07;
      hipY += Math.abs(Math.sin(w * 3.5)) * 0.035;
    } else if (st === 'error') {
      A[0] = [-0.35, -2.3, -2.1]; A[1] = [-0.35, 2.3, -2.1];
      A[0][1] = -2.35; A[1][1] = 2.35;
      lean = 0.2; headX = 0.28; headY = Math.sin(w * 3) * 0.2;
    } else if (sit) {
      A[0] = [-0.45, -0.1, -0.8]; A[1] = [-0.45, 0.1, -0.8];
      lean = st === 'queued' ? 0 : -0.06;
    } else if (Math.sin(w * 0.35) > 0.6) {
      A[1] = [-0.5, 0.15, -1.6 - Math.max(0, Math.sin(w * 1.4)) * 0.5]; headX = -0.06;
    }

    const k = Math.min(1, dt * 12), ease = (o, key, v) => { o[key] += (v - o[key]) * k; };
    ease(p.hips.position, 'y', hipY + (walking ? 0 : Math.sin(w * 2) * 0.008));
    ease(p.torso.rotation, 'x', lean);
    ease(p.head.rotation, 'x', headX); ease(p.head.rotation, 'y', headY); ease(p.head.rotation, 'z', headZ);
    p.arms.forEach((arm, i) => { ease(arm.shoulder.rotation, 'x', A[i][0]); ease(arm.shoulder.rotation, 'z', A[i][1]); ease(arm.elbow.rotation, 'x', A[i][2]); });
    p.legs.forEach((leg, i) => { ease(leg.hip.rotation, 'x', L[i][0]); ease(leg.knee.rotation, 'x', L[i][1]); });
    const blink = (w % 4.3) < 0.12 ? 0.15 : 1;
    p.eyes.forEach((e) => (e.scale.y = blink));
  }

  const v = () => new T.Vector3();
  let tmp;
  function placeLabels() {
    const w = size.w || wrap.clientWidth, h = size.h || wrap.clientHeight, shown = [];
    for (const p of people.values()) {
      p.head.getWorldPosition(tmp); tmp.y += 0.55;
      const dist = camera.position.distanceTo(tmp);
      tmp.project(camera);
      const x = (tmp.x * 0.5 + 0.5) * w, y = (-tmp.y * 0.5 + 0.5) * h;
      const off = tmp.z > 1 || x < -60 || x > w + 60 || y < -20 || y > h + 60;
      p.label.style.visibility = off ? 'hidden' : '';
      p.label.style.zIndex = String(1000 - Math.round(dist * 10) + (p.status === 'waiting' ? 500 : 0));
      if (!off) { if (!p.lw || p.labelDirty) { p.lw = p.label.offsetWidth; p.lh = p.label.offsetHeight; p.labelDirty = false; } shown.push({ el: p.label, x, y, w: p.lw, h: p.lh }); }
    }
    // الأسماء المتراكبة نرفعها فوك بعض حتى تنقرا كلها
    shown.sort((a, b) => b.y - a.y);
    const done = [];
    for (const l of shown) {
      for (let again = true; again;) {
        again = false;
        for (const o of done) {
          if (Math.abs(l.x - o.x) < (l.w + o.w) / 2 && l.y > o.y - o.h && l.y - l.h < o.y) { l.y = o.y - o.h - 3; again = true; }
        }
      }
      l.y = Math.max(l.y, l.h + 4); // ما نخليها تطلع فوك الإطار
      done.push(l);
      l.el.style.transform = 'translate(' + l.x.toFixed(1) + 'px,' + l.y.toFixed(1) + 'px) translate(-50%,-100%)';
    }
  }

  function placeCamera(dt) {
    const k = dt ? Math.min(1, dt * 10) : 1;
    cam.az += (cam.taz - cam.az) * k; cam.pol += (cam.tpol - cam.pol) * k; cam.dist += (cam.tdist - cam.dist) * k;
    // الشاشة الضيقة تحتاج الكاميرا أبعد حتى تبين الغرفة كلها
    const fit = Math.max(1, 1.62 / camera.aspect);
    const r = cam.dist * fit, tx = 0.9, ty = 0.4, tz = 0.2;
    camera.position.set(tx + r * Math.sin(cam.pol) * Math.sin(cam.az), ty + r * Math.cos(cam.pol), tz + r * Math.sin(cam.pol) * Math.cos(cam.az));
    camera.lookAt(tx, ty, tz);
    camera.updateMatrixWorld();
  }

  function frame(ms) {
    if (!wrap.isConnected) { running = false; return; }
    if (!visible || document.hidden) { running = false; return; } // المشهد مو ظاهر: نوقف الرسم
    requestAnimationFrame(frame);
    if (ms - lastT < 1000 / QUAL[quality].fps - 2) return;
    const dt = Math.min(0.25, (ms - lastT) / 1000), t = ms / 1000;
    lastT = ms;
    const t0 = performance.now();
    frameNo++;
    // الظلال ما تتحدث كل إطار، كل ٦ إطارات تكفي
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = frameNo % 6 === 0;
    const now = new Date(), min = now.getMinutes() + now.getSeconds() / 60;
    decor.clockM.rotation.z = -(min / 60) * Math.PI * 2;
    decor.clockH.rotation.z = -(((now.getHours() % 12) + min / 60) / 12) * Math.PI * 2;
    decor.steam.forEach((s, i) => { const f = (t * 0.45 + i / decor.steam.length) % 1; s.position.y = 1.28 + f * 0.75; s.position.x = -0.35 + Math.sin(f * 7 + i) * 0.05; s.scale.setScalar(0.6 + f); s.material.opacity = Math.sin(f * Math.PI) * 0.4; });
    decor.leds.forEach((l) => (l.mesh.visible = Math.sin(t * 3 + l.seed * 2.3) > -0.55));
    for (const p of people.values()) pose(p, t, dt);
    for (const d of desks.values()) if (d.screen) d.screenMat.emissiveIntensity = d.screen === 'running' || d.screen === 'chat' ? 0.7 + Math.sin(t * 5) * 0.15 : 0.55 + Math.abs(Math.sin(t * 3)) * 0.5;
    placeCamera(dt);
    renderer.render(scene, camera);
    placeLabels();
    const cost = performance.now() - t0;
    if (cost > 28) slowFrames++; else if (slowFrames > 0) slowFrames -= 0.25;
    if (slowFrames > 40) { slowFrames = 0; setQuality(quality === 'high' ? 'mid' : 'low'); }
  }

  function resize() {
    if (!wrap.isConnected || !wrap.clientWidth) return;
    const w = wrap.clientWidth, h = Math.round(Math.max(420, Math.min(760, w * 0.64)));
    if (w === size.w && h === size.h) return;
    size = { w, h };
    wrap.style.height = h + 'px';
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    placeCamera(0); renderer.render(scene, camera); placeLabels();
  }

  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects([...people.values()].map((p) => p.hit), false)[0];
    return hit ? hit.object.userData.agentId : null;
  }

  function controls() {
    let drag = null;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    canvas.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, az: cam.taz, pol: cam.tpol, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) { canvas.style.cursor = pick(e) ? 'pointer' : 'grab'; return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      if (!drag.moved) return;
      canvas.style.cursor = 'grabbing';
      cam.taz = clamp(drag.az - dx * 0.006, -0.5, 1.05);
      cam.tpol = clamp(drag.pol - dy * 0.005, 0.45, 1.36);
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; canvas.style.cursor = 'grab';
      if (!d || d.moved) return;
      const id = pick(e);
      if (id && people.has(id)) people.get(id).label.querySelector('.o3-tag').click();
    });
    canvas.addEventListener('pointercancel', () => (drag = null));
    canvas.addEventListener('wheel', (e) => {
      const next = clamp(cam.tdist * Math.exp(e.deltaY * 0.001), 10, 38);
      if (next === cam.tdist) return; // وصلنا الحد، خلي الصفحة تنزل عادي
      e.preventDefault(); cam.tdist = next;
    }, { passive: false });
    wrap.querySelector('.o3-reset').addEventListener('click', () => { cam.taz = HOME.az; cam.tpol = HOME.pol; cam.tdist = HOME.dist; });
  }

  function init(onFail) {
    wrap = document.createElement('div'); wrap.className = 'office3d';
    wrap.innerHTML = '<canvas aria-label="مشهد المكتب"></canvas><div class="o3-labels"></div><div class="o3-hint">اسحب حتى تدوّر · العجلة للتقريب</div><button type="button" class="o3-reset">رجّع الكاميرا</button>';
    canvas = wrap.querySelector('canvas'); labels = wrap.querySelector('.o3-labels');
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(QUAL.high.ratio, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(36, 1.7, 0.5, 120);
    ray = new T.Raycaster(); tmp = v();
    scene.add(new T.HemisphereLight('#FFF8EC', '#B39A7C', 1.9));
    const sun = new T.DirectionalLight('#FFEBC9', 1.7);
    sun.position.set(7, 17, 11); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 17, bottom: -17, near: 1, far: 55 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
    scene.add(sun);
    buildRoom();
    controls();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); failed = true; onFail(); });
    resizeObs = new ResizeObserver(() => resize());
    io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible && !running && wrap.isConnected) { running = true; lastT = performance.now(); requestAnimationFrame(frame); } }, { threshold: 0.05 });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && visible && !running && wrap && wrap.isConnected) { running = true; lastT = performance.now(); requestAnimationFrame(frame); } });
    try { const q = localStorage.getItem('o3q'); if (q && QUAL[q]) quality = q === 'high' ? 'high' : quality; } catch {}
  }

  window.Office3D = {
    setQuality(q) { try { localStorage.setItem('o3q', q); } catch {} setQuality(q); },
    get quality() { return quality; },
    // يرجّع false إذا الحاسبة ما تدعم 3D
    mount(slot, onFail) {
      if (failed || !T) return false;
      try { if (!renderer) init(onFail); } catch (e) { console.error('3D', e); failed = true; return false; }
      slot.appendChild(wrap);
      resizeObs.disconnect(); resizeObs.observe(slot);
      io.disconnect(); io.observe(wrap); size = { w: 0, h: 0 };
      return true;
    },
    update(list) {
      if (!renderer || failed || !wrap.isConnected) return;
      sync(list);
      resize();
      if (!running && visible && !document.hidden) { running = true; lastT = performance.now(); requestAnimationFrame(frame); }
    }
  };
})();
