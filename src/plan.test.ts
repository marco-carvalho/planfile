import { describe, expect, test } from 'vitest'
import { parsePlan, type Plan } from './plan.ts'

function messages(source: string): string[] {
  return parsePlan(source).issues.map((issue) => issue.message)
}

function planOf(source: string): Plan {
  const { plan } = parsePlan(source)
  if (!plan) throw new Error('Expected a plan')
  return plan
}

function hourlyEvents(count: number): string {
  return Array.from({ length: count }, (_, index) => {
    const datetime = new Date(Date.UTC(2026, 0, 1) + index * 3_600_000).toISOString().slice(0, 16)
    return `  - { title: "Event ${index + 1}", datetime: "${datetime}", duration: 30 }`
  }).join('\n')
}

describe('parsePlan', () => {
  test('rejects documents above the size limit', () => {
    const source = `events: []\n#${'x'.repeat(200_000)}`

    expect(parsePlan(source)).toEqual({
      plan: null,
      issues: [{ message: `The document has ${source.length} characters and exceeds the limit of 200000.` }],
    })
  })

  test('treats a blank document as no plan without issues', () => {
    expect(parsePlan(' \n\t')).toEqual({ plan: null, issues: [] })
  })

  test('reports YAML syntax errors with their line', () => {
    expect(parsePlan('title: x\nevents: [\n')).toEqual({
      plan: null,
      issues: [
        {
          message: expect.stringContaining('Flow sequence in block collection must be sufficiently indented'),
          line: 3,
        },
      ],
    })
  })

  test('stops alias expansion bombs without a line', () => {
    const source = [
      'a: &a [x, x, x, x, x, x, x, x, x, x]',
      'b: &b [*a, *a, *a, *a, *a, *a, *a, *a, *a, *a]',
      'c: &c [*b, *b, *b, *b, *b, *b, *b, *b, *b, *b]',
      'events: []',
    ].join('\n')

    expect(parsePlan(source)).toEqual({
      plan: null,
      issues: [{ message: 'Excessive alias count indicates a resource exhaustion attack', line: undefined }],
    })
  })

  test.each(['just text', '# only a comment', '- a\n- b'])('requires a YAML map: %j', (source) => {
    expect(parsePlan(source)).toEqual({
      plan: null,
      issues: [{ message: 'The document must be a YAML map with an "events" key.' }],
    })
  })

  test.each(['title: x', 'events: 5', 'events: { a: 1 }'])('requires an events list: %j', (source) => {
    expect(parsePlan(source)).toEqual({
      plan: null,
      issues: [{ message: 'The "events" key is required and must be a list.' }],
    })
  })

  test('ignores events beyond the limit', () => {
    const { plan, issues } = parsePlan(`events:\n${hourlyEvents(801)}\n`)

    expect(issues.map((issue) => issue.message)).toEqual([
      'The list has 801 events and exceeds the limit of 800; the extra ones were ignored.',
    ])
    expect(plan?.events).toHaveLength(800)
    expect(plan?.events.at(-1)?.title).toBe('Event 800')
  })

  test('reports every invalid field of every event', () => {
    expect(
      messages(`events:
  - 5
  - { datetime: "2026-01-05 10:00" }
  - { title: "   ", datetime: "2026-01-05 10:00" }
  - { title: A, datetime: "tomorrow" }
  - { title: B, datetime: "2026-02-30 10:00" }
  - { title: C, datetime: "2026-01-05 24:00" }
  - { title: D, datetime: 1700000000 }
  - { title: E, datetime: "2026-01-05 10:00", duration: 0.4 }
  - { title: F, datetime: "2026-01-05 10:00", duration: "90" }
  - { title: G, datetime: "2026-01-05 10:00", duration: 172801 }
`),
    ).toEqual([
      'event #1: Invalid input: expected object, received number.',
      'event #2 ("title"): is required.',
      'event #3 ("title"): is required.',
      'event #4 ("datetime"): must use the YYYY-MM-DD HH:MM format.',
      'event #5 ("datetime"): invalid datetime.',
      'event #6 ("datetime"): invalid datetime.',
      'event #7 ("datetime"): must use the YYYY-MM-DD HH:MM format.',
      'event #8 ("duration"): must be a number of minutes, such as 90.',
      'event #9 ("duration"): must be a number of minutes, such as 90.',
      'event #10 ("duration"): must be a number of minutes, such as 90.',
    ])
  })

  test.each([
    { datetime: '"2026-02-30 10:00"', message: 'invalid datetime' },
    { datetime: '"2026-13-01 10:00"', message: 'invalid datetime' },
    { datetime: '"2026-01-05 24:00"', message: 'invalid datetime' },
    { datetime: '"2026-01-05 10:60"', message: 'invalid datetime' },
    { datetime: '"2026-1-5 10:00"', message: 'must use the YYYY-MM-DD HH:MM format' },
    { datetime: '"2026-01-05 10:00:00"', message: 'must use the YYYY-MM-DD HH:MM format' },
    { datetime: '"2026-01-05 1000"', message: 'must use the YYYY-MM-DD HH:MM format' },
    { datetime: '"tomorrow"', message: 'must use the YYYY-MM-DD HH:MM format' },
    { datetime: 'true', message: 'must use the YYYY-MM-DD HH:MM format' },
  ])('reports $datetime as "$message"', ({ datetime, message }) => {
    expect(messages(`events:\n  - { title: A, datetime: ${datetime} }\n`)).toEqual([
      `event #1 ("datetime"): ${message}.`,
    ])
  })

  test('accepts a datetime surrounded by spaces and a single-digit hour', () => {
    const plan = planOf('events:\n  - { title: A, datetime: "  2026-01-05 9:05  " }\n')

    expect(plan.events).toEqual([expect.objectContaining({ date: '2026-01-05', startMinutes: 545 })])
  })

  test('reads YAML 1.1 timestamps as datetimes', () => {
    const plan = planOf('%YAML 1.1\n---\nevents:\n  - { title: Lunch, datetime: 2026-01-05 12:30:00 }\n')

    expect(plan.events).toEqual([
      expect.objectContaining({ date: '2026-01-05', endDate: '2026-01-05', startMinutes: 750, endMinutes: 810 }),
    ])
  })

  test('normalizes titles, durations and colors', () => {
    const plan = planOf(`title: 2026
events:
  - { title: 42, datetime: "2026-01-05T09:05", duration: 29.6, color: purple }
  - { title: "  ${'x'.repeat(310)}  ", datetime: "2026-01-05 23:30" }
  - { title: Late, datetime: "2026-01-06 23:00", duration: 90, color: teal }
`)

    expect(plan.title).toBe('2026')
    expect(plan.events).toEqual([
      {
        id: 'event-0',
        index: 0,
        title: '42',
        date: '2026-01-05',
        endDate: '2026-01-05',
        startMinutes: 545,
        endMinutes: 575,
        duration: 30,
        color: 'indigo',
      },
      expect.objectContaining({ title: 'x'.repeat(300), endDate: '2026-01-05', endMinutes: 1440, color: 'indigo' }),
      expect.objectContaining({ date: '2026-01-06', endDate: '2026-01-07', endMinutes: 30, color: 'teal' }),
    ])
  })

  test.each(['events: []', 'title: "   "\nevents: []', 'title: [a]\nevents: []'])(
    'falls back to "Untitled": %j',
    (source) => {
      expect(planOf(source).title).toBe('Untitled')
    },
  )

  test('reports overlapping events', () => {
    expect(
      messages(`events:
  - { title: A, datetime: "2026-01-05 08:00", duration: 120 }
  - { title: B, datetime: "2026-01-05 09:00" }
  - { title: C, datetime: "2026-01-05 10:00" }
  - { title: D, datetime: "2026-01-04 23:00", duration: 600 }
`),
    ).toEqual([
      'event #1 ("A") overlaps event #2 ("B").',
      'event #1 ("A") overlaps event #4 ("D").',
    ])
  })

  test('builds the day range from the earliest start to the latest end', () => {
    const plan = planOf(`events:
  - { title: A, datetime: "2026-01-07 10:00" }
  - { title: B, datetime: "2026-01-05 22:00", duration: 600 }
  - { title: C, datetime: "2026-01-06 10:00" }
`)

    expect(plan.days).toEqual(['2026-01-05', '2026-01-06', '2026-01-07'])
  })

  test('limits the day range to 120 days', () => {
    const { plan, issues } = parsePlan(`events:
  - { title: A, datetime: "2026-01-01 10:00" }
  - { title: B, datetime: "2026-07-01 10:00" }
`)

    expect(issues).toEqual([{ message: 'A range of 182 days exceeds the limit of 120; showing the first 120.' }])
    expect(plan?.days).toHaveLength(120)
    expect(plan?.days.at(-1)).toBe('2026-04-30')
  })
})
