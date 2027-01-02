import { glide, gliding, soft, stop } from './glide.js';
import { page } from './page.js';
// 最初の画面の名前が、挨拶のカードの左上へまっすぐ移る。動きはスクロールの位置だけで決まり、ページと同じ面に置くので、カードとずれない
// 最初の画面で少し下へ送ると、名前が収まる所まで自動で進む。途中で手を止めた時は、動かしていた向きへ落ち着く
const LATE = { k: 0, s: .05, y: .05, o: .05 };                            // 動き出しのずれ。漢字が先、ローマ字が後を追う
const SIDE = { k: .22 };                                                  // 横の動き出しのずれ。左下から来る漢字が、右にいるローマ字に追いついて重ならないようにする
const ease = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// signal は片付けの合図。ARのページへ移る時に、全部の聞き耳を外す
export function fly(signal) {
  const root = document.documentElement, whale = document.querySelector('.whale'), from = whale?.querySelector('.name'), card = document.querySelector('#hello');
  if (!from || !card) return;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches, name = card.querySelector('.me'), kana = card.querySelector('.kana');
  const layer = document.createElement('div'); layer.className = 'fly'; layer.setAttribute('aria-hidden', 'true'); page.el.append(layer);
  const parts = [...card.querySelectorAll('[data-p]')].map(to => { const k = to.dataset.p, el = document.createElement('span'); el.textContent = to.textContent; layer.append(el); return { k, el, to, from: from.querySelector(`[data-p="${k}"]`) }; });
  let plan = null, ready = false, late = false, way = 1, was = page.y, settle = () => {};
  // カードの上の端が画面の上に来る所。カードが画面より小さい時は、上下の真ん中に来る所
  const land = () => { const r = card.getBoundingClientRect(); return Math.round(r.top + page.y - Math.max(16, (innerHeight - r.height) / 2)); };
  const measure = () => {
    const y = page.y, box = r => ({ x: r.left, y: r.top + r.height / 2 + y }), size = e => parseFloat(getComputedStyle(e).fontSize);
    for (const q of parts) { const c = getComputedStyle(q.to), b = size(q.to), a = q.from ? size(q.from) : b, big = Math.max(a, b);   // 大きい方で描いておき、縮めるだけにする。動く間に字を描き直さない
      Object.assign(q.el.style, { fontSize: big + 'px', fontWeight: c.fontWeight, lineHeight: 1.2, color: c.color }); q.b = { ...box(q.to.getBoundingClientRect()), s: b / big }; q.a = q.from ? { ...box(q.from.getBoundingClientRect()), s: a / big } : q.b; }
    plan = { land: land() }; };
  const draw = () => { if (!plan) measure(); const y = page.y;
    // 動きを減らす設定では飛ばさず、どちらか1つの名前だけを出す。入れ替わるのは、半分まで送った所
    if (still) { const low = y >= plan.land / 2; from.style.visibility = low ? 'hidden' : ''; name.style.opacity = kana.style.opacity = low ? '' : 0; return; }
    // 始まりの途中で下へ送った時は、カードの名前だけを出す。始まりが終わり、いちばん上かカードに着いたら、次から飛ぶ
    if (!ready) { const open = whale.classList.contains('opening'), top = y <= 4; from.style.visibility = top ? '' : 'hidden'; if (open || !top && y < plan.land - 3) { late ||= !open && !top; return; }
      ready = true; if (late && top) from.animate?.([{ opacity: 0 }, { opacity: 1 }], 700); }
    const p = Math.min(1, Math.max(0, y / plan.land)), on = p > 0 && p < 1; root.classList.toggle('flying', on); from.style.visibility = p >= 1 ? 'hidden' : ''; if (!on) return;
    for (const q of parts) { const go = d => ease((p * 1.06 - d) / (.98 - d)), u = go(LATE[q.k] || 0), X = q.a.x + (q.b.x - q.a.x) * go(SIDE[q.k] || LATE[q.k] || 0), Y = q.a.y + (q.b.y - q.a.y) * u, s = q.a.s + (q.b.s - q.a.s) * u;
      q.el.style.transform = `translate3d(${X.toFixed(2)}px,${Y.toFixed(2)}px,0) translateY(-50%) scale(${s.toFixed(4)})`; q.el.style.opacity = q.k === 'h' ? ease((p - .5) / .4) : q.k === 's' ? Math.min(1, Math.max(0, 1 - u * 5, u * 5 - 4)) : 1; } };
  addEventListener('glide', draw, { signal }); page.el.addEventListener('scroll', () => { const y = page.y; if (y !== was) way = Math.sign(y - was); was = y; if (!gliding()) draw(); root.classList.toggle('at-top', y < 3); settle(); }, { passive: true, signal }); root.classList.toggle('at-top', page.y < 3);
  let wide = innerWidth; addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; plan = null; draw(); } }, { signal });
  document.fonts?.ready.then(() => { if (signal.aborted) return; plan = null; draw(); }); const seen = new MutationObserver(() => { if (!ready) draw(); }); signal.addEventListener('abort', () => { stop(); seen.disconnect(); }); seen.observe(whale, { attributes: true, attributeFilter: ['class'] });

  if (still) return;
  // 端から端までで DOWN・UP ミリ秒。途中から動く時は、残りの長さに合わせて短くする
  const DOWN = 1700, UP = 1500; let head = 0;
  const time = (full, left) => full * Math.max(.55, Math.sqrt(Math.min(1, left / Math.max(1, land()))));
  const down = () => { head = 1; glide(land, time(DOWN, land() - page.y), null, soft); }, up = () => { head = -1; glide(() => 0, time(UP, page.y), null, soft); };
  let rest = 0, held = false;
  settle = () => { clearTimeout(rest); if (!gliding()) rest = setTimeout(() => { const y = page.y; if (held || gliding() || y < 3 || y > land() - 3) return; way > 0 ? down() : up(); }, 130); };
  // ホイールとトラックパッド。進んでいる間と、その後に残った惰性の分は受け流す。新しく動かし直したら、すぐに従う
  let end = 0, last = 0, size = 0;
  addEventListener('wheel', e => { if (e.ctrlKey) return; const now = performance.now(), d = Math.abs(e.deltaY), fresh = now - last > 90 || d > size * 1.6 + 4; last = now; size = d;
    if (gliding() && e.deltaY * head < 0 && d > 2) { stop(); end = 0; return; }   // 逆へ動かしたら、すぐに譲る
    if (gliding()) { e.preventDefault(); end = now; return; }
    if (page.y < 3 && e.deltaY > 0) { e.preventDefault(); end = now; down(); return; }
    if (now - end < 700 && !fresh) { e.preventDefault(); return; } end = 0; }, { passive: false, signal });
  addEventListener('keydown', e => { if (gliding() && /^(Arrow(Up|Down)|Page(Up|Down)|Home|End| |Escape)$/.test(e.key)) stop(); }, { signal });
  // 指。最初の画面では、上へ少しはらうだけで進む
  let y0 = null; const sea = whale.querySelector('.way');
  sea.addEventListener('pointerdown', e => { y0 = e.pointerType !== 'mouse' && page.y < 3 ? [e.clientX, e.clientY] : null; });
  sea.addEventListener('pointermove', e => { if (!y0) return; const dy = y0[1] - e.clientY, dx = Math.abs(e.clientX - y0[0]); if (dx > 24 && dx > dy) y0 = null; else if (dy > 12 && dy > dx) { y0 = null; down(); } });
  addEventListener('touchstart', () => { held = true; if (gliding() && page.y > 3) stop(); }, { passive: true, signal }); for (const ev of ['touchend', 'touchcancel']) addEventListener(ev, e => { held = e.touches.length > 0; settle(); }, { passive: true, signal });
}
