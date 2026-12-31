// 歩いた歩数を、端末の揺れから数える。iPhoneのブラウザでは、部屋の中の場所や歩いた距離を直接は知れないので、足が着くたびの上下の揺れを見る
// feed(上下の加速度 m/s², 回す速さ 度/秒, 時刻 秒) を続けて呼ぶと、進めてよい歩数を返す。上下の符号は、どちら向きでもよい
const HIT = .28, FAST = .3, SLOW = 1.15, SPIN = 75;            // 1歩とみなす揺れの大きさ、歩幅の時間の下限と上限、向きを変えているだけとみなす速さ
export function walk() {
  let a = 0, b = 0, mean = 0, spin = 0, was = 0, top = 0, low = 0, last = -9, run = 0, then = null;
  return (up, turn, t) => {
    const dt = Math.min(Math.max(t - (then ?? t), 0), .1), k = 1 - Math.exp(-dt * 24); then = t;
    mean += (up - mean) * (1 - Math.exp(-dt * 1.2)); a += (up - mean - a) * k; b += (a - b) * k; spin += (turn - spin) * (1 - Math.exp(-dt * 6));   // ゆっくりしたずれと、手の細かい震えを除く
    top = Math.max(top, b); low = Math.min(low, b);
    let n = 0;
    if (was < 0 && b >= 0) {
      const gap = t - last;
      if (top > HIT && low < -HIT) { if (gap > FAST) { run = gap < SLOW && spin < SPIN ? run + 1 : 0; last = t; n = run < 1 ? 0 : run === 2 ? 2 : 1; } }
      top = 0; low = 0;
    }
    was = b; return n;
  };
}
