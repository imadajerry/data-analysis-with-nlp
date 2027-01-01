/* global process */
import { reviewAspects } from '../aspects.js'
import { DEV } from './dev.js'
import { HELDOUT } from './heldout.js'
import { BLIND } from './blind.js'
import { FINAL } from './final.js'
import { FRESH } from './fresh.js'
import { LAST } from './last.js'

const name = { 1: 'pos', '-1': 'neg' }
export function evaluate(set, verbose = false) {
  let tp = 0, fp = 0, fn = 0, wrongPol = 0
  const misses = []
  set.forEach(([text, gold]) => {
    const pred = {}
    reviewAspects(text).forEach((m) => { if (m.polarity) pred[m.id] = name[m.polarity] })
    for (const k of new Set([...Object.keys(gold), ...Object.keys(pred)])) {
      if (gold[k] && pred[k] === gold[k]) tp++
      else if (gold[k] && pred[k]) { wrongPol++; fp++; fn++; misses.push(`${k}: said ${pred[k]}, truth ${gold[k]} :: ${text}`) }
      else if (pred[k]) { fp++; misses.push(`${k}: extra ${pred[k]} :: ${text}`) }
      else { fn++; misses.push(`${k}: missed ${gold[k]} :: ${text}`) }
    }
  })
  const precision = tp / (tp + fp || 1), recall = tp / (tp + fn || 1)
  const res = { reviews: set.length, goldPairs: tp + fn, correct: tp, falseAlarms: fp - wrongPol, missed: fn - wrongPol, wrongPolarity: wrongPol,
    precision: +precision.toFixed(2), recall: +recall.toFixed(2), f1: +(2 * precision * recall / (precision + recall || 1)).toFixed(2) }
  if (verbose) res.misses = misses
  return res
}
if (process.argv[1]?.endsWith('run.js')) {
  const v = process.argv.includes('-v')
  for (const [n, s] of [['dev', DEV], ['heldout', HELDOUT], ['blind', BLIND], ['final', FINAL], ['fresh', FRESH], ['last', LAST]]) console.log(n, JSON.stringify(evaluate(s, v), null, 1))
}
