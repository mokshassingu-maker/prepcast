import { useRef, useState } from 'react'
import { api, type Overview } from '../api'
import { ErrorBox, InfoTip, Loading, PageHead, Stat } from '../components/ui'
import { num, pct, shortDate } from '../format'
import { useAsync } from '../hooks'

const FEATURE_LABELS: Record<string, string> = {
  item_id: 'Which dish',
  category_code: 'Dish category',
  dow: 'Day of week',
  is_weekend: 'Weekend',
  in_session: 'Classes in session',
  term_week: 'Week of term',
  exam_week: 'Exam week',
  game_day: 'Home game',
  break_eve: 'Eve of a break',
  temp_c: 'Temperature',
  rain: 'Rain',
  menu_size: 'Menu size',
  same_cat_count: 'Same-category dishes on menu',
  competition: 'Strength of competing dishes',
  lag_rate_last: 'Last time served',
  lag_rate_mean3: 'Average of last 3 services',
  lag_rate_mean8: 'Average of last 8 services',
  days_since_last: 'Days since last served',
}

export default function ModelPage({ onImported }: { onImported: () => void }) {
  const overview = useAsync(() => api.overview(), [])
  const o = overview.data

  return (
    <>
      <PageHead title="How it works">
        The technical details: what PrepCast learned from, how accurate it is, and how a real kitchen can load its own
        records.
      </PageHead>
      <ErrorBox error={overview.error} />
      {!o ? <Loading /> : <ModelBody o={o} onImported={() => { overview.reload(); onImported() }} />}
    </>
  )
}

function ModelBody({ o, onImported }: { o: Overview; onImported: () => void }) {
  const m = o.model
  const maxShare = m ? Math.max(...m.importances.map((i) => i.share)) : 1
  return (
    <>
      <div className="grid grid-4">
        <Stat label="Services logged" value={num(o.services)} sub={`${shortDate(o.history_from)} to ${shortDate(o.history_to)}`} />
        <Stat label="Dishes" value={o.items} />
        <Stat
          label="Typical forecast error"
          value={m ? pct(m.calibration_mape, 1) : '—'}
          sub="Measured on the most recent 20% of history, which the model never trained on"
        />
        <Stat label="Model" value={o.model_status === 'ready' ? 'Ready' : 'Training…'} sub={m ? `Trained through ${shortDate(m.trained_until)}` : undefined} />
      </div>

      <div className="split section">
        <div className="card" data-tour="drivers">
          <div className="card-head">
            <h2>
              What drives demand
              <InfoTip>How much worse the forecast gets when each input is scrambled (permutation importance on held-out days). A longer bar means that input matters more.</InfoTip>
            </h2>
          </div>
          {!m && <Loading label="Training…" />}
          {m?.importances.map((f) => (
            <div key={f.feature} style={{ display: 'grid', gridTemplateColumns: '210px 1fr 48px', alignItems: 'center', gap: 10, margin: '8px 0' }}>
              <span style={{ fontSize: '0.88rem' }}>{FEATURE_LABELS[f.feature] ?? f.feature}</span>
              <div className="bar" style={{ width: `${(f.share / maxShare) * 100}%` }} />
              <span className="muted" style={{ fontSize: '0.8rem', textAlign: 'right' }}>{pct(f.share)}</span>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-head">
            <h2>How it decides, in 4 steps</h2>
          </div>
          <ol style={{ paddingLeft: 18, margin: 0, lineHeight: 1.6, fontSize: '0.9rem', color: 'var(--ink-2)' }}>
            <li>A gradient-boosted model predicts servings per 1,000 students on the meal plan, so a forecast adjusts as soon as campus empties.</li>
            <li>Days a dish sold out only show a lower bound on demand. Those rows are corrected with a few EM-style refits, so the model doesn't learn to under-cook popular dishes.</li>
            <li>Errors on held-out recent days give a calibrated spread, so any demand level (P10, P80, …) is available without retraining.</li>
            <li>The amount to cook solves a newsvendor problem: cook to the demand level where the cost of one wasted serving balances the cost of one guest who missed out.</li>
          </ol>
        </div>
      </div>

      <ImportCard onImported={onImported} />
    </>
  )
}

function ImportCard({ onImported }: { onImported: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  const upload = async (file: File) => {
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      const res = await api.importCsv(file)
      setStatus(`Imported ${num(res.rows)} rows${res.new_items ? ` and ${res.new_items} new dishes` : ''}. The model is retraining.`)
      onImported()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="card section">
      <div className="card-head">
        <h2>Bring your own kitchen's data</h2>
      </div>
      <p style={{ color: 'var(--ink-2)', fontSize: '0.9rem' }}>
        Most dining halls already keep production records (often exported from their menu-management system). Upload a CSV
        with columns <code>date, item, prepared, served</code> and optionally <code>category, ran_out, census</code>.
      </p>
      <pre style={{ background: 'var(--surface-2)', padding: 12, borderRadius: 10, fontSize: '0.8rem', overflowX: 'auto' }}>
        {'date,item,category,prepared,served,ran_out,census\n2026-11-02,Vegan Chili,entree,120,96,no,2350\n2026-11-02,Tomato Basil Soup,soup,80,80,yes,2350'}
      </pre>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12 }}>
        <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <button className="btn" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? 'Importing…' : 'Upload CSV'}
        </button>
        {status && <span className="notice">{status}</span>}
      </div>
      <div style={{ marginTop: 10 }}>
        <ErrorBox error={error} />
      </div>
    </div>
  )
}
