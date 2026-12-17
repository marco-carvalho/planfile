import { describe, expect, test } from 'vitest'
import { buildLayout, type CalendarLayout } from './layout.ts'
import { parsePlan } from './plan.ts'

type Placement = { title: string; start: number; end: number; column: number; columnCount: number }

function layoutOf(source: string): CalendarLayout {
  const { plan } = parsePlan(source)
  if (!plan) throw new Error('Expected a plan')
  return buildLayout(plan.events, plan.days)
}

function placements(layout: CalendarLayout, dayIndex: number): Placement[] {
  return layout.days[dayIndex]!.segments.map(({ event, start, end, column, columnCount }) => ({
    title: event.title,
    start,
    end,
    column,
    columnCount,
  }))
}

describe('buildLayout', () => {
  test('packs overlapping events into columns and reuses freed ones', () => {
    const layout = layoutOf(`events:
  - { title: A, datetime: "2026-01-05 08:00", duration: 120 }
  - { title: B, datetime: "2026-01-05 08:00", duration: 60 }
  - { title: C, datetime: "2026-01-05 09:00", duration: 60 }
  - { title: D, datetime: "2026-01-05 08:00", duration: 60 }
  - { title: E, datetime: "2026-01-05 13:00", duration: 30 }
`)

    expect(placements(layout, 0)).toEqual([
      { title: 'A', start: 480, end: 600, column: 0, columnCount: 3 },
      { title: 'B', start: 480, end: 540, column: 1, columnCount: 3 },
      { title: 'D', start: 480, end: 540, column: 2, columnCount: 3 },
      { title: 'C', start: 540, end: 600, column: 1, columnCount: 3 },
      { title: 'E', start: 780, end: 810, column: 0, columnCount: 1 },
    ])
    expect(layout).toMatchObject({ startHour: 8, endHour: 14 })
  })

  test('splits events that cross midnight into one segment per day', () => {
    const layout = layoutOf('events:\n  - { title: Sleep, datetime: "2026-01-05 22:00", duration: 600 }\n')

    expect(layout.days.map((day) => day.segments.map(({ key, start, end, continuesBefore, continuesAfter }) => ({
      key,
      start,
      end,
      continuesBefore,
      continuesAfter,
    })))).toEqual([
      [{ key: 'event-0-2026-01-05', start: 1320, end: 1440, continuesBefore: false, continuesAfter: true }],
      [{ key: 'event-0-2026-01-06', start: 0, end: 480, continuesBefore: true, continuesAfter: false }],
    ])
    expect(layout).toMatchObject({ startHour: 0, endHour: 24 })
  })

  test('skips events that start after the last visible day', () => {
    const layout = layoutOf(`events:
  - { title: A, datetime: "2026-01-01 10:00" }
  - { title: B, datetime: "2026-07-01 10:00" }
`)

    expect(layout.days).toHaveLength(120)
    expect(layout.days.flatMap((day) => day.segments).map((segment) => segment.event.title)).toEqual(['A'])
  })

  test('shows working hours when there is nothing to lay out', () => {
    expect(buildLayout([], [])).toEqual({ days: [], startHour: 8, endHour: 20 })
  })
})
