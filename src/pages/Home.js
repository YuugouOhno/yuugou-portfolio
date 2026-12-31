import '../whale/whale.css'
import '../greet/greet.css'
import { mount } from '../whale/main.js'
import { page } from '../greet/page.js'
import { fly } from '../greet/fly.js'
import { glide, soft } from '../greet/glide.js'

// 挨拶の文章は index.html にある。検索とプログラムなしの表示に、同じものを使う
const READ = document.querySelector('#app > .read').outerHTML

// 魚の群れが集まってクジラになるホーム。少し下へ送ると、名前がカードへ移り、挨拶が出る。返り値は片付ける関数
export function homePage() {
  const root = document.documentElement, app = document.getElementById('app'), gone = new AbortController()
  root.classList.add('whale-home')
  app.innerHTML = `<div class="page" id="page" tabindex="-1"><div id="whale"></div>${READ}</div>`
  page.el = document.getElementById('page')
  const end = mount(document.getElementById('whale'))
  // 海は、スクロールする枠の外へ出す。奥に置いたまま動かさない
  const under = document.createElement('div')
  under.className = 'under'
  under.append(document.querySelector('.whale .sea'))
  app.prepend(under)
  page.el.focus({ preventScroll: true })
  fly(gone.signal)
  app.querySelector('.up').addEventListener('click', (e) => {
    e.preventDefault()
    glide(() => 0, 1500, null, soft)
  })
  return () => {
    gone.abort()
    end()
    app.innerHTML = ''
    root.classList.remove('whale-home', 'at-top', 'flying', 'gliding')
  }
}
