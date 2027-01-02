import { useEffect, useRef, useState } from 'react'
import { itemTitle } from '../vision/alertBoard.js'
import Disclosure from '../components/Disclosure.jsx'
import Menu from '../components/Menu.jsx'
import { IconAlert, IconCheck, IconClock, IconPlay } from '../components/Icons.jsx'
import '../styles/now.css'

const ROLE_TYPES = { host: ['wait', 'idle'], busser: ['clean'], manager: null }
const KIND = { wait: 'Waiting', clean: 'Needs cleaning', overstay: 'Long stay', idle: 'Free for a while' }
const HEAD = ['Nothing needs you', 'One thing needs you', 'Two things need you', 'Three things need you']

const forRole = (items, role) => {
  const types = ROLE_TYPES[role]
  return types ? items.filter((i) => types.includes(i.alerts[0].type)) : items
}
const idsOf = (item) => item.alerts.map((a) => a.id)

function Alert({ item, m, linked, onLink, onMenu }) {
  const first = item.alerts[0]
  const single = item.kind === 'single'
  const cleanable = first.type === 'clean'
  const menu = [['Snooze 10 minutes', () => m.snoozeItem(item)], ...(single ? [] : [['Dismiss', () => m.dismissItem(item)]]), ...(single && cleanable ? [['Dismiss', () => m.dismissItem(item)]] : []), ...(single ? [['This is wrong', () => m.reportWrong(first)]] : [])]
  return (
    <li
      className={`alert ${linked ? 'linked' : ''}`}
      onPointerEnter={() => onLink(idsOf(item))}
      onPointerLeave={() => onLink(null)}
      onFocus={() => onLink(idsOf(item))}
      onBlur={() => onLink(null)}
    >
      <p className="alert-kind"><IconClock />{KIND[first.type]} · {Math.floor(item.minutes)} min</p>
      <h3 className="alert-title">{itemTitle(item)}</h3>
      {single ? <p className="alert-where">{first.name}</p> : (
        <ul className="alert-rows">
          {item.alerts.map((a) => (
            <li key={a.key}>
              <span><strong>{a.name}</strong><span className="muted"> · empty {Math.floor(a.minutes)} min</span></span>
              <button className="btn sm" onClick={() => m.markCleaned(a.id)} type="button">Cleaned</button>
            </li>
          ))}
        </ul>
      )}
      <div className="alert-actions">
        {single && cleanable && <button className="btn primary" onClick={() => m.markCleaned(first.id)} type="button"><IconCheck />Mark cleaned</button>}
        {!single && <button className="btn primary" onClick={() => item.alerts.forEach((a) => m.markCleaned(a.id))} type="button"><IconCheck />Mark all cleaned</button>}
        {single && !cleanable && <button className="btn primary" onClick={() => m.dismissItem(item)} type="button"><IconCheck />Got it</button>}
        <Menu items={menu} onOpenChange={onMenu} />
      </div>
    </li>
  )
}

function Hero({ tryDemo }) {
  return (
    <section className="hero">
      <div>
        <p className="eyebrow">Table monitor</p>
        <h1 className="title">See your floor at a glance.</h1>
        <p className="lede">Pass watches the tables, not the people, and tells you only what needs a person right now.</p>
        <div className="hero-actions">
          <button className="btn primary lg" onClick={tryDemo} type="button"><IconPlay />Try the demo floor</button>
          <a className="btn lg" href="#/setup">Set up your camera</a>
        </div>
        <p className="fine hero-note">Video stays in this browser unless you run the monitor service.</p>
      </div>
      <svg className="hero-art" viewBox="0 0 320 200" role="img" aria-label="A small restaurant floor plan with tables">
        <rect x="1" y="1" width="318" height="198" rx="16" fill="#f7f9f7" stroke="#d7e0db" strokeWidth="2" />
        <g strokeWidth="3" rx="10">
          <rect x="24" y="28" width="64" height="48" rx="10" fill="#dcf0e6" stroke="#1a7350" />
          <rect x="108" y="28" width="64" height="48" rx="10" fill="#fff" stroke="#485c55" />
          <rect x="192" y="28" width="56" height="48" rx="10" fill="#f8ecd0" stroke="#8f6205" strokeDasharray="0" />
          <rect x="24" y="112" width="64" height="56" rx="10" fill="#fff" stroke="#485c55" />
          <rect x="108" y="112" width="64" height="56" rx="10" fill="#fff0e6" stroke="#b93c08" />
          <rect x="268" y="60" width="38" height="92" rx="10" fill="#e3eefa" stroke="#2a62a8" strokeDasharray="6 5" />
        </g>
      </svg>
    </section>
  )
}

