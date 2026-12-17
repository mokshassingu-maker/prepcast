import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api'
import { ErrorBox, InfoTip, Loading, PageHead, Stat, StepBanner } from '../components/ui'
import { kg, num, pct, shortDate, usd } from '../format'
import { useAsync, useDebounced, usePoll } from '../hooks'

export default function ImpactPage({ defaultShortage }: { defaultShortage: number }) {
  const [weeks, setWeeks] = useState(8)
  const [shortage, setShortage] = useState(defaultShortage)
  const dShortage = useDebounced(shortage, 400)
  const bt = usePoll(() => api.backtest(weeks, dShortage), [weeks, dShortage])
  const impact = useAsync(() => api.impact(), [])
  const log = useAsync(() => api.log(), [])
  const r = bt.data

  return (
    <>
      <PageHead title="Does it actually work?" />
      <StepBanner step={3} title="The proof: we replayed the last few weeks as if Maple Hall had used PrepCast." next={{ href: '#/model', label: 'How it works' }}>
        Each week, PrepCast only saw data from before that week (no peeking at the answers), planned every meal, and was
        compared with what the kitchen really cooked using its usual rule. Less waste only counts if students still got fed,
        so we check that too.
      </StepBanner>

      <div className="card no-print">
        <div className="grid grid-2">
          <div className="control">
            <label>How many weeks to replay</label>
            <div style={{ display: 'flex', gap: 6 }}>
              {[4, 8, 12].map((w) => (
                <button key={w} className={`btn${w === weeks ? ' primary' : ''}`} onClick={() => setWeeks(w)}>
                  {w} weeks
                </button>
              ))}
            </div>
          </div>
          <div className="control">
            <label htmlFor="bt-short">How bad is running out of a dish?</label>
            <input id="bt-short" type="range" min={1} max={8} step={1} value={shortage} onChange={(e) => setShortage(Number(e.target.value))} />
            <div className="range-labels">
              <span>Waste matters more</span>
              <span>Never run out</span>
            </div>
            <span className="hint">Slide right: fewer dishes run out, but more food is cooked. Watch both move.</span>
          </div>
        </div>
      </div>

      <ErrorBox error={bt.error} />
      {!r ? (
        <div className="card section">
          <Loading label={`Replaying ${weeks} weeks, retraining the model once a week…`} />
        </div>
      ) : (
        <>
          <div className="card section summary" data-tour="summary">
            If Maple Hall had used PrepCast for these {weeks} weeks, it would have thrown away{' '}
            <strong>{pct(r.waste_reduction)} less food</strong> ({kg(r.kg_saved)}, about {num(r.meals_equivalent)} meals' worth), saved{' '}
            <strong>{usd(r.cost_saved)}</strong> in ingredients, and{' '}
            {r.prepcast.fill_rate >= r.baseline.fill_rate ? (
              <>
                served <strong>more</strong> students the dish they wanted ({pct(r.prepcast.fill_rate, 1)} vs {pct(r.baseline.fill_rate, 1)}).
              </>
            ) : (
              <>
                served {pct(r.prepcast.fill_rate, 1)} of what students wanted (vs {pct(r.baseline.fill_rate, 1)}).
              </>
            )}
          </div>
          <div className="grid grid-4 section">
            <Stat hero label="Less food wasted" value={pct(r.waste_reduction)} sub={`${kg(r.baseline.waste_kg)} → ${kg(r.prepcast.waste_kg)}`} />
            <Stat label="Food cost saved" value={usd(r.cost_saved)} sub={`≈ ${usd(r.annualized.cost_saved)} per 32-week academic year`} />
            <Stat label="Emissions avoided" value={kg(r.co2e_saved_kg)} sub={`CO₂e · ≈ ${kg(r.annualized.co2e_saved_kg)} per academic year`} />
            <Stat label="Food not wasted" value={`${num(r.meals_equivalent)} meals`} sub={`${kg(r.kg_saved)} over ${weeks} weeks`} />
          </div>

          <div className="split section">
            <div className="card">
              <div className="card-head">
                <h2>
                  Food thrown away each day
                  <InfoTip>Orange is what the kitchen's usual rule wasted. Green is what PrepCast would have wasted on the same days, with the same students.</InfoTip>
                </h2>
                <p>
                  {shortDate(r.start)} to {shortDate(r.end)}
                </p>
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={r.daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#ece7db" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d: string) => shortDate(d).split(', ')[1]} minTickGap={28} fontSize={12} stroke="#7c8680" />
                  <YAxis unit=" kg" fontSize={12} stroke="#7c8680" width={60} />
                  <Tooltip labelFormatter={(d) => shortDate(String(d))} formatter={(v) => `${num(Number(v))} kg`} />
                  <Legend />
                  <Area type="monotone" dataKey="baseline_waste_kg" name="Rule of thumb" stroke="#c2662d" fill="#f8e7db" strokeWidth={2} />
                  <Area type="monotone" dataKey="prepcast_waste_kg" name="PrepCast" stroke="#1f5f46" fill="#cfe5d8" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="card" data-tour="fed">
              <div className="card-head">
                <h2>Did students still get fed?</h2>
              </div>
              <table>
                <thead>
                  <tr>
                    <th />
                    <th className="num">Rule of thumb</th>
                    <th className="num">PrepCast</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Food cooked that went in the trash</td>
                    <td className="num">{pct(r.baseline.waste_rate, 1)}</td>
                    <td className="num delta-down">{pct(r.prepcast.waste_rate, 1)}</td>
                  </tr>
                  <tr>
                    <td>
                      Students who got the dish they wanted
                      <InfoTip>Called the fill rate. Higher is better. This shows PrepCast didn't cut waste by simply making less food.</InfoTip>
                    </td>
                    <td className="num">{pct(r.baseline.fill_rate, 1)}</td>
                    <td className={`num ${r.prepcast.fill_rate >= r.baseline.fill_rate ? 'delta-down' : 'delta-up'}`}>{pct(r.prepcast.fill_rate, 1)}</td>
                  </tr>
                  <tr>
                    <td>Dishes that ran out before the meal ended</td>
                    <td className="num">{pct(r.baseline.stockout_rate)}</td>
                    <td className={`num ${r.prepcast.stockout_rate <= r.baseline.stockout_rate ? 'delta-down' : 'delta-up'}`}>{pct(r.prepcast.stockout_rate)}</td>
                  </tr>
                  <tr>
                    <td>Servings cooked</td>
                    <td className="num">{num(r.baseline.prepared)}</td>
                    <td className="num">{num(r.prepcast.prepared)}</td>
                  </tr>
                  <tr>
                    <td>
                      Forecast error
                      <InfoTip>On average, how far PrepCast's guess was from real demand (WAPE). For example, 12% means a guess of 100 servings was typically off by about 12.</InfoTip>
                    </td>
                    <td className="num muted">—</td>
                    <td className="num">{pct(r.forecast_wape, 1)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="muted" style={{ fontSize: '0.8rem', marginTop: 10 }}>
                {num(r.dish_days)} dish-days scored. A sell-out counts when demand beat the amount cooked, even by one serving.
              </p>
            </div>
          </div>

          <div className="card section">
            <div className="card-head">
              <h2>Results for each dish</h2>
              <p>Biggest savings first</p>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th className="num">Days</th>
                    <th className="num">Wasted (usual)</th>
                    <th className="num">Wasted (PrepCast)</th>
                    <th style={{ width: '28%' }}>Less waste</th>
                    <th className="num">Ran out (usual → PrepCast)</th>
                  </tr>
                </thead>
                <tbody>
                  {r.per_item.map((it) => {
                    const red = it.baseline_waste_kg ? 1 - it.prepcast_waste_kg / it.baseline_waste_kg : 0
                    return (
                      <tr key={it.item_id}>
                        <td className="dish">{it.name}</td>
                        <td className="num">{it.days}</td>
                        <td className="num">{kg(it.baseline_waste_kg)}</td>
                        <td className="num">{kg(it.prepcast_waste_kg)}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="bar" style={{ width: `${Math.max(0, red) * 100}%` }} />
                            <span className="muted" style={{ fontSize: '0.8rem' }}>{pct(red)}</span>
                          </div>
                        </td>
                        <td className="num">
                          {pct(it.baseline_stockout_rate)} → {pct(it.prepcast_stockout_rate)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <div className="card section">
        <div className="card-head">
          <h2>Where logged leftovers went</h2>
          <p>People first, then compost, landfill last (the EPA's Wasted Food Scale)</p>
        </div>
        <ErrorBox error={impact.error} />
        {impact.data && <Hierarchy rescue={impact.data.rescue} />}
      </div>

      <div className="card section">
        <div className="card-head">
          <h2>
            Your kitchen log
            <InfoTip>
              Every day you log on the Leftovers page, including dishes you created. The replay above only covers past weeks, so a
              new dish joins it once it has a few weeks of history. Until then, it shows up here.
            </InfoTip>
          </h2>
          <p>Newest first</p>
        </div>
        <ErrorBox error={log.error} />
        {log.data && log.data.length === 0 && <p className="muted">Nothing logged yet. Log a day in step 2 (Leftovers) and it shows up here.</p>}
        {log.data && log.data.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Dish</th>
                  <th className="num">Cooked</th>
                  <th className="num">Eaten</th>
                  <th className="num">Left over</th>
                  <th className="num">Wasted share</th>
                  <th>Leftovers went to</th>
                </tr>
              </thead>
              <tbody>
                {log.data.map((row) => (
                  <tr key={`${row.date}-${row.item_id}`}>
                    <td>{shortDate(row.date)}</td>
                    <td className="dish">
                      {row.name}
                      {row.custom && <span className="badge good" style={{ marginLeft: 6, padding: '1px 7px' }}>your dish</span>}
                    </td>
                    <td className="num">{num(row.prepared)}</td>
                    <td className="num">{num(row.served)}</td>
                    <td className="num">
                      {num(row.leftover)} <span className="muted">({kg(row.leftover_kg)})</span>
                    </td>
                    <td className="num">{row.prepared ? pct(row.leftover / row.prepared) : '—'}</td>
                    <td>{row.leftover === 0 ? (row.stockout ? 'Ran out' : 'Nothing left') : row.donatable ? 'Donation pickup' : 'Compost'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

function Hierarchy({ rescue }: { rescue: { days: number; donated_kg: number; meals: number; composted_kg: number; landfill_kg: number } }) {
  const total = rescue.donated_kg + rescue.composted_kg + rescue.landfill_kg
  if (!rescue.days || total === 0) {
    return <p className="muted">No leftovers logged yet. Log some in step 2 (Leftovers) and they show up here.</p>
  }
  const seg = (v: number, color: string, label: string) =>
    v > 0 && (
      <div style={{ width: `${(v / total) * 100}%`, background: color }} title={`${label}: ${kg(v)}`}>
        {(v / total) > 0.12 ? `${label} ${pct(v / total)}` : ''}
      </div>
    )
  return (
    <>
      <div className="hierarchy">
        {seg(rescue.donated_kg, 'var(--brand)', 'Fed people')}
        {seg(rescue.composted_kg, '#8a6a3b', 'Compost')}
        {seg(rescue.landfill_kg, '#6b6b6b', 'Landfill')}
      </div>
      <dl className="kv">
        <dt>Close-outs logged</dt>
        <dd>{rescue.days}</dd>
        <dt>Donated</dt>
        <dd>
          {kg(rescue.donated_kg)} (≈ {num(rescue.meals)} meals)
        </dd>
        <dt>Composted</dt>
        <dd>{kg(rescue.composted_kg)}</dd>
        <dt>Landfilled</dt>
        <dd>{kg(rescue.landfill_kg)}</dd>
      </dl>
    </>
  )
}
