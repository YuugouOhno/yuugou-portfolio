import './AR.css'
import { Router } from '../../router/Router.js'
import { school } from '../../ar/school.js'
import { painter, camera } from '../../ar/paint.js'
import { canCamera, preload, openCamera, fovOf, track, tilt, askTilt } from '../../ar/eye.js'

// 名刺のQRから開くAR。
// 最初の画面 → 押すとカメラの許可 → 名刺を映すと、刷られたクジラと魚が動き出す → 名刺が外れると、見ている人のまわりを泳ぐ
// カメラを使わない人、使えない人には、ふつうのサイトを出す

const LOST = 1100                    // 名刺を見失っても、この間(ミリ秒)は待つ
const SOON = 1500                    // カメラが開いてから、海の画面が消えて部屋が見えるまで。名刺がもう映っていても、ここまでは待つ
const NOCARD = 16000                 // 名刺が映らないまま、この時間がたったら、先に泳ぎ始める
const LINE = /\bLine\//i.test(navigator.userAgent)
const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent)

const VIEW = `
<main class="ar" data-at="start">
  <video class="ar-video" playsinline muted aria-hidden="true"></video>
  <div class="ar-sink"></div>
  <div class="ar-sea"></div>
  <canvas aria-hidden="true"></canvas>
  <section class="ar-start">
    <h1>名刺で<wbr>ARの体験が<wbr>できます</h1>
    <p>QRのある面を、名刺ごと映してください。</p>
    <button class="ar-open" type="button">カメラで体験する</button>
    <a class="ar-site" href="/">サイトを見る</a>
    <small>映像は、保存も送信もしません。</small>
  </section>
  <section class="ar-shut" hidden>
    <h1>カメラが使えない<wbr>設定になっています</h1>
    <p>${IPHONE ? 'アドレス欄のメニューから「Webサイトの設定」を開き、カメラを「許可」にしてください。' : 'アドレス欄の左のマークを押し、「権限」でカメラを許可してください。'}</p>
    <button class="ar-again" type="button">もう一度試す</button>
    <a class="ar-site" href="/">サイトを見る</a>
  </section>
  <div class="ar-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  <p class="ar-hint" role="status"></p>
  <button class="ar-look" type="button" hidden>まわりを見わたす</button>
  <footer class="ar-foot"><b>大野優剛<span> / YuugouOhno</span></b><a class="ar-site" href="/">サイトを見る</a></footer>
</main>`

// ふつうのサイトへ移る。ARに戻れるように、隅に小さな入口を残す
function toSite() {
  Router.getInstance().navigate('/')
  const a = document.createElement('a')
  a.className = 'ar-chip'
  a.href = '/ar'
  a.textContent = 'ARを試す'
  a.onclick = (e) => { e.preventDefault(); Router.getInstance().navigate('/ar') }
  document.body.append(a)
}

