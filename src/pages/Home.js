import '../whale/whale.css'
import { mount } from '../whale/main.js'

// 魚の群れが集まってクジラになるホーム。返り値は片付ける関数
export function homePage() {
  return mount(document.getElementById('app'))
}
