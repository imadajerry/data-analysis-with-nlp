import { useEffect, useState } from 'react'
import './App.css'
import TopBar from './components/TopBar.jsx'
import Stage from './components/Stage.jsx'
import FloorMap from './components/FloorMap.jsx'
import Now from './pages/Now.jsx'
import Reviews from './pages/Reviews.jsx'
import Setup from './pages/Setup.jsx'
import { useTableMonitor } from './features/useTableMonitor.js'

const ROUTES = ['now', 'reviews', 'setup']
const routeFromHash = () => {
  const r = location.hash.replace(/^#\/?/, '')
  return ROUTES.includes(r) ? r : 'now'
}

export default function App() {
  const m = useTableMonitor()
  const [route, setRoute] = useState(routeFromHash)
  const [role, setRole] = useState(() => localStorage.getItem('role') || 'manager')
  const [autostart, setAutostart] = useState(false)

  useEffect(() => {
    const on = () => { setRoute(routeFromHash()); window.scrollTo(0, 0) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  useEffect(() => { localStorage.setItem('role', role) }, [role])
  // "Try the demo" switches to the demo floor, then starts it once its tables are loaded.
  useEffect(() => {
    if (autostart && m.mode === 'demo' && m.zones.length) { m.start(); setAutostart(false) }
  }, [autostart, m])

  const tryDemo = () => { m.switchMode('demo'); setAutostart(true) }

  return (
    <div className={`app route-${route}`}>
      <a className="skip" href="#main">Skip to content</a>
      <TopBar route={route} role={role} setRole={setRole} />
      <main id="main" className="page">
        <div className="page-main">
          {route === 'now' && <Now m={m} role={role} tryDemo={tryDemo} />}
          {route === 'reviews' && <Reviews />}
          {route === 'setup' && <Setup m={m} />}
        </div>
        {/* The rail is mounted on every page so monitoring keeps running; it is hidden on the brief. */}
        <aside className="page-rail" aria-label="The floor">
          {route === 'now' && (m.phase === 'running' || (m.isLive && m.liveSrc)) && <FloorMap m={m} />}
          <div className="page-stage"><Stage m={m} /></div>
        </aside>
      </main>
    </div>
  )
}
