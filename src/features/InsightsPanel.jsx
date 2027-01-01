import { useId, useMemo, useState } from 'react'
import { analyze, parseDocuments, search } from '../nlp/index.js'

// Functional panel for the on-device AI/ML features.
const tone = (s) => (s > 0.05 ? 'positive' : s < -0.05 ? 'negative' : 'neutral')
const pct = (n, total) => `${Math.round((n / (total || 1)) * 100)}%`
const toneLabel = { positive: 'Positive', neutral: 'Neutral', negative: 'Negative' }

function Section({ title, children }) {
  return (
    <section className="ins-section">
      <h3 className="ins-title">{title}</h3>
      {children}
    </section>
  )
}

export default function InsightsPanel({ text, stale = false }) {
  const searchId = useId()
  const [query, setQuery] = useState('')
  const docs = useMemo(() => parseDocuments(text), [text])
  const result = useMemo(() => (docs.length ? analyze(docs) : null), [docs])
  const hits = useMemo(() => (query.trim() && docs.length ? search(docs, query) : []), [docs, query])

  if (!result) return null
  const { counts, average } = result.sentiment
  const total = result.count || 1
  const avgTone = tone(average)

  return (
    <div className="insights" aria-busy={stale} data-stale={stale || undefined}>
      <Section title={`Sentiment · ${result.count} passage${result.count === 1 ? '' : 's'}`}>
        <div className="sent-head">
          <span className={`sent-pill sent-${avgTone}`}>{toneLabel[avgTone]}</span>
          <span className="muted">average score {average}</span>
        </div>
        <div className="sent-bar" role="img" aria-label={`${counts.positive} positive, ${counts.neutral} neutral, ${counts.negative} negative`}>
          <span className="seg-positive" style={{ flexGrow: counts.positive }} />
          <span className="seg-neutral" style={{ flexGrow: counts.neutral }} />
          <span className="seg-negative" style={{ flexGrow: counts.negative }} />
        </div>
        <ul className="legend">
          {Object.keys(counts).map((k) => (
            <li key={k}><i className={`dot seg-${k}`} />{toneLabel[k]} <b>{counts[k]}</b> <span className="muted">({Math.round((counts[k] / total) * 100)}%)</span></li>
          ))}
        </ul>
      </Section>

      {result.aspects.length > 0 ? (
        <Section title="What guests talk about">
          <ul className="topics">
            {result.aspects.map((a) => (
              <li key={a.id} className="topic">
                <div className="topic-terms">{a.label}</div>
                <div className="muted">
                  <span className="tone-negative">{pct(a.negative, a.reviews)} complain</span> · <span className="tone-positive">{pct(a.positive, a.reviews)} praise</span> · {a.mentions} of {a.reviews} mention it
                </div>
                {a.negativeQuote && <blockquote className="aspect-quote">“{a.negativeQuote}”</blockquote>}
                {a.positiveQuote && <blockquote className="aspect-quote">“{a.positiveQuote}”</blockquote>}
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        <Section title="Topics">
          <ul className="topics">
            {result.topics.topics.map((t) => (
              <li key={t.id} className="topic">
                <div className="topic-terms">{t.terms.join(' · ') || 'Miscellaneous'}</div>
                <div className="muted">{t.size} passage{t.size === 1 ? '' : 's'} · <span className={`tone-${tone(t.avgSentiment)}`}>{toneLabel[tone(t.avgSentiment)].toLowerCase()}</span></div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Keywords">
        <ul className="chips">{result.keywords.map((k) => <li key={k.term} className="chip">{k.term}</li>)}</ul>
      </Section>

      <Section title="Summary">
        <p className="summary">{result.summary.join(' ')}</p>
      </Section>

      {result.outliers.length > 0 && (
        <Section title="Unusual passages">
          <ul className="quotes">{result.outliers.map((o) => <li key={o.index}>{docs[o.index]}</li>)}</ul>
        </Section>
      )}

      <Section title="Semantic search">
        <label className="sr-only" htmlFor={searchId}>Search your passages</label>
        <input id={searchId} className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by meaning, e.g. “slow service”" />
        {query.trim() && (
          hits.length ? (
            <ul className="quotes">{hits.map((h) => <li key={h.index}>{docs[h.index]} <span className="score">{h.score}</span></li>)}</ul>
          ) : (
            <p className="muted hint">No close matches. Try different words.</p>
          )
        )}
      </Section>
    </div>
  )
}
