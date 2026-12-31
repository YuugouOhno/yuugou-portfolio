// ページを、決まった時間でなめらかに進める。進んでいる間は html に gliding が付き、奥の群れは描く回数を半分にする
import { page } from './page.js';
const still = matchMedia('(prefers-reduced-motion:reduce)').matches, root = document.documentElement;
let trip = 0;
export const gliding = () => trip !== 0;
export const stop = () => { cancelAnimationFrame(trip); trip = 0; root.classList.remove('gliding'); };
// 出だしは軽く、着く前にゆるめる。soft は、静かに動き出して静かに着く（最初の画面と挨拶の行き来に使う）
const ease = k => k < .16 ? k * k * 7.2 : 1 - .8157 * Math.pow((1 - k) / .84, 3);
export const soft = k => k * k * (3 - 2 * k);
export function glide(to, ms, done, curve = ease) {
  stop(); if (still) { page.y = to(); done?.(); return; }
  const from = page.y; let t0 = 0; root.classList.add('gliding');
  const step = now => { t0 ||= now - 8; const k = Math.min(1, (now - t0) / ms); page.y = from + (to() - from) * curve(k); dispatchEvent(new Event('glide')); if (k < 1) trip = requestAnimationFrame(step); else { stop(); done?.(); dispatchEvent(new Event('glide')); } };
  trip = requestAnimationFrame(step);
}
