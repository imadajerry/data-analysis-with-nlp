import { Component, useDeferredValue, useState } from 'react'
import './App.css'
import Sidebar from './components/Sidebar'
import StatCard from './components/StatCard'
import { IconSpark } from './components/Icons'
import InsightsPanel from './features/InsightsPanel.jsx'
import TableMonitor from './features/TableMonitor.jsx'

const SAMPLE = `The new checkout is fast and the design feels lovely. Great work!

Support was slow to reply and the bug on login is really frustrating.

Delivery arrived early and the packaging was excellent. Very happy.

The app crashes when I open my orders. Awful experience.`

class PanelBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidUpdate(prev) { if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false }) }
  render() {
    return this.state.failed ? (
      <div className="notice" role="alert">Something went wrong while analyzing this text. Edit it and try again.</div>
    ) : this.props.children
  }
}

function App() {
  // Temporary, layout-neutral mount: open /#/monitor. The monitor's real page and sidebar entry follow the new design.
  const onMonitor = typeof location !== 'undefined' && location.hash === '#/monitor'
  const [text, setText] = useState('')
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const deferred = useDeferredValue(text)
  const stale = deferred !== text
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim()).length

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <Sidebar />
      <main className="main" id="main">
        {onMonitor ? <TableMonitor /> : <>
        <header className="page-head">
          <div>
            <div className="eyebrow">Overview</div>
            <h1 className="page-title">Understand your text,<br />beautifully.</h1>
            <p className="page-sub">Paste any passage to explore its structure. Results appear here as you write.</p>
          </div>
          <button className="btn btn-primary" disabled={!words} onClick={() => document.getElementById('insights')?.scrollIntoView({ behavior: 'smooth' })}>View insights</button>
        </header>

        <section className="grid grid-stats" aria-label="Summary">
          <StatCard label="Words" value={words.toLocaleString()} hint="In current passage" />
          <StatCard label="Sentences" value={sentences.toLocaleString()} hint="Detected by punctuation" />
          <StatCard label="Avg. length" value={sentences ? (words / sentences).toFixed(1) : '—'} hint="Words per sentence" />
        </section>

        <section className="grid grid-main">
          <div className="card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Input</h2>
                <p className="card-desc">Type or paste the text you want to analyze.</p>
              </div>
              {stale ? <span className="badge" role="status">Updating…</span> : text ? <span className="badge">Draft</span> : null}
            </div>
            <textarea
              id="input"
              className="textarea"
              placeholder="Start typing or paste text here…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Text to analyze"
            />
            <div className="form-foot">
              <span className="muted" aria-live="polite">{words} {words === 1 ? 'word' : 'words'}</span>
              <div className="actions">
                <button className="btn" onClick={() => setText(SAMPLE)} disabled={text === SAMPLE}>Use sample</button>
                <button className="btn" onClick={() => setText('')} disabled={!text}>Clear</button>
              </div>
            </div>
          </div>

          <div className="card" id="insights">
            <div className="card-head">
              <div>
                <h2 className="card-title">Results</h2>
                <p className="card-desc">Sentiment, topics, keywords and search, computed on your device.</p>
              </div>
            </div>
            {words ? (
              <div aria-live="polite"><PanelBoundary resetKey={deferred}><InsightsPanel text={deferred} stale={stale} /></PanelBoundary></div>
            ) : (
              <div className="empty">
                <div className="empty-ring"><IconSpark /></div>
                <div className="empty-title">Nothing to analyze yet</div>
                <p>Paste some text on the left, or start with an example.</p>
                <button className="btn" onClick={() => setText(SAMPLE)}>Try a sample</button>
              </div>
            )}
          </div>
        </section>
        </>}
      </main>
    </div>
  )
}

export default App
