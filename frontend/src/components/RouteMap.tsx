import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import type { RescuePlan } from '../api'

const pin = (html: string, cls: string) =>
  L.divIcon({ className: '', html: `<div class="pin ${cls}">${html}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] })

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export default function RouteMap({ plan }: { plan: RescuePlan }) {
  const el = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!el.current || !plan.kitchen) return
    const map = L.map(el.current, { scrollWheelZoom: false })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)

    const kitchen: L.LatLngTuple = [plan.kitchen.lat, plan.kitchen.lon]
    const stopOrder = new Map(plan.stops.map((s, i) => [s.recipient_id, i + 1]))
    const bounds = L.latLngBounds([kitchen])

    L.marker(kitchen, { icon: pin('K', 'kitchen'), zIndexOffset: 1000 })
      .addTo(map)
      .bindTooltip('Maple Hall kitchen (start and finish)', { direction: 'top', offset: [0, -12] })

    for (const r of plan.recipients) {
      const n = stopOrder.get(r.id)
      const stop = plan.stops.find((s) => s.recipient_id === r.id)
      const cls = r.kind === 'compost' ? 'compost' : n ? 'stop' : 'idle'
      const label = r.kind === 'compost' ? '♻' : n ? String(n) : ''
      const detail = stop
        ? `Stop ${n} · arrives ${stop.arrival} · drops ${stop.kg} kg`
        : r.kind === 'compost'
          ? 'Compost site (hauler collects)'
          : 'Not needed today'
      L.marker([r.lat, r.lon], { icon: pin(label, cls) })
        .addTo(map)
        .bindTooltip(`<b>${escape(r.name)}</b><br>${detail}<br>Open ${r.hours} · takes ${r.accepts.join(', ')}`, {
          direction: 'top',
          offset: [0, -12],
        })
      bounds.extend([r.lat, r.lon])
    }

    if (plan.stops.length) {
      const path: L.LatLngTuple[] = [kitchen, ...plan.stops.map((s) => [s.lat, s.lon] as L.LatLngTuple), kitchen]
      L.polyline(path, { color: '#1f5f46', weight: 4, opacity: 0.85, dashArray: '8 6' }).addTo(map)
    }
    map.fitBounds(bounds, { padding: [30, 30] })
    return () => {
      map.remove()
    }
  }, [plan])

  if (!plan.kitchen) return <p className="muted">Press "Save changes & re-plan pickup" to draw this route on the map.</p>
  return <div ref={el} className="routemap" role="img" aria-label="Map of the pickup route" />
}
