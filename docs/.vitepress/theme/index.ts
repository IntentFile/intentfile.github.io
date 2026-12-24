import DefaultTheme from 'vitepress/theme'
import { inBrowser } from 'vitepress'
import moved from './moved.json'
import './style.css'

// The chapters were divided into one page per area. A link to a section's old address
// (/spec/glue#schedules) is sent to the page that holds the section now.
const table = moved as Record<string, Record<string, string>>

function movedTo(): string | null {
  const path = location.pathname.replace(/\.html$/, '').replace(/\/$/, '')
  const map = table[path]
  if (!map) return null
  const hash = decodeURIComponent(location.hash.slice(1))
  if (hash && map[hash]) return map[hash]
  return map['*'] ? map['*'] + (hash ? '#' + hash : '') : null
}

export default {
  extends: DefaultTheme,
  enhanceApp({ router }) {
    if (!inBrowser) return
    const follow = () => {
      const to = movedTo()
      if (to) router.go(to)
    }
    router.onAfterRouteChanged = follow
    window.addEventListener('hashchange', follow)
  },
}
