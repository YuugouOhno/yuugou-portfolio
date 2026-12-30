// 確認用の画面だけで使う、カメラのかわり。/ar?stage で開くと、名刺が映ったり外れたりする映像を流す。本番には入れない
import url from './card.png'
export async function stage() {
  const card = new Image(); card.src = url; await card.decode()
  const c = document.createElement('canvas'), W = c.width = 720, H = c.height = 1280, g = c.getContext('2d'), t0 = performance.now(), plan = new URLSearchParams(location.search).get('stage') || ''
  const draw = () => { const t = (performance.now() - t0) / 1000, r = g.createLinearGradient(0, 0, 0, H); r.addColorStop(0, '#8d8278'); r.addColorStop(1, '#5d4c40'); g.fillStyle = r; g.fillRect(0, 0, W, H); g.fillStyle = '#4b3c33'; g.fillRect(0, 900, W, 6); g.fillStyle = '#a79684'; g.fillRect(60, 80, 180, 260)
    const u = t % 60, on = u > 4 && u < 32 || u > 46; if (on) { g.save(); g.translate(360 + 14 * Math.sin(t * .8), 560 + 10 * Math.sin(t * 1.1)); g.rotate(.03 * Math.sin(t * .6)); const s = 1.2 + .05 * Math.sin(t * .5); g.scale(s, s); g.drawImage(card, -226, -128); g.restore() } }
  draw(); setInterval(draw, 33); const s = c.captureStream(30)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { if (plan === 'deny') { await new Promise((r) => setTimeout(r, 900)); throw new DOMException('no', 'NotAllowedError') } if (plan === 'block') throw new DOMException('no', 'NotAllowedError'); await new Promise((r) => setTimeout(r, 700)); return s } } })
}
