import { useEffect, useState } from 'react'
import { api, type CloseoutEntry, type PlanItem, type RescuePlan } from '../api'
import LocationPicker from '../components/LocationPicker'
import RouteMap from '../components/RouteMap'
import { googleMapsUrl } from '../maps'
import { ErrorBox, InfoTip, Loading, PageHead, Stat, StepBanner } from '../components/ui'
import { kg, longDate, num } from '../format'
import { useAsync } from '../hooks'
import { setSelectedDay, useSelectedDay } from '../selectedDay'

type Row = CloseoutEntry & { name: string; portion_kg: number; category: string }

export default function CloseoutPage({ today, defaultShortage }: { today: string; defaultShortage: number }) {
  const days = useAsync(() => api.days(14), [])
  const stored = useSelectedDay()
  const day = days.data?.some((d) => d.date === stored) ? (stored as string) : today
  const plan = useAsync(() => api.plan(day, defaultShortage), [day])
  const previous = useAsync(() => api.rescues(), [day])
  const logged = useAsync(() => api.log(), [day])
  const [rows, setRows] = useState<Row[]>([])
  const [result, setResult] = useState<RescuePlan | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!plan.data || !logged.data) return
    const saved = new Map(logged.data.filter((r) => r.date === day).map((r) => [r.item_id, r]))
    setRows(
      plan.data.items.map((it: PlanItem) => {
        const s = saved.get(it.item_id)
        return {
          item_id: it.item_id,
          name: it.name,
          category: it.category,
          portion_kg: it.portion_kg,
          prepared: s ? s.prepared : it.recommended,
          leftover: s ? s.leftover : 0,
          donatable: s ? Boolean(s.donatable) || s.leftover === 0 : true,
          ran_out: s ? Boolean(s.stockout) : false,
        }
      }),
    )
  }, [plan.data, logged.data, day])

  useEffect(() => {
    setResult(previous.data?.find((r) => r.date === day)?.plan ?? null)
  }, [previous.data, day])

  const fillExample = () =>
    setRows((rs) =>
      rs.map((r, i) => ({
        ...r,
        leftover: Math.min(r.prepared, Math.round(r.prepared * [0.08, 0.06, 0, 0.15, 0.09, 0.12, 0.05, 0.18, 0.04][i % 9])),
        donatable: i !== 1,
        ran_out: i === 2,
      })),
    )

  const update = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.item_id === id ? { ...r, ...patch } : r)))

  const invalid = rows.some((r) => r.leftover > r.prepared || r.prepared < 0 || r.leftover < 0 || Number.isNaN(r.leftover))
  const leftoverKg = rows.reduce((s, r) => s + r.leftover * r.portion_kg, 0)

  const submit = async () => {
    setSubmitting(true)
    setError(null)
    try {
      setResult(
        await api.closeout(
          day,
          rows.map(({ item_id, prepared, leftover, donatable, ran_out }) => ({ item_id, prepared, leftover, donatable, ran_out })),
        ),
      )
      setTimeout(() => document.getElementById('rescue')?.scrollIntoView({ behavior: 'smooth' }), 50)
    } catch (e) {
      setError(e)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHead title="Log leftovers & donate them" />
      <StepBanner step={2} title="After the meal: type in what was left, then press the green button." next={{ href: '#/impact', label: 'Next: impact' }}>
        Tick "Safe to donate" for food that was kept at a safe temperature. PrepCast plans one van trip that drops safe food
        at nearby pantries and shelters, and sends the rest to compost instead of the landfill. Tonight's numbers also make
        tomorrow's forecast smarter.
      </StepBanner>

      <div className="card" data-tour="leftovers">
        <div className="card-head">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            Leftovers for
            <select className="no-print" value={day} aria-label="Day" onChange={(e) => setSelectedDay(e.target.value)}>
              {(days.data ?? [{ date: today }]).map((d) => (
                <option key={d.date} value={d.date}>
                  {longDate(d.date)}
                  {d.date === today ? ' (today)' : ''}
                </option>
              ))}
            </select>
          </h2>
          <button className="btn no-print" data-tour="fill-example" onClick={fillExample} disabled={rows.length === 0}>
            Fill in example leftovers
          </button>
        </div>
        <ErrorBox error={plan.error} />
        {plan.loading ? (
          <Loading />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Dish</th>
                  <th className="num">
                    Cooked
                    <InfoTip>Filled in from today's PrepCast plan. Change it if the kitchen made more or less.</InfoTip>
                  </th>
                  <th className="num">Left over</th>
                  <th className="num">Weight</th>
                  <th>
                    Safe to donate?
                    <InfoTip>Untick if the food sat out or was served from the line. Unsafe food goes to compost, never to people.</InfoTip>
                  </th>
                  <th>
                    Ran out?
                    <InfoTip>Tick if the dish sold out before the meal ended. This tells PrepCast that more students wanted it than were served.</InfoTip>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.item_id}>
                    <td className="dish">
                      {r.name}
                      <small>{r.category}</small>
                    </td>
                    <td className="num">
                      <input type="number" min={0} value={r.prepared} aria-label={`${r.name} prepared`} onChange={(e) => update(r.item_id, { prepared: Number(e.target.value) })} />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        min={0}
                        max={r.prepared}
                        value={r.leftover}
                        aria-label={`${r.name} left over`}
                        aria-invalid={r.leftover > r.prepared}
                        style={r.leftover > r.prepared ? { borderColor: 'var(--danger)' } : undefined}
                        onChange={(e) => update(r.item_id, { leftover: Number(e.target.value), ran_out: Number(e.target.value) > 0 ? false : r.ran_out })}
                      />
                    </td>
                    <td className="num muted">{kg(r.leftover * r.portion_kg)}</td>
                    <td>
                      <input type="checkbox" checked={r.donatable} disabled={r.leftover === 0} aria-label={`${r.name} donatable`} onChange={(e) => update(r.item_id, { donatable: e.target.checked })} />
                    </td>
                    <td>
                      <input type="checkbox" checked={r.ran_out} disabled={r.leftover > 0} aria-label={`${r.name} ran out`} onChange={(e) => update(r.item_id, { ran_out: e.target.checked })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, gap: 12, flexWrap: 'wrap' }}>
          <span className="muted">
            {kg(leftoverKg)} left over across {rows.filter((r) => r.leftover > 0).length} dishes
          </span>
          <button className="btn primary" data-tour="save" onClick={submit} disabled={submitting || invalid || rows.length === 0}>
            {submitting ? 'Planning route…' : result ? 'Save changes & re-plan pickup' : 'Save leftovers & plan pickup →'}
          </button>
        </div>
        <div style={{ marginTop: 10 }}>
          <ErrorBox error={error} />
        </div>
      </div>

      {result && (
        <RescueResult
          plan={result}
          onLocationChanged={async () => {
            try {
              setResult(await api.replan(day))
            } catch (e) {
              setError(e)
            }
          }}
        />
      )}
    </>
  )
}

