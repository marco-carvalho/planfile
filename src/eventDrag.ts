import { useState, type PointerEvent as ReactPointerEvent } from 'react'
import { HOUR_HEIGHT } from './layout.ts'
import {
  boundsOverlap,
  buildDayRange,
  eventTimeBounds,
  MAX_DURATION_MINUTES,
  type Bounds,
  type Plan,
  type PlanEvent,
} from './plan.ts'
import { addDays, daysBetween, MINUTES_PER_DAY, resolveEnd } from './time.ts'
import type { EventEdit } from './yamlEdits.ts'

const SNAP_MINUTES = 15

type DragMode = 'move' | 'start' | 'end'

type DragState = {
  plan: Plan
  event: PlanEvent
  mode: DragMode
  minutes: number
  days: number
}

function eventEndOffset(event: PlanEvent): number {
  return daysBetween(event.date, event.endDate) * MINUTES_PER_DAY + event.endMinutes
}

function originalBounds(event: PlanEvent): Bounds {
  return { start: event.startMinutes, end: eventEndOffset(event) }
}

function otherEventBounds(drag: DragState): Bounds[] {
  return drag.plan.events
    .filter((event) => event.id !== drag.event.id)
    .map((event) => eventTimeBounds(event, drag.event.date))
}

function resizedStart(drag: DragState, { start, end }: Bounds): Bounds {
  const earliest = Math.max(
    -Infinity,
    ...otherEventBounds(drag).filter((other) => other.end <= start).map((other) => other.end),
  )
  return { start: Math.max(Math.min(start + drag.minutes, end - SNAP_MINUTES), earliest), end }
}

function resizedEnd(drag: DragState, { start, end }: Bounds): Bounds {
  const latest = Math.min(
    start + MAX_DURATION_MINUTES,
    ...otherEventBounds(drag).filter((other) => other.start >= end).map((other) => other.start),
  )
  return { start, end: Math.min(Math.max(end + drag.minutes, start + SNAP_MINUTES), latest) }
}

function draggedBounds(drag: DragState): Bounds {
  const bounds = originalBounds(drag.event)
  if (drag.mode === 'start') return resizedStart(drag, bounds)
  if (drag.mode === 'end') return resizedEnd(drag, bounds)

  const shift = drag.minutes + drag.days * MINUTES_PER_DAY
  return { start: bounds.start + shift, end: bounds.end + shift }
}

function createsOverlap(drag: DragState): boolean {
  const before = originalBounds(drag.event)
  const after = draggedBounds(drag)
  return otherEventBounds(drag).some((other) => boundsOverlap(after, other) && !boundsOverlap(before, other))
}

export type DragStatus = 'valid' | 'blocked'

export type DragView = {
  id: string
  mode: DragMode
  status: DragStatus
}

export function dragViewOf(drag: DragState | null): DragView | null {
  if (!drag) return null
  return { id: drag.event.id, mode: drag.mode, status: createsOverlap(drag) ? 'blocked' : 'valid' }
}

function toEventEdit(drag: DragState): EventEdit {
  const { start, end } = draggedBounds(drag)
  const dayOffset = Math.floor(start / MINUTES_PER_DAY)

  return {
    index: drag.event.index,
    datetime: {
      date: addDays(drag.event.date, dayOffset),
      minutes: start - dayOffset * MINUTES_PER_DAY,
    },
    duration: drag.mode === 'move' ? drag.event.duration : end - start,
  }
}

function applyEditToEvent(event: PlanEvent, edit: EventEdit): PlanEvent {
  const { date, minutes } = edit.datetime
  const end = resolveEnd(date, minutes, edit.duration)

  return {
    ...event,
    date,
    startMinutes: minutes,
    endDate: end.date,
    endMinutes: end.minutes,
    duration: edit.duration,
  }
}

export function previewPlan(plan: Plan, drag: DragState | null): Plan {
  if (!drag) return plan

  const moved = applyEditToEvent(drag.event, toEventEdit(drag))
  const events = plan.events.map((event) => (event.id === moved.id ? moved : event))
  return { ...plan, events, days: buildDayRange(events, []) }
}

function snapMinutes(minutes: number): number {
  return Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES
}

function dragModeOf(target: EventTarget): DragMode {
  const mode = target instanceof Element && target.closest<HTMLElement>('[data-drag-mode]')?.dataset.dragMode
  return mode === 'start' || mode === 'end' ? mode : 'move'
}

export type DragStart = {
  event: PlanEvent
  pointer: ReactPointerEvent<HTMLElement>
}

type EventDrag = {
  drag: DragState | null
  startDrag: (start: DragStart) => void
}

function hasMoved(drag: DragState): boolean {
  return drag.minutes !== 0 || drag.days !== 0
}

type DragHandlers = {
  onCommit: (edit: EventEdit) => boolean
  onClick: (event: PlanEvent) => void
}

export function useEventDrag(plan: Plan, handlers: DragHandlers): EventDrag {
  const [drag, setDrag] = useState<DragState | null>(null)

  const startDrag = ({ event, pointer }: DragStart): void => {
    if (pointer.button !== 0) return
    pointer.preventDefault()

    const mode = dragModeOf(pointer.target)
    const columnWidth = pointer.currentTarget.parentElement!.getBoundingClientRect().width
    const origin = { x: pointer.clientX, y: pointer.clientY }
    let current: DragState = { plan, event, mode, minutes: 0, days: 0 }
    setDrag(current)

    const track = (move: PointerEvent): void => {
      const minutes = snapMinutes(((move.clientY - origin.y) / HOUR_HEIGHT) * 60)
      const days = mode === 'move' ? Math.round((move.clientX - origin.x) / columnWidth) : 0
      if (minutes === current.minutes && days === current.days) return
      current = { plan, event, mode, minutes, days }
      setDrag(current)
    }

    const release = (): void => {
      window.removeEventListener('pointermove', track)
      window.removeEventListener('pointerup', commit)
      window.removeEventListener('pointercancel', cancel)
    }

    const cancel = (): void => {
      release()
      setDrag(null)
    }

    const commit = (): void => {
      release()
      if (!hasMoved(current)) {
        setDrag(null)
        handlers.onClick(event)
        return
      }
      if (createsOverlap(current) || !handlers.onCommit(toEventEdit(current))) setDrag(null)
    }

    window.addEventListener('pointermove', track)
    window.addEventListener('pointerup', commit)
    window.addEventListener('pointercancel', cancel)
  }

  return { drag: drag?.plan === plan ? drag : null, startDrag }
}
