// 触らない時の変わり方。項目ごとに別々の時計で動き、互いに待ち合わせない。
//   近さ      決まった周期。遠い → ぐっと近い → 中くらい → 遠い
//   向き      ばらばらの間隔で、見ばえのよい向き VIEWS のどれかへ。少しずつずらすので同じ絵にはならない
//   保ち具合  4つの段 HOLD を確率で行き来する。段の中の値も毎回ちがう
//   ほか      泳ぎの自由さ、離れる魚の量、大きさの差、粒へのほどけ、分裂と合体の速さ、ひねり、奥の群れとの行き来
// 人が触っている間は、触った項目だけを止め、REST 秒たったら、その位置と向きから続ける
export const REST = 6;
// 近さの1周。to: 行き先、go: 移る秒数、stay: とどまる秒数
export const LOOP = [{ to: 0, go: 10, stay: 22 }, { to: .52, go: 6, stay: .2 }, { to: .30, go: 4, stay: 11 }];
// 向き。yaw は横(0 で真横、正で頭のほう、3.14 で反対側の真横)、pit は上下(正で上から)、roll は画面の傾き
export const VIEWS = [
  { yaw: .10, pit: .08, roll: .42 },     // 真横
  { yaw: .80, pit: .06, roll: .10 },    // 斜め前
  { yaw: -.70, pit: .22, roll: -.14 },   // 斜め後ろ
  { yaw: .35, pit: 1.12, roll: .10 },    // 真上に近い所
  { yaw: .45, pit: -.95, roll: .22 },    // 下から見上げる
  { yaw: 3.05, pit: .10, roll: .40 },    // 反対側の真横
  { yaw: 2.42, pit: -.30, roll: .16 },   // 反対側の斜め前
  { yaw: 3.78, pit: .55, roll: -.10 }];  // 反対側の斜め後ろ、上から
// 保ち具合の段。at: 値の範囲、stay: とどまる秒数、next: 次にどの段へ行くかの割合。最後の段は、完全にばらける時
// at の範囲は、項目の値そのもの(0〜1。分裂と合体の速さだけは倍率)
const calm = [.45, .40, .15], some = [.40, .20, .40], wild = [.35, .55, .10];
export const PARTS = {
  free: [{ at: [.05, .20], stay: [8, 14], next: calm }, { at: [.35, .55], stay: [6, 11], next: some }, { at: [.75, .95], stay: [4, 8], next: wild }],    // 自由に泳いでいる魚の割合
  leave: [{ at: [.05, .15], stay: [8, 14], next: calm }, { at: [.30, .50], stay: [6, 11], next: some }, { at: [.75, 1], stay: [4, 8], next: wild }],      // 体から離れる魚の量
  vary: [{ at: [.08, .20], stay: [7, 12], next: calm }, { at: [.40, .55], stay: [7, 12], next: some }, { at: [.75, .95], stay: [6, 10], next: wild }],   // 大小の魚の姿になっている魚の割合
  melt: [{ at: [0, .10], stay: [8, 14], next: calm }, { at: [.30, .50], stay: [6, 11], next: some }, { at: [.70, .95], stay: [4, 8], next: wild }],      // 粒にほどけている魚の割合
  mix: [{ at: [.3, .6], stay: [8, 14], next: calm }, { at: [.9, 1.3], stay: [6, 11], next: some }, { at: [1.8, 2.6], stay: [4, 8], next: wild }] };       // 分裂と合体の速さ
export const HOLD = [
  { at: [.80, 1], stay: [7, 15], next: [.42, .36, .15, .07] }, { at: [.60, .79], stay: [6, 11], next: [.50, .18, .24, .08] },
  { at: [.40, .59], stay: [4, 7], next: [.55, .37, .03, .05] }, { at: [.05, .20], stay: [2.5, 4.5], next: [.70, .30, 0, 0] }];
const ramp = x => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (6 * t - 15) + 10); };