function RescueResult({ plan, onLocationChanged }: { plan: RescuePlan; onLocationChanged: () => void }) {
  const mapsUrl = googleMapsUrl(plan)
  return (
    <div id="rescue" className="section">
      <div className="grid grid-4">
        <Stat hero label="Goes to people" value={kg(plan.totals.donated_kg)} sub={`≈ ${num(plan.totals.meals)} meals for people in need`} />
        <Stat label="Van stops" value={plan.stops.length} sub={plan.stops.length ? `${plan.distance_km} km round trip` : 'Nothing to deliver'} />
        <Stat label="Goes to compost" value={kg(plan.totals.composted_kg)} sub="Not safe to donate, or no room left" />
        <Stat label="Goes to landfill" value={kg(plan.totals.landfill_kg)} sub={plan.totals.landfill_kg ? 'Compost site is full' : 'Nothing. That is the goal.'} />
      </div>
      <div className="split section">
        <div className="card" data-tour="map">
          <div className="card-head">
            <h2>
              Van route
              <InfoTip>K is the kitchen. Numbered pins are today's stops, in order, and ♻ is the compost site. Empty circles are partners that weren't needed, were full, or were closed. The route respects each partner's opening hours and what food it accepts.</InfoTip>
            </h2>
            <p>
              Leaves {plan.ready_at}
              {plan.back_at ? `, back by ${plan.back_at}` : ''}
            </p>
          </div>
          <LocationPicker onChanged={onLocationChanged} />
          <RouteMap plan={plan} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: '0.8rem' }}>Hover a pin for details. Partner locations are simulated.</span>
            {mapsUrl && (
              <a className="btn" href={mapsUrl} target="_blank" rel="noreferrer">
                Open directions in Google Maps ↗
              </a>
            )}
          </div>
        </div>
        <div className="card" data-tour="checklist">
          <div className="card-head">
            <h2>Driver's checklist</h2>
          </div>
          {plan.stops.length === 0 && <p className="muted">No donatable food today.</p>}
          <div className="manifest">
            {plan.stops.map((s, i) => (
              <div className="stop" key={s.recipient_id}>
                <div className="stop-head">
                  <span>
                    <span className="stop-num">{i + 1}</span>
                    <strong>{s.name}</strong>
                  </span>
                  <span className="muted">
                    {s.arrival} · {kg(s.kg)}
                  </span>
                </div>
                <ul>
                  {s.items.map((it) => (
                    <li key={it.name}>
                      {it.name}: {num(it.servings)} {it.servings === 1 ? 'serving' : 'servings'} ({kg(it.kg)})
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {plan.compost.length > 0 && (
              <div className="stop" style={{ background: 'white' }}>
                <div className="stop-head">
                  <strong>To compost{plan.compost_site ? `: ${plan.compost_site.name}` : ''}</strong>
                  <span className="muted">{kg(plan.totals.composted_kg + plan.totals.landfill_kg)}</span>
                </div>
                <ul>
                  {plan.compost.map((c, i) => (
                    <li key={i}>
                      {c.name}: {num(c.servings)} {c.servings === 1 ? 'serving' : 'servings'}, {c.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
