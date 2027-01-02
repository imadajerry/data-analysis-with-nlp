import test from 'node:test'
import assert from 'node:assert/strict'
import { createTracker, personAtTable, evaluateAlerts } from './occupancy.js'

const table = { id: 1, name: 'T1', x: 0.4, y: 0.4, w: 0.2, h: 0.2 }
const sitting = [[0.42, 0.3, 0.1, 0.25]] // feet at y=0.55, inside
const passingBy = [[0.8, 0.3, 0.1, 0.25]]

test('foot point inside table zone counts', () => {
  assert.equal(personAtTable(sitting[0], table), true)
  assert.equal(personAtTable(passingBy[0], table), false)
})

test('table becomes occupied only after occupyAfter seconds', () => {
  const t = createTracker([table], { occupyAfter: 2, freeAfter: 8 })
  assert.equal(t.update(sitting, 0)[0].status, 'free')
  assert.equal(t.update(sitting, 1)[0].status, 'free')
  const r = t.update(sitting, 3)[0]
  assert.equal(r.status, 'occupied')
  assert.equal(r.duration, 3) // counted from first sighting
})

test('a brief walk-by does not occupy', () => {
  const t = createTracker([table], { occupyAfter: 2 })
  t.update(sitting, 0)
  t.update([], 1)
  assert.equal(t.update([], 5)[0].status, 'free')
})

test('short absence keeps table occupied, long absence frees it', () => {
  const t = createTracker([table], { occupyAfter: 1, freeAfter: 8 })
  t.update(sitting, 0); t.update(sitting, 2)
  assert.equal(t.update([], 6)[0].status, 'occupied')
  assert.equal(t.update(sitting, 7)[0].status, 'occupied')
  t.update([], 10)
  assert.equal(t.update([], 19)[0].status, 'dirty')
})

function seatedThenLeft() {
  const t = createTracker([table], { occupyAfter: 1, freeAfter: 5 })
  t.update(sitting, 0); t.update(sitting, 2); t.update([], 10)
  t.update([], 16) // guests gone at t=10 -> dirty
  return t
}

test('dirty table alerts after limit, and clears once marked cleaned', () => {
  const t = seatedThenLeft()
  const limits = { idleMin: 15, dirtyMin: 3, overstayMin: 90, waitMin: 5 }
  assert.equal(evaluateAlerts(t.snapshot(100), limits).length, 0) // 90s dirty
  const a = evaluateAlerts(t.snapshot(200), limits)
  assert.deepEqual(a.map((x) => x.type), ['clean'])
  t.markCleaned(1, 210)
  assert.equal(t.snapshot(211)[0].status, 'free')
  assert.equal(evaluateAlerts(t.snapshot(211), limits).length, 0)
  assert.deepEqual(evaluateAlerts(t.snapshot(210 + 16 * 60), limits).map((x) => x.type), ['idle'])
})

test('new guests on a dirty table skip straight to occupied', () => {
  const t = seatedThenLeft()
  t.update(sitting, 30); assert.equal(t.update(sitting, 32)[0].status, 'occupied')
})

test('waiting zone alerts when guests stand there too long', () => {
  const zone = { id: 9, name: 'Entrance', kind: 'waiting', x: 0.7, y: 0.2, w: 0.3, h: 0.6 }
  const t = createTracker([zone], { occupyAfter: 1 })
  t.update(passingBy, 0); t.update(passingBy, 2)
  const limits = { idleMin: 15, dirtyMin: 3, overstayMin: 90, waitMin: 5 }
  assert.equal(evaluateAlerts(t.update(passingBy, 100), limits).length, 0)
  assert.equal(evaluateAlerts(t.update(passingBy, 400), limits)[0].type, 'wait')
})

test('state survives export/import, and rebase restarts half-finished timers only', () => {
  const a = createTracker([table], { occupyAfter: 1, freeAfter: 8 })
  a.update(sitting, 0); a.update(sitting, 2) // occupied since 0
  a.update([], 5) // left at 5, grace period running
  const saved = JSON.parse(JSON.stringify(a.exportState()))
  const b = createTracker([table], { occupyAfter: 1, freeAfter: 8 })
  b.importState(saved)
  assert.equal(b.snapshot(100)[0].status, 'occupied')
  assert.equal(b.snapshot(100)[0].duration, 100) // timer kept running across the gap
  b.rebase(100)
  assert.equal(b.update([], 104)[0].status, 'occupied') // absence grace restarted at the gap end
  assert.equal(b.update([], 109)[0].status, 'dirty')
})

test('import ignores saved state that does not fit the zone', () => {
  const b = createTracker([table])
  b.importState({ 1: { status: 'waiting', since: 0, seen: null, gone: null } }) // wrong kind for a table
  b.importState({ 1: { status: 'occupied', since: 'x' } }) // bad numbers
  assert.equal(b.snapshot(5)[0].status, 'free')
})