export function drift(R = Math.random) {
  const rnd = (a, b) => a + (b - a) * R(), wait = m => Math.min(m * 3, -Math.log(1 - R()) * m);                      // wait: 平均 m 秒の、ばらばらな待ち時間
  // 値を1つ持ち、次の値へなめらかに移っては、しばらくとどまる
  const track = (v, first, next) => { const s = { v, a: v, b: v, t: 1, len: 1, rest: first, put(x) { s.v = s.a = s.b = x; s.t = 1; }, step(dt) { if (s.t < 1) { s.t += dt / s.len; s.v = s.a + (s.b - s.a) * ramp(s.t); } else if ((s.rest -= dt) <= 0) { const n = next(s.v); s.a = s.v; s.b = n.to; s.len = n.go; s.rest = n.stay; s.t = 0; } return s.v; } }; return s; };
  let stage = 0, burst = false; const hold = track(1, 24, () => { let r = R(), k = 0; const p = HOLD[stage].next; while (k < 3 && (r -= p[k]) > 0) k++; stage = k; if (k === 3) burst = true; const h = HOLD[k]; return { to: rnd(...h.at), go: k === 3 ? rnd(4, 6) : rnd(4, 8), stay: rnd(...h.stay) }; });
  // ほかの項目も段で決める。次の段は確率で選び、段の中の値は毎回ちがう。first は始まってから最初に変わるまでの秒数
  const staged = (list, v, first) => { let k = 0; return track(v, first, () => { let r = R(), n = 0; const p = list[k].next; while (n < p.length - 1 && (r -= p[n]) > 0) n++; k = n; return { to: rnd(...list[k].at), go: rnd(4, 7), stay: rnd(...list[k].stay) }; }); };
  const free = staged(PARTS.free, .12, 15), leave = staged(PARTS.leave, .12, 17), vary = staged(PARTS.vary, .15, 13), melt = staged(PARTS.melt, .05, 16), mix = staged(PARTS.mix, 1, 14);
  // 近さ。lap は今の段。触られたら、近い段から続ける
  let lap = 0; const near = track(0, 20, () => { lap = (lap + 1) % LOOP.length; const l = LOOP[lap]; return { to: l.to, go: l.go * (.5 + .5 * Math.min(1, Math.abs(l.to - near.v) * 1.6)), stay: l.stay }; });
  // 向き。ばねで追うので、途中で行き先が変わっても急に曲がらない
  const ang = { yaw: .30, pit: .18, roll: .30 }, vel = { yaw: 0, pit: 0, roll: 0 }, soft = { ...ang }; let aim = { ...ang }, last = -1, turn = 14;
  const TAU = 2 * Math.PI, short = a => a - TAU * Math.round(a / TAU);
  const look = () => { let k, far; do { k = Math.floor(R() * VIEWS.length); far = Math.abs(short(VIEWS[k].yaw - ang.yaw)) + Math.abs(VIEWS[k].pit - ang.pit); } while (k === last || far < .8); last = k; const v = VIEWS[k];
    aim = { yaw: ang.yaw + short(v.yaw + rnd(-.12, .12) - ang.yaw), pit: v.pit + rnd(-.10, .10), roll: v.roll + rnd(-.10, .10) }; turn = 6.5 + far * 1.2 + wait(4); };  // 近いほうから回り込み、着いてからしばらく見せる
  let busyNear = 0, busyAng = 0, busyHold = 0, twist = [-99, 0], nextTwist = 13, swap = rnd(17, 22), out = false; const send = { from: 0, till: -1, kind: 0, x: 0, side: 1, big: 0 };
  return {
    near, hold, free, leave, vary, melt, mix, ang, twist: () => twist, send,
    // 人がカメラを寄せた、または向きを変えた
    push(d) { near.put(Math.min(1, Math.max(0, near.v + d))); busyNear = REST; }, set(v) { near.put(v); busyNear = REST; },
    drag(dy, dp) { ang.yaw += dy; ang.pit = Math.min(1.1, Math.max(-1.1, ang.pit + dp)); Object.assign(soft, ang); aim = { ...ang }; vel.yaw = vel.pit = vel.roll = 0; busyAng = REST; },
    // lock: 設定で値を決めた項目。t は始まってからの秒数。apart: 奥へ出ている魚の割合
    step(dt, t, lock = {}, apart = 0) {
      if (busyNear > 0) { busyNear -= dt; if (busyNear <= 0) { lap = near.v > .48 ? 1 : near.v > .14 ? 2 : 0; near.rest = lap ? 0 : 5; } } else if (!lock.near) near.step(dt);
      for (const k of ['hold', 'free', 'leave', 'vary', 'melt', 'mix']) if (!lock[k]) this[k].step(dt);
      if (busyAng > 0) { busyAng -= dt; if (busyAng <= 0) turn = rnd(1, 5); } else if (!lock.ang) { if ((turn -= dt) <= 0) look(); const c = .62; for (const k of ['yaw', 'pit', 'roll']) { soft[k] += (aim[k] - soft[k]) * (1 - Math.exp(-dt * 1.1)); vel[k] += ((soft[k] - ang[k]) * c * c - 2 * c * vel[k]) * dt; ang[k] += vel[k] * dt; } }
      if (t > nextTwist) { twist = [t, (R() < .5 ? -1 : 1) * rnd(.6, 1.3)]; if (t < 15) twist[1] = -1.12; nextTwist = t + 12 + wait(16); }
      // 奥の群れとの行き来。離れていく組と、入ってくる組を、ばらばらの間隔で出す
      if (t > swap || burst) { out = burst || (R() < .55 ? !out : out); if (t < 23) out = true; else if (apart > .05) out = false; send.kind = out ? 1 : 2; send.from = t; send.till = t + rnd(2, 3.5); send.x = rnd(-.75, .55); send.big = rnd(.16, .30) * (.6 + .8 * leave.v); swap = t + 5 + wait(8); send.fresh = true; if (burst) { send.big *= 1.7; burst = false; } }
    } };
}
