import { useEffect, useState } from 'react'
import { IconHome, IconText, IconChart, IconDoc } from './Icons'

const items = [
  { label: 'Overview', id: 'top', icon: IconHome, go: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
  { label: 'Analyze text', id: 'input', icon: IconText, go: () => document.getElementById('input')?.focus() },
  { label: 'Insights', id: 'insights', icon: IconChart, go: () => document.getElementById('insights')?.scrollIntoView({ behavior: 'smooth' }) },
  { label: 'Documents', icon: IconDoc, soon: true },
]

export default function Sidebar() {
  const [active, setActive] = useState('top')
  useEffect(() => {
    const ids = ['input', 'insights']
    const onScroll = () => {
      if (window.scrollY < 120) return setActive('top')
      const hit = ids.filter((i) => document.getElementById(i)?.getBoundingClientRect().top < window.innerHeight * 0.5).pop()
      setActive(hit || 'input')
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">L</span>
        <span className="brand-name">Lexicon</span>
      </div>
      <nav className="nav" aria-label="Primary">
        <div className="nav-label">Workspace</div>
        {items.map((item) => (
          <button key={item.label} className="nav-item" aria-current={item.id && item.id === active ? 'location' : undefined} onClick={item.go} disabled={item.soon}>
            <item.icon />
            {item.label}
            {item.soon && <span className="soon">Soon</span>}
          </button>
        ))}
      </nav>
      <div className="sidebar-foot">Text Analysis Studio</div>
    </aside>
  )
}
