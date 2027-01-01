const LIMIT_FIELDS = [
  ['dirtyMin', 'Needs cleaning after (min)'],
  ['idleMin', 'Free for too long (min)'],
  ['waitMin', 'Waiting area busy (min)'],
  ['overstayMin', 'Table taken for (min)'],
]

export default function Setup({ m }) {
  const running = m.phase === 'running' && !m.isLive // the service is always watching; only file and demo start and stop
  const watching = m.phase === 'running' || (m.isLive && !!m.liveSrc)
  return (
    <section>
      <h1>Setup</h1>
      <p className="lede">Pick a video source, outline each table on the picture, then start watching.</p>

      <div className="seg" role="group" aria-label="Video source">
        {[['file', 'Recorded file'], ['live', 'Live camera'], ['demo', 'Demo']].map(([k, label]) => (
          <button key={k} aria-pressed={m.mode === k} onClick={() => m.switchMode(k)}>{label}</button>
        ))}
      </div>

      {m.mode === 'file' && <label className="btn pick">Choose footage<input type="file" accept="video/*" onChange={(e) => m.chooseFile(e.target.files?.[0])} hidden /></label>}
      {m.mode === 'live' && (
        <div className="field-row">
          <input type="url" value={m.relayUrl} onChange={(e) => m.setRelayUrl(e.target.value.trim())} aria-label="Monitor service address" />
          <input type="password" autoComplete="off" value={m.token} onChange={(e) => m.setToken(e.target.value.trim())} placeholder="Relay token" aria-label="Relay token" />
          {m.liveSrc ? <button className="btn" onClick={m.disconnect}>Disconnect</button> : <button className="btn primary" onClick={m.connect}>Connect</button>}
          <p className="fine">The service runs on the computer that can reach the camera and keeps watching when no screen is open (see <code>service/README.md</code>). The camera password and webhook stay there. Tables you outline are shared by every screen.</p>
        </div>
      )}
      {m.mode === 'demo' && <p className="fine">A scripted restaurant floor, sped up 30 times, using the same tracker and alerts as real footage.</p>}

      {/* The camera picture is rendered by the page shell, beside (or above) this section. */}
      <div className="controls">
        {m.mode !== 'demo' && (
          <div className="seg" role="group" aria-label="Zone type to draw">
            <button aria-pressed={m.kind === 'table'} onClick={() => m.setKind('table')} disabled={running}>Table</button>
            <button aria-pressed={m.kind === 'waiting'} onClick={() => m.setKind('waiting')} disabled={running}>Waiting area</button>
          </div>
        )}
        {!m.isLive && (running ? <button className="btn" onClick={m.stop}>Stop</button> : <button className="btn primary" disabled={!m.zones.length} onClick={m.start}>Start watching</button>)}
        {m.mode !== 'demo' && <button className="btn" disabled={running} onClick={m.clearZones}>Clear zones</button>}
      </div>
      {watching && <p className="fine">Watching. Open <a href="#/now">Now</a> to see what needs attention.</p>}
      {m.error && <p className="err" role="alert">{m.error}</p>}

      <label className="check"><input type="checkbox" checked={m.blur} onChange={(e) => m.setBlur(e.target.checked)} /> Blur people in the picture</label>

      <details className="fold">
        <summary>Alert rules and automation</summary>
        <div className="grid2">
          {LIMIT_FIELDS.map(([k, label]) => (
            <label key={k} className="field">{label}
              <input type="number" min="1" value={m.limits[k]} onChange={(e) => m.setLimits({ ...m.limits, [k]: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
          ))}
        </div>
        {m.isLive ? <p className="fine">The webhook is set on the service (<code>WEBHOOK_URL</code>), so it keeps working when no screen is open.</p> : (
          <>
        <label className="field">Webhook URL (optional, https only). Posts each new alert as JSON, for example to Slack or n8n.
          <input type="password" autoComplete="off" placeholder="https://…" value={m.webhook} onChange={(e) => m.setWebhook(e.target.value.trim())} />
        </label>
        <label className="check"><input type="checkbox" checked={m.remember} onChange={(e) => m.setRemember(e.target.checked)} /> Remember it on this device (stored unencrypted in the browser; it works like a password)</label>
        {m.webhook && !m.webhook.startsWith('https://') && <p className="err">Webhook must start with https://, so it is ignored.</p>}
          </>
        )}
      </details>

    </section>
  )
}
