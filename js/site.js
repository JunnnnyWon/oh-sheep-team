{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
const inView = (el, fn, threshold = .45) => { const o = new IntersectionObserver(e => { if (e[0].isIntersecting) { o.disconnect(); fn(); } }, { threshold }); o.observe(el); };

/* ---------- 바리깡: 구역 하나에서 포인터를 따라다니며 깎는다 ---------- */
const clipper = $('.clipper');
function clipAt(host, x, y, dx, dy, k = .25) {
  if (clipper.parentNode !== host) host.append(clipper);
  if (Math.hypot(dx, dy) > 1.5) {
    const to = Math.atan2(dy, dx) * 180 / Math.PI + 90; let d = ((to - clipAt.a) % 360 + 540) % 360 - 180; clipAt.a += d * k;
  }
  clipper.classList.remove('park'); clipper.classList.add('on'); clipper.style.transform = `translate(${x}px,${y}px) rotate(${clipAt.a}deg)`;
}
clipAt.a = -38;
function shearWith(host, wool, busy = () => false) {
  let px = null, py = null; const R = () => innerWidth > 820 ? 60 : 44;
  const at = e => { const b = host.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  host.addEventListener('pointermove', e => {
    if (busy()) { px = null; return; }
    const [x, y] = at(e); if (px === null) { px = x; py = y; }
    if (e.target.closest('a,button')) clipper.classList.remove('on'); else clipAt(host, x, y, x - px, y - py);
    wool.shear(px, py, x, y, R()); px = x; py = y;
  });
  host.addEventListener('pointerdown', e => { if (busy() || e.target.closest('a,button')) return; [px, py] = at(e); wool.shear(px, py, px, py, R()); });
  const off = () => { px = null; }; host.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') off(); }); host.addEventListener('pointercancel', off);
  host.addEventListener('pointerleave', () => { off(); if (host.classList.contains('live')) clipper.classList.remove('on'); });
}

/* ---------- 첫 화면 ---------- */
{
  const hero = $('.hero'), canvas = $('#wool'), tools = $('.tools'), strip = $('#strip'), count = $('#count'), burst = $('.burst');
  $('#star').setAttribute('d', 'M' + Array.from({ length: 36 }, (_, i) => { const a = i / 36 * Math.PI * 2, r = i % 2 ? 78 + (i * 7 % 5) : 100 + (i * 13 % 9); return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; }).join('L') + 'Z');
  let run = 0, dead = false;
  const wool = createWool(canvas, { spill: 96, still: calm, onlost: () => { dead = true; run++; tools.hidden = $('#again').hidden = true; hero.classList.remove('live', 'woolly'); clipper.classList.remove('on'); } });
  if (!wool) { canvas.remove(); $('#again').hidden = true; }
  else {
    let busy = true, bald = false, mine = false, base = 0;
    tools.hidden = false;
    const box = el => { const a = hero.getBoundingClientRect(), b = el.getBoundingClientRect(); return { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }; };
    const words = () => [...$$('h1 span').map(box), box($('.who'))];
    const faces = () => $$('.flock img').map(box).map(b => ({ x: b.x + b.w * .18, y: b.y + b.h * .14, w: b.w * .64, h: b.h * .8 }));
    // 털이 다 자랄 때까지 기다린다. 화면이 너무 느리게 그려지면 false
    const grown = async () => { const t = performance.now(); let n = 0, s = 0; while (s < 200 || (!wool.grown && s < 1500)) { await new Promise(requestAnimationFrame); n++; s = performance.now() - t; } return n / s > .014; };
    const open = () => { for (const b of words()) wool.clearRect(b.x, b.y, b.w, b.h, 4); for (const b of faces()) wool.clearRect(b.x, b.y, b.w, b.h, 0); };
    const HINT = count.textContent;
    wool.onchange = () => {
      const n = busy ? 0 : wool.count - base; count.textContent = n > 0 ? `내가 깎은 털 ${n.toLocaleString('ko-KR')}뭉치` : HINT;
      if (mine && !bald && !busy && wool.ratio > .84) goBald();
    };
    function goBald() {
      bald = true; const c = box($('h1')); wool.stripAll(c.x + c.w / 2, c.y + c.h / 2);
      burst.classList.remove('go'); void burst.offsetWidth; burst.classList.add('go'); strip.textContent = '털 다시 기르기';
    }
    // 바리깡이 글자 두 줄과 얼굴 줄을 한 번에 지나간다
    async function pass(me) {
      const lines = $$('h1 span').map(box), rows = []; for (const f of faces()) { const r = rows.find(q => Math.abs(q.y - f.y) < f.h * .6); if (r) { r.x2 = Math.max(r.x2, f.x + f.w); r.x = Math.min(r.x, f.x); } else rows.push({ x: f.x, x2: f.x + f.w, y: f.y, h: f.h }); }
      const who = box($('.who')), legs = lines.map((b, i) => ({ x: b.x - 40, x2: i === 1 && who.y < b.y + b.h ? who.x + who.w + 20 : b.x + b.w + 40, y: b.y + b.h * .5, r: b.h * .56 }));
      if (who.y > lines[1].y + lines[1].h - 8) legs.push({ x: who.x - 30, x2: who.x + who.w + 30, y: who.y + who.h / 2, r: who.h * .62 });
      for (const r of rows) legs.push({ x: r.x - 20, x2: r.x2 + 20, y: r.y + r.h * .5, r: r.h * .56 });
      const pts = []; legs.forEach((l, i) => { const f = i % 2 ? [l.x2, l.x] : [l.x, l.x2]; pts.push([f[0], l.y, l.r], [f[1], l.y, l.r]); });
      const total = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0), time = 1750; let i = 0, left = 0, last = performance.now(), [x, y] = pts[0];
      await new Promise(done => { const step = now => {
        if (me !== run) return done(); let go = (now - last) / time * total; last = now;
        while (go > 0 && i < pts.length - 1) {
          const q = pts[i + 1], d = Math.hypot(q[0] - x, q[1] - y), m = Math.min(go, d || 0), nx = d ? x + (q[0] - x) / d * m : q[0], ny = d ? y + (q[1] - y) / d * m : q[1];
          wool.shear(x, y, nx, ny, i % 2 ? 60 : q[2]); clipAt(hero, nx, ny, nx - x, ny - y, .3); x = nx; y = ny; go -= m; if (d - m < .5) i++; if (!d) break;
        }
        i < pts.length - 1 ? requestAnimationFrame(step) : done();
      }; requestAnimationFrame(step); });
      if (me !== run) return; open(); busy = false;
      // 할 일을 마치면 남은 털 위에 내려놓는다
      const f = box($('.flock')), b = hero.getBoundingClientRect(); clipper.classList.add('park');
      const end = box($('.flock li:last-child img')), low = box(tools);
      const short = innerHeight <= 620, side = innerWidth > 820 || (innerHeight < 700 && innerWidth >= 600);
      const [cx, cy, turn] = side ? [b.width * (short ? .95 : .93), short || innerWidth <= 820 ? low.y - 24 : Math.max(f.y - 96, low.y + low.h + 30), 38]
        : [Math.min(end.x + end.w + 30, b.width - 48), Math.min(end.y + end.h * .3, b.height - 116), -8];
      clipAt.a = turn; clipper.style.transform = `translate(${cx}px,${cy}px) rotate(${turn}deg)`;
    }
    // 털이 다 자라면 한 번 깎는다. 도중에 버튼을 누르거나 창 크기가 바뀌면 run이 달라져서 멈춘다
    async function intro(limit) {
      const me = ++run; busy = true; clipper.classList.remove('on');
      const skip = () => { if (me === run) { stop(); reveal(); } }, late = setTimeout(skip, limit);
      const smooth = await grown(); if (!smooth) skip();
      if (me === run) await pass(me); clearTimeout(late); if (me === run) ready();
    }
    const ready = () => { busy = false; base = wool.count; if (!calm) hero.classList.add('live'); };
    const reveal = () => { wool.instant(() => bald ? wool.stripAll() : open()); base = wool.count; wool.onchange(); };
    const again = () => { if (dead) return; busy = true; bald = false; mine = false; base = 0; strip.textContent = '홀딱 깎기'; wool.regrow(); if (calm) { reveal(); ready(); } else intro(4500); };
    const stop = () => { run++; clipper.classList.remove('on', 'park'); clipper.style.transform = ''; ready(); };
    strip.addEventListener('click', () => { if (bald) return again(); stop(); goBald(); });
    window.shaveAgain = again;
    hero.addEventListener('pointermove', () => { if (!busy) mine = true; }, { passive: true });
    shearWith(hero, wool, () => busy || dead);
    const fonts = Promise.race([document.fonts.load('40px "Bagel Fat One"', '양의 탈을 쓴 일곱 명'), wait(1600)]), pics = Promise.race([Promise.all($$('.flock img').map(i => i.decode().catch(() => 0))), wait(1600)]);
    Promise.all([fonts, pics]).then(async () => {
      if (dead) return; wool.start(); hero.classList.add('woolly'); if (bald) reveal(); else if (calm) { reveal(); ready(); } else intro(Math.max(0, 5500 - performance.now()));
    });
    // 글꼴이 늦게 와서 글자 자리가 바뀌거나 창 크기가 바뀌면 다시 비켜 준다
    document.fonts.ready.then(() => { if (!busy && !bald && !mine && !dead) reveal(); });
    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (dead || wool.fits) return; stop(); wool.resize(); reveal(); }, 160); }).observe(hero);
  }
}

