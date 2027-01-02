import { useCallback, useEffect, useRef, useState } from 'react'
import { loadDetector, detectPeople } from '../vision/detector.js'
import { createTracker, evaluateAlerts, DEFAULT_LIMITS } from '../vision/occupancy.js'
import { buildBoard, dismiss, snooze, foldLog } from '../vision/alertBoard.js'

// Live mode talks to the always-on service (service/index.js); the service does the detecting.
const STALE_AFTER_MS = 10000
const serviceBase = (url) => { try { return new URL(url).origin } catch { return '' } }
import { DEMO_SPEED, DEMO_ZONES, demoPeople } from '../vision/demo.js'

// All monitor behaviour lives here; the component only renders. Look and layout can change freely.
export const COLORS = { free: '#34d399', occupied: '#f87171', dirty: '#fbbf24', waiting: '#60a5fa', quiet: '#475066' }
export const STATUS_WORD = { free: 'Free', occupied: 'Taken', dirty: 'Needs cleaning', waiting: 'Busy', quiet: 'Quiet' }

function loadSaved(key, fallback) {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key)) } } catch { return fallback }
}

function beep() {
  try {
    const a = new AudioContext(), o = a.createOscillator()
    o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.18)
  } catch { /* audio not available */ }
}

const isDrawable = (el) => el instanceof HTMLVideoElement || el instanceof HTMLImageElement

