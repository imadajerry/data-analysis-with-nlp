import test from 'node:test'
import assert from 'node:assert/strict'
import { Monitor } from './monitor.js'

const table = { id: 1, kind: 'table', name: 'Table 1', x: 0.4, y: 0.4, w: 0.2, h: 0.2 }
const sitting = [[0.42, 0.3, 0.1, 0.25]]
const limits = { dirtyMin: 1, idleMin: 15, waitMin: 5, overstayMin: 90 }
const mk = (saved = null, now = 0) => new Monitor({ zones: [table], limits, saved, now })

function seatThenLeave(m) {
  m.update(sitting, 0); m.update(sitting, 3)
  m.update([], 10); m.update([], 20) // dirty from t=10
}

test('alerts fire once per episode and only table events are kept', () => {
  const fired = []
  const m = new Monitor({ zones: [table], limits, now: 0, onAlert: (a) => fired.push(a.type) })
  seatThenLeave(m)
  m.update([], 100); m.update([], 101)
  assert.deepEqual(fired, ['clean'])
  const snap = m.snapshot(101, { state: 'live' })
  assert.equal(snap.board.urgent.length, 1)
  assert.ok(m.events.every((e) => ['state', 'alert', 'service', 'feed', 'cleaned', 'correction', 'config'].includes(e.type)))
  assert.deepEqual(Object.keys(m.toSaved(101)).sort(), ['corrections', 'events', 'fired', 'muted', 'savedAt', 'tracker', 'v']) // no boxes or frames in what is saved
})

test('a restart keeps timers and does not repeat alerts or un-dismiss them', () => {
  const m = mk()
  seatThenLeave(m)
  m.update([], 100)
  const key = m.raw[0].key
  m.dismiss([key])
  const saved = JSON.parse(JSON.stringify(m.toSaved(100)))
  const fired = []
  const m2 = new Monitor({ zones: [table], limits, saved, now: 400, onAlert: (a) => fired.push(a) })
  m2.update([], 401)
  assert.equal(fired.length, 0)
  const s = m2.snapshot(401, { state: 'live' })
  assert.equal(s.statuses[0].status, 'dirty')
  assert.equal(s.statuses[0].duration, 391) // dirty since t=10, counted through the restart
  assert.equal(s.board.urgent.length, 0) // still dismissed
  assert.ok(m2.events.some((e) => e.type === 'service'))
})

test('after an outage nobody is treated as having left or arrived in the gap', () => {
  const m = mk()
  m.update(sitting, 0); m.update(sitting, 3) // occupied
  m.update([], 5) // left 2 s ago: grace running
  m.feedLost(6, 'no frames')
  m.resume(3600) // an hour later
  m.update([], 3601)
  assert.equal(m.snapshot(3601, { state: 'live' }).statuses[0].status, 'occupied') // grace restarted at the resume
  m.update([], 3620)
  assert.equal(m.snapshot(3620, { state: 'live' }).statuses[0].status, 'dirty')
})

test('snooze, dismiss and corrections only accept real alerts; long runs keep bookkeeping bounded', () => {
  const m = mk()
  seatThenLeave(m); m.update([], 100)
  m.snooze(['nonsense'], 100)
  assert.equal(m.muted.snoozed.size, 0)
  assert.equal(m.reportWrong('nonsense', 100), false)
  assert.equal(m.reportWrong(m.raw[0].key, 100), true)
  for (let i = 0; i < 5000; i++) { m.update(sitting, 200 + i * 20); m.update([], 210 + i * 20); m.update([], 225 + i * 20) }
  assert.ok(m.events.length <= 500 && m.fired.size < 10 && m.muted.dismissed.size < 10)
})

test('changing the layout keeps the state of zones that remain', () => {
  const m = mk()
  m.update(sitting, 0); m.update(sitting, 3)
  m.setZones([table, { id: 2, kind: 'table', name: 'Table 2', x: 0, y: 0, w: 0.1, h: 0.1 }], 5)
  const st = m.snapshot(6, { state: 'live' }).statuses
  assert.equal(st[0].status, 'occupied'); assert.equal(st[1].status, 'free')
})

test('old events are deleted after the retention period', () => {
  const m = mk()
  seatThenLeave(m)
  m.update([], 100)
  m.pruneEvents(100 + 15 * 86400, 14)
  assert.equal(m.events.length, 0)
})
