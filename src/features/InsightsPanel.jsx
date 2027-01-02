import { useId, useMemo, useState } from 'react'
import { search } from '../nlp/index.js'
import { IconSearch } from '../components/Icons.jsx'

const pct = (n, total) => Math.round((n / (total || 1)) * 100)

function Block({ title, children, className = '' }) {
  return (
    <section className={`brief-block ${className}`}>
      <h3 className="eyebrow">{title}</h3>
      {children}
    </section>
  )
}

// Reads the analysis in the order a manager needs it: the verdict, what to fix, what to keep, then the detail.
export default function InsightsPanel({ docs, result, stale = false }) {
  const searchId = useId()
  const [query, setQuery] = useState('')
  const hits = useMemo(() => (query.trim() && docs.length ? search(docs, query) : []), [docs, query])
  const { counts } = result.sentiment
  const n = result.count || 1
  const worst = result.aspects.find((a) => a.negative > 0 && a.negative >= a.positive)
  const best = [...result.aspects].sort((a, b) => b.positive - a.positive).find((a) => a.positive > 0)

  return (
    <div className="insights" aria-busy={stale} data-stale={stale || undefined}>
      <section className="verdict card" aria-label="Overall">
        <div className="verdict-num"><b>{pct(counts.positive, n)}%</b><span>of reviews are positive</span></div>
        <div className="sent-bar" role="img" aria-label={`${counts.positive} positive, ${counts.neutral} neutral, ${counts.negative} negative`}>
          <span className="seg-positive" style={{ flexGrow: counts.positive }} />
          <span className="seg-neutral" style={{ flexGrow: counts.neutral }} />
          <span className="seg-negative" style={{ flexGrow: counts.negative }} />
        </div>
        <ul className="legend">
          <li><i className="dot seg-positive" />{counts.positive} positive</li>
          {counts.neutral > 0 && <li><i className="dot seg-neutral" />{counts.neutral} neutral</li>}
          <li><i className="dot seg-negative" />{counts.negative} negative</li>
        </ul>
      </section>

      <div className="pair">
        <section className="finding fix">
          <h3 className="eyebrow">Fix first</h3>
          {worst ? (
            <>
              <p className="finding-title">{worst.label}</p>
              <p className="finding-sub">{worst.negative} of {result.count} reviews complain.</p>
              {worst.negativeQuote && <blockquote>“{worst.negativeQuote}”</blockquote>}
            </>
          ) : <p className="finding-sub">Nothing stands out as a problem.</p>}
        </section>
        <section className="finding good">
          <h3 className="eyebrow">Doing well</h3>
          {best ? (
            <>
              <p className="finding-title">{best.label}</p>
              <p className="finding-sub">Praised in {best.positive} of {result.count} reviews.</p>
              {best.positiveQuote && <blockquote>“{best.positiveQuote}”</blockquote>}
            </>
          ) : <p className="finding-sub">No clear strength yet.</p>}
        </section>
      </div>

      {result.aspects.length > 0 && (
        <Block title="What guests talk about">
          <ul className="themes">
            {result.aspects.map((a) => (
              <li key={a.id} className="theme">
                <div className="theme-top"><strong>{a.label}</strong><span className="muted">{a.mentions} of {a.reviews} mention it</span></div>
                <div className="theme-bar" role="img" aria-label={`${a.negative} complain, ${a.positive} praise`}>
                  <i className="seg-negative" style={{ width: `${pct(a.negative, a.reviews)}%` }} />
                  <i className="seg-positive" style={{ width: `${pct(a.positive, a.reviews)}%` }} />
                </div>
                <p className="theme-note">
                  {a.negative > 0 && <span className="neg">{a.negative} complain</span>}
                  {a.negative > 0 && a.positive > 0 && ' · '}
                  {a.positive > 0 && <span className="pos">{a.positive} praise</span>}
                </p>
                {a.negativeQuote && <blockquote>“{a.negativeQuote}”</blockquote>}
                {a.positiveQuote && <blockquote>“{a.positiveQuote}”</blockquote>}
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="In short">
        <p className="summary">{result.summary.join(' ')}</p>
      </Block>

      <Block title="Words that come up">
        <ul className="chips">{result.keywords.map((k) => <li key={k.term} className="chip">{k.term}</li>)}</ul>
      </Block>

      {result.outliers.length > 0 && (
        <Block title="Unusual reviews">
          <ul className="quotes">{result.outliers.map((o) => <li key={o.index}>{docs[o.index]}</li>)}</ul>
        </Block>
      )}

      <Block title="Find reviews about…">
        <label className="sr-only" htmlFor={searchId}>Search your reviews by meaning</label>
        <div className="search">
          <IconSearch />
          <input id={searchId} className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Try “slow service” or “too loud”" />
        </div>
        {query.trim() && (
          hits.length
            ? <ul className="quotes">{hits.map((h) => <li key={h.index}>{docs[h.index]}</li>)}</ul>
            : <p className="fine">No close matches. Try different words.</p>
        )}
      </Block>
    </div>
  )
}
