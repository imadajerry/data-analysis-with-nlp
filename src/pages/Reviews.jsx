import { Component, useDeferredValue, useMemo, useState } from 'react'
import InsightsPanel from '../features/InsightsPanel.jsx'
import { analyze, parseDocuments } from '../nlp/index.js'

const SAMPLE = `The lamb was excellent and our server was friendly. Lovely evening.

We waited forty minutes for a table and nobody told us why. Awful and very frustrating.

Great food, but the music was too loud and we could not talk.

Slow service on Saturday night, and our plates arrived cold. Terrible, really disappointing.

Fast seating, warm welcome and the best pasta I have had in years. Will return.`

class Boundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidUpdate(prev) { if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false }) }
  render() {
    return this.state.failed
      ? <p className="err" role="alert">Something went wrong while reading this text. Edit it and try again.</p>
      : this.props.children
  }
}

// The one or two things worth knowing, computed from the same analysis as the details below.
function headline(result) {
  const { counts } = result.sentiment
  const n = result.count
  const lead = counts.negative > counts.positive ? 'Mostly negative' : counts.positive > counts.negative ? 'Mostly positive' : 'Mixed'
  const worst = result.aspects.find((a) => a.negative > 0 && a.negative >= a.positive)
  const best = [...result.aspects].sort((a, b) => b.positive - a.positive).find((a) => a.positive > 0)
  return {
    title: `${lead}.`,
    facts: [
      `${counts.positive} of ${n} passages are positive, ${counts.negative} negative.`,
      worst ? `Fix first: ${worst.label.toLowerCase()}, with ${worst.negative} of ${n} reviews complaining.${worst.negativeQuote ? ` “${worst.negativeQuote}”` : ''}` : 'No subject stands out as a problem.',
      ...(best ? [`Doing well: ${best.label.toLowerCase()}, praised in ${best.positive} of ${n} reviews.`] : []),
    ],
  }
}

export default function Reviews() {
  const [text, setText] = useState('')
  const deferred = useDeferredValue(text)
  const stale = deferred !== text
  const result = useMemo(() => {
    const docs = parseDocuments(deferred)
    if (!docs.length) return null
    try { return analyze(docs) } catch { return null }
  }, [deferred])
  const h = result ? headline(result) : null
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const sentences = text.split(/[.!?]+/).filter((x) => x.trim()).length

  return (
    <section>
      <h1>{h ? h.title : 'Weekly brief'}</h1>
      {h ? (
        <ul className="facts">{h.facts.map((f) => <li key={f}>{f}</li>)}</ul>
      ) : (
        <p className="lede">Paste customer reviews or feedback, one per paragraph. The main point appears here; the detail stays out of the way.</p>
      )}

      <label className="field" htmlFor="reviews-in">Reviews</label>
      <textarea id="reviews-in" className="textarea" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste reviews here…" />
      <div className="controls">
        <button className="btn" onClick={() => setText(SAMPLE)} disabled={text === SAMPLE}>Use sample</button>
        <button className="btn" onClick={() => setText('')} disabled={!text}>Clear</button>
        <span className="fine counts">{words} {words === 1 ? 'word' : 'words'} · {sentences} {sentences === 1 ? 'sentence' : 'sentences'}{sentences ? ` · ${(words / sentences).toFixed(1)} words each` : ''}</span>
        {stale && <span className="fine" role="status">Updating…</span>}
      </div>

      {result && (
        <div className="brief-body" aria-live="polite">
          <Boundary resetKey={deferred}><InsightsPanel text={deferred} stale={stale} /></Boundary>
        </div>
      )}
    </section>
  )
}
