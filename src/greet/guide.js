import { fishPoints } from '../whale/sim.js';
import { page } from './page.js';
// 案内の魚。クジラの群れから1匹出てきて、文字をよけて泳ぎ、いちばん下で「クジラに戻る」の下へ来て、最後はクジラに合流して消える。奥の群れにいるまぐろと同じ粒の並び、同じ色で描く
// 項目のヘッダー(bar)を付けたら、go('bar') で5匹に分かれ、spot の字を持ち上げる。いまは bar を渡していないので、1匹のまま泳ぐ
const N = 1500, P = fishPoints(N, 2), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, k) => { k = Math.min(1, Math.max(0, k)); return a.map((v, i) => v + (b[i] - v) * k); };
const INK = hex('#17122b'), MID = hex('#5a45b8'), SEA = hex('#a18af6'), PALE = hex('#f3efff'), step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rnd = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
// 背は紫、腹は白。粒ごとに少しずつ明るさを変える。同じ色をまとめて塗れるよう、色ごとに番号を分けておく
const INKS = new Map(); for (let i = 0; i < N; i++) { const w = P[i * 4 + 3], part = Math.floor(w / 4), k = w - part * 4 - 1, r = Math.floor(rnd(i) * 4) / 4; let c = part === 1 ? INK : part > 1 ? mix(MID, SEA, .35 + .5 * r) : mix(mix(MID, SEA, .25 + .75 * r), mix(PALE, SEA, .28 * r), step(.22, -.22, k)); const key = `rgb(${c.map(v => Math.round(v / 6) * 6).join()})`; if (!INKS.has(key)) INKS.set(key, []); INKS.get(key).push(i); }

