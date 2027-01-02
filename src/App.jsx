import { useEffect, useMemo, useState } from 'react'
import './App.css'
import './styles/components.css'
import TopBar from './components/TopBar.jsx'
import Stage from './components/Stage.jsx'
import FloorMap from './components/FloorMap.jsx'
import Disclosure from './components/Disclosure.jsx'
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
  // The floor map and the alert list point at each other: hover or focus one and the other lights up.
  const [linked, setLinked] = useState(null) // ids from an alert
  const [hoverId, setHoverId] = useState(null) // id from the map
  const [selected, setSelected] = useState(null)
  const [camOpen, setCamOpen] = useState(false)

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

  const watching = m.phase === 'running' || (m.isLive && !!m.liveSrc)
  const linkedSet = useMemo(() => (linked ? new Set(linked) : null), [linked])
  const tryDemo = () => { m.switchMode('demo'); setAutostart(true) }
  const onNow = route === 'now'

  return (
    <div className={`app route-${route} ${watching ? 'is-watching' : 'is-idle'}`}>
      <a className="skip" href="#main">Skip to content</a>
      <TopBar route={route} role={role} setRole={setRole} />
      <main id="main" className="page">
        <div className="page-main">
          {route === 'now' && <Now m={m} role={role} tryDemo={tryDemo} onLink={setLinked} selected={selected} hoverId={hoverId} />}
          {route === 'reviews' && <Reviews />}
          {route === 'setup' && <Setup m={m} />}
        </div>
        {/* The rail stays mounted on every page so monitoring never stops. */}
        <aside className="page-rail" aria-label="The floor">
          {onNow && watching && <FloorMap m={m} highlight={linkedSet} selected={selected} onSelect={setSelected} onHover={setHoverId} />}
          <Disclosure title="Camera view" sub="what the camera sees" bare={!onNow} open={onNow ? camOpen : true} onToggle={setCamOpen}>
            <Stage m={m} />
          </Disclosure>
        </aside>
      </main>
    </div>
  )
}