/* ---------- 탈과 털 ---------- */
{
  const g = $('#glyph'), set = v => { g.dataset.wool = v ? 1 : 0; g.setAttribute('aria-label', v ? '지금은 털. 누르면 탈' : '지금은 탈. 누르면 털'); };
  set(true); if (!calm) { set(false); inView(g, () => setTimeout(() => set(true), 650), .7); }
  g.addEventListener('click', () => set(g.dataset.wool !== '1'));
}

/* ---------- 양 달리기: 게임 코드의 속도 그대로 ---------- */
{
  const LIGHT = 760, HEAVY = 390, FULL = 20, ROLL = 12;
  const speed = w => LIGHT + (HEAVY - LIGHT) * Math.min(1, w / FULL);
  const c = $('#race'), g = c.getContext('2d'), btn = $('#steal'), said = $('#said'), rows = [$('#lane0 span'), $('#lane1 span')], laws = $$('.laws li');
  const tool = $$('#clip path').map(p => [new Path2D(p.getAttribute('d')), p.getAttribute('fill') || p.parentNode.getAttribute('fill'), p.getAttribute('stroke') || p.parentNode.getAttribute('stroke')]);
  const sheep = [{ w: 0, s: 0, x: .12, ph: 0, hop: 0 }, { w: FULL, s: FULL, x: .3, ph: 1, hop: 0 }];
  let from = 1, snip = null, W = 0, H = 0, D = 1, bits = [], word = null, seen = false, last = 0;
  const label = () => rows.forEach((el, i) => el.textContent = `털 ${sheep[i].w}뭉치, 속도 ${Math.round(speed(sheep[i].w))}, ${sheep[i].w >= ROLL ? '구르기' : '발차기'}`);
  const size = () => { D = Math.min(2, devicePixelRatio || 1); W = c.clientWidth; H = c.clientHeight; c.width = W * D; c.height = H * D; };
  // 몸에 붙는 털 자리: 처음 두른 순서대로 겉으로 커진다
  const spots = Array.from({ length: FULL * 2 }, (_, i) => { const a = i * 2.39996, r = Math.sqrt((i + .5) / (FULL * 2)); return [Math.cos(a) * r, Math.sin(a) * r, i % 4, .8 + (i * 37 % 10) / 22]; }).sort((a, b) => a[1] - b[1]);
  function body(x, y, u, k) {
    const tuft = woolSprites(), fat = k.s / FULL, bw = u * (.56 + fat * .5), bh = u * (.4 + fat * .5), hop = Math.abs(Math.sin(k.ph)) * u * (.16 - fat * .08), by = y - u * .5 - bh * .72 - hop;
    g.fillStyle = 'rgba(38,84,10,.34)'; g.beginPath(); g.ellipse(x, y, bw * 1.15, u * .13, 0, 0, 7); g.fill();
    g.lineCap = 'round'; g.lineWidth = u * .17; g.strokeStyle = '#4A3946';
    for (const [lx, o] of [[-.5, 0], [-.2, 2.6], [.28, 3.5], [.56, .8]]) { const s = Math.sin(k.ph * 2 + o); g.beginPath(); g.moveTo(x + lx * bw, by + bh * .55); g.lineTo(x + lx * bw + s * u * .24, y - Math.max(0, Math.cos(k.ph * 2 + o)) * u * .2 - u * .06); g.stroke(); }
    g.fillStyle = '#F78BA2'; g.beginPath(); g.ellipse(x, by, u * .58, u * .42, 0, 0, 7); g.fill();
    g.fillStyle = '#FFB4C2'; g.beginPath(); g.ellipse(x - u * .03, by - u * .07, u * .5, u * .32, 0, 0, 7); g.fill();
    if (k.w === 0) { g.strokeStyle = '#E8708A'; g.lineWidth = u * .025; for (const [a, b] of [[-.3, -.05], [.02, .1], [-.12, .2], [.24, -.08]]) { g.beginPath(); g.moveTo(x + a * u, by + b * u); g.lineTo(x + (a + .06) * u, by + (b - .05) * u); g.stroke(); } }
    const n = Math.round(k.s * 2); for (const [sx, sy, kind, z] of spots.filter((_, i) => (i * 23 % (FULL * 2)) < n)) { const r = u * (.25 + fat * .1) * z; g.drawImage(tuft[kind], x + sx * bw - r, by + sy * bh - r, r * 2, r * 2); }
    // 머리
    const hx = x + bw * .86 + u * .16, hy = by - bh * .42 - u * .06, tilt = Math.sin(k.ph * 2) * .05; g.save(); g.translate(hx, hy); g.rotate(tilt);
    for (const s of [-1, 1]) { g.save(); g.translate(s * u * .32, -u * .02); g.rotate(s * (.5 + Math.sin(k.ph * 2) * .16)); g.fillStyle = '#4A3946'; g.beginPath(); g.ellipse(s * u * .13, 0, u * .21, u * .1, 0, 0, 7); g.fill(); g.fillStyle = '#EE8AA4'; g.beginPath(); g.ellipse(s * u * .14, u * .02, u * .14, u * .055, 0, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = '#FBE7DD'; g.beginPath(); g.ellipse(0, u * .04, u * .33, u * .29, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(247,130,146,.45)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(u * (.05 + s * .2), u * .13, u * .07, u * .045, 0, 0, 7); g.fill(); }
    for (const s of [-1, 1]) { const ex = u * (.05 + s * .135); g.fillStyle = '#33283B'; g.beginPath(); g.ellipse(ex, u * .02, u * .062, k.w ? u * .055 : u * .07, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + u * .02, 0, u * .018, 0, 7); g.fill(); }
    g.strokeStyle = '#7A3B49'; g.lineWidth = u * .028; g.beginPath(); g.moveTo(-u * .02, u * .15); g.quadraticCurveTo(u * .02, u * .2, u * .05, u * .15); g.quadraticCurveTo(u * .08, u * .2, u * .12, u * .15); g.stroke();
    if (k.w) for (const [a, b, r, i] of [[-.2, -.2, .17, 0], [.2, -.2, .17, 1], [0, -.27, .2, 2]]) g.drawImage(tuft[i], u * (a - r), u * (b - r), u * r * 2, u * r * 2);
    else { g.strokeStyle = '#4A3946'; g.lineWidth = u * .03; g.beginPath(); g.moveTo(0, -u * .24); g.quadraticCurveTo(u * .1, -u * .42, -u * .04, -u * .42); g.stroke(); }
    g.restore();
    return [x, by];
  }
  function draw() {
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); const lane = H / 2, u = Math.min(lane * .41, 92);
    g.fillStyle = '#8CC631'; g.fillRect(0, lane * .28, W, lane * .72); g.fillRect(0, lane * 1.28, W, lane * .72);
    g.fillStyle = '#7FB827'; for (let x = 0; x < W; x += 160) { g.fillRect(x, lane * .28, 80, lane * .72); g.fillRect(x + 80, lane * 1.28, 80, lane * .72); }
    sheep.forEach((k, i) => { [k.px, k.py] = body(k.x * (W + u * 4) - u * 2, lane * (i + 1) - u * .16, u, k); });
    for (const b of bits) { g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.drawImage(woolSprites()[b.k], -b.s, -b.s, b.s * 2, b.s * 2); g.restore(); }
    if (snip) {
      const k = sheep[snip.i], t = snip.t / .42, z = u * 1.5 / 200; g.save(); g.translate(k.px + (t * 2.1 - 1) * u, k.py - u * (.25 + Math.sin(t * 3.1) * .5)); g.rotate(1.25 + t * .5); g.scale(z, z); g.translate(-45, -20); g.lineWidth = 5; g.lineJoin = g.lineCap = 'round';
      for (const [p, f, s] of tool) { if (f !== 'none') { g.fillStyle = f; g.fill(p); } if (s) { g.strokeStyle = s; g.stroke(p); } } g.restore();
    }
    if (word) { const t = word.t; g.save(); g.translate(Math.max(110, Math.min(W - 110, word.x)), word.y); g.rotate(-.1); const z = Math.min(1, t * 7) * (1 + Math.max(0, .25 - t)); g.scale(z, z); g.globalAlpha = Math.min(1, (1.3 - t) * 4); g.font = `400 ${u * .82}px "Bagel Fat One"`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = u * .2; g.strokeStyle = '#E8483A'; g.strokeText('홀딱!!', 0, 0); g.fillStyle = '#fff'; g.fillText('홀딱!!', 0, 0); g.restore(); }
  }
  function tick(now) {
    if (!seen) return; const dt = Math.min(.04, (now - last) / 1000); last = now;
    for (const k of sheep) { const v = speed(k.w); k.x += v / LIGHT * dt / (W > 820 ? 3.6 : 2.6); if (k.x > 1) k.x -= 1; k.ph += dt * v / 62; k.s += (k.w - k.s) * Math.min(1, dt * 9); }
    for (const b of bits) { b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; } bits = bits.filter(b => b.y < H + 60);
    if (word && (word.t += dt) > 1.3) word = null; if (snip && (snip.t += dt) > .42) snip = null; draw(); requestAnimationFrame(tick);
  }
  btn.addEventListener('click', () => {
    const a = sheep[from], b = sheep[1 - from]; a.w -= 4; b.w += 4; if (!calm) snip = { i: from, t: 0 };
    laws.forEach((l, i) => l.classList.toggle('on', i === (!a.w ? 2 : a.w < ROLL ? 1 : 0)));
    if (!calm) for (let i = 0; i < 9; i++) bits.push({ x: a.px + (Math.random() - .5) * 60, y: a.py, vx: (Math.random() - .5) * 420, vy: -220 - Math.random() * 260, r: 0, vr: (Math.random() - .5) * 9, k: i % 4, s: 12 + Math.random() * 12 });
    let msg = `${from ? '아래쪽' : '위쪽'} 양의 털 네 뭉치를 뺏었습니다.`;
    if (!a.w) { word = { x: a.px, y: a.py - 20, t: 0 }; msg = '홀딱! 다섯 번 깎여서 털이 하나도 없습니다.'; from = 1 - from; }
    label(); said.textContent = msg + ' ' + rows.map((r, i) => (i ? '아래쪽 ' : '위쪽 ') + r.textContent).join('. ');
    if (calm) { sheep.forEach(k => { k.s = k.w; k.x = .1 + speed(k.w) / LIGHT * .62; }); word = null; draw(); }
  });
  label(); const boot = () => { size(); if (calm) sheep.forEach(k => { k.x = .1 + speed(k.w) / LIGHT * .62; }); draw(); };
  document.fonts.ready.then(boot); boot(); new ResizeObserver(boot).observe(c);
  new IntersectionObserver(e => { const on = e[0].isIntersecting; if (on && !seen && !calm) { seen = true; last = performance.now(); requestAnimationFrame(tick); } else if (!on) seen = false; }).observe(c);
}

/* ---------- 스케치와 화면 ---------- */
{
  const r = $('#wipe'), b = $('.compare'), put = () => { b.style.setProperty('--x', r.value + '%'); r.setAttribute('aria-valuetext', `스케치 ${r.value}퍼센트`); };
  let mine = false; r.addEventListener('input', () => { mine = true; put(); }); put();
  // 처음 보일 때 바리깡이 한 번 지나가며 움직일 수 있다는 것을 알린다
  if (!calm) inView(b, () => { const t0 = performance.now() + 350, go = now => { if (mine) return; const t = Math.max(0, Math.min(1, (now - t0) / 1100)), e = 1 - Math.pow(1 - t, 3); r.value = 78 - 24 * e; put(); if (t < 1) requestAnimationFrame(go); }; requestAnimationFrame(go); }, .5);
}

/* ---------- 시험판 ---------- */
{
  const li = $$('.tests li'), pick = x => li.forEach(l => { l.classList.toggle('on', l === x); $('button', l).setAttribute('aria-pressed', l === x); });
  li.forEach(l => { $('button', l).addEventListener('click', () => pick(l)); l.addEventListener('pointerenter', e => e.pointerType === 'mouse' && pick(l)); $('button', l).addEventListener('focus', () => pick(l)); });
}

/* ---------- 마지막: 깎아도 다시 자란다 ---------- */
{
  let dead = false; const end = $('.end'), wool = createWool($('#regrow'), { from: .6, regrow: 2.2, still: calm, onlost: () => { dead = true; end.classList.remove('live', 'woolly'); clipper.classList.remove('on'); } });
  if (!wool) $('#regrow').remove();
  else { inView(end, () => { wool.start(); if (dead) return; end.classList.add('woolly'); if (!calm) end.classList.add('live'); }, .25); shearWith(end, wool, () => dead); let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (!dead && !wool.fits) { wool.resize(); wool.instant(() => {}); } }, 200); }).observe(end); }
  $('#again').addEventListener('click', () => { scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); setTimeout(() => window.shaveAgain?.(), calm ? 0 : 700); });
  const { email = '', links = [], seventh = '', words = {} } = window.SITE || {}, box = $('#contact');
  if (email || links.length) box.append(Object.assign(document.createElement('span'), { textContent: '같이 놀고 싶은 분, 할 말 있는 분은 여기로' }));
  for (const l of [...(email ? [{ name: email, url: 'mailto:' + email }] : []), ...links]) {
    if (!/^(https?:|mailto:)/i.test(l.url)) continue; const a = document.createElement('a'); a.href = l.url; a.textContent = l.name; box.append(a); }
  // 이름과 한마디: config.js에 적은 것만 나타난다
  $$('.people li').forEach(li => { const w = words[li.matches('.seventh') ? '일곱 번째' : $('h3', li).textContent]; if (w) $('div', li).append(Object.assign(document.createElement('p'), { className: 'word', textContent: w })); });
  if (seventh) {
    const h = $('.seventh h3'); h.textContent = $('.flock li:nth-child(4) b').textContent = $('#last').textContent = seventh; h.nextElementSibling.textContent = '코드와 기획';
  }
}
}
