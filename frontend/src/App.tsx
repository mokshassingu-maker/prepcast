import { Suspense, lazy, useEffect, useState } from 'react'
import { api } from './api'
import { ErrorBox, Loading } from './components/ui'
import Tour from './components/Tour'
import { useAsync } from './hooks'
import CloseoutPage from './pages/CloseoutPage'
import HomePage from './pages/HomePage'
import ModelPage from './pages/ModelPage'
import PlanPage from './pages/PlanPage'

const ImpactPage = lazy(() => import('./pages/ImpactPage'))

const ROUTES = [
  { path: 'home', label: 'Home', step: null },
  { path: 'plan', label: 'Plan cooking', step: 1 },
  { path: 'closeout', label: 'Leftovers', step: 2 },
  { path: 'impact', label: 'Impact', step: 3 },
  { path: 'model', label: 'How it works', step: null },
] as const
type Route = (typeof ROUTES)[number]['path']

function currentRoute(): Route {
  const hash = window.location.hash.replace('#/', '')
  return (ROUTES.find((r) => r.path === hash)?.path ?? 'home') as Route
}

export default function App() {
  const [route, setRoute] = useState<Route>(currentRoute)
  const [dataVersion, setDataVersion] = useState(0)
  const [touring, setTouring] = useState(false)
  const overview = useAsync(() => api.overview(), [dataVersion])

  useEffect(() => {
    const onHash = () => {
      setRoute(currentRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const o = overview.data
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/home" style={{ textDecoration: 'none', color: 'inherit' }}>
            <img src="/favicon.svg" width={28} height={28} alt="" />
            <span>
              PrepCast <small>cook what gets eaten</small>
            </span>
          </a>
          <nav className="nav">
            {ROUTES.map((r) => (
              <a key={r.path} href={`#/${r.path}`} className={route === r.path ? 'active' : ''}>
                {r.step && <span className="n">{r.step}</span>}
                {r.label}
              </a>
            ))}
          </nav>
          <button className="btn tour-btn" onClick={() => setTouring(true)}>
            ▶ Guided tour
          </button>
        </div>
      </header>
      <main className="shell">
        <ErrorBox error={overview.error} />
        {!o ? (
          overview.error ? null : <Loading label="Starting PrepCast…" />
        ) : (
          <div key={dataVersion}>
            {route === 'home' && <HomePage today={o.today} defaultShortage={o.default_shortage_multiplier} onStartTour={() => setTouring(true)} />}
            {route === 'plan' && <PlanPage defaultShortage={o.default_shortage_multiplier} />}
            {route === 'closeout' && <CloseoutPage today={o.today} defaultShortage={o.default_shortage_multiplier} />}
            {route === 'impact' && (
              <Suspense fallback={<Loading />}>
                <ImpactPage defaultShortage={o.default_shortage_multiplier} />
              </Suspense>
            )}
            {route === 'model' && <ModelPage onImported={() => setDataVersion((v) => v + 1)} />}
          </div>
        )}
        {touring && <Tour onClose={() => setTouring(false)} />}
        <footer>PrepCast · Demo runs on a simulated 2,400-student dining hall · Built for Arbiter Hacks V1, Rethinking Waste</footer>
      </main>
    </>
  )
}