// 同じ絵を2枚に出す。奥の1枚はカードの後ろにいつも見え、手前の1枚は、文字に重ならない所でだけ現れる
// end 戻るリンク、room 文字を読む範囲、solid 前を横切らない押す所、signal 片付けの合図
export function guide({ end, room, solid = [], signal, bar = null, spot = () => ({ key: null }), lift = () => {} }) {
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches, root = document.documentElement, BOX = 260, dpr = Math.min(devicePixelRatio || 1, 2);
  const [back, cv] = ['guide deep', 'guide'].map(c => { const o = document.createElement('canvas'); o.className = c; o.setAttribute('aria-hidden', 'true'); o.width = o.height = BOX * dpr; o.style.width = o.style.height = BOX + 'px'; o.style.opacity = 0; document.body.append(o); return o; }), g = cv.getContext('2d'), gb = back.getContext('2d');
  // 居場所は画面の左上から測る。yaw 体の向き(0 右、π 左)、tilt 上下の傾き、bend 体の曲がり、beat 尾の拍、a 濃さ、front 手前に出ている度合い
  const f = { x: 0, y: 0, vx: 0, vy: 0, yaw: 0, side: 1, tilt: 0, bend: 0, beat: 0, len: 12, a: 0, front: 0, push: 0 }; let raf = 0, last = 0, home = 'whale', since = 0, t = 0, rest = null, till = 0, text = [], old = null;
  // 5匹の群れ。split は分かれている度合い(0 1匹、1 5匹)。seat はいる項目、perched は持ち上げている項目
  const five = Array.from({ length: 5 }, () => ({ x: 0, y: 0, yaw: 0, side: 1, tilt: 0, beat: Math.random() * 6, push: 0, len: 16, bend: 0 })); let split = 0, perched = null, seat = null;
  const form = (k, w) => { const d = k - 2, gap = Math.max(11, Math.min(20, w / 4.6)); return { x: d * gap + Math.sin(t * 1.7 + k * 2.3) * 1.2, y: -d * d * .9 + Math.sin(t * 5.2 + k * 1.3) * 1.5 + (gap < 13 ? (k % 2) * 5 : 0) }; };
  const school = dt => { const s = spot(), q = home === 'bar' && s.key === seat?.key ? goal() : null, there = q !== null && Math.hypot(q.x - f.x, q.y - f.y) < 16;
    if (!there && perched !== null) lift(perched = null); else if (there && perched === null) lift(perched = s.key);
    split = Math.max(0, Math.min(1, split + (there ? 3.4 : -5.2) * dt)); if (!split) return; const e = 1 - split, g = e * e * (3 - 2 * e);
    five.forEach((o, k) => { const p = form(k, seat.w), x = p.x * (1 - g), y = p.y * (1 - g), vx = (x - o.x) / dt + f.vx, vy = (y - o.y) / dt + f.vy, v = Math.hypot(vx, vy); o.x = x; o.y = y; o.len = (small() ? 16 : 18) * (1 + .35 * g);
      if (Math.abs(vx) > 5) o.side = Math.sign(vx); o.yaw += ((o.side > 0 ? 0 : Math.PI) - o.yaw) * (1 - Math.exp(-dt * 9)); const lean = Math.max(-.6, Math.min(.6, Math.atan2(vy, Math.abs(vx) + 26) * Math.min(1, v / 40))); o.tilt += (lean - o.tilt) * (1 - Math.exp(-dt * 9)); o.beat += dt * (6 + Math.min(18, v * .06)); o.push += (Math.min(1, v / 240) - o.push) * .2; }); };
  const whale = () => ({ x: innerWidth * .5, y: innerHeight * .46 }), small = () => innerWidth < 560;
  // 文字のある場所。ページの上での位置で覚えておく
  const read = () => { const y = page.y, r = document.createRange(); text = []; const w = document.createTreeWalker(room, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (w.currentNode.data.trim()) { r.selectNodeContents(w.currentNode); for (const b of r.getClientRects()) text.push([b.left - 5, b.top + y - 2, b.right + 5, b.bottom + y + 2]); } for (const o of solid) { const b = o.getBoundingClientRect(); text.push([b.left - 3, b.top + y - 3, b.right + 3, b.bottom + y + 3]); } };
  const clear = (x, y, w, h) => { const Y = y + page.y; for (const b of text) if (x + w > b[0] && x - w < b[2] && Y + h > b[1] && Y - h < b[3]) return false; return true; };
  // 次に寄る場所。文字のないすき間から、いまの場所と画面の真ん中に近い所を選ぶ
  const perch = () => { const L = small() ? 58 : 78, w = L * .56, h = L * .24, W = innerWidth, H = innerHeight, all = []; for (let y = H * .12; y < H * .86; y += 14) for (let x = w + 6; x < W - w - 6; x += 22) { if (!clear(x, y, w, h)) continue; const d = Math.hypot(x - f.x, y - f.y); if (d < 90) continue; const wide = clear(x, y, w + 28, h + 9); all.push([Math.abs(d - 240) * .5 + Math.abs(y - H * .48) * .5 - (wide ? 60 : 0) + Math.random() * 190, x, y, wide]); }
    // ほかにすき間がない時は、いまのすき間にとどまる。スマホの挨拶では、名前の右側がそうなる
    if (!all.length && rest && clear(rest.x, rest.y - page.y, w, h)) return rest;
    if (!all.length) return { x: W * (.2 + Math.random() * .6), y: H * (.25 + Math.random() * .5) + page.y, r: 1 }; all.sort((a, b) => a[0] - b[0]); return { x: all[0][1], y: all[0][2] + page.y, r: all[0][3] ? 1 : .3 }; };
  const goal = () => {
    if (home === 'bar') { const s = spot(), b = bar(); if (!seat || split < .12 || seat.key === s.key) seat = s; return { x: b.left + seat.x, y: b.top + s.y, len: s.len, base: b.top }; }
    if (home === 'end') { const r = end.getBoundingClientRect(); return { x: r.left + r.width / 2 + Math.sin(t * .55) * 26, y: r.top + 86 + Math.sin(t * 1.1) * 4, len: small() ? 132 : 156, base: r.top }; }
    if (home === 'up') return { x: innerWidth * (.5 + .16 * Math.sin(since * 4)), y: innerHeight * .5, len: small() ? 84 : 104 };
    if (home === 'whale') return { ...whale(), len: 12 };
    const y = rest ? rest.y - page.y : 0; if (!rest || t > till || y < innerHeight * .08 || y > innerHeight * .9) { rest = perch(); till = t + 2 + Math.random() * 2.2; }
    return { x: rest.x + Math.cos(t * 1.35) * 28 * rest.r, y: rest.y - page.y + Math.sin(t * 1.35) * 8 * rest.r, len: small() ? 58 : 78, base: -page.y }; };
  const swim = dt => { t += dt; since += dt; const q = goal();
    // 目あての場所がスクロールで動いた分は、一緒に運ぶ。挨拶のまわりでは少し遅れてついてくる
    if (q.base !== undefined && old !== null) f.y += (q.base - old) * (home === 'roam' ? .55 : Math.hypot(q.x - f.x, q.y - f.y) < 60 + Math.abs(q.base - old) ? 1 : .5); old = q.base ?? null;
    const far = home !== 'bar' || Math.hypot(q.x - f.x, q.y - f.y) > 70, calm = home === 'roam', dx = q.x - f.x, dy = q.y - f.y, d = Math.hypot(dx, dy);
    const top = calm ? 330 : far ? 760 : 420, want = Math.min(top, d * (calm ? 2.1 : far ? 3.6 : 5.5)), s = far && d > 90 ? Math.sin(since * 6.2) * Math.min(1, (d - 90) / 160) * .7 : 0, a = Math.atan2(dy, dx) + s, k = 1 - Math.exp(-dt * (calm ? 3.6 : far ? 6 : 9));
    f.vx += (Math.cos(a) * want - f.vx) * k; f.vy += (Math.sin(a) * want - f.vy) * k; f.x += f.vx * dt; f.y += f.vy * dt; const v = Math.hypot(f.vx, f.vy);
    if (Math.abs(f.vx) > (far ? 14 : 9)) f.side = Math.sign(f.vx); f.yaw += ((f.side > 0 ? 0 : Math.PI) - f.yaw) * (1 - Math.exp(-dt * (calm ? 4.5 : 7))); f.len += (q.len - f.len) * (1 - Math.exp(-dt * (home === 'whale' ? 3.2 : 2.2)));
    const lean = v < 12 ? 0 : Math.atan2(f.vy, Math.abs(f.vx) + 24) * Math.min(1, v / 60), was = f.tilt; f.tilt += (lean - f.tilt) * (1 - Math.exp(-dt * 9)); const turn = (f.tilt - was) / Math.max(dt, .001); f.bend += (Math.max(-.5, Math.min(.5, turn * .16)) - f.bend) * (1 - Math.exp(-dt * 8)); f.beat += dt * (5 + Math.min(17, v * .045)); f.push = Math.min(1, v / 260);
    // クジラに着いたら、群れの1匹に戻る
    const gone = home === 'whale' && d < 46; f.a += ((gone ? 0 : 1) - f.a) * (1 - Math.exp(-dt * (gone ? 7 : 5))); if (home === 'whale' && f.a < .02) f.a = 0;
    // 手前に出るのは、いまの場所も、少し先も、文字に重ならない時だけ
    const w = f.len * .54, h = f.len * .22 + Math.abs(Math.sin(f.tilt)) * f.len * .34, free = !root.classList.contains('flying') && (home === 'bar' || home === 'end' && d < 90 || clear(f.x, f.y, w, h) && clear(f.x + f.vx * .22, f.y + f.vy * .22, w, h)); f.front += ((free ? 1 : 0) - f.front) * (1 - Math.exp(-dt * (free ? 5 : 13))); };
  const ink = (o, ox, oy, n, size) => { const L = o.len / 1.02, cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), ct = Math.cos(o.tilt), st = Math.sin(o.tilt), w = .10 + .10 * o.push, dot = Math.max(.5, Math.sqrt(L * L * .19 / n) * size), q = cy < 0 ? -1 : 1;
    const put = i => { let x = P[i * 4], y = P[i * 4 + 1], z = P[i * 4 + 2]; const tl = .5 - x, wave = tl * tl * Math.sin(x * 6 + o.beat); y += wave * w * .62 - o.bend * tl * tl; z += wave * w; const X = (x * cy + z * sy) * L, Y = -(y * .95 + z * .30) * L, R = X * q; g.rect(ox + (R * ct - Y * st) * q - dot, oy + R * st + Y * ct - dot, dot * 2, dot * 2); };
    for (const [c, list] of INKS) { g.fillStyle = c; g.beginPath(); for (const i of list) { if (i >= n) break; put(i); } g.fill(); } };
  const draw = () => { g.setTransform(dpr, 0, 0, dpr, BOX / 2 * dpr, BOX / 2 * dpr); g.clearRect(-BOX / 2, -BOX / 2, BOX, BOX); const e = 1 - split, one = split ? step(.62, .98, e * e * (3 - 2 * e)) : 1;
    if (one < .98) { g.globalAlpha = 1 - one; for (const o of five) ink(o, o.x, o.y, 100, .86); } if (one > .02) { g.globalAlpha = one; ink(f, 0, 0, Math.round(Math.min(N, Math.max(90, 200 + (f.len - 44) * 11))), .82); } g.globalAlpha = 1;
    const at = `translate3d(${(f.x - BOX / 2).toFixed(2)}px,${(f.y - BOX / 2).toFixed(2)}px,0)`; cv.style.transform = at; cv.style.opacity = (f.a * f.front).toFixed(3);
    const deep = f.front < .99; if (deep) { gb.clearRect(0, 0, back.width, back.height); gb.drawImage(cv, 0, 0); back.style.transform = at; } back.style.opacity = deep ? f.a.toFixed(3) : 0; };
  const hide = () => { cv.style.opacity = back.style.opacity = 0; };
  const snap = () => { const q = goal(); Object.assign(f, { x: q.x, y: q.y, len: q.len, a: 1, front: 1, vx: 0, vy: 0 }); if (home === 'bar') { seat = spot(); f.x = bar().left + seat.x; split = 1; five.forEach((o, k) => Object.assign(o, form(k, seat.w))); lift(perched = seat.key); } else if (split) { split = 0; lift(perched = null); } draw(); };
  const loop = now => { if (signal.aborted) return; const dt = Math.min(.05, Math.max(.004, (now - last) / 1000 || .016));   // 処理が詰まると、最初のコマの時刻は last より前になることがある。負のまま進めると、魚が遠くへ飛ばされる
    last = now; if (home === 'whale' && f.a === 0) { hide(); raf = 0; return; } swim(dt); school(dt); draw(); raf = requestAnimationFrame(loop); };
  const wake = () => { if (signal.aborted) return; if (still) { if (home === 'bar' || home === 'end') snap(); else { split = 0; lift(perched = null); hide(); } } else if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  read(); addEventListener('resize', () => { read(); rest = null; }, { signal }); document.fonts?.ready.then(() => { if (!signal.aborted) read(); });
  signal.addEventListener('abort', () => { cancelAnimationFrame(raf); cv.remove(); back.remove(); });
  return { go(to, now) { if (home === to) return; const from = home; home = to; since = 0; old = null; rest = null; if (from === 'whale' && f.a === 0) { Object.assign(f, whale(), { len: 12, vx: 0, vy: 0, front: 0 }); if (now) snap(); } wake(); }, get at() { return home; }, poke() { if (still) wake(); } };
}
