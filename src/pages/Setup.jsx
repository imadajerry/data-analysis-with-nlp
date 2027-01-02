import { useState } from 'react'
import Disclosure from '../components/Disclosure.jsx'
import Switch from '../components/Switch.jsx'
import { IconArrow, IconBack, IconBell, IconCamera, IconCheck, IconPlay, IconTable, IconVideo } from '../components/Icons.jsx'
import '../styles/setup.css'

const STEPS = ['Camera', 'Tables', 'Alerts']
const SOURCES = [
  ['file', 'Recorded video', 'Try Pass on footage from your camera.', IconVideo],
  ['live', 'Live camera', 'Watch your camera through the monitor service.', IconCamera],
  ['demo', 'Demo floor', 'A practice restaurant. No camera needed.', IconPlay],
]
const LIMITS = [
  ['dirtyMin', 'A table sits dirty for'],
  ['idleMin', 'A clean table stays free for'],
  ['waitMin', 'Guests wait at the door for'],
  ['overstayMin', 'A table is taken for'],
]

export default function Setup({ m }) {
  const [step, setStep] = useState(0)
  const running = m.phase === 'running' && !m.isLive // the service is always watching; only file and demo start and stop
  const watching = m.phase === 'running' || (m.isLive && !!m.liveSrc)
  const sourceReady = m.mode === 'demo' || (m.mode === 'file' ? !!m.src : !!m.liveSrc)
  const tableCount = m.zones.filter((z) => z.kind === 'table').length
  const canNext = step === 0 ? sourceReady : step === 1 ? m.mode === 'demo' || tableCount > 0 : true
  const done = (i) => (i === 0 ? sourceReady : i === 1 ? tableCount > 0 : false)

  const finish = () => { if (!m.isLive && !running) m.start(); location.hash = '#/now' }

  return (
    <section className="setup">
      <header className="setup-head">
        <p className="eyebrow">Setup</p>
        <h1 className="title">Get Pass watching your floor.</h1>
        {watching && (
          <p className="banner info"><IconCheck />{m.isLive ? 'Live. The service is watching.' : 'Watching now.'} You can change anything below. <a href="#/now" className="link">Open Now</a></p>
        )}
      </header>

      <ol className="steps" aria-label="Setup steps">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button type="button" className="step" data-state={i === step ? 'current' : done(i) ? 'done' : 'todo'} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
              <span className="step-num">{done(i) && i !== step ? <IconCheck /> : i + 1}</span>
              <span className="step-label">{label}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="step-panel card" key={step}>
        {step === 0 && (
          <>
            <h2 className="step-title">Where does the picture come from?</h2>
            <div className="options" role="radiogroup" aria-label="Video source">
              {SOURCES.map((src) => {
                const [k, title, text, SrcIcon] = src
                return (
                <button key={k} type="button" role="radio" aria-checked={m.mode === k} className="option" onClick={() => m.switchMode(k)}>
                  <span className="option-icon"><SrcIcon /></span>
                  <span><strong>{title}</strong><span className="option-text">{text}</span></span>
                  <span className="option-dot" aria-hidden="true" />
                </button>
                              )
              })}
            </div>
            {m.mode === 'file' && (
              <div className="step-extra">
                <label className="btn pick">{m.src ? 'Choose a different video' : 'Choose a video'}<input type="file" accept="video/*" onChange={(e) => m.chooseFile(e.target.files?.[0])} hidden /></label>
                {m.src && <p className="fine ok-note"><IconCheck />Video loaded.</p>}
              </div>
            )}
            {m.mode === 'live' && (
              <div className="step-extra">
                <label className="field">Monitor service address
                  <input className="input" type="url" value={m.relayUrl} onChange={(e) => m.setRelayUrl(e.target.value.trim())} />
                </label>
                <label className="field">Access token
                  <input className="input" type="password" autoComplete="off" value={m.token} onChange={(e) => m.setToken(e.target.value.trim())} />
                </label>
                <div className="row">
                  {m.liveSrc ? <button className="btn" onClick={m.disconnect} type="button">Disconnect</button> : <button className="btn primary" onClick={m.connect} type="button">Connect</button>}
                  {m.liveSrc && m.connection === 'connecting' && <span className="fine">Connecting…</span>}
                  {m.liveSrc && m.connection === 'open' && <span className="fine ok-note"><IconCheck />Connected.</span>}
                </div>
                <p className="fine">The service runs on the computer that can reach the camera and keeps watching when no screen is open (see <code>service/README.md</code>). The camera password stays there.</p>
              </div>
            )}
            {m.mode === 'demo' && <p className="fine step-extra">A scripted restaurant floor, sped up 30 times, using the same tracker and alerts as real footage.</p>}
          </>
        )}

        {step === 1 && (
          <>
            <h2 className="step-title">Mark your tables</h2>
            {m.mode === 'demo' ? (
              <p className="muted">The demo floor already has its tables, so there is nothing to draw. Go on to alerts.</p>
            ) : !sourceReady ? (
              <p className="muted">Choose a picture first, then come back to outline your tables.</p>
            ) : (
              <>
                <ol className="howto">
                  <li>Pick what you are marking.</li>
                  <li>Drag a box over it on the picture.</li>
                  <li>Repeat for every table. Mark the entrance as the waiting area.</li>
                </ol>
                <div className="row">
                  <div className="seg" role="group" aria-label="What to mark">
                    <button aria-pressed={m.kind === 'table'} onClick={() => m.setKind('table')} disabled={running} type="button">Table</button>
                    <button aria-pressed={m.kind === 'waiting'} onClick={() => m.setKind('waiting')} disabled={running} type="button">Waiting area</button>
                  </div>
                  <button className="btn sm quiet" disabled={running || !m.zones.length} onClick={m.clearZones} type="button">Clear all</button>
                </div>
                {m.isLive && <p className="fine">Tables you mark are shared by every screen.</p>}
                {m.zones.length > 0 ? (
                  <ul className="zone-list" aria-label="Marked areas">
                    {m.zones.map((z) => <li key={z.id} data-kind={z.kind}>{z.name}</li>)}
                  </ul>
                ) : <p className="fine">Nothing marked yet.</p>}
              </>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="step-title">When should Pass tell you?</h2>
            <ul className="limits">
              {LIMITS.map(([k, label]) => (
                <li key={k}>
                  <label htmlFor={`lim-${k}`}>{label}</label>
                  <span className="limit-input"><input id={`lim-${k}`} className="input num" type="number" min="1" value={m.limits[k]} onChange={(e) => m.setLimits({ ...m.limits, [k]: Math.max(1, Number(e.target.value) || 1) })} /> min</span>
                </li>
              ))}
            </ul>
            <p className="fine"><IconBell />Sound and pop-ups are only for urgent alerts. The rest waits quietly in the list.</p>
            <Switch checked={m.blur} onChange={m.setBlur} label="Blur people in the picture" hint="Pass tracks tables, not faces." />
            {m.isLive ? (
              <p className="fine">The webhook is set on the service (<code>WEBHOOK_URL</code>), so it keeps working when no screen is open.</p>
            ) : (
              <Disclosure title="Send alerts to Slack or n8n" sub="optional">
                <label className="field">Webhook URL (https only)
                  <input className="input" type="password" autoComplete="off" placeholder="https://…" value={m.webhook} onChange={(e) => m.setWebhook(e.target.value.trim())} />
                  <small>Posts each new alert as JSON.</small>
                </label>
                {m.webhook && !m.webhook.startsWith('https://') && <p className="banner">Webhook must start with https://, so it is ignored.</p>}
                <div className="gap" />
                <Switch checked={m.remember} onChange={m.setRemember} label="Remember it on this device" hint="Stored unencrypted in this browser, so it works like a password." />
              </Disclosure>
            )}
          </>
        )}

        {m.error && <p className="banner" role="alert">{m.error}</p>}

        <footer className="step-nav">
          {step > 0 ? <button className="btn quiet" onClick={() => setStep(step - 1)} type="button"><IconBack />Back</button> : <span />}
          {step < 2 ? (
            <button className="btn primary" disabled={!canNext} onClick={() => setStep(step + 1)} type="button">Next<IconArrow /></button>
          ) : (
            <div className="row">
              {running && <button className="btn" onClick={m.stop} type="button">Stop</button>}
              <button className="btn primary" disabled={!m.isLive && !running && !m.zones.length} onClick={finish} type="button">{m.isLive ? 'Open Now' : running ? 'Open Now' : 'Start watching'}<IconArrow /></button>
            </div>
          )}
        </footer>
      </div>
      {step === 1 && <p className="fine setup-tip"><IconTable />Tip: a table is one box. Keep boxes snug around the table so people walking past do not count.</p>}
    </section>
  )
}
