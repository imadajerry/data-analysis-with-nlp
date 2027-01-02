export default function Switch({ checked, onChange, label, hint }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" aria-hidden="true" />
      <span className="label">{label}{hint && <span className="hint">{hint}</span>}</span>
    </label>
  )
}
