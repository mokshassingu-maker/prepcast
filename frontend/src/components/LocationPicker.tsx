import { useState } from 'react'
import { api, type KitchenLocation } from '../api'
import { currentPosition, geocode } from '../geocode'
import { useAsync } from '../hooks'
import { ErrorBox, InfoTip } from './ui'

export default function LocationPicker({ onChanged }: { onChanged: (loc: KitchenLocation) => void }) {
  const current = useAsync(() => api.location(), [])
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const save = async (find: () => Promise<KitchenLocation>) => {
    setBusy(true)
    setError(null)
    try {
      const loc = await api.setLocation(await find())
      current.reload()
      setEditing(false)
      setQuery('')
      onChanged(loc)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="location no-print">
      <span>
        📍 Kitchen location: <strong>{current.data?.label ?? '…'}</strong>
        <InfoTip>
          Sets where the map is centered. The pantries and shelters in this demo are simulated and are placed around your
          location. A real kitchen would enter its own partner list.
        </InfoTip>
      </span>
      {!editing ? (
        <button className="btn" onClick={() => setEditing(true)}>
          Change
        </button>
      ) : (
        <form
          className="location-form"
          onSubmit={(e) => {
            e.preventDefault()
            save(() => geocode(query))
          }}
        >
          <input
            type="text"
            autoFocus
            placeholder="ZIP or City, State"
            value={query}
            aria-label="ZIP code or city and state"
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" type="submit" disabled={busy || !query.trim()}>
            {busy ? 'Finding…' : 'Show on map'}
          </button>
          <button className="btn" type="button" disabled={busy} onClick={() => save(currentPosition)}>
            Use my location
          </button>
          <button className="btn" type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
      {error !== null && (
        <div style={{ flexBasis: '100%' }}>
          <ErrorBox error={error} />
        </div>
      )}
    </div>
  )
}
