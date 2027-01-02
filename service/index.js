// Table monitor service. Watches the camera all the time (no browser needed), keeps table states,
// alerts and timers, and pushes live updates to every open screen.
//
//   CAMERA_URL=rtsp://user:pass@192.168.1.20/stream1 npm run service
//
// Security rules: token always required, local only by default, only table events are stored,
// no frames are ever saved. The camera address and webhook stay in the environment.
import http from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { resolve } from 'node:path'
import { Monitor } from './monitor.js'
import { Pipeline } from './pipeline.js'
import { createDetector } from './detector.js'
import { openStore } from './store.js'
import { DEFAULT_LIMITS } from '../src/vision/occupancy.js'
import { DEMO_ZONES } from '../src/vision/demo.js'

const env = process.env
const PORT = Number(env.PORT ?? 8787)
const HOST = env.HOST ?? '127.0.0.1'
const ORIGIN = env.ALLOWED_ORIGIN ?? 'http://localhost:5173'
const SOURCE = env.CAMERA_URL
const MAX_MJPEG = Number(env.MAX_VIEWERS ?? 4)
const MAX_SCREENS = Number(env.MAX_SCREENS ?? 20)
const EVENT_DAYS = Number(env.EVENT_DAYS ?? 14) // table events older than this are deleted
const GENERATED = !env.RELAY_TOKEN && !env.SERVICE_TOKEN
const TOKEN = env.SERVICE_TOKEN ?? env.RELAY_TOKEN ?? randomBytes(18).toString('base64url')
const DATA_DIR = resolve(env.DATA_DIR ?? 'data') // git-ignored; holds layout and table state only
const WEBHOOK = env.WEBHOOK_URL ?? ''

if (!SOURCE) { console.error('Set CAMERA_URL (rtsp://…, http://… or, with ALLOW_FILE=1, a video file).'); process.exit(1) }
const isNet = /^(rtsp|rtsps|http|https):\/\//i.test(SOURCE)
if (!isNet && env.ALLOW_FILE !== '1') { console.error('CAMERA_URL must be an rtsp/http(s) address.'); process.exit(1) }
const LOCAL = ['127.0.0.1', 'localhost', '::1'].includes(HOST)
if (!LOCAL && GENERATED) { console.error('HOST is not local: set a SERVICE_TOKEN of your own.'); process.exit(1) }
if (!GENERATED && TOKEN.length < 16) { console.error('SERVICE_TOKEN must be at least 16 characters.'); process.exit(1) }
if (WEBHOOK && !WEBHOOK.startsWith('https://')) { console.error('WEBHOOK_URL must be https.'); process.exit(1) }

const redact = (s) => s.split(SOURCE).join('<camera>').replace(/\/\/[^/\s:@]+:[^@\s]*@/g, '//<hidden>@')
const nowSec = () => Date.now() / 1000

// ---------- state ----------
const store = openStore(DATA_DIR)
const config = store.read('config.json') ?? { zones: env.DETECTOR === 'demo' ? DEMO_ZONES : [], limits: DEFAULT_LIMITS }
const webhookQueue = []
const monitor = new Monitor({
  zones: config.zones, limits: config.limits, saved: store.read('state.json'), now: nowSec(),
  onAlert: (a) => { if (WEBHOOK && webhookQueue.length < 20) webhookQueue.push({ text: a.message, type: a.type, severity: a.severity }) },
})
setInterval(() => { // one post per 2 s; the text is all that is ever sent
  const m = webhookQueue.shift()
  if (m) fetch(WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m), signal: AbortSignal.timeout(5000), redirect: 'error' }).catch(() => {})
}, 2000).unref()

const W = 640, H = 360
const detector = await createDetector({ width: W, height: H })
const pipeline = new Pipeline({ source: SOURCE, isNet, detect: (rgb) => detector.detect(rgb), width: W, height: H, redact })
let feed = { state: 'starting', lastFrameAt: null }

