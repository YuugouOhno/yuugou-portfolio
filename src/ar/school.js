// 名刺から出てくるクジラと魚の動き。画面にもカメラにも触らない計算だけの部品
// 座標は、見ている人の目が原点、上が +y、はじめの正面が -z。長さは名刺の横幅が 1
// 名刺の上、まわりの海、始まりの画面を、同じ1つの群れが行き来する。切り替えはなく、行き先だけが変わる
import { WHALE, NAME, FISH, POSE } from './ink.js';

// ---- 小さな道具
const { min, max, sin, cos, hypot, abs, PI, exp, floor, sqrt } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], lerp = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const UP = [0, 1, 0], aim = (yaw, pit, r) => [sin(yaw) * cos(pit) * r, sin(pit) * r, -cos(yaw) * cos(pit) * r];

// ---- クジラの体。頭が x=1、尾の付け根が x=-1。ホームのクジラ(src/whale/sim.js)と同じ形の表
const T = [0, .03, .08, .16, .26, .38, .50, .62, .74, .86, .95, 1], TOP = [.012, .034, .056, .088, .124, .150, .156, .138, .102, .062, .042, .034], BOT = [.028, .084, .136, .194, .238, .240, .204, .148, .092, .052, .038, .030], WID = [.036, .092, .132, .172, .208, .214, .190, .144, .088, .042, .022, .016];
const at = (A, t) => { let i = 0; while (i < 10 && t > T[i + 1]) i++; return mix(A[i], A[i + 1], (t - T[i]) / (T[i + 1] - T[i])); };
const BEAT = 1.5;
// ひれの中の場所。part 1 は尾びれ、2 と 3 は左右の胸びれ。a は前後、b は付け根から先
function spot(part, a, b, tm) {
  if (part === 1) { const s = b * 2 - 1, m = abs(s) ** 1.12, ch = (.25 * (1 - m ** 1.9) + .018) * mix(.5, 1, ss(0, .28, m)); return [-.865 - .285 * m ** 1.35 - ch * (.04 + .92 * a), .035 + .06 * m + .1 * m * m * sin(tm * BEAT - 3.3), Math.sign(s) * m * .45]; }
  const sd = part === 2 ? 1 : -1, ph = tm * BEAT * .5 + sd * .25, th = .74 + .42 * sin(ph), c = b ** 1.18 * .985, L = .64, dy = -L * sin(th), dz = L * cos(th) * sd, k = sd * .1 * c * c * cos(ph) / L;
  const ch = (.15 * (1 - .56 * c) + .012 * sin(c * 34) * ss(.15, .4, c)) * (1 - .8 * ss(.82, 1, c)); return [.40 - (.34 + .16 * cos(ph)) * c + (a - .5) * ch * .94, -.135 + dy * c - dz * k, .165 * sd + dz * c + dy * k];
}
// 持ち場。むらなく散らばるように、黄金比で並べる
function seats(n) {
  const o = [], cum = [0]; for (let i = 0; i < 200; i++) { const t = (i + .5) / 200; cum.push(cum[i] + at(TOP, t) + at(BOT, t) + 1.4 * at(WID, t) + .02); }
  const find = u => { const v = u * cum[200]; let i = 0; while (i < 199 && cum[i + 1] < v) i++; return (i + (v - cum[i]) / (cum[i + 1] - cum[i])) / 200; };
  const nb = Math.round(n * .76), nf = Math.round(n * .10), ns = Math.round((n - nb - nf) / 2), g = [.7548776662, .5698402910];
  for (let i = 0; i < nb; i++) {
    const t = find((i * g[0] + .5) % 1), a = (i * g[1] + .5) % 1 * 2 * PI, top = cos(a) > 0, c = cos(a), s = sin(a), h = top ? at(TOP, t) : at(BOT, t), w = at(WID, t), x = 1 - 2 * t;
    const dorsal = c > .93 ? .06 * ss(.56, .665, t) * ss(.735, .665, t) : 0, y = c * h * .95 + dorsal, z = s * w * .95, m = nrm([0, y / max(h, .01) / max(h, .01), z / max(w, .01) / max(w, .01)]);
    // のどの溝。腹側の前半分に、細い明暗のすじを通す
    const belly = ss(.10, -.45, c), groove = belly * ss(-.15, .1, x) * (sin(a * 26) > .1 ? 1 : 0); let tone = belly * .85 - groove * .55; if (abs(c) < .16 && x > .5) tone = .55;
    o.push({ part: 0, x, y, z, n: m, tone: clamp(tone), big: mix(.62, 1.08, ss(0, .2, max(h, w))) });
  }
  for (const [p, k] of [[1, nf], [2, ns], [3, n - nb - nf - ns]]) for (let i = 0; i < k; i++) { const a = (i * g[0] + .5) % 1, b = p === 1 ? (i * g[1] + .5) % 1 : (i + .5) / k; o.push({ part: p, a, b, x: 0, y: 0, z: 0, n: p === 1 ? [0, 1, 0] : [0, .8, p === 2 ? .6 : -.6], tone: p === 1 ? .12 : .12 + .5 * (i % 3 === 0), big: .74 }); }
  return o;
}

