import '../whale/whale.css'
import { mount } from '../whale/main.js'

// 魚の群れが集まってクジラになるホーム。いまは1画面で、スクロールしない。返り値は片付ける関数
export function homePage() {
  const page = document.documentElement
  page.classList.add('whale-home')
  const end = mount(document.getElementById('app'))
  return () => {
    end()
    page.classList.remove('whale-home')
    window.scrollTo(0, 0)
  }
}
