import { useEffect, useState } from 'react'

const KEY = 'prepcast.day'
const EVENT = 'prepcast:day'

export function setSelectedDay(day: string) {
  localStorage.setItem(KEY, day)
  window.dispatchEvent(new Event(EVENT))
}

export function useSelectedDay(): string | null {
  const [day, setDay] = useState<string | null>(() => localStorage.getItem(KEY))
  useEffect(() => {
    const sync = () => setDay(localStorage.getItem(KEY))
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [])
  return day
}
