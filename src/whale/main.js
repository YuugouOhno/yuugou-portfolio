import { page } from '../greet/page.js';
import * as S from './sim.js';
import { drift } from './drift.js';
const MAX = 100000, ROOM = Math.ceil(MAX / 512) * 512;
const still = matchMedia('(prefers-reduced-motion:reduce)').matches, phone = Math.min(screen.width, screen.height) < 600;
const COL = { bg: '#a18af6', ink: '#17122b', mid: '#5a45b8', pale: '#f3efff', hero: '#8dfbe0', word: '#17122b' };
const SEAS = [{ far: 0, deep: 0, low: '#5a45b8' }, { far: 1, deep: .5, low: '#6a55cc' }, { far: 1, deep: 1, low: '#1c1246' }];  // 背景。無地、群れの海、深い海
const LEVEL = [85000, 62000, 43000, 29000, 19000, 13000, 7500];                                  // 自動で軽くする段。泳ぎ手の数(8割ほどが魚になる)
const FAR = 72000, HEROES = 5, NEAR = phone ? [900, 4000, 12000] : [1600, 6000, 24000], DOTS = phone ? [200, 80, 36] : [256, 96, 36];      // ミントの魚の数。寄った時に、近い束から順に細かい粒で描く。その束の数と、1束に足す粒の数(いちばん近い束、次、その次)
const DET = DOTS[0], CLOSE = NEAR.reduce((a, b) => a + b), TIER = [0, 1, 2], BASE = [0, NEAR[0], NEAR[0] + NEAR[1]];
const FONT = '"Zen Kaku Gothic New","Hiragino Sans",sans-serif', blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

