import type { KitchenLocation } from './api'

const ZIP = /^\d{5}$/

export async function geocode(query: string): Promise<KitchenLocation> {
  const q = query.trim()
  if (!q) throw new Error('Type a ZIP code or a city and state.')

  if (ZIP.test(q)) {
    const res = await fetch(`https://api.zippopotam.us/us/${q}`)
    if (!res.ok) throw new Error(`ZIP code ${q} wasn't found.`)
    const data = await res.json()
    const place = data.places?.[0]
    if (!place) throw new Error(`ZIP code ${q} wasn't found.`)
    return {
      lat: Number(place.latitude),
      lon: Number(place.longitude),
      label: `${place['place name']}, ${place['state abbreviation']} ${q}`,
    }
  }

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=0&q=${encodeURIComponent(q)}`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error('The map search service is busy. Try again in a moment.')
  const results = await res.json()
  if (!results.length) throw new Error(`Couldn't find "${q}". Try "City, State" or a 5-digit ZIP code.`)
  const hit = results[0]
  return { lat: Number(hit.lat), lon: Number(hit.lon), label: shorten(hit.display_name ?? q) }
}

function shorten(name: string): string {
  return name.split(', ').filter((p) => p !== 'United States').slice(0, 3).join(', ')
}

export function currentPosition(): Promise<KitchenLocation> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot share its location.'))
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'My location' }),
      () => reject(new Error('Location permission was denied. Type a ZIP code instead.')),
      { timeout: 10000 },
    )
  })
}
