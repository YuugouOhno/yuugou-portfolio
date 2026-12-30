import './style.css'
import { Router } from './router/Router.js'
import { homePage } from './pages/Home.js'

// AR は重い部品を使うので、開いた時だけ読み込む
const arPage = () => {
  let left = false
  let cleanup = null
  document.getElementById('app').innerHTML = ''
  import('./pages/AR/AR.js').then((m) => {
    if (!left) cleanup = m.arPage()
  })
  return () => {
    left = true
    cleanup?.()
  }
}

// Define routes
const routes = [
  { path: '/', handler: homePage },
  { path: '/ar', handler: arPage },
  { path: '*', handler: homePage }
]

// Initialize router
const router = new Router(routes)
Router.instance = router
router.init()
