import * as S from './sim.js';
const MAX = 100000, ROOM = Math.ceil(MAX / 512) * 512;
const still = matchMedia('(prefers-reduced-motion:reduce)').matches, phone = Math.min(screen.width, screen.height) < 600;
const COL = { bg: '#a18af6', ink: '#17122b', mid: '#5a45b8', pale: '#f3efff', hero: '#8dfbe0', word: '#17122b' };
const SEAS = [{ far: 0, deep: 0, low: '#5a45b8' }, { far: 1, deep: .5, low: '#6a55cc' }, { far: 1, deep: 1, low: '#1c1246' }];  // 背景。無地、群れの海、深い海
const LEVEL = [85000, 62000, 43000, 29000, 19000, 13000, 7500];                                  // 自動で軽くする段。泳ぎ手の数(8割ほどが魚になる)
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

function start(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: !phone, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('webgl2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('float target');
  const sh = (ty, src) => { const o = gl.createShader(ty); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (v, f, out) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); if (out) gl.transformFeedbackVaryings(p, out, gl.SEPARATE_ATTRIBS); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return { p, u: new Proxy({}, { get: (o, k) => k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k)) }) }; };
  const sim = prog(S.SIM_VS, S.NOFS, ['oP', 'oV']), grid = prog(S.GRID_VS, S.GRID_FS), cnt = prog(S.CNT_VS, S.CNT_FS), draw = prog(S.DRAW_VS, S.DRAW_FS), dust = prog(S.DUST_VS, S.DRAW_FS), back0 = prog(S.BACK_VS, S.BACK_FS), far = prog(S.FAR_VS, S.DRAW_FS);
  const f = S.seedFish(ROOM), buf = (d, u) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, u); return b; };
  const P = [buf(f.P, gl.DYNAMIC_COPY), buf(f.P, gl.DYNAMIC_COPY)], V = [buf(f.V, gl.DYNAMIC_COPY), buf(f.V, gl.DYNAMIC_COPY)], Sd = buf(f.S, gl.STATIC_DRAW);
  const vao = list => { const a = gl.createVertexArray(); gl.bindVertexArray(a); for (const [l, b, d] of list) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(l, d); } gl.bindVertexArray(null); return a; };
  const step = [0, 1].map(i => vao([[0, P[i], 0], [1, V[i], 0], [2, Sd, 0]])), empty = gl.createVertexArray();
  const role = S.shoal(ROOM), Rb = buf(role.R, gl.DYNAMIC_DRAW), back = buf(S.CHUNK * 32, gl.STREAM_READ), got = new Float32Array(S.CHUNK * 8), packs = vao([[0, Rb, 1]]);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  const tf = [0, 1].map(i => { const t = gl.createTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, t); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, P[i]); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, V[i]); return t; }); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
  const target = (w, h, fl) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, fl], [gl.TEXTURE_MAG_FILTER, fl], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const b = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer'); return { t, b, w, h }; };
  const G = S.G, g = target(G.nx * G.cols, G.ny * G.rows, gl.LINEAR), c = target(20, 4, gl.NEAREST);
  const sheet = (w, h, d) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); if (d) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, d); return t; };
  const tp = sheet(512, ROOM / 512), tv = sheet(512, ROOM / 512), tm = sheet(1024, 1, S.fishModels()), tg = sheet(512, 256); let fence = null, from = 0, seat = 0, then = 0, gap = 0, turn = 0;
  // 描く時に好きな泳ぎ手を読めるよう、計算の結果をテクスチャへ写す(GPUの中だけ)
  const copy = () => { [[tp, P], [tv, V]].forEach(([t, b], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, b[a]); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, Math.ceil(st.n / 512), gl.RGBA, gl.FLOAT, 0); }); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); };
  // 一部の泳ぎ手の位置を待たずに読み戻し、近くどうしで分裂と合体をさせる
  const remake = () => { if (seat !== st.n) { seat = st.n; st.packs = role.fit(seat); gl.bindBuffer(gl.ARRAY_BUFFER, Rb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, role.R); gl.bindBuffer(gl.ARRAY_BUFFER, null); if (fence) { gl.deleteSync(fence); fence = null; } turn = 0; }
    const c = Math.min(S.CHUNK, st.n); st.fish = role.fish;
    if (fence) { if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return; gl.deleteSync(fence); fence = null; gl.bindBuffer(gl.COPY_READ_BUFFER, back); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, got, 0, c * 8); gl.bindBuffer(gl.COPY_READ_BUFFER, null);
      turn = 3; gap = Math.min(t - then, .6); then = t; }
    if (turn) { role.mix(got, from, c, t, gap, st.remake * (st.intro < 14 ? 2.5 : 1), turn--); if (turn) return;                 // 大きさごとに1コマずつ分けて、引っかかりを防ぐ
      gl.bindBuffer(gl.ARRAY_BUFFER, Rb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, role.R, 0, st.packs * 4); gl.bindBuffer(gl.ARRAY_BUFFER, null); return; }
    if (frame % 15 || !st.remake || t < st.wait) return; from = Math.floor(Math.random() * (st.n - c + 1)); gl.bindBuffer(gl.COPY_WRITE_BUFFER, back);
    [P[a], V[a]].forEach((b, i) => { gl.bindBuffer(gl.COPY_READ_BUFFER, b); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, from * 16, i * c * 16, c * 16); });
    gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); };
  const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let a = 0, t = 0, frame = 0, q = null; const st = { n: 8000, size: 1, flow: 1, to: 1, ease: 5, remake: 1, packs: 0, fish: 0, cruise: .8, gpu: 0, travel: 0, wait: 2, intro: 99, back: 0 };
  // 字はクジラの少し手前に置き、開いた時のカメラの向きのまま海の中に残す
  st.name = (d, cam) => { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tg); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 256, gl.RGBA, gl.FLOAT, d.dots); st.intro = 0; st.wait = 5; st.line = d.line;
    const z = Math.min(1.1, cam.D * .14), h = Math.tan(S.FOV / 2) * (cam.D - z); st.sign = [cam.at.map((v, i) => v + cam.z[i] * z), cam.x.map(v => v * h), cam.y.map(v => v * h)]; };
  const sign = u => { gl.uniform1i(u.tg, 3); gl.uniform1f(u.intro, st.intro); if (st.intro < 9) { gl.uniform3fv(u.gc, st.sign[0]); gl.uniform3fv(u.gx, st.sign[1]); gl.uniform3fv(u.gy, st.sign[2]); gl.uniform3fv(u.line, st.line); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tg); } };
  st.step = (dt, hold, cam, ray, push) => {
    t += dt; st.t = t; st.intro += dt; st.flow += Math.max(-dt / st.ease, Math.min(dt / st.ease, st.to - st.flow)); st.cruise = .56 + .24 * st.flow * st.flow * (3 - 2 * st.flow); st.travel += dt * st.cruise * .9; const few = Math.min(st.n, S.SAMPLE); // 密度は一部の魚だけで測る
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 0); gl.bindVertexArray(step[a]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.b); gl.viewport(0, 0, g.w, g.h); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(grid.p); for (const s of [0, 1]) { gl.uniform1i(grid.u.side, s); gl.drawArrays(gl.POINTS, 0, few); }
    if (frame++ % 4 === 0) { gl.bindFramebuffer(gl.FRAMEBUFFER, c.b); gl.viewport(0, 0, c.w, c.h); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(cnt.p); gl.drawArrays(gl.POINTS, 0, few); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); const u = sim.u; gl.useProgram(sim.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, c.t); gl.uniform1i(u.grid, 0); gl.uniform1i(u.cnt, 1);
    gl.uniform1f(u.time, t); gl.uniform1f(u.dt, dt); gl.uniform1f(u.hold, hold); gl.uniform1f(u.rho0, few / 8000 * 13); gl.uniform4fv(u.want, S.PARTS); gl.uniform1fv(u.cdf, S.CDF); gl.uniform3fv(u.ro, cam.eye); gl.uniform3fv(u.rd, ray); gl.uniform1f(u.push, push); gl.uniform1f(u.flow, st.flow); sign(u);
    gl.enable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf[1 - a]); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, st.n); gl.endTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindVertexArray(null); a = 1 - a; remake();
  };
  st.paint = cam => {
    copy();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...rgb(COL.bg), 1); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const look = SEAS[st.back], sink = Math.min(1, Math.max(0, (st.intro - 1.6) / 5)), light = [0, 1, look.deep * sink * sink * (3 - 2 * sink)], paint = u => { for (const k in COL) if (u[k]) gl.uniform3fv(u[k], rgb(COL[k])); gl.uniform3fv(u.low, rgb(look.low)); gl.uniform3fv(u.light, light); gl.uniform1f(u.as, cam.as); };
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); if (look.deep) { gl.useProgram(back0.p); paint(back0.u); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
    const show = look.far * Math.min(1, Math.max(0, (st.intro - 3) / 5));                    // 名前がほどけた後、奥からだんだん現れる
    if (show > 0) { const u = far.u; gl.useProgram(far.p); paint(u); gl.uniform1i(u.tm, 2); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tm); gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform3fv(u.eye, cam.eye); gl.uniform3fv(u.cz, cam.z); gl.uniform3fv(u.at, cam.at); gl.uniform1f(u.px, cam.px); gl.uniform1f(u.time, t); gl.uniform1f(u.show, show); gl.drawArraysInstanced(gl.POINTS, 0, S.TINY, Math.round(Math.min(40000, st.n * .5))); }
    for (const pr of [dust, draw]) { const u = pr.u; gl.useProgram(pr.p); gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform3fv(u.eye, cam.eye); gl.uniform2fv(u.fog, cam.fog); gl.uniform1f(u.time, t); gl.uniform1f(u.px, cam.px * (pr === draw ? .053 : 1));
      paint(u);
      if (pr === dust) { gl.uniform1f(u.travel, st.travel); gl.bindVertexArray(empty); gl.drawArrays(gl.POINTS, 0, 1100); }
      else { gl.uniform1f(u.cruise, st.cruise); gl.uniform1i(u.tp, 0); gl.uniform1i(u.tv, 1); gl.uniform1i(u.tm, 2); sign(u); gl.uniform1f(u.each, 131072 / Math.max(1, st.packs) * 2.4); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tm); gl.uniform1f(u.sz, S.fishSize(st.n) * st.size); gl.bindVertexArray(packs); gl.drawArraysInstanced(gl.POINTS, 0, S.TINY, st.packs); st.dots = st.packs * S.TINY; } }
    gl.bindVertexArray(null);
  };
  st.blank = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(...rgb(COL.bg), 1); gl.clear(gl.COLOR_BUFFER_BIT); };
  st.timed = fn => { if (!tq || q) { fn(); if (q && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { const m = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; st.gpu = st.gpu ? st.gpu * .9 + m * .1 : m; } gl.deleteQuery(q); q = null; } return; }
    q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); fn(); gl.endQuery(tq.TIME_ELAPSED_EXT); };
  st.end = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  return st;
}

