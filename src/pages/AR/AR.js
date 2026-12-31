import './AR.css'
import { Router } from '../../router/Router.js'
import { school } from '../../ar/school.js'
import { painter, camera } from '../../ar/paint.js'
import { canCamera, preload, openCamera, fovOf, track, tilt, askTilt } from '../../ar/eye.js'

// 名刺のQRから開くAR。
// 最初の画面 → 1回押すと、動きとカメラの許可を続けて聞く → 名刺を映すと、刷られたクジラと魚が動き出す → 名刺から外すか「名刺から解放する」を押すと、見ている人のまわりへ散らばる → 歩くか、画面を長押しすると、魚に近づく
// カメラを使わない人、使えない人には、ふつうのサイトを出す

const LOST = 1100                    // 名刺が映っているはずなのに見失った時は、この間(ミリ秒)は待つ。一瞬のぶれでは散らばらない
const AWAY = 260                     // カメラを名刺から外した時は、すぐ散らばり始める
const SOON = 1500                    // カメラが開いてから、海の画面が消えて部屋が見えるまで。名刺がもう映っていても、ここまでは待つ
const STEP = 0.75                     // 1歩で進む長さ。名刺の横幅が1で、クジラまではおよそ5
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
    <small>${askTilt() ? '動きとカメラの許可を、続けて聞きます。<br>' : ''}映像は、保存も送信もしません。</small>
  </section>
  <section class="ar-shut" hidden>
    <h1>カメラが使えない<wbr>設定になっています</h1>
    <p>${IPHONE ? 'アドレス欄のメニューから「Webサイトの設定」を開き、カメラを「許可」にしてください。' : 'アドレス欄の左のマークを押し、「権限」でカメラを許可してください。'}</p>
    <button class="ar-again" type="button">もう一度試す</button>
    <a class="ar-site" href="/">サイトを見る</a>
  </section>
  <div class="ar-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  <p class="ar-hint" role="status"></p>
  <button class="ar-free" type="button" hidden>名刺から解放する</button>
  <footer class="ar-foot"><b>大野優剛<span> / YuugouOhno</span></b><a class="ar-site" href="/">サイトを見る</a></footer>
