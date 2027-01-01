import { useMemo, useState } from 'react'
import { analyze, parseDocuments, search } from '../nlp/index.js'

const SAMPLE = `The battery life is excellent and the screen is beautiful.

Great battery, amazing display, love this phone!

Shipping was terrible and the courier was rude.

Delivery was late, awful shipping experience, the package arrived broken.

Customer support answered quickly and was very helpful.

Support team was friendly and helpful, solved my issue fast.`

// Functional panel for the on-device AI/ML features. Styling is intentionally minimal.
export default function InsightsPanel() {
  const [raw, setRaw] = useState(SAMPLE)
  const [query, setQuery] = useState('')
  const docs = useMemo(() => parseDocuments(raw), [raw])
  const result = useMemo(() => (docs.length ? analyze(docs) : null), [docs])
  const hits = useMemo(() => (query.trim() && docs.length ? search(docs, query) : []), [docs, query])

  return (
    <section aria-label="AI insights">
      <h2>AI insights</h2>
      <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={8} style={{ width: '100%' }}
        placeholder="Paste text. Separate documents with a blank line (or one per line)." />
      {result && (
        <>
          <h3>Sentiment ({result.count} documents)</h3>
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