function start(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: !phone, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('webgl2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('float target');
  const sh = (ty, src) => { const o = gl.createShader(ty); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (v, f, out, mode = gl.SEPARATE_ATTRIBS) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); if (out) gl.transformFeedbackVaryings(p, out, mode); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return { p, u: new Proxy({}, { get: (o, k) => k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k)) }) }; };
  const sim = prog(S.SIM_VS, S.NOFS, ['oP', 'oV']), grid = prog(S.GRID_VS, S.GRID_FS), cnt = prog(S.CNT_VS, S.CNT_FS), draw = prog(S.DRAW_VS, S.DRAW_FS), dust = prog(S.DUST_VS, S.DRAW_FS), back0 = prog(S.BACK_VS, S.BACK_FS), far = prog(S.FAR_VS, S.DRAW_FS), farp = prog(S.FARP_VS, S.NOFS, S.FAR_OUT, gl.INTERLEAVED_ATTRIBS), pack = prog(S.PACK_VS, S.NOFS, S.PACK_OUT, gl.INTERLEAVED_ATTRIBS), fast = prog(S.FAST_VS, S.DRAW_FS), dist = prog(S.DIST_VS, S.NOFS, ['o']), take = prog(S.TAKE_VS, S.NOFS, ['oP', 'oV']);
  const f = S.seedFish(ROOM), buf = (d, u) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, u); return b; };
  const P = [buf(f.P, gl.DYNAMIC_COPY), buf(f.P, gl.DYNAMIC_COPY)], V = [buf(f.V, gl.DYNAMIC_COPY), buf(f.V, gl.DYNAMIC_COPY)], Sd = buf(f.S, gl.STATIC_DRAW), Gb = buf(ROOM * 16, gl.STATIC_DRAW);
  const vao = list => { const a = gl.createVertexArray(); gl.bindVertexArray(a); for (const [l, b, d] of list) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(l, d); } gl.bindVertexArray(null); return a; };
  const step = [0, 1].map(i => vao([[0, P[i], 0], [1, V[i], 0], [2, Sd, 0], [3, Gb, 0]])), empty = gl.createVertexArray();
  const role = S.shoal(ROOM, HEROES), Rb = buf(role.R, gl.DYNAMIC_DRAW), LOTS = role.R.length / 4, back = buf(S.CHUNK * 32 + LOTS * 4, gl.STREAM_READ), got = new Float32Array(S.CHUNK * 8), ids = new Int32Array(S.CHUNK), seen = new Int32Array(S.CHUNK), mark = new Int32Array(ROOM), away = new Float32Array(LOTS);
  const list = new Float32Array(CLOSE * 5), Lb = buf(list, gl.DYNAMIC_DRAW);
  // 束ごとの下ごしらえの入れ物。kit(入力, 数, 1つの長さ): 計算して書く側と、粒を並べて描く側
  const kit = (n, k) => { const b = buf(n * k * 16, gl.DYNAMIC_COPY), t = gl.createTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, t); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, b); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
    return { b, t, k }; };
  const lay = (list, a = gl.createVertexArray()) => { gl.bindVertexArray(a); for (const [l, b, n, stride, o, d] of list) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride, o); gl.vertexAttribDivisor(l, d); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); return a; };
  const K = S.PACK_OUT.length, all_ = kit(ROOM, K), few_ = kit(CLOSE, K), far_ = kit(FAR, S.FAR_OUT.length), parts = (q, at = 0) => [...Array(q.k)].map((_, i) => [i, q.b, 4, q.k * 16, at * q.k * 16 + i * 16, 1]);
  const inAll = lay([[0, Rb, 4, 0, 0, 0]]), outAll = lay(parts(all_)), slowAll = lay([[0, Rb, 4, 0, 0, 1]]), inFew = lay([[0, Lb, 4, 20, 0, 0], [1, Lb, 1, 20, 16, 0]]), outFar = lay(parts(far_));
  const outFew = TIER.map(g => lay([...parts(few_, BASE[g]), [K, Lb, 1, 20, BASE[g] * 20 + 16, 1]])), slowFew = TIER.map(g => lay([[0, Lb, 4, 20, BASE[g] * 20, 1], [1, Lb, 1, 20, BASE[g] * 20 + 16, 1]]));
  // 群れの間を移っている束。順に、全部の束から、いちばん近い束から、その次に近い束から
  const move = [ROOM, ...NEAR].map(n => { const list = new Float32Array(Math.ceil(n * 1.2) * 5), b = buf(list, gl.DYNAMIC_DRAW); return { list, b, n: 0, va: lay([[0, b, 4, 20, 0, 1], [1, b, 1, 20, 16, 1]]) }; });
  const fill = (q, k) => { q.n = k; if (k) { gl.bindBuffer(gl.ARRAY_BUFFER, q.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, q.list, 0, k * 5); gl.bindBuffer(gl.ARRAY_BUFFER, null); } };
  const moving = (q, d, stride, from, n) => { const o = q.list; let k = 0; for (let j = 0; j < n; j++) { const p = (from + j) * stride; if (t + .35 < d[p + 2] + d[p + 3] * .32 || t > d[p + 2] + d[p + 3] * .68) continue; const i = k++ * 5; o[i] = d[p]; o[i + 1] = d[p + 1]; o[i + 2] = d[p + 2]; o[i + 3] = d[p + 3]; o[i + 4] = stride === 5 ? d[p + 4] : j; } fill(q, k); };
  let sorted = -9; const shifts = () => { sorted = t; { const q = move[0], o = q.list, d = role.R; let k = 0; role.live(t, j => { const p = j * 4; if (t + .35 < d[p + 2] + d[p + 3] * .32 || t > d[p + 2] + d[p + 3] * .68) return; const i = k++ * 5; o[i] = d[p]; o[i + 1] = d[p + 1]; o[i + 2] = d[p + 2]; o[i + 3] = d[p + 3]; o[i + 4] = j; }); fill(q, k); }
    if (st.fine) for (const g of TIER) moving(move[g + 1], list, 5, BASE[g], st.fine[g]); };
  const prep = (q, va, from, n) => { gl.bindVertexArray(va); gl.enable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, q.t); gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, q.b, from * q.k * 16, n * q.k * 16); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, from, n); gl.endTransformFeedback(); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.disable(gl.RASTERIZER_DISCARD); };
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  const tf = [0, 1].map(i => { const t = gl.createTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, t); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, P[i]); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, V[i]); return t; }); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
  const target = (w, h, fl) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, fl], [gl.TEXTURE_MAG_FILTER, fl], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const b = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer'); return { t, b, w, h }; };
  const G = S.G, g = target(G.nx * G.cols, G.ny * G.rows, gl.LINEAR), c = target(20, 4, gl.NEAREST);
  const sheet = (w, h, d) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); if (d) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, d); return t; };
  const tp = sheet(512, ROOM / 512), tv = sheet(512, ROOM / 512), tm = sheet(1024, S.KINDS, S.fishModels(DET)), tf_ = sheet(1024, Math.ceil(40 * S.KINDS * DET / 1024), S.fineModels(DET)), tg = sheet(512, 256); let fence = null, known = 0, view = 0, some = false, seat = 0, then = 0, gap = 0, turn = 0;
  // 描く時に好きな泳ぎ手を読めるよう、計算の結果をテクスチャへ写す(GPUの中だけ)
  const copy = () => { [[tp, P], [tv, V]].forEach(([t, b], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, b[a]); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, Math.ceil(st.n / 512), gl.RGBA, gl.FLOAT, 0); }); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); };
  // GPUの計算の結果を、待たずに読み戻す。使い道は2つ。カメラの近くの束を選んで細かく描くことと、近くどうしの分裂と合体
  // 読み戻すのは、組み替えの相手を探す泳ぎ手(ids)の位置と速さと、束ごとの近さ(away)だけ。全部の泳ぎ手は読まない
  const farB = buf(LOTS * 4, gl.DYNAMIC_COPY), farT = gl.createTransformFeedback(), idB = buf(S.CHUNK * 4, gl.DYNAMIC_DRAW), takeB = buf(S.CHUNK * 32, gl.DYNAMIC_COPY), takeT = gl.createTransformFeedback(), takeV = lay([[0, idB, 1, 4, 0, 0]]);
  const feed = (p, T, va, n, ranges) => { gl.bindVertexArray(va); gl.enable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, T); ranges.forEach(([b, o, l], i) => gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, i, b, o, l)); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, n); gl.endTransformFeedback(); ranges.forEach((_, i) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, i, null)); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.disable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(null); };
  const ask = () => { const c = Math.min(S.CHUNK, st.n), read = (b, at, to, n) => { gl.bindBuffer(gl.COPY_READ_BUFFER, b); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, at, to, n); };
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tp); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tv);
    view = st.cam && st.near >= .12 ? st.packs : 0; if (view) { const u = dist.u, k = st.cam; gl.useProgram(dist.p); gl.uniform1i(u.tp, 0); gl.uniform3fv(u.eye, k.eye); gl.uniform3fv(u.cx, k.x); gl.uniform3fv(u.cy, k.y); gl.uniform3fv(u.cz, k.z); gl.uniform1f(u.tall, Math.tan(S.FOV / 2)); gl.uniform1f(u.as, k.as); feed(dist, farT, inAll, view, [[farB, 0, view * 4]]); }
    // 寄っている時は、1回おきに、見えている魚だけを組み替える
    odd = !odd; some = odd && !!st.fine && st.close > 60; size = some ? Math.min(c, st.close) : c; const from = Math.floor(Math.random() * (st.n - c + 1));
    if (some) { ids.set(seen.subarray(0, size)); gl.bindBuffer(gl.ARRAY_BUFFER, idB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, Float32Array.from(ids.subarray(0, size))); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.useProgram(take.p); gl.uniform1i(take.u.tp, 0); gl.uniform1i(take.u.tv, 1); feed(take, takeT, takeV, size, [[takeB, 0, size * 16], [takeB, size * 16, size * 16]]); }
    else for (let k = 0; k < size; k++) ids[k] = from + k;
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, back); if (some) read(takeB, 0, 0, size * 32); else { read(P[a], from * 16, 0, size * 16); read(V[a], from * 16, size * 16, size * 16); } if (view) read(farB, 0, S.CHUNK * 32, view * 4);
    gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); };
  const hear = () => { gl.bindBuffer(gl.COPY_READ_BUFFER, back); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, got, 0, size * 8); if (view) gl.getBufferSubData(gl.COPY_READ_BUFFER, S.CHUNK * 32, away, 0, view); gl.bindBuffer(gl.COPY_READ_BUFFER, null); known = view;
    if (!some) { let c = 0; for (let i = size * 4 + 3; i < size * 8; i += 4) if (got[i] >= 5) c++; st.apart = c / size; } };
  // カメラに近い順に、細かい粒を足す束を選ぶ。足せる数から、足す範囲(edge と goal)を先に決める
  const tally = new Int32Array(260); let stamp = 0;
  const pick = () => { if (!st.cam || st.near < .12 || !known) { st.fine = null; return; } const n = Math.min(known, st.packs), r = role.R; tally.fill(0); for (let j = 0; j < n; j++) { const d = away[j]; if (d < 2.59) tally[Math.floor(d * 100)]++; }
    let sum = 0, g = 0; const lim = NEAR.map(v => Math.round(v * st.rich)); let room = lim[0]; const far = [2.56, 2.56, 2.56]; for (let b = 0; b < 256 && g < 3; b++) { sum += tally[b]; while (g < 3 && sum > room * .96) { far[g] = Math.max(b / 100, .05); room += lim[++g] || 0; } }
    st.edge = far; if (!st.fine) st.rim = [far[0], far[1], far[2] * .5]; const q = [0, 0, 0]; let k = 0; stamp++;
    for (let j = 0; j < n; j++) { const d = away[j]; if (d > far[2]) continue; const p = j * 4, s = r[p + 1] >> 7, g = d < far[0] ? 0 : d < far[1] ? 1 : 2; if (g < 2 && mark[s] !== stamp) { mark[s] = stamp; if (k < S.CHUNK) seen[k++] = s; }
      if (q[g] >= lim[g]) continue; const o = (BASE[g] + q[g]++) * 5; list[o] = r[p]; list[o + 1] = r[p + 1]; list[o + 2] = r[p + 2]; list[o + 3] = r[p + 3]; list[o + 4] = j; }
    st.close = k; st.fine = q; gl.bindBuffer(gl.ARRAY_BUFFER, Lb); for (const g of TIER) if (q[g]) gl.bufferSubData(gl.ARRAY_BUFFER, BASE[g] * 20, list, BASE[g] * 5, q[g] * 5); gl.bindBuffer(gl.ARRAY_BUFFER, null); shifts(); };
  // 持ち場の表を、数コマに分けて送る
  let slice = 9; const send = () => { const n = Math.ceil(st.packs / 6), o = slice++ * n, l = Math.min(n, st.packs - o); if (l > 0) { gl.bindBuffer(gl.ARRAY_BUFFER, Rb); gl.bufferSubData(gl.ARRAY_BUFFER, o * 16, role.R, o * 4, l * 4); gl.bindBuffer(gl.ARRAY_BUFFER, null); } };
  const thin = () => { slice = 9; const n = Math.max(st.goalN, Math.floor(st.n - Math.max(8, st.n * st.dt * .21))); st.n = seat = n; st.packs = role.trim(n); gl.bindBuffer(gl.ARRAY_BUFFER, Rb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, role.R, 0, st.packs * 4); gl.bindBuffer(gl.ARRAY_BUFFER, null); shifts(); };
  const remake = () => { if (seat && seat === st.n && st.goalN < st.n && frame % 3 === 0) thin(); { const e = 1 - Math.exp(-3.7 * st.dt); for (const g of TIER) st.rim[g] = Math.min(st.edge[g], st.rim[g] + (st.edge[g] - st.rim[g]) * e); } if (seat !== st.n) { seat = st.n; st.packs = role.fit(seat); gl.bindBuffer(gl.ARRAY_BUFFER, Rb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, role.R); gl.bindBuffer(gl.ARRAY_BUFFER, null); shifts(); if (fence) { gl.deleteSync(fence); fence = null; } turn = 0; known = 0; slice = 9; st.fine = null; }
    st.fish = role.fish; if (t > sorted + .2) shifts();
    if (slice < 6) send();
    if (fence) { if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return; gl.deleteSync(fence); fence = null; hear(); pick(); if (!st.remake || t < st.wait) return; turn = 6; gap = Math.min(t - then, .6); then = t; return; }
    if (turn) { role.mix(got, ids, size, t, gap, st.remake * .5 * (st.intro < 14 ? 2.5 : 1) * (some ? .5 + 2.5 * st.melt : .35 + 1.2 * st.live), Math.ceil(turn-- / 2), st.wide); if (turn) return;                 // 大きさごとに1コマずつ分けて、引っかかりを防ぐ
      slice = 0; pick(); return; }
    if (frame % 12 === 0 && slice > 5) ask(); };
  const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let a = 0, t = 0, frame = 0, q = null, odd = false, size = 0; const st = { near: 0, live: 0, grow: 0, melt: 0, foc: [0, 0, 0, 0], fine: null, close: 0, rim: [.3, .4, .5], edge: [.3, .4, .5], wide: 0, cam: null, dive: 0, veil: 0, twist: [-99, 0], evt: [0, 0, 0, 0], evk: [0, 0, 0, 0], leave: .25, apart: 0, n: 8000, goalN: 8000, dt: 0, size: 1, flow: 0, to: 0, ease: 5, remake: 1, packs: 0, fish: 0, cruise: .8, gpu: 0, travel: 0, wait: 2, intro: 99, back: 0, rich: 1 };
  let cast = S.cast(S.CAST.map(c => c.n)); role.want = cast; st.cast = n => { cast = S.cast(n); role.want = cast; };   // 種類ごとの数を変える
  const put = d => { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tg); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 256, gl.RGBA, gl.FLOAT, d.dots); st.line = d.line; };
  // 始まりの字は、開いた時のカメラの向きのまま海の中に残す
  st.name = (d, cam) => { const z = 1.1, h = Math.tan(S.FOV / 2) * (cam.D - z); put(d); st.intro = 0; st.wait = 10; st.sign = [cam.at.map((v, i) => v + cam.z[i] * z), cam.x.map(v => v * h), cam.y.map(v => v * h)];
    st.open = S.opening(ROOM, d.dots, cam, st.sign, d.line); gl.bindBuffer(gl.ARRAY_BUFFER, Gb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, st.open.goal); gl.bindBuffer(gl.ARRAY_BUFFER, null); };
  const sign = u => { gl.uniform1i(u.tg, 3); gl.uniform1f(u.intro, st.intro); if (st.intro < 21 && st.sign) { gl.uniform3fv(u.gc, st.sign[0]); gl.uniform3fv(u.gx, st.sign[1]); gl.uniform3fv(u.gy, st.sign[2]); gl.uniform3fv(u.line, st.line); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tg); } };
  st.step = (dt, hold, cam, ray, push) => {
    t += dt; st.t = t; st.dt = dt; st.cam = cam; st.intro += dt; st.flow += Math.max(-dt / st.ease, Math.min(dt / st.ease, st.to - st.flow)); st.cruise = .56 + .24 * st.flow * st.flow * (3 - 2 * st.flow); st.travel += dt * st.cruise * .9; const few = Math.min(st.n, S.SAMPLE); // 密度は一部の魚だけで測る
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 0); gl.bindVertexArray(step[a]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.b); gl.viewport(0, 0, g.w, g.h); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(grid.p); for (const s of [0, 1]) { gl.uniform1i(grid.u.side, s); gl.drawArrays(gl.POINTS, 0, few); }
    if (frame++ % 4 === 0) { gl.bindFramebuffer(gl.FRAMEBUFFER, c.b); gl.viewport(0, 0, c.w, c.h); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(cnt.p); gl.drawArrays(gl.POINTS, 0, few); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); const u = sim.u; gl.useProgram(sim.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, c.t); gl.uniform1i(u.grid, 0); gl.uniform1i(u.cnt, 1);
    gl.uniform1f(u.time, t); gl.uniform1f(u.dt, dt); gl.uniform1f(u.hold, hold); gl.uniform1f(u.rho0, few / 8000 * 13); gl.uniform4fv(u.want, S.PARTS); gl.uniform1fv(u.cdf, S.CDF); gl.uniform3fv(u.ro, cam.eye); gl.uniform3fv(u.rd, ray); gl.uniform1f(u.push, push); gl.uniform1f(u.flow, st.flow); gl.uniform1f(u.live, st.live); gl.uniform2fv(u.twist, st.twist); gl.uniform4fv(u.evt, st.evt); gl.uniform4fv(u.evk, st.evk); gl.uniform1f(u.leave, st.leave); gl.uniform3fv(u.cz, cam.z); gl.uniform3fv(u.mid_, cam.at); gl.uniform4fv(u.foc, st.foc); sign(u); gl.uniform1f(u.opens, st.open ? 1 : 0); if (st.open) { gl.uniform4fv(u.arc, st.open.arc); gl.uniform4fv(u.home, st.open.home); gl.uniform3fv(u.goal, st.open.aim); }
    gl.enable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf[1 - a]); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, st.n); gl.endTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindVertexArray(null); a = 1 - a; remake();
  };
  st.paint = cam => {
    copy();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); const pal = {}; for (const k in COL) pal[k] = rgb(COL[k]); const low = blend(rgb(SEAS[st.back].low), rgb('#130b34'), st.dive); pal.bg = blend(pal.bg, rgb('#2c2069'), st.dive); 
    gl.clearColor(...pal.bg, 1); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const look = SEAS[st.back], sink = Math.min(1, Math.max(0, (st.intro - 1.6) / 5)), light = [0, 1, look.deep * sink * sink * (3 - 2 * sink)], paint = u => { for (const k in pal) if (u[k]) gl.uniform3fv(u[k], pal[k]); gl.uniform3fv(u.low, low); gl.uniform3fv(u.light, light); gl.uniform1f(u.as, cam.as); };
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); if (look.deep) { gl.useProgram(back0.p); paint(back0.u); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
    const show = look.far * Math.min(1, Math.max(0, (st.intro - 3) / 5));                    // 名前がほどけた後、奥からだんだん現れる
    if (show > 0) { const n = Math.round(Math.min(FAR, st.n * .9)), seen = u => { gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform3fv(u.eye, cam.eye); gl.uniform3fv(u.cz, cam.z); gl.uniform3fv(u.at, cam.at); gl.uniform1f(u.px, cam.px); gl.uniform1f(u.time, t); gl.uniform1f(u.show, show); };
      gl.useProgram(farp.p); seen(farp.u); prep(far_, empty, 0, n);
      const u = far.u; gl.useProgram(far.p); paint(u); seen(u); gl.uniform1i(u.tm, 2); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tm); gl.bindVertexArray(outFar); gl.drawArraysInstanced(gl.POINTS, 0, S.TINY, n); }
    const school = u => { gl.uniform1f(u.cruise, st.cruise); gl.uniform1i(u.tp, 0); gl.uniform1i(u.tv, 1); gl.uniform1i(u.tm, 2); gl.uniform1i(u.heroes, HEROES * 25); gl.uniform1i(u.DET, DET); gl.uniform1i(u.tf, 4); gl.uniform1i(u.fine, 0); gl.uniform1fv(u.cum, cast.cum); gl.uniform1fv(u.lone, cast.lone); gl.uniform1f(u.veil, st.veil); gl.uniform1f(u.grow, st.grow); gl.uniform1f(u.melt, st.melt); gl.uniform1f(u.wide, st.wide); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tm); gl.uniform1f(u.sz, S.fishSize(st.n) * st.size); sign(u); gl.uniform3f(u.dense, DOTS[2], DOTS[1], DOTS[0]); gl.uniform2f(u.rims, st.rim[0], st.rim[1]); gl.uniform1f(u.reach, st.fine ? st.rim[2] : 1e-4); gl.uniform1f(u.each, 131072 / Math.max(1, st.packs) * 2.4); };
    const use = (pr, k = 1) => { const u = pr.u; gl.useProgram(pr.p); gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform3fv(u.eye, cam.eye); gl.uniform2fv(u.fog, cam.fog); gl.uniform1f(u.time, t); gl.uniform1f(u.px, cam.px * k); paint(u); return u; };
    { const u = use(dust); gl.uniform1f(u.travel, st.travel); gl.bindVertexArray(empty); gl.drawArrays(gl.POINTS, 0, 1100); }
    const n = st.packs, near = st.fine, quick = st.intro > 5.3, run = (u, va, dots, c, fine) => { if (!c) return; gl.uniform1i(u.fine, fine); gl.bindVertexArray(va); gl.drawArraysInstanced(gl.POINTS, 0, dots, c); };
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, tf_); st.dots = n * S.TINY + (near ? near.reduce((s, c, g) => s + c * DOTS[g], 0) : 0);
    if (quick) { const u = use(pack, .053); school(u); prep(all_, inAll, 0, n); if (near) { gl.uniform1i(u.fine, 1); near.forEach((c, g) => { if (c) prep(few_, inFew, BASE[g], c); }); }
      const v = use(fast, .053); school(v); run(v, outAll, S.TINY, n, 0); if (near) near.forEach((c, g) => run(v, outFew[g], DOTS[g], c, 1)); }
    { const u = use(draw, .053); school(u); gl.uniform1i(u.only, quick ? 1 : 0); if (quick) { run(u, move[0].va, S.TINY, move[0].n, 0); if (near) for (const g of TIER) run(u, move[g + 1].va, DOTS[g], move[g + 1].n, 1); } else { run(u, slowAll, S.TINY, n, 0); if (near) near.forEach((c, g) => run(u, slowFew[g], DOTS[g], c, 1)); } }
    gl.bindVertexArray(null);
  };
  st.blank = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(...rgb(COL.bg), 1); gl.clear(gl.COLOR_BUFFER_BIT); };
  st.timed = fn => { if (!tq || q) { fn(); if (q && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { const m = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; st.gpu = st.gpu ? st.gpu * .9 + m * .1 : m; } gl.deleteQuery(q); q = null; } return; }
    q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); fn(); gl.endQuery(tq.TIME_ELAPSED_EXT); };
  st.end = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  return st;
}

