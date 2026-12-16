import { useState } from 'react'
import { api, type Item, type Plan } from '../api'
import { useAsync } from '../hooks'
import { ErrorBox, InfoTip } from './ui'

const CATEGORIES = ['entree', 'vegetarian', 'soup', 'side', 'salad', 'dessert', 'other']
const POPULARITY: [number, string][] = [
  [0.5, 'Much less popular'],
  [0.8, 'A bit less popular'],
  [1.0, 'About as popular'],
  [1.2, 'A bit more popular'],
  [1.5, 'Much more popular'],
]

interface Draft {
  name: string
  category: string
  similar_to: number | ''
  popularity: number
  grams: number
  cost: number
  pan_size: number
  hold: string
}

const EMPTY: Draft = { name: '', category: 'entree', similar_to: '', popularity: 1, grams: 300, cost: 1.5, pan_size: 30, hold: 'hot' }

export default function MenuEditor({ plan, onChanged }: { plan: Plan; onChanged: () => void }) {
  const [version, setVersion] = useState(0)
  const all = useAsync(() => api.items(), [version])
  const [pick, setPick] = useState<number | ''>('')
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const onMenu = new Set(plan.items.map((i) => i.item_id))
  const available = (all.data ?? []).filter((i) => !onMenu.has(i.id))
  const established = (all.data ?? []).filter((i) => i.similar_to === null)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      onChanged()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const chooseSimilar = (id: number | '') => {
    const base = established.find((i) => i.id === id)
    setDraft((d) =>
      base
        ? { ...d, similar_to: id, category: base.category, grams: Math.round(base.portion_kg * 1000), cost: base.cost_per_serving, pan_size: base.pan_size, hold: base.hold }
        : { ...d, similar_to: id },
    )
  }

  const create = () =>
    run(async () => {
      if (draft.similar_to === '') throw new Error('Pick the existing dish it is most like.')
      const item: Item = await api.addItem({
        name: draft.name,
        category: draft.category,
        similar_to: draft.similar_to,
        popularity: draft.popularity,
        portion_kg: draft.grams / 1000,
        cost_per_serving: draft.cost,
        pan_size: draft.pan_size,
        hold: draft.hold,
      })
      await api.addToMenu(plan.date, item.id)
      setDraft(EMPTY)
      setCreating(false)
      setVersion((v) => v + 1)
    })

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  return (
    <div className="card section no-print" data-tour="menu">
      <div className="card-head">
        <h2>
          Change this day's menu
          <InfoTip>
            Add or remove dishes and the forecast updates. A brand-new dish has no history yet, so PrepCast starts from the existing
            dish it is most like and learns the new dish's real demand as soon as you log it a few times.
          </InfoTip>
        </h2>
      </div>
      {!plan.editable ? (
        <p className="muted">Leftovers were already logged for this day, so its menu is locked.</p>
      ) : (
        <>
          <div className="badges" style={{ marginBottom: 14 }}>
            {plan.items.map((i) => (
              <span key={i.item_id} className="badge">
                {i.name}
                <button className="x" aria-label={`Remove ${i.name}`} disabled={busy || plan.items.length <= 1} onClick={() => run(() => api.removeFromMenu(plan.date, i.item_id))}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={pick} onChange={(e) => setPick(e.target.value ? Number(e.target.value) : '')} aria-label="Dish to add">
              <option value="">Add a dish from the list…</option>
              {available.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <button
              className="btn"
              disabled={busy || pick === ''}
              onClick={() =>
                run(async () => {
                  await api.addToMenu(plan.date, Number(pick))
                  setPick('')
                })
              }
            >
              Add
            </button>
            <span className="muted">or</span>
            <button className="btn primary" onClick={() => setCreating((c) => !c)}>
              {creating ? 'Cancel' : '+ Create your own dish'}
            </button>
          </div>

          {creating && (
            <div className="newdish">
              <div className="control">
                <label htmlFor="nd-name">Dish name</label>
                <input id="nd-name" type="text" placeholder="e.g. Spicy Tofu Ramen" value={draft.name} onChange={(e) => set('name', e.target.value)} />
              </div>
              <div className="control">
                <label htmlFor="nd-like">
                  Most like which dish?
                  <InfoTip>PrepCast uses this dish's history as a starting point, and also copies its size, cost and pan.</InfoTip>
                </label>
                <select id="nd-like" value={draft.similar_to} onChange={(e) => chooseSimilar(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Choose…</option>
                  {established.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="control">
                <label htmlFor="nd-pop">Compared with that dish, it will be…</label>
                <select id="nd-pop" value={draft.popularity} onChange={(e) => set('popularity', Number(e.target.value))}>
                  {POPULARITY.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="control">
                <label htmlFor="nd-cat">Type</label>
                <select id="nd-cat" value={draft.category} onChange={(e) => set('category', e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c[0].toUpperCase() + c.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="control">
                <label htmlFor="nd-g">Serving size (grams)</label>
                <input id="nd-g" type="number" min={10} max={2000} value={draft.grams} onChange={(e) => set('grams', Number(e.target.value))} />
              </div>
              <div className="control">
                <label htmlFor="nd-cost">Ingredient cost per serving ($)</label>
                <input id="nd-cost" type="number" min={0} step={0.05} value={draft.cost} onChange={(e) => set('cost', Number(e.target.value))} />
              </div>
              <div className="control">
                <label htmlFor="nd-pan">Servings per pan</label>
                <input id="nd-pan" type="number" min={2} max={200} value={draft.pan_size} onChange={(e) => set('pan_size', Number(e.target.value))} />
              </div>
              <div className="control">
                <label htmlFor="nd-hold">Served</label>
                <select id="nd-hold" value={draft.hold} onChange={(e) => set('hold', e.target.value)}>
                  <option value="hot">Hot</option>
                  <option value="cold">Cold</option>
                  <option value="ambient">At room temperature</option>
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <button className="btn primary" disabled={busy || !draft.name.trim() || draft.similar_to === ''} onClick={create}>
                  {busy ? 'Adding…' : 'Add to this menu'}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      <div style={{ marginTop: 10 }}>
        <ErrorBox error={error} />
      </div>
    </div>
  )
}
