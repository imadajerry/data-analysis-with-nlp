// The camera picture (or demo floor) with its drawing canvas. All behaviour is in useTableMonitor.
export default function Stage({ m }) {
  const ready = m.mode === 'demo' || (m.mode === 'file' ? m.src : m.liveSrc)
  if (!ready) {
    return (
      <div className="stage-empty">
        {m.mode === 'file' ? 'Choose a recorded video to outline your tables.' : 'Connect to the relay to see the live view.'}
      </div>
    )
  }
  return (
    <div className="stage">
      {m.mode === 'live' && <img ref={m.mediaRef} src={m.liveSrc} crossOrigin="anonymous" alt="Live camera view" onLoad={m.draw} onError={m.relayFailed} />}
      {m.mode === 'file' && <video ref={m.mediaRef} src={m.src} controls muted loop playsInline onLoadedMetadata={m.draw} />}
      {m.mode === 'demo' && <div ref={m.mediaRef} className="stage-demo" role="img" aria-label="Demo restaurant floor plan" />}
      <canvas ref={m.canvasRef} {...m.canvasHandlers} style={{ pointerEvents: m.phase === 'running' || m.mode === 'demo' ? 'none' : 'auto' }} />
    </div>
  )
}