export default function Now({ m, role, tryDemo, onLink, selected, hoverId }) {
  // Live mode is always watching (the service never stops); file and demo need Start.
  const running = m.phase === 'running' || (m.isLive && !!m.liveSrc)
  // While a "More" menu is open, hold the list still so nothing shifts under someone's finger.
  const [menusOpen, setMenusOpen] = useState(0)
  const frozen = useRef(null)
  const onMenu = (open) => setMenusOpen((n) => Math.max(0, n + (open ? 1 : -1)))
  useEffect(() => {
    if (!menusOpen) return undefined
    const id = setTimeout(() => setMenusOpen(0), 8000) // never hold the list for long
    return () => clearTimeout(id)
  }, [menusOpen])
  const live = { urgent: forRole(m.board.urgent, role), later: forRole(m.board.later, role) }
  if (!menusOpen) frozen.current = live
  const { urgent, later } = menusOpen && frozen.current ? frozen.current : live

  if (!running) return <Hero tryDemo={tryDemo} />

  const count = (s) => m.tables.filter((t) => t.status === s).length
  const linked = (item) => idsOf(item).some((id) => id === hoverId || id === selected)
  const summary = role === 'host'
    ? `${count('free')} of ${m.tables.length} tables free`
    : role === 'busser'
      ? `${count('dirty')} of ${m.tables.length} tables need cleaning`
      : `${m.tables.length} tables · ${count('free')} free · ${count('occupied')} taken · ${count('dirty')} need cleaning`
  const connecting = m.isLive && m.connection === 'connecting'
  const blind = m.isLive && !connecting && (m.stale || m.connection === 'lost' || m.feed.state !== 'live')
  const mode = m.isLive ? (m.stale ? ['off', 'Offline'] : connecting ? ['busy', 'Connecting'] : ['live', 'Live']) : [m.mode === 'demo' ? 'live' : 'live', m.mode === 'demo' ? 'Demo floor' : 'Recorded video']

  return (
    <section className="now">
      <div className="now-status">
        <span className={`pill ${mode[0]}`}><span className="dot" />{mode[1]}</span>
        {!m.isLive && <button className="btn quiet sm" onClick={m.stop} type="button">Stop</button>}
      </div>

      {m.error && <p className="banner" role="alert"><IconAlert />{m.error}</p>}
      {m.isLive && m.connection === 'lost' && !m.error && <p className="banner" role="status"><IconAlert />Not connected to the monitor service. What you see may be out of date.</p>}
      {m.isLive && m.connection === 'open' && m.feed.state !== 'live' && (
        <p className="banner" role="status"><IconAlert />Camera feed is down{m.lastUpdate ? `. Last picture ${new Date(m.lastUpdate * 1000).toLocaleTimeString()}` : ''}. Timers keep counting, but no new alerts until it returns.</p>
      )}
      {m.isLive && m.connection === 'open' && m.feed.state === 'live' && m.stale && <p className="banner" role="status"><IconAlert />No update for a while. What you see may be out of date.</p>}

      <h1 className="title">{urgent.length ? `${HEAD[Math.min(urgent.length, 3)]}.` : connecting ? 'Connecting…' : blind ? 'Can’t see the floor.' : 'All quiet.'}</h1>
      <p className="lede">{connecting ? 'Connecting to the monitor service…' : blind ? (m.tables.length ? `Last known: ${summary}` : 'Pass has no picture of the floor yet.') : summary}</p>

      {urgent.length > 0 ? (
        <ul className="alerts" aria-label="Needs you now, most urgent first">
          {urgent.map((i) => <Alert key={i.alerts.map((a) => a.key).join()} item={i} m={m} linked={linked(i)} onLink={onLink} onMenu={onMenu} />)}
        </ul>
      ) : blind || connecting ? (
        <div className="calm off">
          <span className="calm-icon" aria-hidden="true"><IconAlert /></span>
          <p><strong>{connecting ? 'Getting the latest from the camera.' : 'No fresh picture of the floor.'}</strong><br />{connecting ? 'This takes a few seconds.' : 'Look around yourself until Pass is back. Nothing below is up to date.'}</p>
        </div>
      ) : (
        <div className="calm">
          <span className="calm-icon" aria-hidden="true"><IconCheck /></span>
          <p><strong>Nothing needs you right now.</strong><br />Sound stays off until something does.</p>
        </div>
      )}
      {m.board.hiddenUrgent > 0 && role === 'manager' && <p className="fine more-note">{m.board.hiddenUrgent} more will show once these are handled.</p>}

      <div className="now-folds">
        {later.length > 0 && (
          <Disclosure title="For later" sub={later.length}>
            <ul className="alerts tight">
              {later.map((i) => <Alert key={i.alerts[0].key} item={i} m={m} linked={linked(i)} onLink={onLink} onMenu={onMenu} />)}
            </ul>
          </Disclosure>
        )}
        <Disclosure title="Activity" sub={m.log.length ? m.log.length : undefined}>
          {m.log.length ? (
            <ul className="activity">
              {m.log.map((l) => <li key={`${l.id}:${l.type}`}><time>{l.at}</time><span>{l.message}{l.count > 1 && <b> ×{l.count}</b>}</span></li>)}
            </ul>
          ) : <p className="fine">Nothing yet. Alerts appear here as they happen.</p>}
        </Disclosure>
      </div>

      {m.corrections.length > 0 && <p className="fine corr">{m.corrections.length} correction{m.corrections.length > 1 ? 's' : ''} logged. <button className="link" onClick={m.downloadCorrections} type="button">Download</button></p>}
      <p className="fine privacy">Tracks tables, not people.</p>
    </section>
  )
}
