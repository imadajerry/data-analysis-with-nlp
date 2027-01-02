export const APP_NAME = 'Pass'
const ROLES = [['host', 'Host'], ['busser', 'Busser'], ['manager', 'Manager']]
const LINKS = [['now', 'Now'], ['reviews', 'Weekly brief'], ['setup', 'Setup']]

export default function TopBar({ route, role, setRole }) {
  return (
    <header className="top">
      <div className="top-in">
        <a className="logo" href="#/now"><span className="mark" aria-hidden="true">P</span>{APP_NAME}</a>
        <nav className="links" aria-label="Pages">
          {LINKS.map(([k, label]) => (
            <a key={k} href={`#/${k}`} aria-current={route === k ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        {route === 'now' && (
          <div className="seg roles" role="group" aria-label="Show alerts for">
            {ROLES.map(([k, label]) => (
              <button key={k} aria-pressed={role === k} onClick={() => setRole(k)}>{label}</button>
            ))}
          </div>
        )}
      </div>
    </header>
  )
}