export function useTableMonitor() {
  const mediaRef = useRef(null) // <video>, <img> (live) or <div> (demo)
  const canvasRef = useRef(null)
  const live = useRef({ zones: [], people: [], statuses: [], draft: null, tracker: null, fired: new Set(), limits: DEFAULT_LIMITS, hook: '', blur: true, demoStart: 0, now: 0, muted: { dismissed: new Set(), snoozed: new Map() } })

  const [mode, setMode] = useState('file') // file | live | demo
  const [src, setSrc] = useState(null)
  const [relayUrl, setRelayUrl] = useState(() => serviceBase(localStorage.getItem('tm-relay') ?? '') || 'http://localhost:8787')
  const [token, setToken] = useState('') // memory only
  const [liveSrc, setLiveSrc] = useState(null)
  const [zones, setZones] = useState([])
  const [kind, setKind] = useState('table')
  const [statuses, setStatuses] = useState([])
  const [raw, setRaw] = useState([]) // active alerts before ranking
  const [muted, setMutedState] = useState(live.current.muted)
  const [now, setNow] = useState(0)
  const [log, setLog] = useState([])
  const [corrections, setCorrections] = useState([])
  const [phase, setPhase] = useState('idle')
  const [feed, setFeed] = useState({ state: 'starting', lastFrameAt: null }) // from the service
  const [connection, setConnection] = useState('idle') // idle | connecting | open | lost
  const [lastMessageAt, setLastMessageAt] = useState(0) // browser clock, ms
  const [wall, setWall] = useState(() => Date.now()) // ticks each second so staleness is noticed
  const [serverLog, setServerLog] = useState([])
  const [serverCorrections, setServerCorrections] = useState(0)
  const [serverBoard, setServerBoard] = useState({ urgent: [], hiddenUrgent: 0, later: [] })
  const [error, setError] = useState('')
  const [blur, setBlur] = useState(true)
  const [limits, setLimits] = useState(() => loadSaved('tm-limits', DEFAULT_LIMITS))
  const [webhook, setWebhook] = useState(() => localStorage.getItem('tm-webhook') ?? '')
  const [remember, setRemember] = useState(() => localStorage.getItem('tm-webhook') != null)

  useEffect(() => { live.current.zones = zones }, [zones])
  useEffect(() => { live.current.blur = blur }, [blur])
  useEffect(() => { localStorage.setItem('tm-relay', relayUrl) }, [relayUrl])
  useEffect(() => { live.current.limits = limits; localStorage.setItem('tm-limits', JSON.stringify(limits)) }, [limits])
  useEffect(() => {
    live.current.hook = webhook
    if (remember) localStorage.setItem('tm-webhook', webhook); else localStorage.removeItem('tm-webhook')
  }, [webhook, remember])

  const setMuted = (m) => { live.current.muted = m; setMutedState(m) }

  const draw = useCallback(() => {
    const c = canvasRef.current, el = mediaRef.current
    if (!c || !el) return
    c.width = el.clientWidth; c.height = el.clientHeight
    const g = c.getContext('2d')
    const { zones: zs, people, statuses: st, draft, blur: doBlur } = live.current
    if (doBlur && isDrawable(el)) {
      // Hide people in the on-screen picture. Boxes are grown a little because the boxes lag the video.
      // This is a courtesy for the display only, not a guarantee: a missed detection stays visible.
      people.forEach(({ box }) => {
        const [x, y, w, h] = box
        g.save(); g.beginPath()
        g.rect((x - w * 0.3) * c.width, (y - h * 0.15) * c.height, w * 1.6 * c.width, h * 1.3 * c.height)
        g.clip(); g.filter = 'blur(18px)'
        try { g.drawImage(el, 0, 0, c.width, c.height) } catch { /* frame not ready */ }
        g.restore()
      })
    }
    g.font = '600 13px system-ui'; g.lineWidth = 2
    people.forEach(({ box }) => {
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([4, 3])
      g.strokeRect(box[0] * c.width, box[1] * c.height, box[2] * c.width, box[3] * c.height)
    })
    g.setLineDash([])
    zs.forEach((z) => {
      const s = st.find((x) => x.id === z.id)
      const key = s?.status ?? (z.kind === 'waiting' ? 'quiet' : 'free')
      const col = live.current.stale ? '#8a93a6' : COLORS[key] // grey while the data is out of date
      g.strokeStyle = col; g.fillStyle = col + '33'; g.setLineDash(live.current.stale ? [5, 4] : [])
      g.fillRect(z.x * c.width, z.y * c.height, z.w * c.width, z.h * c.height)
      g.strokeRect(z.x * c.width, z.y * c.height, z.w * c.width, z.h * c.height)
      g.fillStyle = '#fff'; g.fillText(z.name, z.x * c.width + 6, z.y * c.height + 16)
    })
    if (draft) {
      g.strokeStyle = '#fff'; g.setLineDash([6, 4])
      g.strokeRect(draft.x * c.width, draft.y * c.height, draft.w * c.width, draft.h * c.height)
    }
  }, [])

  const clock = useCallback((el) => {
    if (mode === 'live') return performance.now() / 1000
    if (mode === 'demo') return ((performance.now() - live.current.demoStart) / 1000) * DEMO_SPEED
    return el.currentTime
  }, [mode])

  function fire(alert) {
    setLog((l) => [{ ...alert, at: new Date().toLocaleTimeString() }, ...l].slice(0, 100))
    if (alert.severity === 'high') { // sound and pop-ups only for what needs action now
      beep()
      if ('Notification' in window && Notification.permission === 'granted') new Notification('Table alert', { body: alert.message })
    }
    const url = live.current.hook, t = Date.now()
    if (url.startsWith('https://') && t - (live.current.lastHook ?? 0) > 2000) { // https only, one post per 2 s
      live.current.lastHook = t
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: alert.message, type: alert.type, table: alert.id }) }).catch(() => {})
    }
  }

  // Detection loop, about 3 checks a second.
  useEffect(() => {
    if (phase !== 'running') return
    let stop = false
    const el = mediaRef.current
    live.current.tracker = createTracker(live.current.zones)
    live.current.fired = new Set()
    live.current.demoStart = performance.now()
    ;(async () => {
      let model
      if (mode !== 'demo') {
        try { model = await loadDetector() } catch (e) { setError(`Couldn’t load the detector: ${e.message || e}`); setPhase('idle'); return }
        el.play?.()
      }
      while (!stop) {
        const ready = mode === 'demo' || (mode === 'live' ? el.complete && el.naturalWidth : !el.paused && !el.ended && el.videoWidth)
        if (ready) {
          const t = clock(el)
          const people = mode === 'demo' ? demoPeople(t) : await detectPeople(model, el)
          const st = live.current.tracker.update(people.map((p) => p.box), t)
          const active = evaluateAlerts(st, live.current.limits)
          active.forEach((a) => { if (!live.current.fired.has(a.key)) { live.current.fired.add(a.key); fire(a) } })
          live.current.people = people; live.current.statuses = st; live.current.now = t
          setStatuses(st); setRaw(active); setNow(t); draw()
        }
        await new Promise((r) => setTimeout(r, 300))
      }
    })()
    return () => { stop = true }
  }, [phase, draw, mode, clock])

  // Smooth blur between detections.
  useEffect(() => {
    if (phase !== 'running' || !blur) return
    let raf
    const tick = () => { draw(); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [phase, blur, draw])

  // Redraw when the picture changes size.
  useEffect(() => {
    const el = mediaRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => draw())
    ro.observe(el)
    return () => ro.disconnect()
  }, [draw, mode, src, liveSrc])

  useEffect(() => { draw() }, [zones, draw])

  // ---- Live mode: everything comes from the service over one event stream (SSE). ----
  const isLive = mode === 'live'
  const api = useCallback((path, body) => fetch(`${serviceBase(relayUrl)}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body ?? {}),
  }).catch(() => setError('Could not reach the service.')), [relayUrl, token])

  useEffect(() => {
    if (!isLive || !liveSrc) return
    setConnection('connecting')
    const es = new EventSource(`${serviceBase(relayUrl)}/api/events?token=${encodeURIComponent(token)}`)
    es.onopen = () => setConnection('open')
    es.onerror = () => setConnection('lost') // the browser reconnects by itself
    es.onmessage = (ev) => {
      let d; try { d = JSON.parse(ev.data) } catch { return }
      setConnection('open'); setLastMessageAt(Date.now()); setFeed(d.feed)
      live.current.people = d.feed.state === 'live' ? d.people.map((box) => ({ box })) : []
      live.current.statuses = d.statuses
      if (!live.current.draft) setZones(d.zones)
      setStatuses(d.statuses); setServerBoard(d.board); setNow(d.now); setLimits(d.limits)
      setServerLog(d.events); setServerCorrections(d.corrections)
      draw()
    }
    return () => { es.close(); setConnection('idle') }
  }, [isLive, liveSrc, relayUrl, token, draw])

  useEffect(() => { // a tick, so a screen whose stream went quiet notices by itself
    if (!isLive) return
    const i = setInterval(() => setWall(Date.now()), 1000)
    return () => clearInterval(i)
  }, [isLive])

  // Live mode beeps for each new urgent alert (this screen only), never for minor ones.
  const seenUrgent = useRef(new Set())
  useEffect(() => {
    if (!isLive) return
    for (const item of serverBoard.urgent) for (const a of item.alerts) {
      if (!seenUrgent.current.has(a.key)) { seenUrgent.current.add(a.key); if (seenUrgent.current.size > 1 && connection === 'open') beep() }
    }
  }, [isLive, serverBoard, connection])

  const lastUpdate = feed.lastFrameAt // seconds, service clock; null until the first frame
  const stale = isLive && (connection !== 'open' || feed.state !== 'live' || wall - lastMessageAt > STALE_AFTER_MS)
  useEffect(() => { live.current.stale = stale; draw() }, [stale, draw])
  const board = isLive ? serverBoard : buildBoard(raw, muted, now)

  function reset() { setFeed({ state: 'starting', lastFrameAt: null }); setServerBoard({ urgent: [], hiddenUrgent: 0, later: [] }); setServerLog([]); setServerCorrections(0); setPhase('idle'); setStatuses([]); setRaw([]); setLog([]); setNow(0); setMuted({ dismissed: new Set(), snoozed: new Map() }); live.current.people = [] }

  function switchMode(m) {
    reset(); setMode(m); setError('')
    if (m !== 'live') setLiveSrc(null)
    if (m === 'demo') setZones(DEMO_ZONES); else if (mode === 'demo') setZones([])
  }

  function start() {
    setError(''); setLog([])
    if (mode !== 'demo' && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission()
    setPhase('running')
  }

  function connect() { setError(''); setLiveSrc(`${serviceBase(relayUrl)}/stream.mjpg?token=${encodeURIComponent(token)}`) }
  function disconnect() { setPhase('idle'); setLiveSrc(null); setConnection('idle') }
  // The picture stream dropping is not fatal: the event stream and table states carry on, so just say so.
  function relayFailed() { setError('The camera picture is unavailable. Check that the service is running and the token matches.') }

  function chooseFile(file) {
    if (!file) return
    if (src) URL.revokeObjectURL(src)
    reset(); setSrc(URL.createObjectURL(file))
  }

  // Alert actions. Each takes the alerts of one board item.
  const keysOf = (item) => item.alerts.map((a) => a.key)
  function markCleaned(id) {
    if (isLive) return api(`/api/tables/${id}/cleaned`)
    const st = live.current.tracker.markCleaned(id, live.current.now)
    live.current.statuses = st; setStatuses(st); setRaw(evaluateAlerts(st, live.current.limits)); draw()
  }
  const snoozeItem = (item) => (isLive ? api('/api/alerts/snooze', { keys: keysOf(item) }) : setMuted(snooze(live.current.muted, keysOf(item), live.current.now)))
  const dismissItem = (item) => (isLive ? api('/api/alerts/dismiss', { keys: keysOf(item) }) : setMuted(dismiss(live.current.muted, keysOf(item))))
  function reportWrong(alert) {
    if (isLive) return api('/api/alerts/wrong', { key: alert.key })
    // Logged so the limits and zones can be tuned later; this does not retrain the model.
    setCorrections((c) => [...c, { table: alert.name, type: alert.type, at: new Date().toISOString(), note: 'Reported wrong' }])
    setMuted(dismiss(live.current.muted, [alert.key]))
  }
  function downloadCorrections() {
    if (isLive) { window.open(`${serviceBase(relayUrl)}/api/corrections?token=${encodeURIComponent(token)}`); return }
    const blob = new Blob([JSON.stringify(corrections, null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'table-monitor-corrections.json'; a.click(); URL.revokeObjectURL(a.href)
  }

  // Drawing zones on the picture.
  const pointer = (e) => { const r = e.currentTarget.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
  const canvasHandlers = {
    onPointerDown(e) {
      if ((phase === 'running' && !isLive) || mode === 'demo') return
      const [x, y] = pointer(e); live.current.draft = { x, y, w: 0, h: 0, ox: x, oy: y }; e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e) {
      const d = live.current.draft; if (!d) return
      const [x, y] = pointer(e)
      d.x = Math.min(x, d.ox); d.y = Math.min(y, d.oy); d.w = Math.abs(x - d.ox); d.h = Math.abs(y - d.oy); draw()
    },
    onPointerUp() {
      const d = live.current.draft; live.current.draft = null
      if (d && d.w > 0.02 && d.h > 0.02 && isLive) {
        const n = live.current.zones.filter((z) => z.kind === kind).length + 1
        api('/api/zones', { zones: [...live.current.zones, { id: Date.now(), kind, name: kind === 'waiting' ? `Waiting area ${n}` : `Table ${n}`, x: d.x, y: d.y, w: d.w, h: d.h }] })
      } else if (d && d.w > 0.02 && d.h > 0.02) {
        setZones((zs) => {
          const n = zs.filter((z) => z.kind === kind).length + 1
          return [...zs, { id: Date.now(), kind, name: kind === 'waiting' ? `Waiting area ${n}` : `Table ${n}`, x: d.x, y: d.y, w: d.w, h: d.h }]
        })
      }
      requestAnimationFrame(draw)
    },
  }

  const tables = statuses.filter((s) => s.kind === 'table')
  return {
    mediaRef, canvasRef, canvasHandlers, draw,
    mode, switchMode, phase, start, stop: () => setPhase('idle'), error,
    src, chooseFile, relayUrl, setRelayUrl, token, setToken, liveSrc, connect, disconnect, relayFailed,
    zones, clearZones: () => { if (isLive) return api('/api/zones', { zones: [] }); setZones([]); setStatuses([]); setRaw([]); live.current.people = [] }, kind, setKind,
    statuses, tables, taken: tables.filter((s) => s.status === 'occupied').length,
    board, markCleaned, snoozeItem, dismissItem, reportWrong, corrections: isLive ? { length: serverCorrections } : corrections, downloadCorrections,
    // Connection and freshness for live mode (the service keeps running when no screen is open)
    feed, connection, stale, lastUpdate, isLive,
    log: foldLog(isLive ? serverLog.filter((e) => e.type === 'alert').reverse().map((e) => ({ id: e.table, type: e.alert, message: e.message, at: new Date(e.t * 1000).toLocaleTimeString() })) : log),
    limits, setLimits: (l) => { setLimits(l); if (isLive) api('/api/limits', l) }, webhook, setWebhook, remember, setRemember, blur, setBlur,
  }
}
