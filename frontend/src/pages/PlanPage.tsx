import { useEffect, useState } from 'react'
import { api, type PlanItem } from '../api'
import MenuEditor from '../components/MenuEditor'
import { ErrorBox, InfoTip, Loading, PageHead, Stat, StepBanner } from '../components/ui'
import { kg, longDate, num, shortDate, signedPct } from '../format'
import { useAsync, useDebounced } from '../hooks'
import { setSelectedDay, useSelectedDay } from '../selectedDay'

const CATEGORY_ORDER = ['entree', 'vegetarian', 'soup', 'side', 'salad', 'dessert', 'other']

export default function PlanPage({ defaultShortage }: { defaultShortage: number }) {
  const days = useAsync(() => api.days(14), [])
  const stored = useSelectedDay()
  const [shortage, setShortage] = useState(defaultShortage)
  const [temp, setTemp] = useState<number | null>(null)
  const [rain, setRain] = useState<boolean | null>(null)

  const valid = days.data?.some((d) => d.date === stored) ? stored : null
  const date = valid ?? days.data?.[Math.min(1, days.data.length - 1)]?.date ?? null

  useEffect(() => {
    if (date && date !== stored) setSelectedDay(date)
  }, [date, stored])

  const dShortage = useDebounced(shortage)
  const dTemp = useDebounced(temp)
  const plan = useAsync(
    () => (date ? api.plan(date, dShortage, dTemp ?? undefined, rain ?? undefined) : Promise.resolve(null)),
    [date, dShortage, dTemp, rain],
  )

  const selectDay = (d: string) => {
    setSelectedDay(d)
    setTemp(null)
    setRain(null)
  }

  const p = plan.data
  const ctx = p?.context
  const items = p ? [...p.items].sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)) : []
  const saving = p ? 1 - p.totals.recommended_kg / p.totals.usual_kg : 0
  const serviceLevel = items[0]?.service_level

  return (
    <div className="plan-page">
      {p && ctx && (
        <div className="print-only print-header">
          <h1>Kitchen prep sheet · {longDate(p.date)}</h1>
          <p>
            Maple Hall · {num(ctx.census)} students on the meal plan · {ctx.rain ? 'Rain' : 'Dry'}, {Math.round(ctx.temp_c)}°C · Cook{' '}
            {num(p.totals.recommended_servings)} servings ({kg(p.totals.recommended_kg)}) in total. Prepared by PrepCast.
          </p>
        </div>
      )}
      <PageHead
        title="Plan how much to cook"
        actions={
          <button className="btn" onClick={() => window.print()} disabled={!p}>
            Print kitchen sheet
          </button>
        }
      />
      <StepBanner step={1} title="Before cooking: pick a day and see how much of each dish to make." next={{ href: '#/closeout', label: 'Next: leftovers' }}>
        PrepCast predicts how many students will want each dish, then adds just enough extra that the kitchen rarely runs
        out. Compare it with the kitchen's usual amount, and read the "Why" column to see what moved each number.
      </StepBanner>

      <ErrorBox error={days.error} />
      <h3 className="no-print" style={{ margin: '4px 0 8px', color: 'var(--ink-2)' }}>
        Choose a day
        <InfoTip>Dates in orange are tricky for kitchens: exam weeks, game days, and the days before break when students leave early.</InfoTip>
      </h3>
      <div className="day-picker no-print" data-tour="days">
        {days.data?.map((d) => (
          <button key={d.date} className={`day-chip${d.date === date ? ' active' : ''}`} onClick={() => selectDay(d.date)}>
            <div className="d">{shortDate(d.date)}</div>
            <div className="c">{num(d.census)} on campus</div>
            {!d.in_session ? <div className="flag">On break</div> : d.break_eve ? <div className="flag">Leaving for break</div> : d.exam_week ? <div className="flag">Exams</div> : d.game_day ? <div className="flag">Game day</div> : null}
          </button>
        ))}
      </div>

      <div className="split section">
        <div className="card">
          <div className="card-head">
            <h2>{date ? longDate(date) : 'Choose a day'}</h2>
          </div>
          {ctx && (
            <div className="badges">
              <span className="badge">{num(ctx.census)} students on meal plan</span>
              {ctx.term_week > 0 ? <span className="badge">Term week {ctx.term_week}</span> : <span className="badge alert">Campus on break</span>}
              {ctx.exam_week && <span className="badge alert">Exam week</span>}
              {ctx.game_day && <span className="badge alert">Home game</span>}
              {ctx.break_eve && <span className="badge alert">Students leaving for break</span>}
              <span className="badge">{ctx.rain ? 'Rain' : 'Dry'}, {Math.round(ctx.temp_c)}°C</span>
            </div>
          )}
        </div>
        <div className="card no-print" data-tour="whatif">
          <div className="card-head" style={{ marginBottom: 10 }}>
            <h3>Try a what-if</h3>
            <p>Move a slider and the plan updates</p>
          </div>
          <div className="grid grid-2">
            <div className="control">
              <label htmlFor="temp">
                Weather: {temp ?? (ctx ? Math.round(ctx.temp_c) : '—')}°C
                <InfoTip>Cold days sell more soup, warm days more salad, and rain keeps students on campus.</InfoTip>
              </label>
              <input id="temp" type="range" min={-10} max={35} step={1} value={temp ?? Math.round(ctx?.temp_c ?? 15)} onChange={(e) => setTemp(Number(e.target.value))} />
              <label className="toggle">
                <input type="checkbox" checked={rain ?? ctx?.rain ?? false} onChange={(e) => setRain(e.target.checked)} /> Rain expected
              </label>
            </div>
            <div className="control">
              <label htmlFor="short">
                How bad is running out of a dish?
                <InfoTip>
                  Running out means a student doesn't get what they came for. Slide right and PrepCast cooks more extra, so it runs
                  out less but wastes more. It picks the amount with the lowest total cost (an approach called the newsvendor
                  model).
                </InfoTip>
              </label>
              <input id="short" type="range" min={1} max={8} step={0.5} value={shortage} onChange={(e) => setShortage(Number(e.target.value))} />
              <div className="range-labels">
                <span>Waste matters more</span>
                <span>Never run out</span>
              </div>
              <span className="hint">
                Enough food on about {serviceLevel ? Math.round(serviceLevel * 100) : '—'} of every 100 days.
              </span>
            </div>
          </div>
        </div>
      </div>

      {p && (
        <div className="grid grid-4 section" data-tour="stats">
          <Stat hero label="PrepCast says cook" value={kg(p.totals.recommended_kg)} sub={`${num(p.totals.recommended_servings)} servings in total`} />
          <Stat label="Kitchen would usually cook" value={kg(p.totals.usual_kg)} sub={`${num(p.totals.usual_servings)} servings (last 3 similar days + 25%)`} />
          <Stat
            label={saving >= 0 ? 'Less food cooked' : 'Extra food needed'}
            value={<span className={saving >= 0 ? 'delta-down' : 'delta-up'}>{kg(Math.abs(p.totals.usual_kg - p.totals.recommended_kg))}</span>}
            sub={`${signedPct(-saving)} vs the usual amount`}
          />
          <Stat label="Likely to be eaten" value={kg(p.totals.expected_kg)} sub="PrepCast's best guess of demand" />
        </div>
      )}

      <div className="card section" data-tour="table">
        <div className="card-head">
          <h2>Dish by dish</h2>
          <div className="legend">
            <span><i style={{ background: 'var(--brand-soft)' }} />Likely demand</span>
            <span><i style={{ background: 'var(--brand)' }} />PrepCast amount</span>
            <span><i style={{ border: '2px solid var(--waste)' }} />Usual amount</span>
          </div>
        </div>
        <ErrorBox error={plan.error} />
        {plan.loading && !p ? (
          <Loading label="Forecasting demand…" />
        ) : (
          <div style={{ overflowX: 'auto', opacity: plan.loading ? 0.6 : 1, transition: 'opacity .2s' }}>
            <table>
              <thead>
                <tr>
                  <th>Dish</th>
                  <th className="num">
                    Likely eaten
                    <InfoTip>PrepCast's best guess of how many servings students will take.</InfoTip>
                  </th>
                  <th className="no-print">
                    Picture
                    <InfoTip>The shaded bar is where demand will land 8 times out of 10. The green block is PrepCast's amount, and the orange outline is the usual amount. An orange outline far to the right means food in the trash.</InfoTip>
                  </th>
                  <th className="num">
                    Cook this many
                    <InfoTip>Servings to make, rounded to half-pans so the cooks can use it directly.</InfoTip>
                  </th>
                  <th className="num">Usual amount</th>
                  <th>
                    Why it changed
                    <InfoTip>What moved the forecast compared with a typical day: day of week, weather, events, or a popular dish on the menu pulling students away.</InfoTip>
                  </th>
                  <th className="print-only">Done</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <Row key={it.item_id} it={it} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {p && <MenuEditor plan={p} onChanged={plan.reload} />}
    </div>
  )
}

function Row({ it }: { it: PlanItem }) {
  const max = Math.max(it.high, it.recommended, it.usual) * 1.08
  const at = (v: number) => `${(v / max) * 100}%`
  const diff = it.usual ? it.recommended / it.usual - 1 : 0
  return (
    <tr>
      <td className="dish">
        {it.name}
        <small>
          {it.category}
          {it.is_new && <span className="badge good" style={{ marginLeft: 6, padding: '1px 7px' }}>new</span>}
        </small>
      </td>
      <td className="num">{num(it.expected)}</td>
      <td className="no-print">
        <div className="rangebar" title={`Likely between ${num(it.low)} and ${num(it.high)} servings`}>
          <div className="track" />
          <div className="band" style={{ left: at(it.low), width: `calc(${at(it.high)} - ${at(it.low)})` }} />
          <div className="mid" style={{ left: at(it.expected) }} />
          <div className="usual" style={{ left: at(it.usual) }} />
          <div className="rec" style={{ left: at(it.recommended) }} />
        </div>
      </td>
      <td className="num">
        <strong>{num(it.recommended)}</strong>
        <div className="muted" style={{ fontSize: '0.75rem' }}>
          {it.pans} pans · {kg(it.recommended * it.portion_kg)}
        </div>
      </td>
      <td className="num">
        {num(it.usual)}
        <div className={diff <= 0 ? 'delta-down' : 'delta-up'} style={{ fontSize: '0.75rem' }}>
          {signedPct(diff)}
        </div>
      </td>
      <td>
        {it.drivers.length === 0 && <span className="muted">Typical day</span>}
        {it.drivers.map((d) => (
          <span key={d.factor} className={`chip ${d.factor.startsWith('New dish') ? 'new' : d.effect > 0 ? 'up' : 'down'}`}>
            {d.factor} {d.effect !== 0 && signedPct(d.effect)}
          </span>
        ))}
      </td>
      <td className="print-only">
        <span className="checkbox-box" />
      </td>
    </tr>
  )
}
