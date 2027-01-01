// A pretend IP camera for tests: serves an MJPEG stream over HTTP, and drops out on a schedule.
//   UP=60 DOWN=15 node scripts/fake-camera.js      (up 60 s, down 15 s, repeating)
import http from 'node:http'
import { spawn } from 'node:child_process'

const PORT = Number(process.env.PORT ?? 9100)
const UP = Number(process.env.UP ?? 60) * 1000
const DOWN = Number(process.env.DOWN ?? 15) * 1000
const start = Date.now()
const isDown = () => DOWN > 0 && (Date.now() - start) % (UP + DOWN) >= UP
const clients = new Set()

const ff = spawn('ffmpeg', ['-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'testsrc2=size=960x540:rate=10', '-q:v', '6', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { stdio: ['ignore', 'pipe', 'inherit'] })
let buf = Buffer.alloc(0)
ff.stdout.on('data', (c) => {
  buf = buf.length ? Buffer.concat([buf, c]) : c
  for (;;) {
    const s = buf.indexOf(Buffer.from([0xff, 0xd8])), e = s < 0 ? -1 : buf.indexOf(Buffer.from([0xff, 0xd9]), s + 2)
    if (e < 0) break
    const jpg = buf.subarray(s, e + 2); buf = buf.subarray(e + 2)
    if (isDown()) continue
    for (const r of clients) { r.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`); r.write(jpg); r.write('\r\n') }
  }
})
setInterval(() => { if (isDown()) { for (const r of clients) r.destroy(); clients.clear() } }, 500)

http.createServer((req, res) => {
  if (isDown()) { res.writeHead(503); return res.end() }
  res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=frame' })
  clients.add(res); req.on('close', () => clients.delete(res))
}).listen(PORT, '127.0.0.1', () => console.log(`fake camera on http://127.0.0.1:${PORT}/cam (up ${UP / 1000}s, down ${DOWN / 1000}s)`))
process.on('SIGTERM', () => { ff.kill(); process.exit(0) })
