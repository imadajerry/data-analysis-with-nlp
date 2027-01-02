import { STATUS_WORD } from '../features/useTableMonitor.js'
import { formatDuration } from '../vision/occupancy.js'
import './FloorMap.css'

const shortName = (n) => n.replace(/^Table\s+/i, 'T')
const SHORT = { free: 'Free', occupied: 'Taken', dirty: 'Dirty', waiting: 'Busy', quiet: 'Quiet' }
const LEGEND = [['free', 'Free'], ['occupied', 'Taken'], ['dirty', 'Empty, not cleaned yet'], ['hot', 'Overdue: needs you']]

// One floor map that mirrors where the tables stand, using the boxes drawn on the camera picture.
export default function FloorMap({ m, highlight, selected, onSelect, onHover }) {
  const urgent = new Set(m.board.urgent.flatMap((i) => i.alerts.map((a) => a.id)))
  const byId = new Map(m.statuses.map((s) => [s.id, s]))
  const loading = m.isLive && m.connection === 'connecting' && !m.zones.length
  const sel = selected != null ? byId.get(selected) : null
  const selZone = selected != null ? m.zones.find((z) => z.id === selected) : null

  return (
    <section className="map-card" aria-label="The floor">
      <header className="map-head">
        <h2 className="eyebrow">The floor</h2>
        {m.stale && <span className="pill off"><span className="dot" />Out of date</span>}
      </header>
      <div className={`floor ${m.stale ? 'is-stale' : ''}`}>
        {loading && [0, 1, 2, 3].map((i) => <span key={i} className="skeleton tile-sk" style={{ left: `${6 + i * 22}%`, top: i % 2 ? '52%' : '14%' }} />)}
        {m.zones.map((z) => {
          const s = byId.get(z.id)
          const key = s ? (z.kind === 'waiting' && s.status === 'free' ? 'quiet' : s.status) : z.kind === 'waiting' ? 'quiet' : 'free'
          const hot = urgent.has(z.id)
          const word = z.kind === 'waiting' && key === 'quiet' ? 'Quiet' : STATUS_WORD[key] ?? key
          const time = s?.duration != null && s.duration > 0 ? formatDuration(s.duration) : ''
          return (
            <button
              key={z.id}
              type="button"
              className={`tile st-${key} ${z.kind === 'waiting' ? 'is-door' : ''} ${hot ? 'hot' : ''} ${highlight?.has(z.id) ? 'hl' : ''} ${selected === z.id ? 'sel' : ''}`}
              style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` }}
              aria-pressed={selected === z.id}
              aria-label={`${z.name}, ${word}${time ? `, ${time}` : ''}${hot ? ', needs you' : ''}`}
              onClick={() => onSelect(selected === z.id ? null : z.id)}
              onPointerEnter={() => onHover?.(z.id)}
              onPointerLeave={() => onHover?.(null)}
              onFocus={() => onHover?.(z.id)}
              onBlur={() => onHover?.(null)}
            >
              <b>{z.kind === 'waiting' ? z.name : shortName(z.name)}</b>
              <span className="w">{word}</span>
              <span className="ws" aria-hidden="true">{SHORT[key] ?? word}</span>
              {time && <time>{time}</time>}
            </button>
          )
        })}
      </div>

      <ul className="legend" aria-label="Key">
        {LEGEND.map(([k, label]) => <li key={k}><i className={`sw sw-${k}`} aria-hidden="true" />{label}</li>)}
      </ul>

      <div className="detail" aria-live="polite">
        {selZone ? (
          <>
            <div>
              <strong>{selZone.name}</strong>
              <span className="muted"> · {STATUS_WORD[sel?.status] ?? 'Unknown'}{sel?.duration > 0 ? `, ${formatDuration(sel.duration)}` : ''}</span>
            </div>
            {sel?.status === 'dirty' && <button className="btn sm primary" onClick={() => m.markCleaned(selZone.id)}>Mark cleaned</button>}
          </>
        ) : (
          <p className="fine">{m.zones.length ? 'Select a table to see its details.' : (m.isLive && m.stale ? 'Tables show here once Pass connects.' : 'No tables outlined yet. Add them in Setup.')}</p>
        )}
      </div>
    </section>
  )
}