// 画面の出し方。戻す時は true にし、SCROLL は whale.css の html.whale-home も一緒に戻す
const GEAR = false;                                                                               // 設定ボタン(歯車)を出す
const SCROLL = false;                                                                             // スクロールで寄る。false なら、スクロールしない1画面

// 設定の項目。[名前の印, 画面での呼び方, 1のときの目盛り, 目盛りの上限]
const DIALS = [['near', 'カメラの近さ', 100, 100], ['hold', 'クジラの形を保つ度合い', 100, 100], ['free', '泳ぎの自由さ', 100, 100], ['leave', '離れる魚の量', 100, 100], ['vary', '大きい魚の割合', 100, 100], ['melt', '粒へのほどけ', 100, 100], ['mix', '分裂と合体の速さ', 100, 400], ['size', '魚の大きさ', 100, 180]];
const VIEW = `<div class="whale" id="top">
  <div class="sea">
  <canvas aria-label="魚の群れが集まって、大きなクジラの形で泳いでいる"></canvas>
  <p class="fail" hidden>この端末では群れを動かせませんでした。</p>
  </div>
  <div class="way"></div>
  <p class="name" aria-hidden="true"><b data-p="k">大野優剛</b><span> <i data-p="s">/</i> <i data-p="y">Yuugou</i><i data-p="o">Ohno</i></span></p>
  <section class="panel" id="panel" aria-label="群れの調整" hidden>
    <fieldset><legend>動き。項目を動かすと、その値で固定します</legend><div class="seg" id="auto"></div></fieldset>
    ${DIALS.map(([k, name, , top]) => `<div class="hold"><label for="${k}">${name} <output id="${k}_v"></output></label><input id="${k}" type="range" min="0" max="${top}"></div>`).join('')}
    <details><summary>生きものの数</summary><p>だいたいの数です。残りはすべて、いちばん小さいいわしになります。大きい魚は、クジラの体の中ではいわしに分かれています。</p>
    <div class="seg" style="margin-bottom:10px"><button type="button" id="loose">クジラをほどいて見る</button></div>
    ${S.CAST.map((c, i) => `<div class="hold"><label for="c${i}">${c.name} <output id="c${i}_v"></output></label><input id="c${i}" type="range" min="0" max="100"></div>`).join('')}
    <div class="seg"><button type="button" id="cast0">はじめの数に戻す</button><button type="button" id="castc">数をコピー</button></div><p id="casts" class="said"></p></details>
    <fieldset><legend>背景</legend><div class="seg" id="back"></div></fieldset>
    <fieldset><legend>魚の数</legend><div class="seg" id="num"></div></fieldset>
    <p class="meter" id="meter" aria-live="off">計測中</p>
  </section>
  <button class="gear" type="button" aria-label="群れの調整" aria-expanded="false" aria-controls="panel"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10.05 4.96L10.27 1.95L13.73 1.95L13.95 4.96L15.60 5.65L17.89 3.67L20.33 6.11L18.35 8.40L19.04 10.05L22.05 10.27L22.05 13.73L19.04 13.95L18.35 15.60L20.33 17.89L17.89 20.33L15.60 18.35L13.95 19.04L13.73 22.05L10.27 22.05L10.05 19.04L8.40 18.35L6.11 20.33L3.67 17.89L5.65 15.60L4.96 13.95L1.95 13.73L1.95 10.27L4.96 10.05L5.65 8.40L3.67 6.11L6.11 3.67L8.40 5.65Z M12 8.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8Z"/></svg></button>
</div>`;

