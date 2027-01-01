import { useCallback, useEffect, useRef, useState } from 'react'
import { loadDetector, detectPeople } from '../vision/detector.js'
import { createTracker, evaluateAlerts, formatDuration, DEFAULT_LIMITS } from '../vision/occupancy.js'
import './TableMonitor.css'

const COLORS = { free: '#34d399', occupied: '#f87171', dirty: '#fbbf24', waiting: '#60a5fa' }
const LABEL = { free: 'Free', occupied: 'Taken', dirty: 'Needs cleaning', waiting: 'Waiting' }
const LIMIT_FIELDS = [
  ['dirtyMin', 'Needs cleaning after (min)'],
  ['idleMin', 'Empty too long (min)'],
  ['waitMin', 'Guests waiting (min)'],
  ['overstayMin', 'Seated too long (min)'],
]

function loadSaved(key, fallback) {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key)) } } catch { return fallback }
}

// Recorded footage reports footage time; a live stream reports real time.
const clockOf = (mode, el) => (mode === 'live' ? performance.now() / 1000 : el.currentTime)

function beep() {
  try {
    const a = new AudioContext(), o = a.createOscillator()
    o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.18)
  } catch { /* audio not available */ }
}

export default function TableMonitor() {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const live = useRef({ zones: [], people: [], statuses: [], draft: null, tracker: null, fired: new Set(), limits: DEFAULT_LIMITS, hook: '' })
  const [src, setSrc] = useState(null)
  const [mode, setMode] = useState('file') // file | live
  const [relayUrl, setRelayUrl] = useState(() => localStorage.getItem('tm-relay') ?? 'http://localhost:8787/stream.mjpg')
  const [liveSrc, setLiveSrc] = useState(null)
  const [token, setToken] = useState('') // kept in memory only
  const [zones, setZones] = useState([])
  const [kind, setKind] = useState('table')
  const [statuses, setStatuses] = useState([])
  const [alerts, setAlerts] = useState([]) // active now
  const [log, setLog] = useState([]) // everything that fired
  const [phase, setPhase] = useState('idle') // idle | running
  const [error, setError] = useState('')
  const [limits, setLimits] = useState(() => loadSaved('tm-limits', DEFAULT_LIMITS))
  const [webhook, setWebhook] = useState(() => localStorage.getItem('tm-webhook') ?? '')
  const [remember, setRemember] = useState(() => localStorage.getItem('tm-webhook') != null)

  useEffect(() => { live.current.zones = zones }, [zones])
  useEffect(() => { live.current.limits = limits; localStorage.setItem('tm-limits', JSON.stringify(limits)) }, [limits])
  useEffect(() => { localStorage.setItem('tm-relay', relayUrl) }, [relayUrl])
  useEffect(() => { live.current.hook = webhook; remember ? localStorage.setItem('tm-webhook', webhook) : localStorage.removeItem('tm-webhook') }, [webhook, remember])

  const draw = useCallback(() => {
    const c = canvasRef.current, v = videoRef.current
    if (!c || !v) return
    c.width = v.clientWidth; c.height = v.clientHeight
    const g = c.getContext('2d')
    const { zones: zs, people, statuses: st, draft } = live.current
    g.font = '600 13px system-ui'; g.lineWidth = 2
    people.forEach(({ box }) => {
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([4, 3])
      g.strokeRect(box[0] * c.width, box[1] * c.height, box[2] * c.width, box[3] * c.height)
    })
    g.setLineDash([])
    zs.forEach((z) => {
      const s = st.find((x) => x.id === z.id)
      const col = COLORS[s?.status ?? (z.kind === 'waiting' ? 'waiting' : 'free')]
      g.strokeStyle = col; g.fillStyle = col + '33'
      g.fillRect(z.x * c.width, z.y * c.height, z.w * c.width, z.h * c.height)
      g.strokeRect(z.x * c.width, z.y * c.height, z.w * c.width, z.h * c.height)
      g.fillStyle = '#fff'; g.fillText(z.name, z.x * c.width + 6, z.y * c.height + 16)
    })
    if (draft) {
      g.strokeStyle = '#fff'; g.setLineDash([6, 4])
      g.strokeRect(draft.x * c.width, draft.y * c.height, draft.w * c.width, draft.h * c.height)
    }
  }, [])

  function fire(alert, videoTime) {
    const entry = { ...alert, at: new Date().toLocaleTimeString(), videoTime }
    setLog((l) => [entry, ...l].slice(0, 50))
    beep()
    if ('Notification' in window && Notification.permission === 'granted') new Notification('Table alert', { body: alert.message })
    const url = live.current.hook
    const now = Date.now()
    if (url.startsWith('https://') && now - (live.current.lastHook ?? 0) > 2000) { // https only, at most one post per 2s
      live.current.lastHook = now
      // Optional automation hook (Slack/Discord/n8n/Zapier...). Only ever sends the alert text.
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: alert.message, type: alert.type, table: alert.id }) }).catch(() => {})
    }
  }

  // Detection loop ~3x/sec, timed by the video clock: recorded footage reports
  // footage time, a live stream reports real time.
  useEffect(() => {
    if (phase !== 'running') return
    let stop = false
    const v = videoRef.current
    live.current.tracker = createTracker(live.current.zones)
    live.current.fired = new Set()
    ;(async () => {
      let model
      try { model = await loadDetector() } catch (e) { setError(`Couldn’t load the detector: ${e.message || e}`); setPhase('idle'); return }
      v.play?.()
      while (!stop) {
        const ready = mode === 'live' ? v.complete && v.naturalWidth : !v.paused && !v.ended && v.videoWidth
        if (ready) {
          const people = await detectPeople(model, v)
          const now = clockOf(mode, v)
          const st = live.current.tracker.update(people.map((p) => p.box), now)
          const active = evaluateAlerts(st, live.current.limits)
          active.forEach((a) => { if (!live.current.fired.has(a.key)) { live.current.fired.add(a.key); fire(a, now) } })
          live.current.people = people; live.current.statuses = st
          setStatuses(st); setAlerts(active); draw()
        }
        await new Promise((r) => setTimeout(r, 300))
      }
    })()
    return () => { stop = true }
  }, [phase, draw, mode])

  function switchMode(m) {
    setPhase('idle'); setStatuses([]); setAlerts([]); setLog([]); live.current.people = []; setMode(m)
    if (m === 'file') setLiveSrc(null)
  }

  function start() {
    setError(''); setLog([])
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission()
    setPhase('running')
  }

  function clean(id) {
    const st = live.current.tracker.markCleaned(id, clockOf(mode, videoRef.current))
    live.current.statuses = st; setStatuses(st)
    setAlerts(evaluateAlerts(st, live.current.limits)); draw()
  }

  function onFile(e) {
    const f = e.target.files?.[0]
    if (!f) return
    if (src) URL.revokeObjectURL(src)
    setSrc(URL.createObjectURL(f)); setPhase('idle'); setStatuses([]); setAlerts([]); setLog([]); live.current.people = []
  }

  const pointer = (e) => { const r = e.currentTarget.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
  function down(e) {
    if (phase === 'running') return
    const [x, y] = pointer(e); live.current.draft = { x, y, w: 0, h: 0, ox: x, oy: y }; e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e) {
    const d = live.current.draft; if (!d) return
    const [x, y] = pointer(e)
    d.x = Math.min(x, d.ox); d.y = Math.min(y, d.oy); d.w = Math.abs(x - d.ox); d.h = Math.abs(y - d.oy); draw()
  }
  function up() {
    const d = live.current.draft; live.current.draft = null
    if (d && d.w > 0.02 && d.h > 0.02) {
      setZones((zs) => {
        const n = zs.filter((z) => z.kind === kind).length + 1
        return [...zs, { id: Date.now(), kind, name: kind === 'waiting' ? `Waiting area ${n}` : `Table ${n}`, x: d.x, y: d.y, w: d.w, h: d.h }]
      })
    }
    requestAnimationFrame(draw)
  }
  useEffect(() => { draw() }, [zones, draw])

  const tables = statuses.filter((s) => s.kind === 'table')
  const taken = tables.filter((s) => s.status === 'occupied').length

  return (
    <section className="tm" aria-label="Table monitor">
      <header className="tm-head">
        <div>
          <h2>Table monitor <span className="tm-tag">experiment</span>{phase === 'running' && <span className="tm-rec">● Monitoring on</span>}</h2>
          <p>Counts people (not faces or identities) in each zone, in your browser. Video never leaves this device. Tell guests and staff a camera is in use.</p>
        </div>
        <div className="tm-seg" role="group" aria-label="Video source">
          <button className={mode === 'file' ? 'on' : ''} onClick={() => switchMode('file')}>Recorded file</button>
          <button className={mode === 'live' ? 'on' : ''} onClick={() => switchMode('live')}>Live camera</button>
        </div>
      </header>

      {mode === 'file' && (
        <label className="tm-btn tm-pick">Choose footage<input type="file" accept="video/*" onChange={onFile} hidden /></label>
      )}
      {mode === 'live' && (
        <div className="tm-live">
          <input type="url" value={relayUrl} onChange={(e) => setRelayUrl(e.target.value.trim())} aria-label="Camera relay address" />
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value.trim())} placeholder="Relay token" aria-label="Relay token" />
          {liveSrc
            ? <button className="tm-btn" onClick={() => { setPhase('idle'); setLiveSrc(null) }}>Disconnect</button>
            : <button className="tm-btn primary" onClick={() => setLiveSrc(`${relayUrl}${relayUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`)}>Connect</button>}
          <p>Run the relay on the computer that can reach the camera (see <code>relay/README.md</code>). The camera password stays there.</p>
        </div>
      )}

      {(mode === 'file' ? !src : !liveSrc) ? (
        <div className="tm-empty">{mode === 'file'
          ? 'Choose a recorded video from the camera. Then drag on the picture to outline each table and the waiting area.'
          : 'Connect to the relay to see the live view. Then drag on the picture to outline each table and the waiting area.'}</div>
      ) : (
        <div className="tm-stage">
          {mode === 'live'
            ? <img ref={videoRef} src={liveSrc} crossOrigin="anonymous" alt="Live camera view" onLoad={draw} onError={() => { setError('Could not reach the relay. Check that it is running and the token matches.'); setLiveSrc(null); setPhase('idle') }} />
            : <video ref={videoRef} src={src} controls muted loop playsInline onLoadedMetadata={draw} />}
          <canvas ref={canvasRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ pointerEvents: phase === 'running' ? 'none' : 'auto' }} />
        </div>
      )}

      {(mode === 'file' ? src : liveSrc) && (
        <div className="tm-bar">
          <div className="tm-seg" role="group" aria-label="Zone type to draw">
            <button className={kind === 'table' ? 'on' : ''} onClick={() => setKind('table')} disabled={phase === 'running'}>Table</button>
            <button className={kind === 'waiting' ? 'on' : ''} onClick={() => setKind('waiting')} disabled={phase === 'running'}>Waiting area</button>
          </div>
          {phase === 'running'
            ? <button className="tm-btn" onClick={() => setPhase('idle')}>Stop</button>
            : <button className="tm-btn primary" disabled={!zones.length} onClick={start}>Start watching</button>}
          <button className="tm-btn" disabled={phase === 'running'} onClick={() => { setZones([]); setStatuses([]); setAlerts([]); live.current.people = [] }}>Clear zones</button>
          {tables.length > 0 && <span className="tm-sum">{taken} of {tables.length} tables taken</span>}
        </div>
      )}
      {error && <p className="tm-err">{error}</p>}

      {alerts.length > 0 && (
        <ul className="tm-alerts" aria-label="Active alerts">
          {alerts.map((a) => (
            <li key={a.key} className={a.severity}>
              <span>{a.message}</span>
              {a.type === 'clean' && <button className="tm-btn" onClick={() => clean(a.id)}>Mark cleaned</button>}
            </li>
          ))}
        </ul>
      )}

      {zones.length > 0 && (
        <ul className="tm-list">
          {zones.map((z) => {
            const s = statuses.find((x) => x.id === z.id)
            const status = s?.status ?? (z.kind === 'waiting' ? 'waiting' : 'free')
            const idle = z.kind === 'waiting' && status !== 'waiting'
            return (
              <li key={z.id}>
                <span className="dot" style={{ background: idle ? '#475066' : COLORS[status] }} />
                <strong>{z.name}</strong>
                <span>{idle ? 'Nobody waiting' : `${LABEL[status]}${s?.people ? ` · ${s.people} ${z.kind === 'waiting' ? 'waiting' : 'seated'}` : ''}`}</span>
                <span className="tm-time">{s?.duration != null ? formatDuration(s.duration) : '–'}</span>
              </li>
            )
          })}
        </ul>
      )}

      <details className="tm-set">
        <summary>Alert rules and automation</summary>
        <div className="tm-grid">
          {LIMIT_FIELDS.map(([k, label]) => (
            <label key={k}>{label}
              <input type="number" min="1" value={limits[k]} onChange={(e) => setLimits({ ...limits, [k]: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
          ))}
        </div>
        <label className="tm-hook">Webhook URL (optional, https only): posts each new alert's text as JSON, e.g. to Slack or n8n
          <input type="password" autoComplete="off" placeholder="https://…" value={webhook} onChange={(e) => setWebhook(e.target.value.trim())} />
        </label>
        <label className="tm-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember it on this device (stored unencrypted in the browser; it works like a password)</label>
        {webhook && !webhook.startsWith('https://') && <p className="tm-err">Webhook must start with https://, so it is ignored.</p>}
      </details>

      {log.length > 0 && (
        <details className="tm-set" open>
          <summary>Alert history ({log.length})</summary>
          <ul className="tm-log">{log.map((l, i) => <li key={i}><time>{l.at}</time> {l.message}</li>)}</ul>
        </details>
      )}
    </section>
  )
}