pipeline.on('detections', (boxes, t, wasStale) => {
  if (wasStale && monitor.lastUpdate != null) monitor.resume(t)
  monitor.update(boxes.map((b) => b.box), t)
  feed = { state: 'live', lastFrameAt: t }
  scheduleBroadcast()
})
pipeline.on('feed', (state, why) => {
  if (state === 'stale') { monitor.feedLost(nowSec(), why); monitor.people = []; console.log(`[feed] stale: ${why}`) }
  else console.log(`[feed] ${state}`)
  feed = { ...feed, state }
  broadcast()
})

const persist = () => { try { monitor.pruneEvents(nowSec(), EVENT_DAYS); store.write('state.json', monitor.toSaved(nowSec())) } catch (e) { console.error('[store]', e.message) } }
const saveConfig = () => store.write('config.json', { zones: monitor.zones, limits: monitor.limits })
setInterval(persist, 5000).unref()

// ---------- live updates ----------
const screens = new Set()
const mjpeg = new Set()
let pending = false
function scheduleBroadcast() { if (!pending) { pending = true; setTimeout(() => { pending = false; broadcast() }, 250) } }
function broadcast() {
  if (!screens.size) return
  const data = `data: ${JSON.stringify(monitor.snapshot(nowSec(), feed))}\n\n`
  for (const res of screens) {
    if (res.writableNeedDrain) { res.stalledSince ??= Date.now(); if (Date.now() - res.stalledSince > 5000) res.destroy(); continue }
    res.stalledSince = null
    res.write(data)
  }
}
setInterval(broadcast, 1000).unref() // timers keep ticking, and screens notice a stopped feed
setInterval(() => { for (const res of screens) if (!res.writableNeedDrain) res.write(': keepalive\n\n') }, 15000).unref()

pipeline.on('jpeg', (jpg) => {
  if (!mjpeg.size) return
  const head = `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`
  for (const res of mjpeg) {
    if (res.writableNeedDrain) { res.stalledSince ??= Date.now(); if (Date.now() - res.stalledSince > 5000) res.destroy(); continue }
    res.stalledSince = null
    res.write(head); res.write(jpg); res.write('\r\n')
  }
})

// ---------- http ----------
// After 10 wrong tokens in a minute from one address, that address is refused for the rest of the minute.
const failures = new Map()
function throttled(ip) { const f = failures.get(ip); return f && f.n >= 10 && Date.now() - f.t < 60000 }
function failed(ip) { const f = failures.get(ip); if (!f || Date.now() - f.t > 60000) failures.set(ip, { n: 1, t: Date.now() }); else f.n++ }
setInterval(() => { for (const [ip, f] of failures) if (Date.now() - f.t > 60000) failures.delete(ip) }, 60000).unref()

const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
const queryTokenOk = (url) => same(new URL(url, 'http://x').searchParams.get('token') ?? '', TOKEN)
const headerTokenOk = (req) => same((req.headers.authorization ?? '').replace(/^Bearer /, ''), TOKEN)

function validZones(z) {
  if (!Array.isArray(z) || z.length > 50) return null
  const ok = z.every((a) => a && Number.isSafeInteger(a.id) && ['table', 'waiting'].includes(a.kind) && typeof a.name === 'string' && a.name.length <= 40 &&
    [a.x, a.y, a.w, a.h].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) && a.w >= 0.01 && a.h >= 0.01 && new Set(z.map((q) => q.id)).size === z.length)
  return ok ? z.map(({ id, kind, name, x, y, w, h }) => ({ id, kind, name, x, y, w, h })) : null
}

function readJson(req) {
  return new Promise((ok, no) => {
    let size = 0; const parts = []
    req.on('data', (c) => { size += c.length; if (size > 65536) { no(new Error('too big')); req.destroy() } else parts.push(c) })
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString() || '{}')) } catch (e) { no(e) } })
    req.on('error', no)
  })
}

