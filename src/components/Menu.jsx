import { useEffect, useRef, useState } from 'react'
import { IconDots } from './Icons.jsx'

// "More" menu: closes on outside click, Escape, or choosing an item.
export default function Menu({ label = 'More actions', items, onOpenChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const set = (v) => { setOpen(v); onOpenChange?.(v) }
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!ref.current?.contains(e.target)) set(false) }
    const esc = (e) => { if (e.key === 'Escape') set(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => set(!open)} type="button"><IconDots /></button>
      {open && (
        <div className="menu-list" role="menu">
          {items.map(([text, run]) => <button key={text} role="menuitem" onClick={() => { set(false); run() }} type="button">{text}</button>)}
        </div>
      )}
    </div>
  )
}
