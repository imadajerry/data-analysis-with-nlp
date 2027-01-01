// Long-run test of the service against a camera that keeps dropping out.
//   node scripts/soak.js [minutes] [coco|demo]
// Checks: the service notices each dropout (stale) and recovers by itself, memory stays flat,
// and after a hard kill and restart the table timers carry on.
import { spawn } from 'node:child_process'
import http from 'node:http'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEMO_ZONES } from '../src/vision/demo.js'

const minutes = Number(process.argv[2] ?? 10)
const detector = process.argv[3] ?? 'coco'
const dir = mkdtempSync(join(tmpdir(), 'soak-'))
writeFileSync(join(dir, 'config.json'), JSON.stringify({ zones: DEMO_ZONES, limits: { dirtyMin: 1, idleMin: 15, waitMin: 5, overstayMin: 90 } }))
const env = { ...process.env, DATA_DIR: dir, DETECTOR: detector, DEMO_SPEED: '1', CAMERA_URL: 'http://127.0.0.1:9100/cam', SERVICE_TOKEN: 'soak', PORT: '8790', HOST: '127.0.0.1' }
const kids = []
const run = (file, e) => { const c = spawn('node', [file], { env: e, stdio: ['ignore', 'pipe', 'pipe'] }); kids.push(c); c.stdout.on('data', (d) => log.push(String(d))); c.stderr.on('data', (d) => log.push(String(d))); return c }
const log = []
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const snapshot = () => new Promise((ok, no) => {
  const req = http.get({ host: '127.0.0.1', port: 8790, path: '/api/events?token=soak', headers: { Host: '127.0.0.1:8790' } }, (res) => {
    res.once('data', (d) => { req.destroy(); try { ok(JSON.parse(String(d).replace(/^data: /, ''))) } catch (e) { no(e) } })
  })
  req.on('error', no); req.setTimeout(3000, () => { req.destroy(); no(new Error('timeout')) })
})
const rssMB = (pid) => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) / 1024

run('scripts/fake-camera.js', { ...process.env, UP: '50', DOWN: '15' })
await sleep(2000)
let svc = run('service/index.js', env)
const samples = []
let transitions = 0, last = null, killedAt = null, beforeKill = null, afterKill = null
const end = Date.now() + minutes * 60000
while (Date.now() < end) {
  await sleep(5000)
  try {
    const s = await snapshot()
    if (last && last !== s.feed.state) transitions++
    last = s.feed.state
    const t1 = s.statuses.find((x) => x.id === 101)
    if (Date.now() % 30000 < 5000) samples.push({ min: +((Date.now() - (end - minutes * 60000)) / 60000).toFixed(1), rss: +rssMB(svc.pid).toFixed(0), feed: s.feed.state, t1: t1?.duration && Math.round(t1.duration) })
    if (!killedAt && Date.now() > end - (minutes * 60000) / 2) { // hard kill halfway
      beforeKill = t1?.duration; killedAt = Date.now(); svc.kill('SIGKILL'); await sleep(3000); svc = run('service/index.js', env); await sleep(6000)
      afterKill = (await snapshot()).statuses.find((x) => x.id === 101)?.duration
    }
  } catch { /* service busy or restarting; the next sample will show it */ }
}
kids.forEach((k) => k.kill('SIGTERM'))
const warm = samples.filter((s) => s.min > 2 && s.min < minutes / 2 - 1), late = samples.filter((s) => s.min > minutes / 2 + 1)
const avg = (a) => a.reduce((x, y) => x + y.rss, 0) / Math.max(1, a.length)
const growth = warm.length && late.length ? (avg(late) - avg(warm)) / avg(warm) : NaN
console.log(JSON.stringify({ minutes, detector, feedTransitions: transitions, rssMB: { early: +avg(warm).toFixed(0), late: +avg(late).toFixed(0), growthPct: +(growth * 100).toFixed(1) }, timerBeforeKill: beforeKill && Math.round(beforeKill), timerAfterRestart: afterKill && Math.round(afterKill), samples }, null, 1))
const ok = transitions >= 2 && !(growth > 0.25) && (detector !== 'demo' || afterKill >= beforeKill)
console.log(ok ? 'PASS' : 'FAIL'); if (!ok) console.log(log.slice(-15).join(''))
process.exit(ok ? 0 : 1)
