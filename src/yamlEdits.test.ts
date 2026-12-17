import { describe, expect, test } from 'vitest'
import { applyEventEdit, removeEvent, type EventEdit } from './yamlEdits.ts'

function editAt(index: number, date: string, minutes: number, duration?: number): EventEdit {
  return { index, datetime: { date, minutes }, duration }
}

describe('applyEventEdit', () => {
  test('rewrites each datetime in its own quoting style', () => {
    const source = `events:
  - { title: A, datetime: "2026-01-05 08:00" }
  - { title: B, datetime: '2026-01-05 10:00' }
  - { title: C, datetime: 2026-01-05 12:00 }
`

    const edited = [0, 1, 2].reduce<string>(
      (text, index) => applyEventEdit(text, editAt(index, '2026-01-06', 9 * 60 + 15))!,
      source,
    )

    expect(edited).toBe(`events:
  - { title: A, datetime: "2026-01-06 09:15" }
  - { title: B, datetime: '2026-01-06 09:15' }
  - { title: C, datetime: 2026-01-06 09:15 }
`)
  })

  test('updates an existing duration', () => {
    const source = 'events:\n  - { title: A, datetime: "2026-01-05 08:00", duration: 60 }\n'

    expect(applyEventEdit(source, editAt(0, '2026-01-05', 7 * 60, 120))).toBe(
      'events:\n  - { title: A, datetime: "2026-01-05 07:00", duration: 120 }\n',
    )
  })

  test('adds a duration under the datetime of a block map at the end of the file', () => {
    const source = 'events:\n  - title: Walk\n    datetime: 2026-01-05 10:00'

    expect(applyEventEdit(source, editAt(0, '2026-01-05', 11 * 60, 90))).toBe(
      'events:\n  - title: Walk\n    datetime: 2026-01-05 11:00\n    duration: 90',
    )
  })

  test.each([
    { name: 'invalid YAML', source: 'events: [', index: 0 },
    { name: 'events that are not a list', source: 'events: 5', index: 0 },
    { name: 'a missing event', source: 'events:\n  - { title: A, datetime: "2026-01-05 08:00" }\n', index: 1 },
    {
      name: 'an event written as an alias',
      source: 'base: &base { title: A, datetime: "2026-01-05 08:00" }\nevents:\n  - *base\n',
      index: 0,
    },
    { name: 'an event without datetime', source: 'events:\n  - { title: A }\n', index: 0 },
    {
      name: 'a datetime written as an alias',
      source: 'at: &at "2026-01-05 08:00"\nevents:\n  - { title: A, datetime: *at }\n',
      index: 0,
    },
    {
      name: 'a datetime written as a block scalar',
      source: 'events:\n  - title: A\n    datetime: >\n      2026-01-05 08:00\n',
      index: 0,
    },
    {
      name: 'a duration written as an alias',
      source: 'long: &long 90\nevents:\n  - { title: A, datetime: "2026-01-05 08:00", duration: *long }\n',
      index: 0,
    },
  ])('gives up on $name', ({ source, index }) => {
    expect(applyEventEdit(source, editAt(index, '2026-01-06', 600, 30))).toBeNull()
  })
})

describe('removeEvent', () => {
  test.each([
    { style: 'flow', item: '{ title: A, datetime: "2026-01-05 08:00" }' },
    { style: 'block', item: 'title: A\n    datetime: 2026-01-05 08:00 # booked' },
  ])('leaves an empty list when the only $style event goes', ({ item }) => {
    expect(removeEvent(`title: Solo\nevents:\n  - ${item}\n`, 0)).toBe('title: Solo\nevents:\n  []\n')
  })

  test('removes the last line of a file without a trailing newline', () => {
    const source =
      'events:\n  - { title: A, datetime: "2026-01-05 08:00" }\n  - { title: B, datetime: "2026-01-05 10:00" }'

    expect(removeEvent(source, 1)).toBe('events:\n  - { title: A, datetime: "2026-01-05 08:00" }\n')
  })

  test('rewrites a flow sequence without the event', () => {
    const source =
      'events: [ { title: A, datetime: "2026-01-05 08:00" }, { title: B, datetime: "2026-01-05 10:00" } ]\n'

    expect(removeEvent(source, 0)).toBe('events: [ { title: B, datetime: "2026-01-05 10:00" } ]\n')
  })

  test.each([
    { name: 'invalid YAML', source: 'events: [', index: 0 },
    { name: 'events that are not a list', source: 'events: 5', index: 0 },
    { name: 'a missing event', source: 'events:\n  - { title: A, datetime: "2026-01-05 08:00" }\n', index: 1 },
    {
      name: 'an anchored event',
      source: 'events:\n  - &a { title: A, datetime: "2026-01-05 08:00" }\n  - { title: B, datetime: "2026-01-05 10:00" }\n',
      index: 0,
    },
    {
      name: 'an event after a comment on its dash line',
      source: 'events:\n  - # first\n    title: A\n    datetime: 2026-01-05 08:00\n  - { title: B, datetime: "2026-01-05 10:00" }\n',
      index: 0,
    },
  ])('gives up on $name', ({ source, index }) => {
    expect(removeEvent(source, index)).toBeNull()
  })
})
