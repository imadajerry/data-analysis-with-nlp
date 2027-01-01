import { useEffect, useRef, useState } from 'react'
import { itemTitle } from '../vision/alertBoard.js'
import { formatDuration } from '../vision/occupancy.js'
import { STATUS_WORD } from '../features/useTableMonitor.js'

const ROLE_TYPES = { host: ['wait', 'idle'], busser: ['clean'], manager: null }
const KIND = { wait: 'Waiting', clean: 'Needs cleaning', overstay: 'Long stay', idle: 'Free for a while' }
const COUNT = ['Nothing needs you', 'One thing needs you', 'Two things need you', 'Three things need you']

function forRole(items, role) {
  const types = ROLE_TYPES[role]
  return types ? items.filter((i) => types.includes(i.alerts[0].type)) : items
}

function Row({ item, m, onMenu }) {
  const first = item.alerts[0]
  const single = item.kind === 'single'
  const cleanable = first.type === 'clean'
  return (
    <li className="row">
      <div className="row-text">
        <p className="row-kind">{KIND[first.type]} · {Math.floor(item.minutes)} min</p>
        <h2 className="row-title">{itemTitle(item)}</h2>
        {!single && (
          <ul className="sub">
            {item.alerts.map((a) => (
              <li key={a.key}>
                <span>{a.name}, empty {Math.floor(a.minutes)} min</span>
                <button className="btn" onClick={() => m.markCleaned(a.id)}>Cleaned</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="row-actions">
        {single && cleanable && <button className="btn primary" onClick={() => m.markCleaned(first.id)}>Mark cleaned</button>}
        {single && !cleanable && <button className="btn primary" onClick={() => m.dismissItem(item)}>Done</button>}
        <details className="more" onToggle={(e) => onMenu(e.currentTarget.open)}>
          <summary>More</summary>
          <div className="more-menu" onClick={(e) => { e.currentTarget.parentElement.open = false }}>
            <button onClick={() => m.snoozeItem(item)}>Snooze 10 minutes</button>
            {(single && cleanable) || !single ? <button onClick={() => m.dismissItem(item)}>Dismiss</button> : null}
            {single && <button onClick={() => m.reportWrong(first)}>This is wrong</button>}
          </div>
        </details>
      </div>
    </li>
  )
}

export default function Now({ m, role, tryDemo }) {
  // Live mode is always watching (the service never stops); file and demo need Start.
  const running = m.phase === 'running' || (m.isLive && !!m.liveSrc)
  // While someone has a "More" menu open, hold the list still so nothing shifts under their finger.
  const [menusOpen, setMenusOpen] = useState(0)
  const frozen = useRef(null)
  const onMenu = (open) => setMenusOpen((n) => Math.max(0, n + (open ? 1 : -1)))
  const live = { urgent: forRole(m.board.urgent, role), later: forRole(m.board.later, role) }
  useEffect(() => {
    if (!menusOpen) return undefined
    const id = setTimeout(() => setMenusOpen(0), 8000) // never hold the list for long
    return () => clearTimeout(id)
  }, [menusOpen])
  if (!menusOpen) frozen.current = live
  const { urgent, later } = menusOpen && frozen.current ? frozen.current : live
  const hidden = m.board.hiddenUrgent
  const count = (s) => m.tables.filter((t) => t.status === s).length

  if (!running) {
    return (
      <section className="hero">
        <h1>Not watching the floor yet.</h1>
        <p className="lede">Pass shows only what needs a person right now. Try it on a practice floor, or set up your own camera.</p>
        <div className="hero-actions">
          <button className="btn primary big" onClick={tryDemo}>Try the demo</button>
          <a className="btn big" href="#/setup">Set up a camera</a>
        </div>
        <p className="fine">Tracks tables, not people. Video stays in this browser.</p>
      </section>
    )
  }

  return (
    <section>
      {m.error && <p className="banner" role="alert">{m.error}</p>}
      {m.isLive && m.connection !== 'open' && <p className="banner" role="status">Not connected to the monitor service. What you see may be out of date.</p>}
      {m.isLive && m.connection === 'open' && m.feed.state !== 'live' && (
        <p className="banner" role="status">Camera feed is down{m.lastUpdate ? `. Last picture ${new Date(m.lastUpdate * 1000).toLocaleTimeString()}` : ''}. Timers keep counting, but no new alerts until it returns.</p>
      )}
      {m.isLive && m.connection === 'open' && m.feed.state === 'live' && m.stale && <p className="banner" role="status">No update for a while. What you see may be out of date.</p>}
      <p className="watching"><span className="pulse" aria-hidden="true" /> {m.isLive ? (m.stale ? 'Connection lost' : 'Live. The service keeps watching when this page is closed') : 'Watching the floor'} {!m.isLive && <button className="link" onClick={m.stop}>Stop</button>}</p>
      <h1>{urgent.length ? `${COUNT[Math.min(urgent.length, 3)]}.` : 'All quiet.'}</h1>
      <p className="lede">
        {role === 'host' ? `${count('free')} of ${m.tables.length} tables free` : role === 'busser' ? `${count('dirty')} of ${m.tables.length} tables need cleaning` : `${m.tables.length} tables · ${count('free')} free · ${count('occupied')} taken · ${count('dirty')} need cleaning`}
      </p>

      {urgent.length > 0 && <ul className="list" aria-label="Needs you now, most urgent first">{urgent.map((i) => <Row key={i.alerts.map((a) => a.key).join()} item={i} m={m} onMenu={onMenu} />)}</ul>}
      {hidden > 0 && role === 'manager' && <p className="fine">{hidden} more will show once these are handled.</p>}
      {urgent.length === 0 && <p className="calm">Nothing needs you right now. Sound stays off until something does.</p>}

      {later.length > 0 && (
        <details className="fold">
          <summary>{later.length} for later</summary>
          <ul className="list">{later.map((i) => <Row key={i.alerts[0].key} item={i} m={m} onMenu={onMenu} />)}</ul>
        </details>
      )}

      <details className="fold">
        <summary>All tables</summary>
        <ul className="tables">
          {m.statuses.map((s) => (
            <li key={s.id}><strong>{s.name}</strong><span>{STATUS_WORD[s.status] ?? s.status}</span><span className="time">{s.duration != null ? formatDuration(s.duration) : '–'}</span></li>
          ))}
        </ul>
      </details>

      {m.log.length > 0 && (
        <details className="fold">
          <summary>Alert history ({m.log.length})</summary>
          <ul className="tables">{m.log.map((l) => <li key={`${l.id}:${l.type}`}><span className="time">{l.at}</span><span>{l.message}{l.count > 1 && ` ×${l.count}`}</span></li>)}</ul>
        </details>
      )}

      {m.corrections.length > 0 && <p className="fine">{m.corrections.length} correction{m.corrections.length > 1 ? 's' : ''} logged. <button className="link" onClick={m.downloadCorrections}>Download</button></p>}
      <p className="fine">Tracks tables, not people.</p>
    </section>
  )
}
