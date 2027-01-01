import { sentiment } from './sentiment.js'
import { keywords, search } from './tfidf.js'
import { clusterTopics } from './cluster.js'
import { summarize } from './summarize.js'
import { outliers } from './anomaly.js'
import { splitSentences } from './text.js'
import { aspectSummary } from './aspects.js'

export { aspectSummary, reviewAspects } from './aspects.js'
export { sentiment, keywords, search, clusterTopics, summarize, outliers }

export function parseDocuments(raw) {
  const blocks = raw.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)
  const docs = blocks.length > 1 ? blocks : raw.split('\n').map((s) => s.trim()).filter(Boolean)
  if (docs.length === 1) return splitSentences(docs[0]) // a single passage: analyse sentence by sentence
  return docs
}

export function analyze(docs) {
  const perDoc = docs.map((text) => ({ text, ...sentiment(text) }))
  const counts = { positive: 0, neutral: 0, negative: 0 }
  perDoc.forEach((d) => counts[d.label]++)
  const avg = perDoc.length ? perDoc.reduce((s, d) => s + d.score, 0) / perDoc.length : 0
  const topics = clusterTopics(docs)
  return {
    count: docs.length,
    sentiment: { counts, average: Number(avg.toFixed(3)), perDoc },
    keywords: keywords(docs, 12),
    topics: { ...topics, topics: topics.topics.map((t) => ({ ...t, avgSentiment: Number((t.docs.reduce((s, i) => s + perDoc[i].score, 0) / t.docs.length).toFixed(3)) })) },
    aspects: aspectSummary(docs),
    outliers: outliers(docs),
    summary: summarize(docs.map((d) => (/[.!?]$/.test(d) ? d : d + '.')).join(' '), 3),
  }
}
