import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

interface Step {
  route: string
  target: string
  title: string
  body: string
  click?: string
}

const STEPS: Step[] = [
  {
    route: 'home',
    target: 'result',
    title: 'Welcome to PrepCast',
    body: 'Dining halls cook extra "just in case", and much of it is thrown away. PrepCast fixes that in 3 steps. Here is what it would have saved in the last 8 weeks. Let\'s see how it works.',
  },
  {
    route: 'plan',
    target: 'days',
    title: 'Step 1 · Pick a day to plan',
    body: 'Each card is a day. Orange labels flag tricky days: exam weeks, game days, and the days before break when students leave early.',
  },
  {
    route: 'plan',
    target: 'stats',
    title: 'How much to cook in total',
    body: 'The big green number is what PrepCast says to cook. Next to it is what the kitchen would usually cook using its rule of thumb (last 3 similar days + 25%). The difference is food that never gets wasted.',
  },
  {
    route: 'plan',
    target: 'table',
    title: 'Dish by dish, with reasons',
    body: '"Cook this many" is the recommendation, in servings and pans. The "Why it changed" chips explain each number, like a cold day boosting soup or a popular dish pulling students away from others.',
  },
  {
    route: 'plan',
    target: 'whatif',
    title: 'Try a what-if',
    body: 'Change the weather or decide how bad running out is. The plan updates instantly. Sliding toward "Never run out" cooks a little more so dishes rarely run out.',
  },
  {
    route: 'plan',
    target: 'menu',
    title: 'Make the menu yours',
    body: 'Remove dishes, add others, or create your own. A brand-new dish is forecast from the dish it is most like until it has its own history.',
  },
  {
    route: 'closeout',
    target: 'leftovers',
    click: 'fill-example',
    title: 'Step 2 · Log leftovers after the meal',
    body: 'Staff type in how many servings of each dish were left, and tick which were kept safe to donate. We just filled in example numbers for you.',
  },
  {
    route: 'closeout',
    target: 'map',
    click: 'save',
    title: 'Leftovers go to people, not landfill',
    body: 'We pressed "Save" for you. PrepCast planned one van trip to nearby pantries and shelters, based on what each accepts, how much room it has, and when it closes. Use "Change" to set your own ZIP code or city.',
  },
  {
    route: 'closeout',
    target: 'checklist',
    title: "The driver's checklist",
    body: 'Exactly what to drop at each stop, and when. Food that is not safe to donate goes to compost. The goal is 0 kg to landfill.',
  },
  {
    route: 'impact',
    target: 'summary',
    title: 'Step 3 · Proof that it works',
    body: 'We replayed the last 8 weeks as if the kitchen had used PrepCast, letting it see only data from before each week (no peeking), and compared it with what the kitchen really cooked.',
  },
  {
    route: 'impact',
    target: 'fed',
    title: 'Less waste, and students still fed',
    body: 'Cutting waste only counts if students still get their food. More students got the dish they wanted with PrepCast than with the usual rule.',
  },
  {
    route: 'model',
    target: 'drivers',
    title: 'Under the hood',
    body: 'A machine-learning model learned what drives demand from 16 months of meals. A real kitchen can upload its own records here. That\'s the tour. Explore on your own, or use "Start the 1-minute tour" on the home page to see it again.',
  },
]

const find = (target: string) => document.querySelector<HTMLElement>(`[data-tour="${target}"]`)

export default function Tour({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const step = STEPS[index]

  useEffect(() => {
    let cancelled = false
    setRect(null)
    if (window.location.hash !== `#/${step.route}`) window.location.hash = `#/${step.route}`
    const start = Date.now()
    let clicked = false
    const tick = () => {
      if (cancelled) return
      if (step.click && !clicked) {
        const button = find(step.click) as HTMLButtonElement | null
        if (button && !button.disabled) {
          button.click()
          clicked = true
        }
      }
      const el = find(step.target)
      if (el && (!step.click || clicked)) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setTimeout(() => !cancelled && setRect(el.getBoundingClientRect()), 450)
        return
      }
      if (Date.now() - start < 15000) setTimeout(tick, 200)
      else setRect(new DOMRect(window.innerWidth / 2, window.innerHeight / 3, 0, 0))
    }
    setTimeout(tick, 150)
    return () => {
      cancelled = true
    }
  }, [step])

  useLayoutEffect(() => {
    const update = () => {
      const el = find(step.target)
      if (el) setRect(el.getBoundingClientRect())
    }
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    const timer = setInterval(update, 500)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
      clearInterval(timer)
    }
  }, [step])

  const next = useCallback(() => (index < STEPS.length - 1 ? setIndex(index + 1) : onClose()), [index, onClose])
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, back, onClose])

  const pad = 8
  const vh = window.innerHeight
  const cardWidth = Math.min(380, window.innerWidth - 24)
  let cardTop = 0
  let cardLeft = 0
  if (rect) {
    const below = rect.bottom + pad + 12
    cardTop = below + 220 < vh ? below : Math.max(12, rect.top - pad - 12 - 220)
    if (rect.height > vh * 0.6) cardTop = Math.min(vh - 240, Math.max(12, rect.top + 20))
    cardLeft = Math.min(Math.max(12, rect.left), window.innerWidth - cardWidth - 12)
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Guided tour">
      {rect ? (
        <div
          className="tour-spot"
          style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <div className="tour-card" style={rect ? { top: cardTop, left: cardLeft, width: cardWidth } : { top: '40%', left: '50%', transform: 'translate(-50%, -50%)', width: cardWidth }}>
        <div className="tour-progress">
          <span>
            {index + 1} of {STEPS.length}
          </span>
          <button className="tour-x" onClick={onClose} aria-label="End tour">
            ×
          </button>
        </div>
        <strong>{step.title}</strong>
        <p>{rect ? step.body : 'Loading…'}</p>
        <div className="tour-actions">
          <button className="btn" onClick={back} disabled={index === 0}>
            ← Back
          </button>
          <button className="btn primary" onClick={next} autoFocus>
            {index === STEPS.length - 1 ? 'Finish' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  )
}
