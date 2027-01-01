import { useState } from 'react'
import './App.css'
import Sidebar from './components/Sidebar'
import StatCard from './components/StatCard'
import { IconSpark } from './components/Icons'
import InsightsPanel from './features/InsightsPanel.jsx'

function App() {
  const [text, setText] = useState('')
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim()).length

  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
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
              <span className="badge">Draft</span>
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
              <span className="muted">{words} words</span>
              <button className="btn" onClick={() => setText('')} disabled={!text}>Clear</button>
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
              <section className="insights"><InsightsPanel text={text} /></section>
            ) : (
              <div className="empty">
                <div className="empty-ring"><IconSpark /></div>
                <div>Nothing to show yet</div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
