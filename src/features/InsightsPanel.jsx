import { useMemo, useState } from 'react'
import { analyze, parseDocuments, search } from '../nlp/index.js'

// Functional panel for the on-device AI/ML features. Styling is intentionally minimal.
export default function InsightsPanel({ text }) {
  const raw = text
  const [query, setQuery] = useState('')
  const docs = useMemo(() => parseDocuments(raw), [raw])
  const result = useMemo(() => (docs.length ? analyze(docs) : null), [docs])
  const hits = useMemo(() => (query.trim() && docs.length ? search(docs, query) : []), [docs, query])

  return (
    <section aria-label="AI insights">
      {result && (
        <>
          <h3>Sentiment ({result.count} passages)</h3>
          <p>Average {result.sentiment.average} · positive {result.sentiment.counts.positive} · neutral {result.sentiment.counts.neutral} · negative {result.sentiment.counts.negative}</p>
          <h3>Topics (auto-discovered)</h3>
          <ul>{result.topics.topics.map((t) => <li key={t.id}>{t.terms.join(', ') || 'misc'}: {t.size} docs, sentiment {t.avgSentiment}</li>)}</ul>
          <h3>Keywords</h3>
          <p>{result.keywords.map((k) => k.term).join(', ')}</p>
          <h3>Summary</h3>
          <p>{result.summary.join(' ')}</p>
          {result.outliers.length > 0 && (<><h3>Unusual documents</h3><ul>{result.outliers.map((o) => <li key={o.index}>{docs[o.index]}</li>)}</ul></>)}
          <h3>Semantic search</h3>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your documents…" />
          <ul>{hits.map((h) => <li key={h.index}>{docs[h.index]} ({h.score})</li>)}</ul>
        </>
      )}
    </section>
  )
}