export const GROUPS = 6;
// ns: クジラの体になる魚、nf: まわりを泳ぐ魚
export function school(ns = 1700, nf = 620, rnd = Math.random) {
  const N = ns + nf, seat = seats(ns), INKY = FISH.length / 5;
  const P = new Float32Array(N * 3), V = new Float32Array(N * 3), D = new Float32Array(N * 3), U = new Float32Array(N * 3), R = Float32Array.from({ length: N * 4 }, rnd);
  const born = new Float32Array(N).fill(1e9), go = new Float32Array(N).fill(1e9), show = new Float32Array(N), want = new Float32Array(N), len = new Float32Array(N), wet = new Float32Array(N), ink = new Float32Array(N * 4), phase = new Float32Array(N);
  // 描く側へ渡す表。A: 場所と長さ、B: 頭の向きと尾の振り、C: 背の向きと色づき、K: 動かない値(色の明るさ、種類、目印、乱数)
  const A = new Float32Array(N * 4), B = new Float32Array(N * 4), C = new Float32Array(N * 4), K = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { const f = i - ns, r = R[i * 4]; K[i * 4] = i < ns ? seat[i].tone : .25 + .6 * R[i * 4 + 1]; K[i * 4 + 1] = i < ns ? 0 : f < INKY ? 1 : r < .72 ? 0 : r < .9 ? 1 : 2; K[i * 4 + 2] = f >= INKY && f < INKY + 5 ? 1 : 0; K[i * 4 + 3] = r; D[i * 3] = 1; U[i * 3 + 1] = 1; }

  // 名刺の絵から、魚ごとの出どころを決める。体の持ち場は、絵のクジラの中のいちばん近い点と結ぶ
  { const hx = POSE.head, bx = POSE.back, bins = Array.from({ length: 14 }, () => []); const key = (x, y) => { const dx = x - POSE.at[0], dy = y - POSE.at[1]; return [(dx * hx[0] + dy * hx[1]) / POSE.half, (dx * bx[0] + dy * bx[1]) / POSE.half]; };
    const rowOf = u => clamp(floor((u + 1.15) / 2.3 * 14), 0, 13); for (let i = 0; i < WHALE.length; i += 2) { const [u, v] = key(WHALE[i], WHALE[i + 1]); bins[rowOf(u)].push([v, i]); } bins.forEach(b => b.sort((p, q) => p[0] - q[0]));
    const mine = Array.from({ length: 14 }, () => []); seat.forEach((s, i) => { const q = s.part ? spot(s.part, s.a, s.b, 0) : [s.x, s.y]; let r = rowOf(q[0]); while (!bins[r].length) r += r < 7 ? 1 : -1; mine[r].push([q[1], i]); });
    mine.forEach((m, r) => { m.sort((p, q) => p[0] - q[0]); m.forEach(([, i], j) => { const k = bins[r][min(bins[r].length - 1, floor((j + .5) / m.length * bins[r].length))][1]; ink.set([WHALE[k], WHALE[k + 1], hx[0], hx[1]], i * 4); }); });
    for (let j = 0; j < nf; j++) { const i = ns + j; if (j < INKY) { ink.set([FISH[j * 5], FISH[j * 5 + 1], FISH[j * 5 + 2], FISH[j * 5 + 3]], i * 4); continue; } const n = NAME.length / 2, k = floor((j - INKY + .5) / (nf - INKY) * n), k2 = min(n - 1, k + 3), d = nrm([NAME[k2 * 2] - NAME[k * 2] + 1e-3, NAME[k2 * 2 + 1] - NAME[k * 2 + 1], 0]); ink.set([NAME[k * 2], NAME[k * 2 + 1], d[0], d[1]], i * 4); } }

  const st = { mode: 'sea', t: 0, since: 0, formed: true, s: .95, head: aim(-.10, .15, 5.7), dir: [1, 0, .05], speed: .5, card: null, free: false, yaw: 0, pit: 0, N, ns, nf, A, B, C, K, tone: 0, first: true, roll: 1, back: null, gather: 1e9, off: [0, 0, 0], past: [0, 0, 0], still: 0 };
  let trail = [], old = null, base = 0;
  const lay = () => { trail = []; for (let k = 0; k <= 70; k++) trail.push(add(st.head, st.dir, -k * .04 * st.s)); };
  const X0 = 1.06, X1 = -1.36, KS = 34, Sp = new Float32Array(KS * 12);

  // クジラが向かう先。どこにいる時も、楕円の道の少し先を追いかける
  let spinWay = 0; const way = (d, f) => { const L = dot(d, f.h1) * dot(st.dir, f.h2) - dot(d, f.h2) * dot(st.dir, f.h1); if (!spinWay || L * spinWay < -.6 * f.r1) spinWay = L < 0 ? -1 : 1; return spinWay; };   // 今まわっている向きのまま、まわり続ける
  const goal = () => { let f = st.ring;
    if (st.mode !== 'card' || !st.card) { const sea = st.mode === 'sea', close = min(1, hypot(...st.off) / 3), yaw = sea ? 0 : st.yaw + (st.free ? .24 * (1 - .7 * close) * sin(st.t * .16 + base) : 0), pit = sea ? .15 : st.free ? st.pit * .85 + .04 : .07, c = add(aim(yaw, pit, sea || !st.free ? 6.6 : 5.4), st.off), h1 = [cos(yaw), 0, sin(yaw)]; f = { c, h1, h2: [-sin(yaw), 0, cos(yaw)], r1: sea ? 1.45 : st.free ? mix(1.6, .75, close) : 1.0, r2: sea ? 1.0 : st.free ? mix(1.35, .9, close) : 1.1 }; }
    const d = add(st.head, f.c, -1), a = Math.atan2(dot(d, f.h2) / f.r2, dot(d, f.h1) / f.r1) + .8 * way(d, f), small = st.mode === 'card'; return add(add(add(f.c, f.h1, cos(a) * f.r1), f.h2, sin(a) * f.r2), UP, (small ? .06 : .16) * sin(a * 2 + 1)); };
  const ring = c => { const flat = abs(dot(c.n, UP)); let h1 = add(c.x, UP, -dot(c.x, UP)); if (hypot(...h1) < .35) h1 = cross(UP, c.n); h1 = nrm(h1); let h2 = cross(h1, UP); if (dot(h2, flat > .8 ? add([0, 0, 0], c.o, -1) : c.n) < 0) h2 = h2.map(v => -v);
    const e2 = nrm(add(h2.map(v => -v * flat), UP, 1 - flat + .001)); return { h1, h2, e2, c: add(add(c.o, c.n, .36 + .06 * flat), UP, .03), r1: .43, r2: .25 + .10 * flat, n: c.n }; };

  // 今の行き先を変える
  st.to = mode => {
    if (mode === st.mode) return; const from = st.mode, t = st.t; st.mode = mode; st.since = t; st.off = [0, 0, 0];
    if (mode === 'seek') { st.formed = false; for (let i = 0; i < N; i++) { want[i] = i >= ns + INKY + 5 && i < ns + INKY + 5 + nf * .10 ? 1 : 0; go[i] = 1e9; } }
    if (mode === 'card') {
      const near = st.formed && st.card && hypot(...add(st.head, st.card.o, -1)) < 1.3; st.ring = st.card && ring(st.card);
      if (st.first) { // 刷られた絵が、そのまま動き出す
        const there = st.formed; st.first = false; st.formed = true; st.s = POSE.half; st.lift = t + (there ? 2.4 : .95); st.roll = 0; const c = st.card, q = (x, y) => add(c.x.map(v => v * x), c.y, y); st.dir = q(...POSE.head); st.back = q(...POSE.back); st.head = add(add(c.o, q(...POSE.at)), st.dir, POSE.half); st.speed = 0; lay();
        for (let i = 0; i < N; i++) { const f = i - ns, seen = show[i] > .05; want[i] = 1; if (seen) { born[i] = t - 9; go[i] = t + R[i * 4 + 2] * 1.2; continue; }
          born[i] = t + (f < 0 ? .05 + .30 * (1 - (ink[i * 4] - .10) / .42) + .12 * R[i * 4 + 2] : f < INKY ? .25 + .07 * f : 1.3 + 2.2 * (ink[i * 4] + .24) / .47); go[i] = born[i] + (f < 0 ? .5 : .55) + .3 * R[i * 4 + 3]; show[i] = 0; wet[i] = 0; }
      } else if (!near) { // 離れた所から、名刺の上へ集まり直す
        st.formed = true; st.s = .31; const f = st.ring; st.head = add(f.c, f.h1, -.3); st.dir = f.h1.slice(); st.speed = .2; st.roll = 1; lay(); for (let i = 0; i < N; i++) { want[i] = 1; go[i] = t + .1 + 1.1 * R[i * 4 + 2]; } }
    }
    if (mode === 'around') { base = -st.t * .16; if (from === 'card') { // 名刺から外れたら、クジラの形もほどけて、見ている人のまわりへ散らばる。しばらくして、また集まる
        st.formed = false; st.gather = t + 6.5; const c = st.card?.o || st.head; for (let i = 0; i < N; i++) { const o = i * 3, k = .5 + 1.5 * R[i * 4 + 1], d = nrm([P[o] - c[0] + .5 * (R[i * 4] - .5), P[o + 1] - c[1] + .5 * (R[i * 4 + 2] - .3), P[o + 2] - c[2] + .5 * (R[i * 4 + 3] - .5)]); for (let q = 0; q < 3; q++) V[o + q] += d[q] * k; want[i] = 1; go[i] = t + .5 * R[i * 4 + 2]; if (born[i] > t) born[i] = t; } }
      else if (!st.formed) { // 名刺がまだ出てこない時は、奥から泳いでくる
        st.formed = true; st.s = 1.0; st.roll = 1; st.head = aim(st.yaw - .75, st.pit * .8 + .15, 7.5); st.dir = nrm(add(aim(st.yaw + .2, st.pit * .85, 4.4), st.head, -1)); lay(); st.fresh = t; for (let i = 0; i < N; i++) { want[i] = 1; if (show[i] < .05) { born[i] = t + .8 * R[i * 4 + 2]; go[i] = -1; wet[i] = 1; } } } }
  };
  // 見ている人が d だけ進む。目はいつも原点なので、まわりの海ごと逆へずらす。off は、海のまん中が目からどれだけ離れたか。近づき切った後は、群れも一緒に先へ進むので、通り過ぎて何もなくなることはない
  st.move = d => { if (st.mode !== 'around') return; const l = hypot(...st.off), n = l > 1e-6 ? st.off.map(v => v / l) : [0, 0, 0], out = -dot(d, n), slip = out > 0 ? out * min(1, (l / 3.1) ** 3) : 0, q = add(d.map(v => -v), n, -slip); st.still = 0; st.past = add(st.past, d, -1); st.off = add(st.off, q); st.head = add(st.head, q); trail = trail.map(p => add(p, q)); for (let i = 0; i < N * 3; i++) P[i] += q[i % 3]; };
  // 向きのセンサーが使えるようになった時に、世界ごと回して、見た目を変えずにつなぐ。q は3本の軸(列)
  st.turn = q => { const f = v => [q[0][0] * v[0] + q[1][0] * v[1] + q[2][0] * v[2], q[0][1] * v[0] + q[1][1] * v[1] + q[2][1] * v[2], q[0][2] * v[0] + q[1][2] * v[1] + q[2][2] * v[2]]; for (const a of [P, V, D, U]) for (let i = 0; i < N; i++) a.set(f(a.subarray(i * 3, i * 3 + 3)), i * 3); st.head = f(st.head); st.dir = f(st.dir); if (st.back) st.back = f(st.back); trail = trail.map(f); old = null; };

  const spine = () => { // 頭の通った跡に、体を沿わせる
    const s = st.s, gap = (X0 - X1) / (KS - 1) * s; let j = 0, a = st.head, walk = 0; const pts = []; let need = 0;
    for (let k = 0; k < KS; k++) { need = max(0, (1 - (X0 - (X0 - X1) * k / (KS - 1))) * s); while (j < trail.length) { const b = trail[j], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (walk + l >= need || j === trail.length - 1) break; walk += l; a = b; j++; }
      const b = trail[min(j, trail.length - 1)], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = l > 1e-6 ? add(b, a, -1).map(v => v / l) : st.dir.map(v => -v); pts.push(add(a, d, need - walk)); }
    // 跡のままだと曲がりすぎるので、半分は頭の向きのまっすぐな体に寄せる
    const up0 = st.roll < 1 && st.back ? nrm(lerp(st.back, UP, ss(0, 1, st.roll))) : UP, tm = st.t * (st.mode === 'card' ? 1.35 : 1); const mid = pts[10], q = pts.map((p, k) => { const x = X0 - (X0 - X1) * k / (KS - 1), str = add(mid, st.dir, (x - (X0 - (X0 - X1) * 10 / (KS - 1))) * s); return lerp(p, str, .42); });
    for (let k = 0; k < KS; k++) { const x = X0 - (X0 - X1) * k / (KS - 1), t = nrm(add(q[max(0, k - 2)], q[min(KS - 1, k + 2)], -1)); let u = nrm(add(up0, t, -dot(up0, t))), w = cross(t, u); const g = st.bank * (1 - .3 * k / KS) * st.roll; const cg = cos(g), sg = sin(g), u2 = add(u.map(v => v * cg), w, sg); w = cross(t, u2); u = u2;
      const e = 1 - ss(-1.15, .55, x), kx = x * 2.3 + tm * BEAT, d = max(0, -.74 - x), y = (.05 * x * x + (.035 + .15 * e * e) * sin(kx) + .03 * sin(tm * BEAT + 2.6) * (1 - e) - .55 * d * d / (d + .1) * cos(kx)) * mix(.15, 1, st.wave); const p = add(q[k], u, y * s); Sp.set([...p, ...t, ...u, ...w], k * 12); }
    for (let k = 1; k < KS - 1; k++) { const o = k * 12, t = nrm([Sp[o - 12] - Sp[o + 12], Sp[o - 11] - Sp[o + 13], Sp[o - 10] - Sp[o + 14]]); Sp[o + 3] = t[0]; Sp[o + 4] = t[1]; Sp[o + 5] = t[2]; }
  };
  st.bank = 0; st.wave = 1; st.lift = 0;

  // card: 名刺の姿勢 { o, x, y, n }(見えていない時も、消えるまでは最後の場所)。yaw, pit: 見ている向き。free: 向きのセンサーが使えるか
  st.step = (dt, look) => {
    dt = clamp(dt, 1e-4, .05); st.t += dt; const t = st.t; st.card = look.card; st.free = look.free; const lag = 1 - exp(-dt * (st.mode === 'around' ? mix(3.2, 1.1, ss(2, 6, t - st.since)) : .7)); st.yaw += Math.atan2(sin(look.yaw - st.yaw), cos(look.yaw - st.yaw)) * lag; st.pit += (look.pit - st.pit) * lag;
    const onCard = st.mode === 'card' && st.card; if (onCard) st.ring = ring(st.card);
    // 1. 名刺が動いた分だけ、名刺の上のものを一緒に動かす
    if (onCard && old) { const a = old, b = st.card, m = new Float64Array(9), q = [0, 0, 0]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 3 + c] = b.x[r] * a.x[c] + b.y[r] * a.y[c] + b.n[r] * a.n[c];
      const spin = (x, y, z) => { q[0] = m[0] * x + m[1] * y + m[2] * z; q[1] = m[3] * x + m[4] * y + m[5] * z; q[2] = m[6] * x + m[7] * y + m[8] * z; }, f = v => { spin(v[0] - a.o[0], v[1] - a.o[1], v[2] - a.o[2]); return [q[0] + b.o[0], q[1] + b.o[1], q[2] + b.o[2]]; }, r = v => { spin(v[0], v[1], v[2]); return q.slice(); };
      if (hypot(...add(a.o, b.o, -1)) + hypot(...add(a.x, b.x, -1)) + hypot(...add(a.n, b.n, -1)) > 1e-5) { st.head = f(st.head); st.dir = r(st.dir); if (st.back) st.back = r(st.back); trail = trail.map(f);
        for (let i = 0; i < N; i++) { const o = i * 3, x = P[o] - a.o[0], y = P[o + 1] - a.o[1], z = P[o + 2] - a.o[2], w = ss(3, 1.3, sqrt(x * x + y * y + z * z)); if (w <= 0) continue; spin(x, y, z); for (let k = 0; k < 3; k++) P[o + k] += (q[k] + b.o[k] - P[o + k]) * w;
          if (w > .9) for (const v of [D, U, V]) { spin(v[o], v[o + 1], v[o + 2]); v[o] = q[0]; v[o + 1] = q[1]; v[o + 2] = q[2]; } } } }
    old = onCard ? st.card : null;
    if ((st.still += dt) > 5) st.off = st.off.map(v => v * exp(-dt * .07));                                   // 立ち止まってしばらくしたら、群れはまた、見ている人のまわりへゆっくり戻る
    if (st.mode === 'around' && !st.formed && t > st.gather) { st.formed = true; st.head = add(aim(st.yaw - .16, st.pit * .85 + .08, 5.2), st.off); st.dir = nrm([cos(st.yaw), .06, sin(st.yaw)]); st.s = 1.02; st.speed = .5; spinWay = 0; lay(); for (let i = 0; i < ns; i++) go[i] = t + 1.6 * R[i * 4 + 2]; }
    // 2. クジラの頭を進める
    const small = st.mode === 'card', waiting = small && t < st.lift; st.wave += ((waiting ? 0 : 1) - st.wave) * (1 - exp(-dt * 1.2)); if (!waiting) { st.roll = min(1, st.roll + dt / 3.2);
      const sg = small ? .31 : st.mode === 'sea' ? .92 : 1.02; st.s *= exp(clamp(Math.log(sg / st.s), -1, 1) * (1 - exp(-dt * (small ? .9 : .55)))); const g = goal(), to = add(g, st.head, -1), d = hypot(...to), sp = small ? .23 : st.mode === 'sea' ? .55 : clamp(.80 + .5 * (d - 1.8), .7, 2.8) * mix(.4, 1, ss(-.2, .8, dot(nrm(to), st.dir))); st.speed += (sp - st.speed) * (1 - exp(-dt * 1.1));
      const lim = (small ? 1.25 : st.mode === 'sea' ? .85 : hypot(...st.head) < 3 && dot(st.dir, st.head) < 0 ? 2.4 : 1.05) * dt, w = nrm(to), c = clamp(dot(w, st.dir), -1, 1), an = Math.acos(c), k = an > 1e-4 ? min(1, lim / an) : 0, was = st.dir; let side = c < -.98 ? cross(st.dir, UP) : w; st.dir = nrm(lerp(st.dir, side, k)); st.head = add(st.head, st.dir, st.speed * dt);
      const yawRate = dot(cross(was, st.dir), UP) / dt; st.bank += (clamp(yawRate * .55, -.6, .6) - st.bank) * (1 - exp(-dt * 1.3)); }
    if (!trail.length) lay(); if (hypot(...add(st.head, trail[0], -1)) > .035 * st.s) { trail.unshift(st.head.slice()); if (trail.length > 190) trail.length = 190; } spine();
    // 3. 1匹ずつ
    const s = st.s, tm = t * (small ? 1.35 : 1), c = st.card, f = st.ring, ease = 1 - exp(-dt * 2.2), wide = 1 - .5 * min(1, hypot(...st.off) / 3), headV = st.dir.map(v => v * st.speed);
    for (let i = 0; i < N; i++) {
      const o = i * 3, r0 = R[i * 4], r1 = R[i * 4 + 1], r2 = R[i * 4 + 2], r3 = R[i * 4 + 3], isSeat = i < ns; let sized, tx, ty, tz, dx, dy, dz, ux = 0, uy = 1, uz = 0, vx = 0, vy = 0, vz = 0, tight = 0;
      if (t < born[i] && born[i] < 1e8) { show[i] = 0; A[i * 4 + 3] = 0; continue; }
      const printed = small && t < go[i] && go[i] - born[i] < 2 && born[i] > st.since - .5 && c;
      if (printed) { // 絵の上でじっとしている
        const x = ink[i * 4], y = ink[i * 4 + 1], a = ink[i * 4 + 2], b = ink[i * 4 + 3]; for (let k = 0; k < 3; k++) { P[o + k] = c.o[k] + c.x[k] * x + c.y[k] * y + c.n[k] * .004; D[o + k] = c.x[k] * a + c.y[k] * b; U[o + k] = -c.x[k] * b + c.y[k] * a; V[o + k] = 0; } show[i] += (1 - show[i]) * (1 - exp(-dt * 9)); wet[i] = 0;
        len[i] = isSeat ? .10 * POSE.half : i - ns < INKY ? FISH[(i - ns) * 5 + 4] : .034;
      } else {
        const act = go[i] < 1e8 ? clamp((t - go[i]) / (isSeat ? .9 : 2.2)) : 0;
        if (isSeat && st.formed) { const q = seat[i]; let x = q.x, y = q.y, z = q.z; if (q.part) [x, y, z] = spot(q.part, q.a, q.b, tm); else x = clamp(x + .035 * sin(t * (.5 + .4 * r1) + r0 * 6.3), -1, 1);
          const h = clamp((X0 - x) / (X0 - X1) * (KS - 1), 0, KS - 1.001), j = floor(h), e = h - j, a = j * 12, b = a + 12, g = n => Sp[a + n] + (Sp[b + n] - Sp[a + n]) * e; const Ux = g(6), Uy = g(7), Uz = g(8), Wx = g(9), Wy = g(10), Wz = g(11);
          tx = g(0) + (Ux * y + Wx * z) * s; ty = g(1) + (Uy * y + Wy * z) * s; tz = g(2) + (Uz * y + Wz * z) * s; dx = g(3); dy = g(4); dz = g(5); vx = headV[0]; vy = headV[1]; vz = headV[2];
          const nx = Ux * q.n[1] + Wx * q.n[2], ny = Uy * q.n[1] + Wy * q.n[2], nz = Uz * q.n[1] + Wz * q.n[2]; ux = ny * dz - nz * dy; uy = nz * dx - nx * dz; uz = nx * dy - ny * dx; if (ux * Ux + uy * Uy + uz * Uz < 0) { ux = -ux; uy = -uy; uz = -uz; }
          tight = 1; sized = .100 * s * q.big * (.85 + .3 * r2);
        } else if (small && f && act > 0) { // 名刺のまわりを回る魚
          const k = i % GROUPS, a = k * 2.4 + t * (.42 + .05 * (k % 3)) * (k % 2 ? 1 : -1) + (r0 - .5) * 1.5, rr = .80 + .36 * r1 + .05 * sin(t * .7 + r2 * 6), u = cos(a) * .74 * rr, v = sin(a) * .47 * rr, w = -.20 + .34 * r3 + .06 * sin(t + r0 * 6), sg = k % 2 ? 1 : -1; tx = f.c[0] + f.h1[0] * u + f.e2[0] * v + f.n[0] * w; ty = f.c[1] + f.h1[1] * u + f.e2[1] * v + f.n[1] * w; tz = f.c[2] + f.h1[2] * u + f.e2[2] * v + f.n[2] * w;
          const du = -sin(a) * .74 * sg, dv = cos(a) * .47 * sg, l = hypot(du, dv); dx = (f.h1[0] * du + f.e2[0] * dv) / l; dy = (f.h1[1] * du + f.e2[1] * dv) / l; dz = (f.h1[2] * du + f.e2[2] * dv) / l; tight = .35; sized = i - ns < INKY ? mix(.09, FISH[(i - ns) * 5 + 4], .5) : (.030 + .032 * r2) * [1, 1.35, 1.6][K[i * 4 + 1]];
        } else if (st.mode === 'sea') { // 始まりの海。帯になって、クジラの前と後ろを流れる
          const k = i % 4, u = ((r0 * 1.0 + t * (.016 + .004 * k) * (k % 2 ? 1 : -1)) % 1 + 1) % 1 * 2 - 1, d = [4.4, 6.2, 7.6, 9.0][k] + .8 * r2, wv = .05 * sin(u * 5 + t * .3 + k * 2) + .03 * sin(u * 11 - t * .2 + k), g = aim(u * .52, [.02, .30, .11, .22][k] + wv + (r1 - .5) * (.05 + .05 * r3), d); if (abs(u) > .93 && hypot(g[0] - P[o], g[2] - P[o + 2]) > 2) { P[o] = g[0]; P[o + 1] = g[1]; P[o + 2] = g[2]; } tx = g[0]; ty = g[1]; tz = g[2]; dx = k % 2 ? 1 : -1; dy = .08 * cos(u * 5 + t * .3 + k * 2) * dx; dz = 0; tight = .12; sized = (.09 + .07 * r2) * [1, 1.3, 1.6][K[i * 4 + 1]];
        } else { // まわりの海を泳ぐ魚。センサーがない時は、前だけを泳ぐ
          const k = i % GROUPS, near = k < (st.formed ? 3 : 4) || !st.free, a = near ? st.yaw + ((st.free ? .5 : .42) * sin(t * (.13 + .03 * k) + k * 2.1) + (r0 - .5) * (st.free ? .8 : .7)) * wide : k * 1.7 + t * .07 * (k % 2 ? 1 : -1) + (r0 - .5) * 1.1, el = (near ? st.pit * (st.free ? .8 : 0) : -.15 + .28 * (k % 3 - 1)) + (k % 3 - 1) * (st.free ? .20 : .30) + (r1 - .5) * .34 + .04 * sin(t * .5 + r2 * 6), d = (st.free ? 3.0 + .75 * (k % 4) : [4.2, 7.4, 4.8][k % 3]) + 1.3 * r2, g = aim(a, el, d), way = near ? cos(t * (.13 + .03 * k) + k * 2.1) > 0 ? 1 : -1 : k % 2 ? 1 : -1; tx = g[0] + st.off[0]; ty = g[1] + st.off[1]; tz = g[2] + st.off[2]; dx = cos(a) * way; dy = .1 * cos(t * .5 + r2 * 6); dz = sin(a) * way; tight = .12; sized = (.10 + .13 * r2) * [1, 1.4, 1.8][K[i * 4 + 1]] * (isSeat ? .7 : 1);
        }
        const ex = tx - P[o], ey = ty - P[o + 1], ez = tz - P[o + 2], d = hypot(ex, ey, ez); if (go[i] < 0) { P[o] = tx; P[o + 1] = ty; P[o + 2] = tz; go[i] = 0; }
        else { // 遠い時は弧を描いて泳ぎ、近づいたら持ち場に合わせる
          const near = ss(.55 * max(s, .4), .06 * s + .03, d), top = (small ? .75 : .95) + d * (small ? 1.15 : .55) * mix(.7, 1.2, r1), gain = min(tight > .5 ? 7 : 2.4, top / max(d, 1e-3)) * mix(.15, 1, act), sw = min(d, 1) * .55 * (1 - near); const wx = vx + ex * gain + sw * sin(P[o + 1] * 2.3 + t * .9 + r0 * 5), wy = vy + ey * gain + sw * .7 * sin(P[o + 2] * 2.1 + t * .8 + r1 * 5), wz = vz + ez * gain + sw * sin(P[o] * 2.2 - t * .7 + r2 * 5);
          const k = 1 - exp(-dt * mix(small ? 3.2 : 2.2, tight > .5 ? 16 : 3, near)); V[o] += (wx - V[o]) * k; V[o + 1] += (wy - V[o + 1]) * k; V[o + 2] += (wz - V[o + 2]) * k; P[o] += V[o] * dt; P[o + 1] += V[o + 1] * dt; P[o + 2] += V[o + 2] * dt;
          const sp = hypot(V[o], V[o + 1], V[o + 2]), m = near * (tight > .5 ? 1 : .55); if (sp > .02) { dx = mix(V[o] / sp, dx, m); dy = mix(V[o + 1] / sp, dy, m); dz = mix(V[o + 2] / sp, dz, m); } ux *= near; uy = mix(1, uy, near); uz *= near; }
        // 目の前を横切る魚は、よけさせる
        const l = hypot(P[o], P[o + 1], P[o + 2]); if (l < .8 && !small) { const k = (.8 - l) * min(1, dt * 4) / max(l, .05); P[o] += P[o] * k; P[o + 1] += P[o + 1] * k; P[o + 2] += P[o + 2] * k; }
        // 名刺より下へは潜らない
        if (small && c) { const h = (P[o] - c.o[0]) * c.n[0] + (P[o + 1] - c.o[1]) * c.n[1] + (P[o + 2] - c.o[2]) * c.n[2]; if (h < .012 && h > -.4) { const k = .012 - h; P[o] += c.n[0] * k; P[o + 1] += c.n[1] * k; P[o + 2] += c.n[2] * k; } }
        const turn = 1 - exp(-dt * 7); let a = D[o] + (dx - D[o]) * turn, b = D[o + 1] + (dy - D[o + 1]) * turn, e = D[o + 2] + (dz - D[o + 2]) * turn, q = hypot(a, b, e) || 1; a /= q; b /= q; e /= q; D[o] = a; D[o + 1] = b; D[o + 2] = e;
        ux = U[o] + (ux - U[o]) * turn; uy = U[o + 1] + (uy - U[o + 1]) * turn; uz = U[o + 2] + (uz - U[o + 2]) * turn; q = ux * a + uy * b + uz * e; ux -= a * q; uy -= b * q; uz -= e * q; q = hypot(ux, uy, uz) || 1; U[o] = ux / q; U[o + 1] = uy / q; U[o + 2] = uz / q;
        len[i] += (sized - len[i]) * (len[i] ? ease : 1); show[i] += (want[i] - show[i]) * (1 - exp(-dt * (want[i] ? 2.6 : 3.2))); wet[i] = min(1, wet[i] + dt / 1.6);
      }
      phase[i] += dt * (5 + 5 * r3 + 5 * hypot(V[o], V[o + 1], V[o + 2]) * (small ? 2 : 1));
      const q = i * 4; A[q] = P[o]; A[q + 1] = P[o + 1]; A[q + 2] = P[o + 2]; A[q + 3] = len[i] * (show[i] < .06 ? 0 : show[i]); B[q] = D[o]; B[q + 1] = D[o + 1]; B[q + 2] = D[o + 2]; B[q + 3] = phase[i]; C[q] = U[o]; C[q + 1] = U[o + 1]; C[q + 2] = U[o + 2]; C[q + 3] = wet[i];
    }
  };
  // はじめは海の中を、クジラの形で泳いでいる
  want.fill(1); for (let i = ns; i < N; i++) if (R[i * 4 + 3] > .6) want[i] = 0; born.fill(-1); go.fill(-1); wet.fill(1); lay();
  return st;
}
