// Camera relay: turns an RTSP/HTTP camera into an MJPEG stream a browser can show.
// Browsers can't speak RTSP, so this small local process runs ffmpeg and re-serves frames.
//
//   CAMERA_URL=rtsp://user:pass@192.168.1.20/stream1 npm run relay
//
// The camera address (which usually contains a password) is read only from the environment.
// It is never logged, never sent to the browser and never stored in the repository.
import http from 'node:http'
import { spawn } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'

const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.HOST ?? '127.0.0.1' // local only by default
const ORIGIN = process.env.ALLOWED_ORIGIN ?? 'http://localhost:5173'
const FPS = Number(process.env.FPS ?? 5) // the detector only needs a few frames a second
const WIDTH = Number(process.env.WIDTH ?? 960)
const SOURCE = process.env.CAMERA_URL
// Always on: any web page could otherwise load http://localhost:8787 as an <img>. Set RELAY_TOKEN, or one is made per start.
const GENERATED = !process.env.RELAY_TOKEN
const TOKEN = process.env.RELAY_TOKEN ?? randomBytes(18).toString('base64url')
const MAX_VIEWERS = Number(process.env.MAX_VIEWERS ?? 4)
const BOUNDARY = 'frame'

if (!SOURCE) { console.error('Set CAMERA_URL (rtsp://…, http://… or, with ALLOW_FILE=1, a video file).'); process.exit(1) }
const isNet = /^(rtsp|rtsps|http|https):\/\//i.test(SOURCE)
if (!isNet && process.env.ALLOW_FILE !== '1') { console.error('CAMERA_URL must be an rtsp/http(s) address.'); process.exit(1) }

const LOCAL = ['127.0.0.1', 'localhost', '::1'].includes(HOST)
if (!LOCAL && GENERATED) { console.error('HOST is not local: set a RELAY_TOKEN of your own.'); process.exit(1) }

// Hide the camera address and any user:password@ in everything we print.
const redact = (s) => s.split(SOURCE).join('<camera>').replace(/\/\/[^/\s:@]+:[^@\s]*@/g, '//<hidden>@')
function tokenOk(url) {
  const given = Buffer.from(new URL(url, 'http://x').searchParams.get('token') ?? '')
  const want = Buffer.from(TOKEN)
  return given.length === want.length && timingSafeEqual(given, want)
}
const clients = new Set()
let ff = null
let failures = 0
let buf = Buffer.alloc(0)

function startFfmpeg() {
  const input = isNet
    ? [...(/^rtsps?:/i.test(SOURCE) ? ['-rtsp_transport', 'tcp', '-timeout', '10000000'] : ['-rw_timeout', '10000000']), '-protocol_whitelist', 'rtsp,rtp,tcp,tls,udp,http,https,crypto', '-i', SOURCE]
    : ['-protocol_whitelist', 'file,pipe', '-re', '-stream_loop', '-1', '-i', SOURCE] // file: play at real speed, looping (simulated camera)
  ff = spawn('ffmpeg', ['-loglevel', 'error', ...input, '-an', '-vf', `fps=${FPS},scale=${WIDTH}:-2`, '-q:v', '5', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] })
  ff.stdout.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk])
    // Split the pipe into whole JPEGs (start FFD8, end FFD9) and push each to every viewer.
    for (;;) {
      const start = buf.indexOf(Buffer.from([0xff, 0xd8]))
      const end = start < 0 ? -1 : buf.indexOf(Buffer.from([0xff, 0xd9]), start + 2)
      if (end < 0) { if (buf.length > 4e6) buf = Buffer.alloc(0); break }
      const jpg = buf.subarray(start, end + 2)
      buf = buf.subarray(end + 2)
      const head = `--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`
      for (const res of clients) {
        if (res.writableNeedDrain) { // slow viewer: drop this frame, and cut them off if stuck for 5s
          res.stalledSince ??= Date.now()
          if (Date.now() - res.stalledSince > 5000) res.destroy()
          continue
        }
        res.stalledSince = null
        res.write(head); res.write(jpg); res.write('\r\n')
      }
    }
  })
  ff.stderr.on('data', (d) => console.error('[ffmpeg]', redact(String(d)).trim()))
  ff.stdout.once('data', () => { failures = 0 })
  ff.on('close', () => {
    ff = null; buf = Buffer.alloc(0)
    failures++
    const wait = Math.min(30000, 2000 * 2 ** (failures - 1)) // 2s, 4s, 8s … up to 30s
    if (clients.size) setTimeout(() => clients.size && !ff && startFfmpeg(), wait)
  })
}

const server = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': ORIGIN, Vary: 'Origin' }
  const host = req.headers.host ?? ''
  const hostOk = [`${HOST}:${PORT}`, `localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(host) // blocks DNS rebinding
  if (!hostOk || req.headers['sec-fetch-site'] === 'cross-site') { res.writeHead(403); return res.end() }
  if (req.url?.split('?')[0] === '/health') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end('{"ok":true}') }
  if (req.url?.split('?')[0] !== '/stream.mjpg') { res.writeHead(404); return res.end() }
  if (!tokenOk(req.url)) { res.writeHead(401, cors); return res.end() }
  if (clients.size >= MAX_VIEWERS) { res.writeHead(503, cors); return res.end() }
  res.writeHead(200, { ...cors, 'Cache-Control': 'no-store', 'Content-Type': `multipart/x-mixed-replace; boundary=${BOUNDARY}` })
  clients.add(res)
  if (!ff) startFfmpeg() // only pull from the camera while someone is watching
  req.on('close', () => { clients.delete(res); if (!clients.size && ff) ff.kill('SIGTERM') })
})
server.listen(PORT, HOST, () => {
  console.log(`Camera relay on http://${HOST}:${PORT}/stream.mjpg (camera address hidden)`)
  console.log(GENERATED ? `Access token for this run (enter it in the monitor): ${TOKEN}` : 'Using the token from RELAY_TOKEN.')
})
process.on('SIGINT', () => { ff?.kill('SIGTERM'); process.exit(0) })
