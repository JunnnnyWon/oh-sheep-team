// 양털: WebGL2로 털 뭉치 수천 개를 그리고, 바리깡이 지나간 자리를 깎습니다. 라이브러리는 쓰지 않습니다.
// 쓰는 법: const w = createWool(canvas, { spill, from, regrow, still }); if (w) w.start();
//   spill 아래 구역으로 넘치는 높이(px), from 털이 시작되는 높이(0~1), regrow 깎인 털이 다시 자라는 시간(초), still 움직임 없이 그리기
{
const TAU = Math.PI * 2;

const VS_FULL = `#version 300 es
in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;

// 털 뭉치 한 개의 모양을 미리 구워 둔다: rg=방향, b=그늘, a=윤곽
const FS_BAKE = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform float seed;
float h1(float n){ return fract(sin(n*127.1+seed*311.7)*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  float a=fract(sin(dot(i,vec2(41.3,289.1)))*43758.5), b=fract(sin(dot(i+vec2(1,0),vec2(41.3,289.1)))*43758.5),
        c=fract(sin(dot(i+vec2(0,1),vec2(41.3,289.1)))*43758.5), d=fract(sin(dot(i+vec2(1,1),vec2(41.3,289.1)))*43758.5);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
void main(){
  vec2 p=v*1.08; float top=-1., second=-1.; vec3 N=vec3(0,0,1); float cover=-1.;
  for(int i=0;i<17;i++){
    float k=float(i), ang, rad, r, cz;
    if(i==0){ ang=0.; rad=0.; r=.56; cz=.34; }
    else if(i<8){ ang=(k+h1(k)*.55)*6.2832/7.; rad=.36+.08*h1(k+20.); r=.36+.07*h1(k+40.); cz=.24; }
    else { ang=(k+h1(k)*.6)*6.2832/9.+.3; rad=.62+.05*h1(k+20.); r=.27+.07*h1(k+40.); cz=.0; }
    vec2 d=p-vec2(cos(ang),sin(ang))*rad; float q=r*r-dot(d,d);
    cover=max(cover,(r-length(d))/.035);
    if(q>0.){ float z=sqrt(q), h=cz+z; if(h>top){ second=top; top=h; N=vec3(d,z)/r; } else second=max(second,h); }
  }
  float crease=smoothstep(0.,.17,top-second);
  float curl=n2(p*9.+seed*7.)-.5, curl2=n2(p*21.+seed*3.)-.5;
  N=normalize(N+vec3(curl*.34+curl2*.2, (n2(p*9.3+31.+seed)-.5)*.34+curl2*.2, 0.));
  float shade=clamp(.42+.4*top,0.,1.)*mix(.72,1.,crease);
  float al=clamp(cover,0.,1.);
  o=vec4(N.xy*.5+.5,shade,al);
}`;

const VS = `#version 300 es
in vec2 a; in vec4 i0; in vec4 i1; // x y r rot | kind tint lift fade
uniform vec2 size; uniform float shadow, time;
out vec2 uv; out vec2 cs; out float tint, fade; flat out int kind; out vec2 q;
void main(){
  float r=i0.z; vec2 c=i0.xy; float s=sin(i0.w), k=cos(i0.w);
  if(shadow>.5){ c+=vec2(5.,11.)*(.6+i1.z*3.); r*=1.28+i1.z*.5; }
  vec2 p=a*r; if(shadow<.5) p=vec2(p.x*k-p.y*s,p.x*s+p.y*k);
  vec2 w=(c+p)/size*2.-1.; gl_Position=vec4(w.x,-w.y,0.,1.);
  uv=a*.5+.5; q=a; cs=vec2(k,s); tint=i1.y; fade=i1.w*(1.-.6*i1.z*shadow); kind=int(i1.x+.5);
}`;

const FS = `#version 300 es
precision highp float; in vec2 uv; in vec2 q; in vec2 cs; in float tint, fade; flat in int kind; out vec4 o;
uniform sampler2D atlas; uniform float shadow; uniform vec3 cLight, cMid, cDeep;
void main(){
  if(shadow>.5){ float d=length(q); float a=smoothstep(1.,.25,d)*.2*fade; o=vec4(vec3(.52,.10,.22)*a,a); return; }
  vec2 t=clamp(uv,.012,.988)*.5+vec2(float(kind&1),float(kind>>1))*.5;
  vec4 m=texture(atlas,t); if(m.a<.01) discard;
  vec2 n=m.rg*2.-1.; n=vec2(n.x*cs.x-n.y*cs.y, n.x*cs.y+n.y*cs.x);
  float nz=sqrt(max(0.,1.-dot(n,n)));
  float l=dot(vec3(n,nz),normalize(vec3(-.48,-.72,.62)))*.5+.5;
  float s=l*m.b*1.18; s=mix(s,s*.72,tint);
  vec3 c=mix(cDeep,cMid,smoothstep(.12,.46,s)); c=mix(c,cLight,smoothstep(.42,.78,s));
  float a=m.a*fade; o=vec4(c*a,a);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    gl.attachShader(p, o);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

function bakeAtlas(gl, quad) {
  const S = 512, tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const p = program(gl, VS_FULL, FS_BAKE); gl.useProgram(p); gl.disable(gl.BLEND);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); const a = gl.getAttribLocation(p, 'a');
  gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  for (let i = 0; i < 4; i++) {
    gl.viewport((i & 1) * S / 2, (i >> 1) * S / 2, S / 2, S / 2);
    gl.uniform1f(gl.getUniformLocation(p, 'seed'), 1.7 + i * 2.31); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

const COLORS = { light: [1, .992, .972], mid: [.957, .902, .888], deep: [.79, .60, .635] };

// 공통 그리기 장치. 목록(Float32Array, 한 뭉치에 8칸)을 받아 그린다.
function painter(canvas, opt = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opt.keep });
  if (!gl) return null;
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  let tex, p; try { tex = bakeAtlas(gl, quad); p = program(gl, VS, FS); } catch (e) { console.warn('양털 셰이더를 만들지 못했습니다', e); return null; }
  const L = n => gl.getAttribLocation(p, n), U = n => gl.getUniformLocation(p, n);
  const inst = gl.createBuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(L('a')); gl.vertexAttribPointer(L('a'), 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  for (const [k, n] of ['i0', 'i1'].entries()) { gl.enableVertexAttribArray(L(n)); gl.vertexAttribPointer(L(n), 4, gl.FLOAT, false, 32, k * 16); gl.vertexAttribDivisor(L(n), 1); }
  gl.useProgram(p); const uSize = U('size'), uShadow = U('shadow');
  gl.uniform3fv(U('cLight'), COLORS.light); gl.uniform3fv(U('cMid'), COLORS.mid); gl.uniform3fv(U('cDeep'), COLORS.deep);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return {
    gl,
    draw(data, count, w, h, shadowCount = count) {
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (!count) return;
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 8), gl.DYNAMIC_DRAW);
      gl.uniform2f(uSize, w, h);
      if (shadowCount) { gl.uniform1f(uShadow, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shadowCount); }
      gl.uniform1f(uShadow, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    },
  };
}

// 다른 곳(양 그림, 일곱 번째 사람)에서 쓰는 낱개 털 그림 네 장
let sprites;
window.woolSprites = () => {
  if (sprites) return sprites;
  const S = 160, c = document.createElement('canvas'); c.width = S * 4; c.height = S;
  const p = painter(c, { keep: true });
  if (p) { const d = new Float32Array(32); for (let i = 0; i < 4; i++) d.set([S * (i + .5), S / 2, S * .47, 0, i, 0, 0, 1], i * 8); p.draw(d, 4, S * 4, S, 0); }
  sprites = Array.from({ length: 4 }, (_, i) => {
    const o = document.createElement('canvas'); o.width = o.height = S; const g = o.getContext('2d');
    if (p) g.drawImage(c, S * i, 0, S, S, 0, 0, S, S);
    else for (let k = 0; k < 9; k++) {
      const a = k * TAU / 8, m = k === 8 ? 0 : S * .24, x = S / 2 + Math.cos(a + i) * m, y = S / 2 + Math.sin(a + i) * m, r = S * (k === 8 ? .3 : .2);
      const f = g.createRadialGradient(x - r * .4, y - r * .5, r * .1, x, y, r * 1.1); f.addColorStop(0, '#fffdf8'); f.addColorStop(.6, '#f4e6e2'); f.addColorStop(1, '#dcb4bd');
      g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    return o;
  });
  p?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  return sprites;
};

window.createWool = (canvas, opt = {}) => {
  const paint = painter(canvas); if (!paint) return null;
  const ON = 0, FLY = 1, REST = 2, GONE = 3;
  let W = 0, H = 0, puffs = [], cells = new Map(), CELL = 60, buf = new Float32Array(0), pile = [], floor = 0, total = 0, cut = 0;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const api = { onchange: null, get ratio() { return total ? cut / total : 0; }, get count() { return cut; }, get fits() { return !puffs.length || (canvas.clientWidth === W && canvas.clientHeight === H); }, get grown() { return puffs.every(p => p.st !== ON || p.g >= 1); } };
  const key = (x, y) => Math.floor(x / CELL) + ':' + Math.floor(y / CELL);

  function build(grown) {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    W = w; H = h; floor = h - (opt.spill ? 46 : 0);
    const dpr = Math.min(devicePixelRatio || 1, W > 900 ? 1.5 : 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    seed = 7; puffs = []; cells.clear(); cut = 0;
    const R = Math.max(25, Math.min(44, 17 + W * .0175)), step = R * 1.02;
    pile = new Float32Array(Math.ceil(W / 24) + 1);
    // 아래층은 촘촘하고 어둡게, 위층은 크고 밝게
    for (const [layer, sc, tint, gap] of [[0, .96, .75, 1], [1, 1.04, .3, 1.02], [2, 1.12, 0, 1.12]]) {
      const s = step * gap;
      for (let row = 0, y = opt.from ? H * opt.from : -R * .3; y < H + (opt.from ? R : -R * 1.15); row++, y += s * .84)
        for (let x = (row & 1 ? s * .5 : 0) + layer * s * .33 - R * .4; x < W + R; x += s) {
          const edge = opt.from ? (y < H * opt.from + R * 3 ? -rnd() * R * 2.6 : 0) : y > H - R * 2.4 ? rnd() * R * .7 : 0;
          const px = x + (rnd() - .5) * s * .5, py = y + (rnd() - .5) * s * .45 - edge;
          puffs.push({ hx: px, hy: py, x: px, y: py, dx: 0, dy: 0, vx: 0, vy: 0, r: R * sc * (.86 + rnd() * .3), g: grown ? 1 : 0, t0: 0, back: 0, gd: opt.from ? (H - py) / H * 2.2 + rnd() * .5 : rnd() * .4 + Math.hypot(px - W * .5, py - H * .5) / Math.hypot(W, H) * .5,
            rot: rnd() * TAU, vr: 0, kind: Math.floor(rnd() * 4), tint: tint + rnd() * .12, layer, st: ON, lift: 0, ph: rnd() * TAU, fade: 1 });
        }
    }
    total = puffs.length; buf = new Float32Array(total * 8);
    for (const p of puffs) { const k = key(p.hx, p.hy); (cells.get(k) || cells.set(k, []).get(k)).push(p); }
  }

  function near(x0, y0, x1, y1, r, fn) {
    const ax = Math.floor((Math.min(x0, x1) - r) / CELL), bx = Math.floor((Math.max(x0, x1) + r) / CELL), ay = Math.floor((Math.min(y0, y1) - r) / CELL), by = Math.floor((Math.max(y0, y1) + r) / CELL);
    const ex = x1 - x0, ey = y1 - y0, len = ex * ex + ey * ey || 1;
    for (let cx = ax; cx <= bx; cx++) for (let cy = ay; cy <= by; cy++) for (const p of cells.get(cx + ':' + cy) || []) {
      if (p.st !== ON) continue;
      const t = Math.max(0, Math.min(1, ((p.hx - x0) * ex + (p.hy - y0) * ey) / len)), nx = p.hx - (x0 + ex * t), ny = p.hy - (y0 + ey * t), d = Math.hypot(nx, ny);
      if (d < r) fn(p, nx, ny, d);
    }
  }
  function release(p, vx, vy) {
    p.back = clock + (opt.regrow || 0) * (.8 + Math.random() * .6); cut++;
    if (opt.still) { p.st = GONE; return; }
    p.st = FLY; p.vx = vx; p.vy = vy; p.vr = (Math.random() - .5) * 9; p.x = p.hx + p.dx; p.y = p.hy + p.dy; p.lift = .05; p.stay = !opt.regrow && Math.random() < .34; p.age = 0;
  }
  // 바리깡이 (x0,y0)에서 (x1,y1)로 지나간다. 깎인 뭉치 수를 돌려준다.
  api.shear = (x0, y0, x1, y1, r) => {
    let n = 0; const mx = Math.max(-18, Math.min(18, x1 - x0)) * 14, my = Math.max(-18, Math.min(18, y1 - y0)) * 12;
    near(x0, y0, x1, y1, r + 46, (p, nx, ny, d) => {
      if (d < r) { n++; const u = 1 / (d || 1); release(p, nx * u * (90 + Math.random() * 210) + mx * (.4 + Math.random() * .7), ny * u * 120 + my * .5 - 160 - Math.random() * 330); }
      else { const f = (1 - (d - r) / 46) * 95 / (d || 1); p.vx += nx * f; p.vy += ny * f; }
    });
    if (n) { api.onchange?.(api); if (opt.still) frame(performance.now()); }
    return n;
  };
  // 글자를 가리는 뭉치는 남기지 않는다
  api.clearRect = (x, y, w, h, pad = 0) => {
    let n = 0; for (const p of puffs) if (p.st === ON) {
      const qx = Math.max(x, Math.min(x + w, p.hx)), qy = Math.max(y, Math.min(y + h, p.hy));
      if (Math.hypot(p.hx - qx, p.hy - qy) < p.r * .8 + pad) { n++; release(p, (Math.random() - .5) * 260, -120 - Math.random() * 260); }
    }
    if (n) api.onchange?.(api); return n;
  };
  api.stripAll = (cx = W / 2, cy = H / 2) => {
    for (const p of puffs) if (p.st === ON) { const a = Math.atan2(p.hy - cy, p.hx - cx), v = 260 + Math.random() * 620; release(p, Math.cos(a) * v, Math.sin(a) * v - 260); }
    api.onchange?.(api); if (opt.still) frame(performance.now());
  };
  api.regrow = () => { pile.fill(0); cut = 0; for (const p of puffs) Object.assign(p, { st: ON, x: p.hx, y: p.hy, dx: 0, dy: 0, vx: 0, vy: 0, g: 0, lift: 0, fade: 1, t0: clock + p.gd * .8 }); api.onchange?.(api); if (opt.still) { for (const p of puffs) p.g = 1; frame(performance.now()); } };
  api.resize = () => { const keep = api.ratio, done = puffs.length > 0; if (canvas.clientWidth === W && canvas.clientHeight === H) return false; build(done); return done ? keep : true; };
  api.instant = fn => { fn(); for (const p of puffs) if (p.st === FLY) p.st = GONE; if (opt.still) frame(performance.now()); };

  let clock = 0, last = 0, raf = 0, visible = true, slow = 0;
  function frame(now) {
    cancelAnimationFrame(raf); raf = 0; const real = (now - last) / 1000 || .016, dt = Math.min(.034, real); last = now; clock += Math.min(.25, real);
    let n = 0, shadows = 0; const put = p => { const o = n++ * 8, sway = p.st === ON && !opt.still ? Math.sin(clock * 1.3 + p.hx * .012 + p.hy * .017) * 1.6 : 0, g = p.g >= 1 ? 1 : p.g;
      buf[o] = (p.st === ON ? p.hx + p.dx : p.x) + sway; buf[o + 1] = p.st === ON ? p.hy + p.dy + sway * .6 : p.y; buf[o + 2] = p.r * g * (1 + p.lift * .25); buf[o + 3] = p.rot; buf[o + 4] = p.kind; buf[o + 5] = p.tint * (p.st === ON ? 1 : .3); buf[o + 6] = p.lift; buf[o + 7] = p.fade; };
    if (opt.regrow) for (const p of puffs) if (p.st === GONE && clock > p.back) { Object.assign(p, { st: ON, dx: 0, dy: 0, vx: 0, vy: 0, g: 0, lift: 0, t0: clock }); cut--; }
    for (const p of puffs) if (p.st === ON) {
      if (p.g < 1) { const t = Math.max(0, (clock - p.t0) / .42); p.g = t >= 1 ? 1 : t <= 0 ? .0001 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); }
      if (p.vx || p.vy || p.dx || p.dy) {
        p.vx += (-p.dx * 210 - p.vx * 13) * dt; p.vy += (-p.dy * 210 - p.vy * 13) * dt; p.dx += p.vx * dt; p.dy += p.vy * dt;
        if (Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.dx) + Math.abs(p.dy) < .08) p.vx = p.vy = p.dx = p.dy = 0;
      }
      if (p.layer === 0) shadows++; put(p);
    }
    for (const p of puffs) if (p.st === REST) put(p);
    let flying = 0;
    for (const p of puffs) if (p.st === FLY) {
      flying++; p.age += dt; p.vy += 1500 * dt; p.vx *= 1 - 1.1 * dt; p.vy *= 1 - .7 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.lift += (Math.min(1, .3 + p.age) - p.lift) * dt * 6;
      const c = Math.max(0, Math.min(pile.length - 1, Math.round(p.x / 24)));
      if (p.stay && p.vy > 0 && p.y > floor - pile[c] && pile[c] < (opt.spill ? 14 : H * .085) && p.x > -20 && p.x < W + 20) {
        p.st = REST; p.y = floor - pile[c]; p.lift = 0; p.rot = p.rot % TAU;
        for (let k = -1; k <= 1; k++) if (pile[c + k] !== undefined) pile[c + k] += p.r * (k ? .1 : .2);
      } else if (p.y > H + 60 || p.x < -120 || p.x > W + 120) { p.st = GONE; continue; }
      put(p);
    }
    // 가장 아래층 그림자만 살갗에 떨어뜨린다
    paint.draw(buf, n, W, H, shadows);
    if (dt > .03) slow++; else slow = Math.max(0, slow - .5);
    if (slow > 50 && canvas.width > W) { canvas.width = W; canvas.height = H; slow = -1e9; }
    api.tick?.(dt); if (visible && !opt.still) raf = requestAnimationFrame(frame);
  }
  api.start = () => { clock = 0; if (!puffs.length) build(!!opt.still); for (const p of puffs) p.t0 = clock + p.gd * .8; if (opt.still) return frame(performance.now()); if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  new IntersectionObserver(e => { visible = e[0].isIntersecting; if (visible && !raf && puffs.length && !opt.still) { last = performance.now(); raf = requestAnimationFrame(frame); } }).observe(canvas);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); canvas.remove(); opt.onlost?.(); });
  return api;
};
}
