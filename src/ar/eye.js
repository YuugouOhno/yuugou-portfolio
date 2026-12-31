// カメラ、名刺の認識、端末の向き、歩いた歩数。画面の部品には触らない
import { walk } from './walk.js';
const TARGET = '/targets/business-card.mind', SHORT = 480;                        // 認識に使う映像の短い辺。小さすぎると名刺を見つけにくくなる
const { min, max, sin, cos, hypot, PI } = Math;
export const canCamera = () => !!navigator.mediaDevices?.getUserMedia;

// 重い部品は、最初の画面を見ている間に読み込んでおく。失敗したら、次に呼ばれた時にもう一度読む
let parts = null;
export const preload = () => parts ||= Promise.all([import('mind-ar/dist/mindar-image.prod.js'), fetch(TARGET).then(r => { if (!r.ok || /html/.test(r.headers.get('content-type') || '')) throw new Error('target'); return r.arrayBuffer(); })]).catch(e => { parts = null; throw e; });

// カメラを開く。必ず、押された処理の中からすぐに呼ぶ。だめな時は、理由を why に入れて投げる
//   denied いま断られた、blocked 確認も出ずに断られた(前に断った設定が残っている)、none カメラがない、busy 開けない
export async function openCamera(video) {
  const t = performance.now(), fail = (why, e) => Object.assign(new Error(why), { why, cause: e }), ask = v => navigator.mediaDevices.getUserMedia({ audio: false, video: v });
  if (!canCamera()) throw fail('none'); let stream;
  try { stream = await ask({ facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }); }
  catch (e) { if (/NotAllowed|Security|Permission/.test(e.name)) throw fail(performance.now() - t < 450 ? 'blocked' : 'denied', e); if (/NotFound|DevicesNotFound/.test(e.name)) throw fail('none', e);
    try { stream = await ask({ facingMode: 'environment' }); } catch (e2) { throw fail(/NotAllowed/.test(e2.name) ? 'denied' : 'busy', e2); } }
  video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.srcObject = stream;
  try { await video.play(); } catch { /* 自動で始まる端末もあるので、下で映像が来るのを待つ */ }
  // 最初の1コマが届くまで待つ
  for (let i = 0; !(video.videoWidth && video.readyState >= 2); i++) { if (i > 100) { stream.getTracks().forEach(k => k.stop()); throw fail('busy'); } await new Promise(r => setTimeout(r, 80)); }
  return stream;
}

// 映像の長い辺の焦点距離(画素)。スマホの背面カメラの、ふつうの画角に合わせる
const focal = (w, h) => max(w, h) / 2 / Math.tan(31.5 * PI / 180);
// 画面いっぱいに映した時の、縦の画角
export const fovOf = (video, w, h) => { const W = video.videoWidth || 720, H = video.videoHeight || 1280, seen = h / max(w / W, h / H); return 2 * Math.atan(seen / 2 / focal(W, H)); };

// 名刺を探し続ける。見えている間は pose、見失ったら null を cb に渡す。pose は、目から見た名刺のまん中 o と、3本の向き x, y, n。長さは名刺の横幅が 1
// rest は、見つからない間の休み(ミリ秒)を返す。探すたびに画面が少し止まるので、泳ぐ魚を見ている間は間をあける。負の間は探さない
export async function track(video, cb, rest) {
  const [{ Controller }, file] = await preload(), k = SHORT / min(video.videoWidth, video.videoHeight), even = v => Math.round(v * k / 2) * 2, fit = () => { video.width = even(video.videoWidth); video.height = even(video.videoHeight); }; fit();
  const w = video.width, h = video.height, f = focal(w, h); let dead = false, seen = false, lazy = 0, start = performance.now(), size;
  const c = new Controller({ inputWidth: w, inputHeight: h, maxTrack: 1, warmupTolerance: 2, missTolerance: 5, onUpdate: d => {
    if (dead) return; if (d.type === 'updateMatrix') { const m = d.worldMatrix; seen = !!m; if (!m) return cb(null); const [mw, mh] = size, unit = i => { const l = hypot(m[i], m[i + 1], m[i + 2]) || 1; return [m[i] / l, m[i + 1] / l, m[i + 2] / l]; };
      cb({ o: [0, 1, 2].map(i => (m[i] * mw / 2 + m[4 + i] * mh / 2 + m[12 + i]) / mw), x: unit(0), y: unit(4), n: unit(8) }); }
    // 見つからない間は、探す回数を落として、引っかかりと熱と電池を抑える
    else if (d.type === 'processDone' && !seen && !lazy && !c.trackingStates[0]?.isTracking) { const ms = rest(performance.now() - start); if (ms) { c.stopProcessVideo(); const go = () => { if (dead) return; if (rest(0) < 0) lazy = setTimeout(go, 200); else { lazy = 0; c.processVideo(video); } }; lazy = setTimeout(go, max(ms, 200 * (ms < 0))); } }
    if (seen) start = performance.now(); } });
  c.projectionTransform = [[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]]; size = c.addImageTargetsFromBuffer(file).dimensions[0]; video.addEventListener('resize', fit);
  await new Promise(r => setTimeout(r, 30)); if (!dead) { c.dummyRun(video); c.processVideo(video); }
  return () => { dead = true; clearTimeout(lazy); video.removeEventListener('resize', fit); try { c.dispose(); c.worker?.terminate(); } catch { /* 片付けの途中で止まっても、そのまま進む */ } };
}

// 端末の向きと歩数。steps は、これまでに歩いた数。R は、カメラの右、上、後ろの3本の軸を、世界の座標で表したもの
export const askTilt = () => typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';      // iPhone は、押された時にしか聞けない
export function tilt() {
  const s = { on: false, steps: 0, moves: false, R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }; let turn = null;
  const hear = e => { if (e.alpha === null || e.beta === null) return; const d = PI / 180, a = e.alpha * d, b = e.beta * d, g = e.gamma * d, o = -((screen.orientation?.angle ?? window.orientation) || 0) * d;
    // 端末の軸(右、上、手前)を世界の座標(x 東、z 上)で表し、y が上の座標へ移す
    const ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), cg = cos(g), sg = sin(g), X = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], Y = [-sa * cb, ca * cb, sb], Z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg], up = v => [v[0], v[2], -v[1]], co = cos(o), so = sin(o);
    let R = [X.map((v, i) => v * co + Y[i] * so), X.map((v, i) => -v * so + Y[i] * co), Z].map(up); if (turn === null) turn = -Math.atan2(-R[2][0], R[2][2]);                                       // はじめに向いていた方を正面にする
    const ct = cos(turn), st = sin(turn); s.R = R.map(v => [v[0] * ct - v[2] * st, v[1], v[0] * st + v[2] * ct]); s.on = true; };
  const pace = walk(), sway = e => { const a = e.acceleration, g = e.accelerationIncludingGravity, r = e.rotationRate; if (!a || a.x === null || !g || g.x === null) return; s.moves = true;
    const x = g.x - a.x, y = g.y - a.y, z = g.z - a.z, l = hypot(x, y, z) || 1; s.steps += pace((a.x * x + a.y * y + a.z * z) / l, r ? hypot(r.alpha || 0, r.beta || 0, r.gamma || 0) : 0, e.timeStamp / 1000); };
  const listen = () => { window.addEventListener('deviceorientation', hear); window.addEventListener('devicemotion', sway); }; if (!askTilt()) listen();
  s.ask = async () => { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } catch { return false; } listen(); return true; };
  s.end = () => { window.removeEventListener('deviceorientation', hear); window.removeEventListener('devicemotion', sway); }; return s;
}
