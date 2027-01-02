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
