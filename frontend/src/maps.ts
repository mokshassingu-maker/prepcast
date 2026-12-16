import type { RescuePlan } from './api'

export function googleMapsUrl(plan: RescuePlan): string | null {
  if (!plan.stops.length || !plan.kitchen) return null
  const k = `${plan.kitchen.lat},${plan.kitchen.lon}`
  const waypoints = plan.stops.map((s) => `${s.lat},${s.lon}`).join('|')
  return `https://www.google.com/maps/dir/?api=1&origin=${k}&destination=${k}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`
}
