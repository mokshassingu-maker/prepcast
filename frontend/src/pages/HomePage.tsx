import { api } from '../api'
import { kg, longDate, num, pct } from '../format'
import { usePoll } from '../hooks'

const STEPS = [
  {
    n: 1,
    href: '#/plan',
    when: 'Before cooking',
    title: 'Plan how much to cook',
    text: 'PrepCast predicts how many students will want each dish tomorrow and tells the kitchen how many servings to make, with the reason for each number.',
    go: 'Open the prep plan',
  },
  {
    n: 2,
    href: '#/closeout',
    when: 'After the meal',
    title: 'Log leftovers & donate them',
    text: 'Staff type in what was left over. PrepCast plans a pickup route that brings safe food to local pantries and shelters and sends the rest to compost.',
    go: 'Log leftovers',
  },
  {
    n: 3,
    href: '#/impact',
    when: 'Every week',
    title: 'See the impact',
    text: 'PrepCast replays the last few weeks to show how much less food would have been thrown away, while making sure students still got fed.',
    go: 'See the results',
  },
]

export default function HomePage({ today, defaultShortage, onStartTour }: { today: string; defaultShortage: number; onStartTour: () => void }) {
  const bt = usePoll(() => api.backtest(8, defaultShortage), [defaultShortage])
  const r = bt.data

  return (
    <>
      <section className="landing">
        <div>
          <h1>
            Kitchens cook extra just in case. <em>Too much of it ends up in the trash.</em>
          </h1>
          <p className="lead">
            PrepCast helps a college dining hall cook the right amount of each dish, then gets the leftovers to people who
            need them instead of the landfill.
          </p>
          <div className="cta">
            <button className="btn primary" onClick={onStartTour}>
              ▶ Start the guided tour
            </button>
            <a className="btn" href="#/model">
              How it works
            </a>
          </div>
        </div>
        <div className="card" data-tour="result">
          <div className="card-head">
            <h3>What PrepCast would have saved in the last 8 weeks</h3>
          </div>
          {!r ? (
            <p className="muted">Crunching 8 weeks of data… (about 30 seconds on first start)</p>
          ) : (
            <>
              <div className="bigresult">
                <div>
                  <b>{pct(r.waste_reduction)}</b>
                  <span>less food thrown away</span>
                </div>
                <div>
                  <b>{kg(r.kg_saved)}</b>
                  <span>of food saved (≈ {num(r.meals_equivalent)} meals)</span>
                </div>
                <div>
                  <b>{pct(r.prepcast.fill_rate, 1)}</b>
                  <span>of students got their dish (was {pct(r.baseline.fill_rate, 1)})</span>
                </div>
              </div>
              <p className="muted" style={{ fontSize: '0.8rem', marginTop: 10 }}>
                Compared with what the kitchen actually cooked using its usual rule of thumb. <a href="#/impact">See the proof →</a>
              </p>
            </>
          )}
        </div>
      </section>

      <h2 style={{ margin: '36px 0 14px' }}>How it works, in 3 steps</h2>
      <div className="steps">
        {STEPS.map((s) => (
          <a key={s.n} href={s.href} className="card stepcard">
            <span className="stepnum">{s.n}</span>
            <span className="when">{s.when}</span>
            <h2>{s.title}</h2>
            <p>{s.text}</p>
            <span className="go">{s.go} →</span>
          </a>
        ))}
      </div>

      <div className="grid grid-2 section">
        <div className="card">
          <h2 style={{ marginBottom: 10 }}>Why this matters</h2>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, color: 'var(--ink-2)' }}>
            <li>
              Food is the <strong>#1 material in US landfills</strong>, about 24% of everything buried there (EPA).
            </li>
            <li>
              Rotting food causes about <strong>58% of the methane</strong> that escapes from those landfills, a gas 28× stronger
              than CO₂ (EPA).
            </li>
            <li>
              The EPA says the best fix is to <strong>not make the extra food in the first place</strong>, and the next best is to
              donate it. PrepCast does both.
            </li>
          </ul>
        </div>
        <div className="card">
          <h2 style={{ marginBottom: 10 }}>About this demo</h2>
          <p style={{ color: 'var(--ink-2)' }}>
            You're looking at <strong>Maple Hall</strong>, a simulated dining hall for 2,400 students with 16 months of history.
            Today is <strong>{longDate(today)}</strong>: finals are next week and winter break starts after that, which is the
            hardest stretch for a kitchen to plan. A real kitchen can load its own records on the{' '}
            <a href="#/model">How it works</a> page.
          </p>
        </div>
      </div>

      <div className="card section">
        <div className="card-head">
          <h2>Key terms, in plain English</h2>
          <p>Everything you'll see in the app</p>
        </div>
        <dl className="glossary">
          {GLOSSARY.map(([term, meaning]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  )
}

const GLOSSARY: [string, string][] = [
  [
    'Rule of thumb (the "usual amount")',
    'How most kitchens decide today: look at how many servings of a dish were eaten the last 3 times it was served on a similar day (weekday or weekend), adjust for how many students are on campus, add 25% extra just in case, and round up to full pans. Simple, but it can\'t see a rainy day, exam week or a popular dish coming. That extra 25% is mostly what gets thrown away.',
  ],
  [
    'Likely to be eaten (forecast)',
    "PrepCast's best guess of how many servings students will take, learned from 16 months of past meals, the calendar, the weather and the rest of the menu.",
  ],
  [
    'Likely range',
    'Demand is never certain, so PrepCast also gives a range where the real number lands 8 times out of 10. It is shown as the shaded bar on the plan.',
  ],
  [
    'Cook this many',
    'The amount PrepCast recommends: the likely demand plus a smart safety margin, rounded to half-pans (the trays kitchens cook in).',
  ],
  [
    'Running out',
    'When a dish is gone before the meal ends. Kitchens hate this, which is why they over-cook. The "How bad is running out?" slider lets the kitchen choose that trade-off.',
  ],
  [
    'Fill rate',
    "Out of all the servings students wanted, the share they actually got. Higher is better. We track it so PrepCast can't cut waste by simply making less food.",
  ],
  [
    'Headcount (on campus)',
    'Students on the meal plan who are on campus that day. Kitchens know it ahead of time, and it drops sharply over breaks.',
  ],
  [
    'Why it changed',
    'The reasons behind each forecast, compared with a typical day. For example, "Cold day +19%" on soup, or "Strong competing dishes −14%" when a crowd favorite is also on the menu.',
  ],
  [
    'Safe to donate',
    "Leftovers that stayed at a safe temperature and were never served from the line. Only these go to people. Everything else goes to compost.",
  ],
  [
    'Replay (backtest)',
    "How we prove it works. We go back week by week, let PrepCast plan using only what it would have known at the time, and compare it with what the kitchen really cooked.",
  ],
  [
    'Compost vs. landfill',
    'Compost turns food scraps into soil. Landfilled food rots without air and releases methane, a gas 28× stronger than CO₂.',
  ],
  [
    'CO₂e',
    'Carbon dioxide equivalent: a single number for the climate impact of all the greenhouse gases involved in growing, shipping and wasting food.',
  ],
]
