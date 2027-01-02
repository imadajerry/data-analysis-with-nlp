// Camera -> ffmpeg -> detector, forever. Survives camera, network and ffmpeg failures by restarting
// with a growing delay, and reports 'live' / 'stale' so nothing old is ever shown as current.
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'

const SOI = Buffer.from([0xff, 0xd8])
const EOI = Buffer.from([0xff, 0xd9])

export class Pipeline extends EventEmitter {
  constructor({ source, isNet, detect, width = 640, height = 360, detectFps = 3, displayFps = 5, displayWidth = 960, stallMs = 8000, killMs = 20000, redact = (s) => s }) {
    super()
    Object.assign(this, { source, isNet, detect, width, height, detectFps, displayFps, displayWidth, stallMs, killMs, redact })
    this.frameSize = width * height * 3
    this.state = 'starting' // starting | live | stale
    this.lastFrameAt = Date.now()
    this.failures = 0
    this.dropped = 0
    this.detectErrors = 0
    this.ff = null
    this.timer = null
    this.stopped = false
    this.lastErr = ''
    this.spawnedAt = 0
  }

  start() {
    this.stopped = false
    this.lastFrameAt = Date.now()
    this.watch = setInterval(() => this.#check(), 1000)
    this.#spawn()
  }

  stop() {
    this.stopped = true
    clearInterval(this.watch); clearTimeout(this.timer)
    this.ff?.kill('SIGKILL')
  }

  #setState(state, why = '') {
    if (state === this.state) return
    this.state = state
    this.emit('feed', state, why)
  }

  #spawn() {
    const src = this.source
    const input = this.isNet
      ? [...(/^rtsps?:/i.test(src) ? ['-rtsp_transport', 'tcp', '-timeout', '10000000'] : ['-rw_timeout', '10000000']), '-protocol_whitelist', 'rtsp,rtp,tcp,tls,udp,http,https,crypto', '-i', src]
      : ['-protocol_whitelist', 'file,pipe', '-re', '-stream_loop', '-1', '-i', src] // a file plays on a loop like a camera
    const graph = `[0:v]split=2[a][b];[a]fps=${this.detectFps},scale=${this.width}:${this.height}[raw];[b]fps=${this.displayFps},scale=${this.displayWidth}:-2[jpg]`
    const args = ['-loglevel', 'error', ...input, '-an', '-filter_complex', graph,
      '-map', '[raw]', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
      '-map', '[jpg]', '-q:v', '5', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:3']
    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe', 'pipe'] })
    this.ff = ff
    this.spawnedAt = Date.now()
    console.log(`[camera] connecting (attempt after ${this.failures} failure${this.failures === 1 ? '' : 's'})`)

    let frame = Buffer.allocUnsafe(this.frameSize), filled = 0, busy = false
    ff.stdout.on('data', (chunk) => {
      let off = 0
      while (off < chunk.length) {
        const n = Math.min(chunk.length - off, this.frameSize - filled)
        chunk.copy(frame, filled, off, off + n); filled += n; off += n
        if (filled < this.frameSize) continue
        filled = 0
        if (busy) { this.dropped++; continue } // detector is behind: skip, never queue
        busy = true
        const f = frame; frame = Buffer.allocUnsafe(this.frameSize)
        this.#detect(f).finally(() => { busy = false })
      }
    })

    let jbuf = Buffer.alloc(0)
    ff.stdio[3].on('data', (chunk) => {
      jbuf = jbuf.length ? Buffer.concat([jbuf, chunk]) : chunk
      for (;;) {
        const s = jbuf.indexOf(SOI)
        const e = s < 0 ? -1 : jbuf.indexOf(EOI, s + 2)
        if (e < 0) { if (jbuf.length > 4e6) jbuf = Buffer.alloc(0); break }
        this.emit('jpeg', Buffer.from(jbuf.subarray(s, e + 2)))
        jbuf = jbuf.subarray(e + 2)
      }
    })

    ff.stderr.on('data', (d) => {
      const msg = this.redact(String(d)).trim().slice(0, 300)
      if (msg && msg !== this.lastErr) { this.lastErr = msg; console.error('[ffmpeg]', msg) } // repeats are not printed
    })
    ff.on('error', (e) => { console.error('[ffmpeg] could not start:', e.code ?? e.message) })
    ff.on('close', (code, signal) => {
      console.log(`[camera] ffmpeg ended (${signal ?? `code ${code}`})`)
      if (this.ff === ff) this.ff = null
      if (this.stopped) return
      this.#setState('stale', 'camera process ended')
      this.failures++
      const wait = Math.min(30000, 2000 * 2 ** Math.min(this.failures - 1, 5)) // 2s, 4s, 8s ... 30s
      this.timer = setTimeout(() => !this.stopped && !this.ff && this.#spawn(), wait)
    })
  }

  async #detect(rgb) {
    try {
      const boxes = await this.detect(rgb)
      this.detectErrors = 0
      this.failures = 0
      this.lastFrameAt = Date.now()
      const wasStale = this.state !== 'live'
      this.#setState('live')
      this.emit('detections', boxes, Date.now() / 1000, wasStale)
    } catch (e) {
      if (++this.detectErrors === 1 || this.detectErrors % 100 === 0) console.error('[detector]', String(e.message || e).slice(0, 200))
    }
  }

  #check() {
    const quiet = Date.now() - this.lastFrameAt
    if (quiet > this.stallMs) this.#setState('stale', 'no frames')
    // A camera that connects but sends nothing is restarted. Time is counted from the last frame or from
    // when this ffmpeg started, whichever is later, so a fresh restart is never killed for the old silence.
    if (this.ff && Date.now() - Math.max(this.lastFrameAt, this.spawnedAt) > this.killMs) this.ff.kill('SIGKILL')
  }
}