let played = false;                                                                              // 名前がほどける始まりは、サイトを開いた時の1回だけ
// 画面を root に置いて動かす。片付ける関数を返す
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function mount(root, { skip = false } = {}) {                                                 // skip は、始まりを飛ばしてすぐクジラを出す
  root.innerHTML = VIEW; const $ = s => root.querySelector(s), canvas = $('canvas'), main = $('.whale'), way = $('.way'); main.classList.toggle('fixed', !SCROLL); $('.gear').hidden = !GEAR;
  let w; try { w = start(canvas); } catch (e) { console.warn('whale', e); $('.fail').hidden = false; $('.gear').hidden = true; main.classList.add('plain'); return () => { root.innerHTML = ''; }; }
  const top = phone ? 2 : 0; let level = top, stuck = 0, was = 1e9, fixed = 0, hold = 1, near = 0, drag = null, mouse = [9, 9], push = 0, last = 0, avg = 16.7, slow = 0, res = 1, dead = false, dev = 0, capped = 0;
  const setN = () => { const n = fixed || LEVEL[level]; w.goalN = n; if (!w.t || n > w.n || w.t < 1) w.n = n; root.querySelectorAll('#num button').forEach(b => b.setAttribute('aria-pressed', +b.value === fixed)); };
  [[0, '自動'], [27000, '2万'], [68000, '5万'], [100000, '7万']].forEach(([v, t]) => { const b = document.createElement('button'); b.type = 'button'; b.value = v; b.textContent = t; b.onclick = () => { fixed = v; setN(); }; $('#num').append(b); }); setN();
  const sea = v => { w.back = v; main.classList.toggle('deep', v === 2); root.querySelectorAll('#back button').forEach((x, i) => x.setAttribute('aria-pressed', i === v)); };
  ['無地', '群れの海', '深い海'].forEach((t, v) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => sea(v); $('#back').append(b); }); sea(2);
  // 自動の変わり方(drift.js)。設定で動かした項目は lock に入り、「すべて自動」を押すまでその値で止まる
  const D = drift(); let lock = {}; const dial = (k, v) => { const [, , unit] = DIALS.find(d => d[0] === k), e = $('#' + k); e.value = Math.round(v * unit); $(`#${k}_v`).textContent = (lock[k] ? '固定 ' : '') + e.value; };
  const ALL = ['near', 'hold', 'free', 'leave', 'vary', 'melt', 'mix', 'ang'], told = () => { const n = Object.keys(lock).length; root.querySelectorAll('#auto button').forEach((b, i) => b.setAttribute('aria-pressed', i ? n === ALL.length : !n)); };
  ['すべて自動', 'すべて止める'].forEach((t, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { lock = i ? Object.fromEntries(ALL.map(k => [k, true])) : {}; told(); }; $('#auto').append(b); }); told();
  DIALS.forEach(([k, , unit]) => { dial(k, k === 'size' ? 1 : D[k].v); $('#' + k).oninput = e => { const v = e.target.value / unit; if (k !== 'size') { lock[k] = true; D[k].put(v); told(); } else w.size = v; dial(k, v); }; });
  // 種類ごとの数。目盛りは、少ない数ほど細かく選べるようにする
  let people = S.CAST.map(c => c.n); const round = v => v < 30 ? Math.round(v) : v < 300 ? Math.round(v / 5) * 5 : Math.round(v / 50) * 50, talk = () => S.CAST.map((c, i) => `${c.name} ${people[i].toLocaleString()}`).join('、');
  const crowd = i => { $(`#c${i}_v`).textContent = people[i].toLocaleString() + '匹'; }, gather = () => { w.cast(people); $('#casts').textContent = talk(); };
  S.CAST.forEach((c, i) => { const e = $('#c' + i), show = () => { e.value = Math.round(Math.sqrt(people[i] / c.top) * 100); crowd(i); }; show(); e.oninput = () => { people[i] = round((e.value / 100) ** 2 * c.top); crowd(i); gather(); }; e.reset = () => { people[i] = c.n; show(); }; }); $('#casts').textContent = talk();
  $('#loose').onclick = () => { const v = !(lock.hold && D.hold.v < .4); if (v) { lock.hold = true; D.hold.put(.3); } else { delete lock.hold; D.hold.put(1); } $('#loose').textContent = v ? 'クジラに戻す' : 'クジラをほどいて見る'; told(); };
  $('#cast0').onclick = () => { S.CAST.forEach((c, i) => $('#c' + i).reset()); gather(); };
  $('#castc').onclick = e => { const b = e.target, say = t => { b.textContent = t; setTimeout(() => { b.textContent = '数をコピー'; }, 1800); }; (navigator.clipboard ? navigator.clipboard.writeText(talk()) : Promise.reject()).then(() => say('コピーしました'), () => { getSelection().selectAllChildren($('#casts')); say('下の文を選びました'); }); };
  // 9〜21秒ごとに不規則に、もう一方の泳ぎ方へ5秒かけて移る
  let turn = 9 + Math.random() * 5;
  const wander = () => { if (w.live < .3) { w.to = 0; turn = w.t; } else if (w.t > turn) { w.to = 1 - w.to; turn = w.t + 9 + Math.random() * 12; } };
  const gear = $('.gear'), panel = $('.panel'), open = v => { panel.hidden = !v; gear.setAttribute('aria-expanded', v); };
  gear.onclick = () => open(panel.hidden);
  const away = e => { if (!panel.hidden && !panel.contains(e.target) && !gear.contains(e.target)) open(false); }, esc = e => { if (e.key === 'Escape' && !panel.hidden) { open(false); gear.focus(); } };
  document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
  // 海は画面に貼り付き、その上をスクロールの道が通る。マウスの動きは道の上で受ける
  way.onpointerdown = e => { if (e.button || e.target !== way) return; drag = [e.clientX, e.clientY]; if (e.pointerType === 'mouse') way.setPointerCapture(e.pointerId); }; way.onpointerup = way.onpointercancel = () => { drag = null; };
  way.onpointermove = e => { const r = canvas.getBoundingClientRect(), m = [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2];
    if (drag) { D.drag((drag[0] - e.clientX) * .005, e.pointerType === 'mouse' ? (e.clientY - drag[1]) * .004 : 0); drag = [e.clientX, e.clientY]; } else push = Math.min(1, push + Math.hypot(m[0] - mouse[0], m[1] - mouse[1]) * 2); mouse = m; };
  way.onpointerleave = () => { mouse = [9, 9]; };
  canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { if (!dead) location.reload(); });
  const size = () => { const d = Math.min(devicePixelRatio || 1, phone ? 2 : 1.6) * res, W = Math.round(canvas.clientWidth * d), H = Math.round(canvas.clientHeight * d); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } };
  const road = () => !SCROLL ? 0 : Math.min(1, Math.max(0, -main.getBoundingClientRect().top / Math.max(1, way.offsetHeight - innerHeight)));
  // スクロールは、動かした分だけカメラを寄せたり離したりする。手を止めれば、そこから自動の動きに戻る
  let was_ = road(); if (was_ > .02) { D.near.put(was_); near = was_; }
  const set = dt => { const s = road(); if (Math.abs(s - was_) > 1e-5) { D.push(s - was_); was_ = s; } if (dt && !still) D.step(dt, w.t || 0, lock, w.apart);
    near = dt ? near + (D.near.v - near) * (1 - Math.exp(-dt * 5)) : s; hold = D.hold.v;
    // 近さで変わるのはカメラの位置だけ。魚の大きさ、泳ぎ方、粒へのほどけは、どの距離でも同じ仕組みで変わる
    w.near = near; w.live = D.free.v; w.grow = w.wide = D.vary.v; w.leave = D.leave.v; w.remake = D.mix.v; w.melt = D.melt.v;
    w.twist = D.twist(); if (!panel.hidden) for (const [k] of DIALS) if (k !== 'size' && document.activeElement !== $('#' + k)) dial(k, k === 'near' ? near : D[k].v); main.classList.toggle('inside', near > .46); };
  // 奥の群れとの行き来を1組ずつ出す。画面に入っている帯から選ぶ
  const swap = cam => { const e = D.send; if (e.fresh) { e.fresh = false; const l = S.bands(cam), b = l[Math.floor(Math.random() * l.length)]; if (!b) e.till = -1; else if (e.kind === 1) { w.evt = [e.x, b.up > 0 ? .12 : -.14, 0, e.big]; w.evk = [b.k, 1.7, 0, 0]; } else w.evk = [b.k, 0, 2.4, Math.random() * 3 - 1.8]; } if (w.t > e.till || (e.kind === 1 && w.apart > .09)) w.evk = [0, 0, 0, 0]; };
  const one = dt => { set(dt); const cam = S.camera(w.t || 0, canvas.width, canvas.height, D.ang, near), h = Math.tan(S.FOV / 2); swap(cam);
    const ray = [0, 1, 2].map(i => cam.x[i] * mouse[0] * h * cam.as + cam.y[i] * mouse[1] * h - cam.z[i]), l = Math.hypot(...ray);
    if (dt) { wander(); push *= Math.exp(-dt * 1.5); w.foc = [...cam.at, ease(.5, .95, near)]; w.step(dt, hold, cam, ray.map(v => v / l), mouse[0] > 2 ? 0 : push * .9 * (1 - .6 * near)); } w.paint(cam); };
  const inked = text => Promise.race([document.fonts.load(`900 100px ${FONT}`, text), new Promise(r => setTimeout(r, 1600))]).catch(() => 0);
  let ready = still || played || skip || road() > .02; if (!ready) { main.classList.add('opening');
    inked('大野優剛').then(() => { if (dead) return; size(); const W = canvas.width, H = canvas.height, tall = W / H < .8, s = tall ? Math.min(W * .60, H * .218) * .94 : Math.min(W * .19, H * .5) * .94, d = S.letters([...'大野優剛'].map((ch, i) => ({ ch, s, x: W / 2 + (tall ? 0 : (i - 1.5) * s / .94), y: H / 2 + (tall ? (i - 1.5) * s / .94 - H * .02 : 0) })), W, H, FONT); if (d) w.name(d, S.camera(0, W, H)); else main.classList.remove('opening'); ready = played = true; }); }
  size(); if (still) for (let i = 0; i < 420; i++) w.step(1 / 60, 1, S.camera(0, 9, 5), [0, 0, 1], 0);
  let tick = 0, raf = 0, odd = false; const loop = now => { if (dead) return; raf = requestAnimationFrame(loop); if (!ready) { size(); w.blank(); last = now; return; } if (w.intro > 5.2) main.classList.remove('opening');
    // スマホで文字を読んでいる間は、奥の群れを2回に1回だけ描いて、熱と電池を抑える。ページが自動で進む間も、文字の動きを先にする
    const calm = document.documentElement.classList.contains('gliding') || phone && page.y > innerHeight * .8; if (calm && (odd = !odd)) return;
    const gap = now - last, raw = calm ? gap / 2 : gap; last = now; size();
    const dt = still ? 0 : Math.min(gap, 40) / 1000; if (raw < 200) { dev = dev * .95 + Math.abs(raw - avg) * .05; avg = avg * .95 + raw * .05; }
    // 省電力で毎秒30コマに抑えられている時は、減らしても速くならない。軽い場面でもきっちり30コマなら、そうと見なして何も減らさない
    if (phone && !w.gpu && capped < 90 && w.t > 3 && near < .2) capped = Math.abs(avg - 33.3) < 1.5 && dev < 2.2 ? capped + 1 : 0; w.timed(() => one(dt));
    // 寄った時は面積が重いので細かさを、離れている時は魚の数を下げる。どちらも、見て分からないよう少しずつ変える
    // 省電力や裏にある窓でコマ数そのものが抑えられている時は、減らしても速くならないので、そこで止める
    slow = w.t > 3 && avg > 19 && stuck < 2 && capped < 90 && !(capped && near < .2) && !(w.gpu && w.gpu < 9 && avg > 25) ? slow + 1 : 0; if (slow > 24 && near >= .12 && w.rich > .45) { w.rich -= .07; slow = 0; } else if (slow > 24 && near > .4 && res > .6 && !(w.gpu && w.gpu < 11)) { res -= .04; slow = 0; } else if (!fixed && slow > 90 && near < .4 && level < LEVEL.length - 1 && w.n === w.goalN && !(w.gpu && w.gpu < 12)) { stuck = avg > was * .92 ? stuck + 1 : 0; was = avg; level++; slow = 0; avg = 16.7; setN(); }
    if (near < .15 && res < 1 && tick % 30 === 0) res = Math.min(1, res + .04);
    if (++tick % 20 === 0) $('#meter').textContent = `毎秒${Math.round(1000 / avg)}コマ\n魚${w.fish.toLocaleString()}匹、粒${(w.dots / 1e4).toFixed(0)}万` + (w.gpu ? `\n計算と描画 ${w.gpu.toFixed(1)}ミリ秒` : ''); };
  raf = requestAnimationFrame(loop);
  return () => { dead = true; cancelAnimationFrame(raf); root.innerHTML = ''; document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); w.end(); };
}
