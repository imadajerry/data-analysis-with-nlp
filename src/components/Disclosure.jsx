import { useId, useState } from 'react'
import { IconChevron } from './Icons.jsx'

// A real button with a chevron. The content stays mounted (so refs and video keep working) and animates open.
export default function Disclosure({ title, sub, defaultOpen = false, open: controlled, onToggle, bare = false, children }) {
  const [inner, setInner] = useState(defaultOpen)
  const open = controlled ?? inner
  const id = useId()
  const toggle = () => { setInner(!open); onToggle?.(!open) }
  return (
    <div className={`disc ${bare ? 'bare' : ''}`}>
      <button className="disc-head" aria-expanded={open} aria-controls={id} onClick={toggle} type="button">
        <span>{title}{sub != null && <span className="sub">{sub}</span>}</span>
        <IconChevron />
      </button>
      <div className="disc-body" data-open={open} id={id} role="region" aria-label={typeof title === 'string' ? title : undefined}>
        <div><div className="disc-inner">{children}</div></div>
      </div>
    </div>
  )
}
