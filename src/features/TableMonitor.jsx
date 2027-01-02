import { useTableMonitor, COLORS, STATUS_WORD } from './useTableMonitor.js'
import { itemTitle } from '../vision/alertBoard.js'
import { formatDuration } from '../vision/occupancy.js'
import './TableMonitor.css'

const LIMIT_FIELDS = [
  ['dirtyMin', 'Needs cleaning after (min)'],
  ['idleMin', 'Free for too long (min)'],
  ['waitMin', 'Waiting area busy (min)'],
  ['overstayMin', 'Table taken for (min)'],
]

// Plain, functional markup. All behaviour is in useTableMonitor; restyle or re-lay this freely.
export default function TableMonitor() {
  const m = useTableMonitor()
  const { board } = m
  const sourceReady = m.mode === 'demo' || (m.mode === 'file' ? m.src : m.liveSrc)

  return (
    <section className="tm" aria-label="Table monitor">
      <header className="tm-head">
        <div>
          <h2>Table monitor {m.phase === 'running' && <span className="tm-rec">● Monitoring on</span>}</h2>
          <p>Tracks tables, not people: it sees where someone is, never who. Video stays in this browser. Tell guests and staff a camera is in use.</p>
        </div>
        <div className="tm-seg" role="group" aria-label="Video source">
          {[['file', 'Recorded file'], ['live', 'Live camera'], ['demo', 'Demo']].map(([k, label]) => (
            <button key={k} className={m.mode === k ? 'on' : ''} onClick={() => m.switchMode(k)}>{label}</button>
          ))}
        </div>
      </header>

      {m.mode === 'file' && (
        <label className="tm-btn tm-pick">Choose footage<input type="file" accept="video/*" onChange={(e) => m.chooseFile(e.target.files?.[0])} hidden /></label>
      )}
      {m.mode === 'live' && (
        <div className="tm-live">
          <input type="url" value={m.relayUrl} onChange={(e) => m.setRelayUrl(e.target.value.trim())} aria-label="Monitor service address" />
          <input type="password" autoComplete="off" value={m.token} onChange={(e) => m.setToken(e.target.value.trim())} placeholder="Relay token" aria-label="Relay token" />
          {m.liveSrc ? <button className="tm-btn" onClick={m.disconnect}>Disconnect</button> : <button className="tm-btn primary" onClick={m.connect}>Connect</button>}
          <p>The service runs on the computer that can reach the camera and keeps watching when no screen is open (see <code>service/README.md</code>). The camera password and webhook stay there.</p>
        </div>
      )}
      {m.mode === 'demo' && <p className="tm-note">Demo: a scripted restaurant floor, sped up 30 times, using the same tracker and alerts as real footage.</p>}

      {!sourceReady ? (
        <div className="tm-empty">{m.mode === 'file' ? 'Choose a recorded video from the camera. Then drag on the picture to outline each table and the waiting area.' : 'Connect to the relay to see the live view. Then drag on the picture to outline each table and the waiting area.'}</div>
      ) : (
        <div className="tm-stage">
          {m.mode === 'live' && <img ref={m.mediaRef} src={m.liveSrc} crossOrigin="anonymous" alt="Live camera view" onLoad={m.draw} onError={m.relayFailed} />}
          {m.mode === 'file' && <video ref={m.mediaRef} src={m.src} controls muted loop playsInline onLoadedMetadata={m.draw} />}
          {m.mode === 'demo' && <div ref={m.mediaRef} className="tm-floor" role="img" aria-label="Demo restaurant floor plan" />}
          <canvas ref={m.canvasRef} {...m.canvasHandlers} style={{ pointerEvents: m.phase === 'running' || m.mode === 'demo' ? 'none' : 'auto' }} />
        </div>
      )}

      {sourceReady && (
        <div className="tm-bar">
          {m.mode !== 'demo' && (
            <div className="tm-seg" role="group" aria-label="Zone type to draw">
              <button className={m.kind === 'table' ? 'on' : ''} onClick={() => m.setKind('table')} disabled={m.phase === 'running' && !m.isLive}>Table</button>
              <button className={m.kind === 'waiting' ? 'on' : ''} onClick={() => m.setKind('waiting')} disabled={m.phase === 'running' && !m.isLive}>Waiting area</button>
            </div>
          )}
          {!m.isLive && (m.phase === 'running'
            ? <button className="tm-btn" onClick={m.stop}>Stop</button>
            : <button className="tm-btn primary" disabled={!m.zones.length} onClick={m.start}>Start watching</button>)}
          {m.mode !== 'demo' && <button className="tm-btn" disabled={m.phase === 'running' && !m.isLive} onClick={m.clearZones}>Clear zones</button>}
          <label className="tm-check"><input type="checkbox" checked={m.blur} onChange={(e) => m.setBlur(e.target.checked)} /> Blur people in the picture</label>
          {m.tables.length > 0 && <span className="tm-sum">{m.taken} of {m.tables.length} tables taken</span>}
        </div>
      )}
      {m.error && <p className="tm-err" role="alert">{m.error}</p>}
      {m.isLive && m.liveSrc && (
        <p className={m.stale ? 'tm-stale' : 'tm-note'} role="status">
          {m.connection !== 'open'
            ? 'Not connected to the service. Table states below may be out of date.'
            : m.feed.state !== 'live'
              ? `Camera feed is down${m.lastUpdate ? ` (last picture ${new Date(m.lastUpdate * 1000).toLocaleTimeString()})` : ''}. Table states are from then, timers keep counting, and no new alerts are raised until it returns.`
              : m.stale ? 'No update from the service for a while. Table states may be out of date.' : 'Live. The service keeps watching even when this page is closed.'}
        </p>
      )}

      <h3>Needs attention</h3>
      {board.urgent.length === 0 && board.later.length === 0 && <p className="tm-note">Nothing needs attention right now.</p>}
      <ul className="tm-alerts" aria-label="Alerts, most urgent first">
        {board.urgent.map((item, i) => (
          <li key={item.alerts.map((a) => a.key).join()} className="urgent">
            <div className="tm-alert-main">
              <strong>{i + 1}. {itemTitle(item)}</strong>
              {item.kind === 'group'
                ? <ul className="tm-sub">{item.alerts.map((a) => (
                    <li key={a.key}>{a.name}, empty {Math.floor(a.minutes)} min <button className="tm-btn" onClick={() => m.markCleaned(a.id)}>Cleaned</button></li>
                  ))}</ul>
                : null}
            </div>
            <div className="tm-actions">
              {item.kind === 'single' && item.alerts[0].type === 'clean' && <button className="tm-btn primary" onClick={() => m.markCleaned(item.alerts[0].id)}>Cleaned</button>}
              <button className="tm-btn" onClick={() => m.snoozeItem(item)}>Snooze 10 min</button>
              <button className="tm-btn" onClick={() => m.dismissItem(item)}>Dismiss</button>
              {item.kind === 'single' && <button className="tm-btn" onClick={() => m.reportWrong(item.alerts[0])}>This is wrong</button>}
            </div>
          </li>
        ))}
      </ul>
      {board.hiddenUrgent > 0 && <p className="tm-note">{board.hiddenUrgent} more urgent, shown when these are handled.</p>}
      {board.later.length > 0 && (
        <>
          <h4>For later</h4>
          <ul className="tm-alerts">
            {board.later.map((item) => (
              <li key={item.alerts[0].key}>
                <span>{itemTitle(item)}</span>
                <div className="tm-actions">
                  <button className="tm-btn" onClick={() => m.snoozeItem(item)}>Snooze 10 min</button>
                  <button className="tm-btn" onClick={() => m.dismissItem(item)}>Dismiss</button>
                  <button className="tm-btn" onClick={() => m.reportWrong(item.alerts[0])}>This is wrong</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {m.corrections.length > 0 && (
        <p className="tm-note">{m.corrections.length} correction{m.corrections.length > 1 ? 's' : ''} logged. <button className="tm-link" onClick={m.downloadCorrections}>Download</button> (used to tune the limits; it doesn’t retrain the model).</p>
      )}

      {m.zones.length > 0 && (
        <>
          <h3>Tables</h3>
          <ul className="tm-list">
            {m.zones.map((z) => {
              const s = m.statuses.find((x) => x.id === z.id)
              const key = s ? (z.kind === 'waiting' && s.status === 'free' ? 'quiet' : s.status) : z.kind === 'waiting' ? 'quiet' : 'free'
              return (
                <li key={z.id}>
                  <span className="dot" style={{ background: COLORS[key] }} aria-hidden="true" />
                  <strong>{z.name}</strong>
                  <span>{STATUS_WORD[key]}</span>
                  <span className="tm-time">{s?.duration != null ? formatDuration(s.duration) : '–'}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <details className="tm-set">
        <summary>Alert rules and automation</summary>
        <div className="tm-grid">
          {LIMIT_FIELDS.map(([k, label]) => (
            <label key={k}>{label}
              <input type="number" min="1" value={m.limits[k]} onChange={(e) => m.setLimits({ ...m.limits, [k]: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
          ))}
        </div>
        {m.isLive ? <p className="tm-note">The webhook is set on the service (<code>WEBHOOK_URL</code>), not in the browser.</p> : <>
        <label className="tm-hook">Webhook URL (optional, https only): posts each new alert’s text as JSON, e.g. to Slack or n8n
          <input type="password" autoComplete="off" placeholder="https://…" value={m.webhook} onChange={(e) => m.setWebhook(e.target.value.trim())} />
        </label>
        <label className="tm-check"><input type="checkbox" checked={m.remember} onChange={(e) => m.setRemember(e.target.checked)} /> Remember it on this device (stored unencrypted in the browser; it works like a password)</label>
        {m.webhook && !m.webhook.startsWith('https://') && <p className="tm-err">Webhook must start with https://, so it is ignored.</p>}
        </>}
        <p className="tm-note">Sound and pop-ups only for urgent alerts.</p>
      </details>

      {m.log.length > 0 && (
        <details className="tm-set">
          <summary>Alert history ({m.log.length})</summary>
          <ul className="tm-log">{m.log.map((l) => <li key={`${l.id}:${l.type}`}><time>{l.at}</time> {l.message}{l.count > 1 && <b> ×{l.count}</b>}</li>)}</ul>
        </details>
      )}
    </section>
  )
}
