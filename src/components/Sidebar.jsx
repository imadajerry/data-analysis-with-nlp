import { IconHome, IconText, IconChart, IconDoc } from './Icons'

const items = [
  { label: 'Overview', icon: IconHome, current: true, go: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
  { label: 'Analyze text', icon: IconText, go: () => document.getElementById('input')?.focus() },
  { label: 'Insights', icon: IconChart, go: () => document.getElementById('insights')?.scrollIntoView({ behavior: 'smooth' }) },
  { label: 'Documents', icon: IconDoc },
]

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">L</span>
        <span className="brand-name">Lexicon</span>
      </div>
      <nav className="nav" aria-label="Primary">
        <div className="nav-label">Workspace</div>
        {items.map((item) => (
          <button key={item.label} className="nav-item" aria-current={item.current ? 'page' : undefined} onClick={item.go}>
            <item.icon />
            {item.label}
          </button>
        ))}
      </nav>
      <div className="sidebar-foot">Text Analysis Studio</div>
    </aside>
  )
}