const VIEW = `<main class="whale">
  <canvas aria-label="魚の群れが集まって、大きなクジラの形で泳いでいる"></canvas>
  <h1>大野優剛<span> / YuugouOhno</span></h1>
  <section class="panel" id="panel" aria-label="群れの調整" hidden>
    <div class="hold"><label for="hold">クジラの形を保つ度合い <output id="hv">85</output></label><input id="hold" type="range" min="0" max="100" value="85"></div>
    <div class="hold"><label for="size">魚の大きさ <output id="sv">100</output></label><input id="size" type="range" min="50" max="180" value="100"></div>
    <div class="hold"><label for="remake">魚の分裂と合体 <output id="rv">100</output></label><input id="remake" type="range" min="0" max="400" value="100"></div>
    <div class="cks"><label class="ck"><input id="auto" type="checkbox" checked>自動で揺らがせる</label></div>
    <fieldset><legend>背景</legend><div class="seg" id="back"></div></fieldset>
    <fieldset><legend>魚の数</legend><div class="seg" id="num"></div></fieldset>
    <p class="meter" id="meter" aria-live="off">計測中</p>
  </section>
  <button class="gear" type="button" aria-label="群れの調整" aria-expanded="false" aria-controls="panel"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10.05 4.96L10.27 1.95L13.73 1.95L13.95 4.96L15.60 5.65L17.89 3.67L20.33 6.11L18.35 8.40L19.04 10.05L22.05 10.27L22.05 13.73L19.04 13.95L18.35 15.60L20.33 17.89L17.89 20.33L15.60 18.35L13.95 19.04L13.73 22.05L10.27 22.05L10.05 19.04L8.40 18.35L6.11 20.33L3.67 17.89L5.65 15.60L4.96 13.95L1.95 13.73L1.95 10.27L4.96 10.05L5.65 8.40L3.67 6.11L6.11 3.67L8.40 5.65Z M12 8.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8Z"/></svg></button>
  <p class="fail" hidden>この端末では群れを動かせませんでした。</p>
</main>`;

