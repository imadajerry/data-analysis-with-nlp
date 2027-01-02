import { Component, useDeferredValue, useMemo, useState } from 'react'
import InsightsPanel from '../features/InsightsPanel.jsx'
import { analyze, parseDocuments } from '../nlp/index.js'
import '../styles/brief.css'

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
      ? <p className="banner" role="alert">Something went wrong while reading this text. Edit it and try again.</p>
      : this.props.children
  }
}

// A plain-language verdict, built from the same analysis as everything below it.
function verdict(result) {
  const { counts } = result.sentiment
  const n = result.count || 1
  const pos = counts.positive / n
  const neg = counts.negative / n
  const worst = result.aspects.find((a) => a.negative > 0 && a.negative >= a.positive)
  const lead = pos >= 0.6 ? 'Guests mostly enjoyed their visit' : neg >= 0.5 ? 'Most guests were unhappy' : 'Opinions are split'
  return {
    title: pos >= 0.6 ? 'Mostly positive.' : neg >= 0.5 ? 'Mostly negative.' : 'Mixed.',
    lede: worst ? `${lead}, but ${worst.label.toLowerCase()} is the main complaint.` : `${lead}.`,
  }
}

export default function Reviews() {
  const [text, setText] = useState('')
  const deferred = useDeferredValue(text)
  const stale = deferred !== text
  const docs = useMemo(() => parseDocuments(deferred), [deferred])
  const result = useMemo(() => {
    if (!docs.length) return null
    try { return analyze(docs) } catch { return null }
  }, [docs])
  const v = result ? verdict(result) : null
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const sentences = text.split(/[.!?]+/).filter((x) => x.trim()).length

  return (
    <section className="brief" data-has-results={!!result}>
      <header className="brief-head">
        <p className="eyebrow">Weekly brief</p>
        <h1 className="title">{v ? v.title : 'Find out what to fix first.'}</h1>
        <p className="lede">{v ? v.lede : 'Paste your customer reviews. Pass reads them on this device and tells you what guests complain about, what they praise, and what to fix first.'}</p>
      </header>

      <div className="brief-grid">
        {result && (
          <div className="brief-results" aria-live="polite">
            <Boundary resetKey={deferred}><InsightsPanel docs={docs} result={result} stale={stale} /></Boundary>
          </div>
        )}
        <aside className="brief-input card">
          <label className="field" htmlFor="reviews-in">
            Your reviews
            <small>One review per paragraph. Nothing leaves this device.</small>
          </label>
          <textarea id="reviews-in" className="textarea" rows={result ? 9 : 11} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste reviews here…" />
          <div className="brief-tools">
            <button className="btn sm" onClick={() => setText(SAMPLE)} disabled={text === SAMPLE} type="button">Use sample reviews</button>
            <button className="btn sm quiet" onClick={() => setText('')} disabled={!text} type="button">Clear</button>
            <span className="fine counts" role="status">{stale ? 'Updating…' : text ? `${docs.length} review${docs.length === 1 ? '' : 's'} · ${words} words · ${sentences} sentences` : ''}</span>
          </div>
        </aside>
      </div>
    </section>
  )
}
