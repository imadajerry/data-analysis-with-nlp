import { STATUS_WORD } from '../features/useTableMonitor.js'

// Small table map: every table as a chip, with the status in words as well as color.
export default function FloorMap({ m }) {
  const urgentIds = new Set(m.board.urgent.flatMap((i) => i.alerts.map((a) => a.id)))
  return (
    <section className="map-card">
      <h2 className="rail-title">The floor</h2>
      <ul className="map">
        {m.statuses.map((s) => (
          <li key={s.id} className={`chip-table st-${s.status} ${urgentIds.has(s.id) ? 'hot' : ''}`}>
            <strong>{s.name.replace(/^Table /, 'T')}</strong>
            <span>{STATUS_WORD[s.status] ?? s.status}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