async function handle(req, res) {
  const cors = { 'Access-Control-Allow-Origin': ORIGIN, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }
  const host = req.headers.host ?? ''
  const hostOk = [`${HOST}:${PORT}`, `localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(host) // blocks DNS rebinding
  if (!hostOk || req.headers['sec-fetch-site'] === 'cross-site') { res.writeHead(403); return res.end() }
  const path = new URL(req.url ?? '/', 'http://x').pathname
  const send = (code, body) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)) }

  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  if (path === '/health') return send(200, { ok: true })

  if (req.method === 'GET') {
    if (throttled(req.socket.remoteAddress)) return send(429)
    if (!queryTokenOk(req.url)) { failed(req.socket.remoteAddress); return send(401) }
    if (path === '/api/events') {
      if (screens.size >= MAX_SCREENS) return send(503)
      res.writeHead(200, { ...cors, 'Cache-Control': 'no-store', 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
      screens.add(res); req.on('close', () => screens.delete(res))
      res.write(`data: ${JSON.stringify(monitor.snapshot(nowSec(), feed))}\n\n`)
      return
    }
    if (path === '/api/corrections') {
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="table-monitor-corrections.json"' })
      return res.end(JSON.stringify(monitor.corrections, null, 2))
    }
    if (path === '/stream.mjpg') {
      if (mjpeg.size >= MAX_MJPEG) return send(503)
      res.writeHead(200, { ...cors, 'Cache-Control': 'no-store', 'Content-Type': 'multipart/x-mixed-replace; boundary=frame' })
      mjpeg.add(res); req.on('close', () => mjpeg.delete(res))
      return
    }
    return send(404)
  }

  if (req.method === 'POST') {
    // Header auth (not the URL): a cross-site page can't send it without a preflight we refuse.
    if (throttled(req.socket.remoteAddress)) return send(429)
    if (!headerTokenOk(req)) { failed(req.socket.remoteAddress); return send(401) }
    let body
    try { body = await readJson(req) } catch { return send(400, { error: 'bad body' }) }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return send(400, { error: 'body must be an object' })
    const t = nowSec()
    const tableId = path.match(/^\/api\/tables\/(\d+)\/cleaned$/)?.[1]
    if (tableId) { send(monitor.markCleaned(Number(tableId), t) ? 200 : 404, {}); return broadcast() }
    const keys = Array.isArray(body.keys) ? body.keys.filter((k) => typeof k === 'string').slice(0, 50) : []
    if (path === '/api/alerts/snooze') { monitor.snooze(keys, t); send(200, {}); return broadcast() }
    if (path === '/api/alerts/dismiss') { monitor.dismiss(keys); send(200, {}); return broadcast() }
    if (path === '/api/alerts/wrong') { const ok = typeof body.key === 'string' && monitor.reportWrong(body.key, t); send(ok ? 200 : 404, {}); return broadcast() }
    if (path === '/api/zones') {
      const zones = validZones(body.zones)
      if (!zones) return send(400, { error: 'invalid zones' })
      monitor.setZones(zones, t); saveConfig(); persist(); send(200, {}); return broadcast()
    }
    if (path === '/api/limits') {
      const lim = {}
      for (const k of Object.keys(DEFAULT_LIMITS)) if (Number.isFinite(body[k]) && body[k] >= 1 && body[k] <= 1440) lim[k] = body[k]
      monitor.setLimits(lim); saveConfig(); send(200, {}); return broadcast()
    }
    return send(404)
  }
  send(405)
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error('[http]', String(e?.message ?? e).slice(0, 200))
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
// Idle or slow connections can't pile up before authentication.
server.headersTimeout = 10000
server.requestTimeout = 15000
server.maxConnections = 100

server.listen(PORT, HOST, () => {
  console.log(`Table monitor service on http://${HOST}:${PORT} (camera address hidden, detector: ${detector.name})`)
  console.log(GENERATED ? `Access token for this run (enter it in the monitor): ${TOKEN}` : 'Using the token from the environment.')
  pipeline.start()
})

const shutdown = () => { try { persist() } finally { pipeline.stop(); process.exit(0) } }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown)
process.on('unhandledRejection', (e) => console.error('[unhandled]', String(e?.message ?? e).slice(0, 200)))
if (process.env.DEBUG_MEM) setInterval(() => console.log(`[mem] rss=${(process.memoryUsage().rss / 1048576).toFixed(0)}MB tensors=${detector.memory?.() ?? '-'} dropped=${pipeline.dropped} events=${monitor.events.length}`), 30000).unref()
