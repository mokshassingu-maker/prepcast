
export interface Driver {
  factor: string
  effect: number
}

export interface PlanItem {
  item_id: number
  name: string
  category: string
  census: number
  expected: number
  low: number
  high: number
  service_level: number
  recommended: number
  pans: number
  drivers: Driver[]
  usual: number
  pan_size: number
  portion_kg: number
  cost_per_serving: number
  hold: string
  is_new: boolean
}

export interface DayContext {
  census: number
  in_session: boolean
  term_week: number
  exam_week: boolean
  game_day: boolean
  break_eve: boolean
  temp_c: number
  rain: boolean
  weekday: string
}

export interface Plan {
  date: string
  context: DayContext
  shortage_multiplier: number
  editable: boolean
  items: PlanItem[]
  totals: {
    recommended_kg: number
    usual_kg: number
    expected_kg: number
    recommended_servings: number
    usual_servings: number
  }
}

export interface UpcomingDay {
  date: string
  census: number
  in_session: number
  exam_week: number
  game_day: number
  break_eve: number
  temp_c: number
  rain: number
  menu_size: number
  logged: boolean
}

export interface Overview {
  hall: string
  today: string
  items: number
  services: number
  history_from: string
  history_to: string
  model_status: 'idle' | 'training' | 'ready'
  model: null | {
    trained_until: string
    rows: number
    calibration_mape: number
    importances: { feature: string; share: number }[]
  }
  default_shortage_multiplier: number
}

export interface StrategyTotals {
  prepared: number
  wasted: number
  waste_kg: number
  waste_cost: number
  stockouts: number
  dish_days: number
  unmet_servings: number
  demand: number
  waste_rate: number
  stockout_rate: number
  fill_rate: number
}

export interface Backtest {
  status: 'ready'
  weeks: number
  start: string
  end: string
  dish_days: number
  forecast_wape: number
  baseline: StrategyTotals
  prepcast: StrategyTotals
  waste_reduction: number
  kg_saved: number
  cost_saved: number
  co2e_saved_kg: number
  meals_equivalent: number
  annualized: { kg_saved: number; cost_saved: number; co2e_saved_kg: number }
  daily: { date: string; baseline_waste_kg: number; prepcast_waste_kg: number; demand: number }[]
  per_item: {
    item_id: number
    name: string
    days: number
    baseline_waste_kg: number
    prepcast_waste_kg: number
    baseline_stockout_rate: number
    prepcast_stockout_rate: number
  }[]
}

export interface RescueLoad {
  item_id?: number
  name: string
  servings: number
  kg: number
  reason?: string
}

export interface RescuePlan {
  ready_at: string
  back_at: string | null
  distance_km: number
  stops: {
    recipient_id: number
    name: string
    kind: string
    x: number
    y: number
    lat: number
    lon: number
    arrival: string
    kg: number
    items: RescueLoad[]
  }[]
  compost: RescueLoad[]
  compost_site: { name: string; x: number; y: number } | null
  kitchen: { lat: number; lon: number }
  recipients: {
    id: number
    name: string
    kind: string
    x: number
    y: number
    lat: number
    lon: number
    accepts: string[]
    capacity_kg: number
    hours: string
  }[]
  totals: { donated_kg: number; meals: number; composted_kg: number; landfill_kg: number }
}

export interface Impact {
  status: 'ready' | 'running'
  prevention: null | {
    kg_saved: number
    waste_reduction: number
    cost_saved: number
    co2e_saved_kg: number
    meals_equivalent: number
    annualized: { kg_saved: number; cost_saved: number; co2e_saved_kg: number }
    start: string
    end: string
    baseline_waste_kg: number
    prepcast_waste_kg: number
  }
  rescue: { days: number; donated_kg: number; meals: number; composted_kg: number; landfill_kg: number }
  factors: { kg_per_meal: number; co2e_per_kg_food: number; disposal_cost_per_kg: number }
}

export interface CloseoutEntry {
  item_id: number
  prepared: number
  leftover: number
  donatable: boolean
  ran_out: boolean
}

export interface Item {
  id: number
  name: string
  category: string
  portion_kg: number
  cost_per_serving: number
  pan_size: number
  hold: string
  similar_to: number | null
  popularity: number
}

export type NewItem = Omit<Item, 'id' | 'similar_to'> & { similar_to: number }

export interface LogRow {
  date: string
  item_id: number
  name: string
  category: string
  custom: boolean
  prepared: number
  served: number
  leftover: number
  leftover_kg: number
  stockout: number
  donatable: number
}

export interface KitchenLocation {
  lat: number
  lon: number
  label: string
}

export class ApiError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(path, init)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = (body as { detail?: unknown }).detail
    const message = typeof detail === 'string' ? detail : Array.isArray(detail) ? detail.map((d) => d.msg).join('; ') : res.statusText
    throw new ApiError(message)
  }
  return { status: res.status, body: body as T }
}

const qs = (params: Record<string, string | number | boolean | undefined | null>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, String(v)]),
  ).toString()

export const api = {
  overview: async () => (await request<Overview>('/api/overview')).body,
  days: async (limit = 10) => (await request<UpcomingDay[]>(`/api/days?limit=${limit}`)).body,
  plan: async (date: string, shortage: number, temp_c?: number, rain?: boolean) =>
    (await request<Plan>(`/api/plan?${qs({ date, shortage, temp_c, rain })}`)).body,
  backtest: async (weeks: number, shortage: number): Promise<Backtest | null> => {
    const { status, body } = await request<Backtest>(`/api/backtest?${qs({ weeks, shortage })}`)
    return status === 202 ? null : body
  },
  location: async () => (await request<KitchenLocation>('/api/location')).body,
  setLocation: async (loc: KitchenLocation) =>
    (
      await request<KitchenLocation>('/api/location', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loc),
      })
    ).body,
  log: async () => (await request<LogRow[]>('/api/log')).body,
  impact: async () => (await request<Impact>('/api/impact')).body,
  closeout: async (date: string, entries: CloseoutEntry[]) =>
    (
      await request<RescuePlan>('/api/closeout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, entries }),
      })
    ).body,
  items: async () => (await request<Item[]>('/api/items')).body,
  addItem: async (item: NewItem) =>
    (await request<Item>('/api/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item) })).body,
  addToMenu: async (date: string, item_id: number) => {
    await request('/api/menu', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date, item_id }) })
  },
  removeFromMenu: async (date: string, item_id: number) => {
    await request(`/api/menu?${qs({ date, item_id })}`, { method: 'DELETE' })
  },
  replan: async (date: string) => (await request<RescuePlan>(`/api/rescues/${date}/replan`, { method: 'POST' })).body,
  rescues: async () => (await request<{ date: string; donated_kg: number; plan: RescuePlan }[]>('/api/rescues')).body,
  importCsv: async (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return (await request<{ rows: number; new_items: number }>('/api/import', { method: 'POST', body: form })).body
  },
}