let played = false;                                                                              // 名前がほどける始まりは、サイトを開いた時の1回だけ
// 画面を root に置いて動かす。片付ける関数を返す
export function mount(root) {
  root.innerHTML = VIEW; const $ = s => root.querySelector(s), canvas = $('canvas');
  let w; try { w = start(canvas); } catch (e) { console.warn('whale', e); $('.fail').hidden = false; $('.gear').hidden = true; return () => { root.innerHTML = ''; }; }
  const top = phone ? 3 : 0; let level = top, fast = 0, ups = 0, fixed = 0, hold = .85, auto = true, yaw = 0, pit = 0, drag = null, mouse = [9, 9], push = 0, seen = true, last = 0, avg = 16.7, slow = 0, dead = false;
  const setN = () => { w.n = fixed || LEVEL[level]; root.querySelectorAll('#num button').forEach(b => b.setAttribute('aria-pressed', +b.value === fixed)); };
  [[0, '自動'], [27000, '2万'], [68000, '5万'], [100000, '7万']].forEach(([v, t]) => { const b = document.createElement('button'); b.type = 'button'; b.value = v; b.textContent = t; b.onclick = () => { fixed = v; setN(); }; $('#num').append(b); }); setN();
  const sea = v => { w.back = v; $('.whale').classList.toggle('deep', v === 2); root.querySelectorAll('#back button').forEach((x, i) => x.setAttribute('aria-pressed', i === v)); };
  ['無地', '群れの海', '深い海'].forEach((t, v) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => sea(v); $('#back').append(b); }); sea(2);
  const sl = $('#hold'), show = v => { $('#hv').textContent = Math.round(v * 100); };
  sl.oninput = () => { auto = false; $('#auto').checked = false; hold = sl.value / 100; show(hold); };
  $('#size').oninput = e => { w.size = e.target.value / 100; $('#sv').textContent = e.target.value; };
  // 9〜21秒ごとに不規則に、もう一方の泳ぎ方へ5秒かけて移る
  let turn = 9 + Math.random() * 5;
  const wander = () => { if (w.t > turn) { w.to = 1 - w.to; turn = w.t + 9 + Math.random() * 12; } };
  $('#remake').oninput = e => { w.remake = e.target.value / 100; $('#rv').textContent = e.target.value; };
  $('#auto').onchange = e => { auto = e.target.checked; };
  const gear = $('.gear'), panel = $('.panel'), open = v => { panel.hidden = !v; gear.setAttribute('aria-expanded', v); };
  gear.onclick = () => open(panel.hidden);
  const away = e => { if (!panel.hidden && !panel.contains(e.target) && !gear.contains(e.target)) open(false); }, esc = e => { if (e.key === 'Escape' && !panel.hidden) { open(false); gear.focus(); } };
  document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
  canvas.onpointerdown = e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }; canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
  canvas.onpointermove = e => { const r = canvas.getBoundingClientRect(), m = [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2];
    if (drag) { yaw -= (e.clientX - drag[0]) * .005; pit = Math.max(-.9, Math.min(.9, pit + (e.clientY - drag[1]) * .004)); drag = [e.clientX, e.clientY]; } else push = Math.min(1, push + Math.hypot(m[0] - mouse[0], m[1] - mouse[1]) * 2); mouse = m; };
  canvas.onpointerleave = () => { mouse = [9, 9]; };
  const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; }); io.observe(canvas);
  canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { if (!dead) location.reload(); });
  const size = () => { const d = Math.min(devicePixelRatio || 1, phone ? 2 : 1.75), W = Math.round(canvas.clientWidth * d), H = Math.round(canvas.clientHeight * d); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } };
  const one = dt => { const cam = S.camera(w.t || 0, canvas.width, canvas.height, yaw, pit), h = Math.tan(S.FOV / 2);
    const ray = [0, 1, 2].map(i => cam.x[i] * mouse[0] * h * cam.as + cam.y[i] * mouse[1] * h - cam.z[i]), l = Math.hypot(...ray);
    if (dt) { wander(); if (auto) { const k = S.autoHold(Math.max(0, (w.t || 0) - 6)); hold += (k - hold) * Math.min(1, dt * 2.5); sl.value = Math.round(hold * 100); show(hold); } push *= Math.exp(-dt * 1.5); w.step(dt, hold, cam, ray.map(v => v / l), mouse[0] > 2 ? 0 : push * .9); } w.paint(cam); };
  // 字の形が決まるまで待ってから始める。文字が読み込めない時は、端末の太い字を使う
  const main = $('.whale'); let ready = still || played; if (!ready) { main.classList.add('opening'); const fam = '"Zen Kaku Gothic New","Hiragino Sans",sans-serif';
    Promise.race([document.fonts.load(`900 100px ${fam}`, '大野優剛'), new Promise(r => setTimeout(r, 1600))]).catch(() => 0).then(() => { if (dead) return; size(); const d = S.letters('大野優剛', canvas.width, canvas.height, fam); if (d) w.name(d, S.camera(0, canvas.width, canvas.height)); else main.classList.remove('opening'); ready = played = true; }); }
  size(); if (still) { auto = false; hold = 1; for (let i = 0; i < 420; i++) w.step(1 / 60, 1, S.camera(0, 9, 5), [0, 0, 1], 0); }
  let tick = 0, raf = 0; const loop = now => { if (dead) return; raf = requestAnimationFrame(loop); if (!seen || !ready) { if (!ready) { size(); w.blank(); } last = now; return; } if (w.intro > 5.2) main.classList.remove('opening'); const raw = now - last; last = now; size();
    const dt = still ? 0 : Math.min(raw, 40) / 1000; if (raw < 200) avg = avg * .95 + raw * .05; w.timed(() => one(dt));
    // 重い時は自動で魚を減らす
    slow = w.t > 3 && avg > 19 ? slow + 1 : 0; if (!fixed && slow > 70 && level < LEVEL.length - 1) { level++; slow = 0; avg = 16.7; setN(); }
    // 開いた直後のもたつきで減らしすぎた時は、落ち着いてから一段だけ戻す
    fast = avg < 17.4 && level > top ? fast + 1 : 0; if (!fixed && fast > 600 && ups < 2) { level--; ups++; fast = 0; setN(); }
    if (++tick % 20 === 0) $('#meter').textContent = `毎秒${Math.round(1000 / avg)}コマ\n魚${w.fish.toLocaleString()}匹、粒${(w.dots / 1e4).toFixed(0)}万` + (w.gpu ? `\n計算と描画 ${w.gpu.toFixed(1)}ミリ秒` : ''); };
  raf = requestAnimationFrame(loop);
  return () => { dead = true; cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); w.end(); root.innerHTML = ''; };
}
