import test from 'node:test'
import assert from 'node:assert/strict'
import { buildBoard, dismiss, snooze, foldLog, itemTitle } from './alertBoard.js'

const a = (id, type, minutes, severity = 'high') => ({ key: `${id}:${type}:0`, id, name: `Table ${id}`, type, severity, message: `Table ${id} ${type}`, minutes })
const none = () => ({ dismissed: new Set(), snoozed: new Map() })

test('cleaning alerts fold into one group, oldest table first', () => {
  const b = buildBoard([a(1, 'clean', 4), a(2, 'clean', 9), a(3, 'clean', 5)], none(), 0)
  assert.equal(b.urgent.length, 1)
  assert.equal(itemTitle(b.urgent[0]), '3 tables need cleaning')
  assert.deepEqual(b.urgent[0].alerts.map((x) => x.id), [2, 3, 1])
})

test('waiting outranks cleaning, and no more than three urgent items show', () => {
  const alerts = [a(1, 'clean', 9), a(7, 'wait', 6), a(8, 'wait', 12), a(9, 'wait', 3), a(10, 'wait', 1)]
  const b = buildBoard(alerts, none(), 0)
  assert.equal(b.urgent.length, 3)
  assert.equal(b.urgent[0].alerts[0].id, 8) // longest wait first
  assert.equal(b.hiddenUrgent, 2)
})

test('low severity alerts go to "later", not the urgent list', () => {
  const b = buildBoard([a(1, 'idle', 20, 'low'), a(2, 'clean', 4)], none(), 0)
  assert.equal(b.urgent.length, 1)
  assert.equal(b.later.length, 1)
})

test('dismissed alerts stay gone; snoozed ones return after 10 minutes', () => {
  const x = a(1, 'wait', 6)
  assert.equal(buildBoard([x], dismiss(none(), [x.key]), 9999).urgent.length, 0)
  const s = snooze(none(), [x.key], 100)
  assert.equal(buildBoard([x], s, 400).urgent.length, 0)
  assert.equal(buildBoard([x], s, 701).urgent.length, 1)
})

test('history folds repeats into a count', () => {
  const rows = foldLog([{ id: 1, type: 'clean' }, { id: 2, type: 'clean' }, { id: 1, type: 'clean' }])
  assert.equal(rows.length, 2)
  assert.equal(rows[0].count, 2)
})