export function arPage() {
  const root = document.getElementById('app')
  document.querySelectorAll('.ar-chip').forEach((e) => e.remove())
  document.documentElement.classList.add('ar-page')
  root.innerHTML = VIEW
  const $ = (s) => root.querySelector(s)
  const main = $('.ar'), video = $('video'), canvas = $('canvas'), sink = $('.ar-sink'), hint = $('.ar-hint'), look = $('.ar-look'), start = $('.ar-open')

  const S = school()
  let P = null
  try { P = painter(canvas, S) } catch (e) { console.warn('ar', e) }
  const T = tilt()

  let dead = false, stream = null, stop = null, raf = 0, last = 0, res = 1, avg = 16.7
  let pose = null, held = null, card = null       // pose: 目から見た最新の名刺、held: なめらかにした姿勢、card: 世界の中の名刺
  let hit = 0, since = 0, opened = 0, deep = 1, shadow = 0, tilted = false, looked = false

  let clear = 0
  const say = (text, ms = 0) => {
    clearTimeout(clear)
    if (text) hint.textContent = text
    hint.classList.toggle('on', !!text)
    if (ms) clear = setTimeout(() => hint.classList.remove('on'), ms)
  }
  const at = (name) => { main.dataset.at = name; since = performance.now() }

  // ---- 動き
  const mixv = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l) }
  const less = (a, n) => { const d = a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; return unit(a.map((v, i) => v - n[i] * d)) }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const world = (v) => { const [x, y, z] = T.R; return [0, 1, 2].map((i) => x[i] * v[0] + y[i] * v[1] + z[i] * v[2]) }

  const follow = (dt, now) => {
    if (pose) {
      const k = held ? 1 - Math.exp(-dt * 24) : 1, h = held || pose
      const n = unit(mixv(h.n, pose.n, k)), x = less(mixv(h.x, pose.x, k), n)
      held = { o: mixv(h.o, pose.o, k), n, x, y: cross(n, x) }
      card = { o: world(held.o), x: world(held.x), y: world(held.y), n: world(held.n) }
      hit = now
    } else held = null
    const mode = S.mode
    if (mode !== 'sea' && pose && mode !== 'card' && !(mode === 'seek' && now - opened < SOON)) {
      S.card = card
      S.to('card')
      at('card')
      look.hidden = true
      say('')
    } else if (mode === 'card' && !pose && now - hit > (S.t < S.lift + 1.5 ? LOST * 2 : LOST)) {
      S.to('around')
      at('around')
      if (T.on) { looked = true; say('まわりを見わたしてください', 4500) }
      else if (askTilt() && !looked) { look.hidden = false; say('') }
      else say('名刺を映すと、また集まります', 4500)
    } else if (mode === 'seek') {
      if (now - since > NOCARD) { S.to('around'); at('around'); say('名刺を映すと、絵が動き出します', 6000); if (askTilt() && !looked) look.hidden = false }
      else if (now - since > 7000) say('少し離して、名刺の全体を入れてください')
    }
  }

  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 2) * res, w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d)
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  }
  const loop = (now) => {
    if (dead) return
    raf = requestAnimationFrame(loop)
    const raw = now - last, dt = Math.min(raw, 50) / 1000
    last = now
    if (raw < 300) avg += (raw - avg) * 0.03
    if (avg > 27 && res > 0.6 && S.t > 3) { res -= 0.1; avg = 20 }       // 重い端末では、細かさを少しずつ下げる
    if (T.on && !tilted) { tilted = true; S.turn(T.R); S.yaw = 0; S.pit = Math.asin(-T.R[2][1]); if (card) card = { o: world(card.o), x: world(card.x), y: world(card.y), n: world(card.n) } }
    follow(dt, now)
    const f = T.R[2], quiet = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0.5 : 1
    S.step(dt * quiet, { card, free: T.on, yaw: Math.atan2(-f[0], f[2]), pit: Math.asin(-f[1]) })
    const ease = 1 - Math.exp(-dt * 1.4)
    deep += ((S.mode === 'sea' || S.mode === 'around' ? 1 : 0) - deep) * ease
    shadow += ((S.mode === 'card' && pose ? 1 : 0) - shadow) * (1 - Math.exp(-dt * 5))
    sink.style.opacity = (deep * 0.62).toFixed(3)
    size()
    const w = canvas.clientWidth, h = canvas.clientHeight
    P?.draw(camera(T.R, stream ? fovOf(video, w, h) : 1, canvas.width, canvas.height), S.mode === 'card' ? card : null, shadow, deep)
  }
  raf = requestAnimationFrame((t) => { last = t; loop(t) })

  // ---- 始める
  const leave = (e) => { e?.preventDefault(); toSite() }
  root.querySelectorAll('.ar-site').forEach((a) => a.addEventListener('click', leave))
  $('.ar-again').onclick = () => location.reload()
  look.onclick = async () => {
    look.hidden = true
    looked = true
    say(await T.ask() ? 'まわりを見わたしてください' : '名刺を映すと、また集まります', 4500)
  }

  if (LINE) {
    // LINEの中の画面ではカメラが開かないことがあるので、いつものブラウザで開き直す
    start.textContent = 'ブラウザで開いて体験する'
    start.onclick = () => { location.href = '/ar?openExternalBrowser=1' }
  } else if (!canCamera() || !P) {
    $('.ar-start p').textContent = P ? 'この画面ではカメラが使えません。SafariかChromeで開くと体験できます。' : 'この端末では、ARを動かせませんでした。'
    start.textContent = 'サイトを見る'
    start.onclick = leave
    main.classList.add('plain')
  } else {
    setTimeout(() => { if (!dead) preload().catch(() => 0) }, 900)
    start.onclick = async () => {
      start.disabled = true
      start.textContent = 'カメラを開いています'
      try {
        stream = await openCamera(video)
        if (dead) return stream.getTracks().forEach((k) => k.stop())
        // 部品の用意が終わる前でも、映像は先に見せる
        S.to('seek')
        at('seek')
        opened = since
        say('QRのある面を、名刺ごと映してください')
        stop = await track(video, (p) => { pose = p })
        if (dead) return stop()
        since = Math.max(since, performance.now() - 1500)
      } catch (e) {
        if (dead) return
        console.warn('ar', e.why || e, e.cause || '')
        if (e.why === 'blocked') { at('shut'); $('.ar-shut').hidden = false } else toSite()
      }
    }
  }

  const wake = () => { if (!document.hidden && stream) video.play().catch(() => 0) }
  document.addEventListener('visibilitychange', wake)
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!dead) location.reload() })

  return () => {
    dead = true
    cancelAnimationFrame(raf)
    clearTimeout(clear)
    document.removeEventListener('visibilitychange', wake)
    T.end()
    stop?.()
    stream?.getTracks().forEach((k) => k.stop())
    P?.end()
    document.documentElement.classList.remove('ar-page')
    root.innerHTML = ''
  }
}
