import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, sentiment, summarize, search, clusterTopics } from './index.js'

const docs = [
  'The battery life is excellent and the screen is beautiful.',
  'Great battery, amazing display, love this phone!',
  'Battery lasts all day, really happy with the screen quality.',
  'Shipping was terrible and the courier was rude.',
  'Delivery was late, awful shipping experience, the package arrived broken.',
  'Terrible delivery service, slow shipping and a rude courier.',
  'Customer support answered quickly and was very helpful.',
  'Support team was friendly and helpful, solved my issue fast.',
]
test('sentiment handles negation and polarity', () => {
  assert.equal(sentiment('This is not good').label, 'negative')
  assert.equal(sentiment('Absolutely love it!').label, 'positive')
  assert.equal(sentiment('The box is on the table').label, 'neutral')
  assert.ok(sentiment('very good').score > sentiment('good').score)
})
test('clustering separates topics', () => {
  const { topics } = clusterTopics(docs, { k: 3 })
  const find = (i) => topics.find((t) => t.docs.includes(i)).id
  assert.equal(find(0), find(1)); assert.equal(find(3), find(4)); assert.notEqual(find(0), find(3))
})
test('auto-k yields a sensible number of topics', () => {
  const r = clusterTopics(docs)
  assert.ok(r.k >= 2 && r.k <= 4)
})
test('search ranks relevant docs first', () => assert.ok([3, 4, 5].includes(search(docs, 'slow shipping courier')[0].index)))
test('summarize returns requested sentence count', () => assert.equal(summarize(docs.join(' '), 2).length, 2))
test('analyze end to end', () => {
  const r = analyze(docs)
  assert.equal(r.count, 8); assert.equal(r.sentiment.counts.negative, 3); assert.ok(r.keywords.length)
})

import { reviewAspects, aspectSummary } from './aspects.js'
import { evaluate } from './eval/run.js'
import { FINAL } from './eval/final.js'

test('aspects are judged separately within one review', () => {
  const r = Object.fromEntries(reviewAspects('Great food, but the music was too loud.').map((m) => [m.id, m.polarity]))
  assert.equal(r.food, 1); assert.equal(r.noise, -1)
})
test('aspect summary names the subject and quotes the review', () => {
  const s = aspectSummary(['We waited forty minutes for a table.', 'Lovely pasta.', 'Waited ages for the bill.'])
  assert.equal(s[0].label, 'Waiting time'); assert.equal(s[0].negative, 2); assert.match(s[0].negativeQuote, /waited/i)
})
test('aspect accuracy on the unseen final set stays above a floor', () => {
  const r = evaluate(FINAL)
  assert.ok(r.precision >= 0.8 && r.recall >= 0.5, JSON.stringify(r))
})
