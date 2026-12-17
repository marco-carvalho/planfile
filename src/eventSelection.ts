import { useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Plan, PlanEvent } from './plan.ts'

type EventSelection = {
  selected: PlanEvent | null
  toggle: (event: PlanEvent) => void
  clear: () => void
  handleKeyDown: (keyboard: ReactKeyboardEvent<HTMLElement>) => void
}

const DELETE_KEYS = new Set(['Delete', 'Backspace'])

export function useEventSelection(plan: Plan, onDelete: (index: number) => boolean): EventSelection {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = plan.events.find((event) => event.id === selectedId) ?? null

  const toggle = (event: PlanEvent): void => {
    setSelectedId((current) => (current === event.id ? null : event.id))
  }

  const clear = (): void => setSelectedId(null)

  const handleKeyDown = (keyboard: ReactKeyboardEvent<HTMLElement>): void => {
    if (!selected) return
    if (keyboard.key === 'Escape') {
      clear()
      return
    }
    if (!DELETE_KEYS.has(keyboard.key)) return
    keyboard.preventDefault()
    if (onDelete(selected.index)) clear()
  }

  return { selected, toggle, clear, handleKeyDown }
}
