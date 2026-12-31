import { glide, gliding } from './glide.js';
import { guide } from './guide.js';
import { page } from './page.js';
// 魚の居場所を、スクロールの位置で決める。いちばん上ではクジラの中(whale)、挨拶とリンク集では文字のまわり(roam)、いちばん下では「クジラに戻る」の下(end)
// 項目のヘッダーを付けたら、並びが見えている間を 'bar' にする
export function swim(signal, back) {
  const room = document.querySelector('.page .read'), end = room.querySelector('.up'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const fish = guide({ end, room, solid: [...room.querySelectorAll('.own a')], signal }); let first = true, ride = false, calm = 0;
  const place = () => { if (signal.aborted || ride) return; fish.go(end.getBoundingClientRect().bottom < innerHeight + 70 ? 'end' : page.y > 24 ? 'roam' : 'whale', first); if (still) fish.poke(); };
  // 戻る途中で手を触れて止めた時は、止まった所の居場所へ移る
  const rested = () => { if (gliding()) { calm = setTimeout(rested, 180); return; } ride = false; place(); };
  page.el.addEventListener('scroll', () => { clearTimeout(calm); calm = setTimeout(rested, 180); place(); }, { passive: true, signal }); addEventListener('resize', place, { signal });
  signal.addEventListener('abort', () => clearTimeout(calm));
  // 押すと、魚が先に上へ泳ぎ出し、ページが後を追う。着いたらクジラに合流する
  end.addEventListener('click', e => { e.preventDefault(); ride = true; fish.go('up'); clearTimeout(calm);
    setTimeout(() => { if (!signal.aborted) glide(() => 0, 1500, () => { ride = false; fish.go('whale'); }, back); }, still ? 0 : 220); }, { signal });
  place(); requestAnimationFrame(() => { place(); first = false; });
}