</main>`

// ふつうのサイトへ移る
function toSite() {
  Router.getInstance().navigate('/')
}

export function arPage() {
  const root = document.getElementById('app')
  document.documentElement.classList.add('ar-page')
  root.innerHTML = VIEW
  const $ = (s) => root.querySelector(s)
  const main = $('.ar'), video = $('video'), canvas = $('canvas'), sink = $('.ar-sink'), hint = $('.ar-hint'), free = $('.ar-free'), start = $('.ar-open')

  const S = school()
  let P = null
  try { P = painter(canvas, S) } catch (e) { console.warn('ar', e) }
  const T = tilt()

  let dead = false, stream = null, stop = null, raf = 0, last = 0, res = 1, avg = 16.7
  let pose = null, held = null, card = null       // pose: 目から見た最新の名刺、held: なめらかにした姿勢、card: 世界の中の名刺
  let hit = 0, since = 0, opened = 0, deep = 1, shadow = 0, tilted = false, back = 0, told = 0, drift = [0, 0, 0]
  let freed = false, steps = 0, ahead = 0, press = 0, push = 0, moved = -9999      // freed: ボタンで解放した後、名刺がまだ映っている間。ahead: 歩いた分の、まだ進んでいない長さ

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
  const FLAT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  const eye = () => (tilted ? T.R : FLAT)          // 向きのセンサーは、カメラの映像に移ってから使う
  const world = (v) => { const [x, y, z] = eye(); return [0, 1, 2].map((i) => x[i] * v[0] + y[i] * v[1] + z[i] * v[2]) }

  const local = (v) => eye().map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2])
  // 最後に見えた名刺が、そのままの速さで動いたとして、今の画面の外にあるか
  const away = (now) => {
    const late = Math.min(now - hit, 600) / 1000, [x, y, z] = local(card.o).map((v, i) => v + drift[i] * late), w = canvas.clientWidth, h = canvas.clientHeight, t = Math.tan(fovOf(video, w, h) / 2) * -z * 0.88
    return z > -0.2 || Math.abs(y) > t || Math.abs(x) > t * w / h
  }

  const follow = (dt, now) => {
    if (pose) {
      // 一瞬見失って戻った時は、前の場所からなめらかにつなぐ
      if (!held && card && S.mode === 'card') { held = { o: local(card.o), x: local(card.x), y: local(card.y), n: local(card.n) }; back = now }
      const k = held ? 1 - Math.exp(-dt * (now - back < 700 ? 7 + (now - back) / 41 : 24)) : 1, h = held || pose
      const n = unit(mixv(h.n, pose.n, k)), x = less(mixv(h.x, pose.x, k), n)
      const o = mixv(h.o, pose.o, k)
      drift = drift.map((v, i) => v + ((o[i] - h.o[i]) / Math.max(dt, 0.004) - v) * Math.min(1, dt * 14))
      held = { o, n, x, y: cross(n, x) }
      card = { o: world(held.o), x: world(held.x), y: world(held.y), n: world(held.n) }
      hit = now
    } else held = null
    const mode = S.mode
    if (freed && !pose && now - hit > 1500) freed = false       // 名刺から外れたら、次に映した時にまた集まる
    if (mode !== 'sea' && pose && !freed && mode !== 'card' && !(mode === 'seek' && now - opened < SOON)) {
      S.card = card
      S.to('card')
      at('card')
      say('')
    } else if (mode === 'card' && !pose && now - hit > (away(now) ? AWAY : S.t < S.lift + 1.5 ? LOST * 2 : LOST)) {
      S.to('around')
      at('around')
    } else if (mode === 'around' && !told && now - since > 3200) {
      told = 1
      say(T.moves ? '歩くか長押しすると、魚に近づけます' : '画面を長押しすると、魚に近づけます', 6000)
    } else if (mode === 'around' && told === 1 && !freed && now - since > 18000) {
      told = 2
      say('名刺を映すと、また集まります', 4500)
    } else if (mode === 'seek') {
      if (now - since > NOCARD) { S.to('around'); at('around'); since = now + 3500; say('名刺を映すと、絵が動き出します', 6000) }
      else if (now - since > 7000) say('少し離して、名刺の全体を入れてください')
    }
  }

  // 名刺から解放するボタン。解放した後も名刺が映っていれば、戻すボタンになる
  const offer = (now) => {
    const on = S.mode === 'card' ? S.t > S.lift + 2.5 : S.mode === 'around' && freed && now - hit < 700
    if (free.hidden === on) free.hidden = !on
    const text = S.mode === 'card' ? '名刺から解放する' : '名刺に戻す'
    if (on && free.textContent !== text) free.textContent = text
  }
  free.onclick = () => {
    if (S.mode === 'card') { freed = true; S.to('around'); at('around') } else freed = false
    free.hidden = true
  }

  // 見ている方へ進む。歩いた時は水平に、画面を押している時は見ている方へそのまま
  const advance = (dt, now) => {
    const n = T.steps - steps
    steps = T.steps
    if (S.mode !== 'around') { ahead = push = 0; return }
    ahead = Math.min(ahead + n * STEP, STEP * 3)
    push += ((press && now - press > 160 ? 1.7 : 0) - push) * (1 - Math.exp(-dt * 5))
    const z = eye()[2], flat = Math.hypot(z[0], z[2]) || 1, go = ahead * (1 - Math.exp(-dt * 3.4))
    ahead -= go
    if (n || push > 0.05) moved = now                     // 進んでいる間は、名刺を探すのを休む
    if (go > 1e-4) S.move([-z[0] / flat * go, 0, -z[2] / flat * go])
    if (push > 0.01) S.move(z.map((v) => -v * push * dt))
  }
  const down = (e) => { if (!e.target.closest('button,a')) press = performance.now() }
  const up = () => { press = 0 }
  main.addEventListener('pointerdown', down)
  main.addEventListener('contextmenu', (e) => { if (S.mode === 'around') e.preventDefault() })
  for (const k of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(k, up)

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
    if (T.on && !tilted && S.mode !== 'sea') { tilted = true; const f = T.R[2]; S.turn(T.R); S.yaw = Math.atan2(-f[0], f[2]); S.pit = Math.asin(-f[1]); if (card) card = { o: world(card.o), x: world(card.x), y: world(card.y), n: world(card.n) } }
    follow(dt, now)
    offer(now)
    advance(dt, now)
    const f = eye()[2], quiet = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0.5 : 1
    S.step(dt * quiet, { card, free: tilted, yaw: Math.atan2(-f[0], f[2]), pit: Math.asin(-f[1]) })
    const ease = 1 - Math.exp(-dt * 1.4)
    deep += ((S.mode === 'sea' || S.mode === 'around' ? 1 : 0) - deep) * ease
    shadow += ((S.mode === 'card' && pose ? 1 : 0) - shadow) * (1 - Math.exp(-dt * 5))
    sink.style.opacity = (deep * 0.62).toFixed(3)
    size()
    const w = canvas.clientWidth, h = canvas.clientHeight
    P?.draw(camera(eye(), stream ? fovOf(video, w, h) : 1, canvas.width, canvas.height), S.mode === 'card' ? card : null, shadow, deep)
  }
  raf = requestAnimationFrame((t) => { last = t; loop(t) })

  // ---- 始める
  const leave = (e) => { e?.preventDefault(); toSite() }
  root.querySelectorAll('.ar-site').forEach((a) => a.addEventListener('click', leave))
  $('.ar-again').onclick = () => location.reload()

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
        // iPhoneの動きの許可は、押された直後にしか聞けないので先に聞く。断られても、カメラはそのまま使える
        if (askTilt()) await T.ask()
        if (dead) return
        stream = await openCamera(video)
        if (dead) return stream.getTracks().forEach((k) => k.stop())
        // 部品の用意が終わる前でも、映像は先に見せる
        S.to('seek')
        at('seek')
        opened = since
        say('QRのある面を、名刺ごと映してください')
        stop = await track(video, (p) => { pose = p }, (long) => (S.mode !== 'around' ? (long > 9000 ? 90 : 0) : performance.now() - moved < 1400 ? -1 : 160))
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
    for (const k of ['pointerup', 'pointercancel', 'blur']) window.removeEventListener(k, up)
    T.end()
    stop?.()
    stream?.getTracks().forEach((k) => k.stop())
    P?.end()
    document.documentElement.classList.remove('ar-page')
    root.innerHTML = ''
  }
}
