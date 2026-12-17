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
    { shape: 'flow', item: '{ title: A, datetime: "2026-01-05 08:00" }' },
    { shape: 'block', item: 'title: A\n    datetime: 2026-01-05 08:00 # booked' },
    { shape: 'anchored', item: '&a { title: A, datetime: "2026-01-05 08:00" }' },
    { shape: 'commented', item: '# first\n    title: A\n    datetime: 2026-01-05 08:00' },
  ])('leaves an empty list when the only $shape event goes', ({ item }) => {
    expect(removeEvent(`title: Solo\nevents:\n  - ${item}\n`, 0)).toBe('title: Solo\nevents:\n  []\n')
  })

  const before = 'title: Mixed # plan\n\nevents:\n  # morning\n  - { title: A, datetime: "2026-01-05 08:00" }\n'
  const after = '  - title: C\n    datetime: 2026-01-05 18:00 # booked\n\nnotes: keep me\n'

  test.each([
    { shape: 'a one-line event', item: '  - { title: B, datetime: "2026-01-05 10:00" }\n' },
    { shape: 'a one-line anchored event', item: '  - &b { title: B, datetime: "2026-01-05 10:00" }\n' },
    { shape: 'a tagged and anchored event', item: '  - !!map &b { title: B, datetime: "2026-01-05 10:00" }\n' },
    { shape: 'a multi-line anchored event', item: '  - &b\n    title: B\n    datetime: 2026-01-05 10:00\n' },
    {
      shape: 'a flow event after a comment on its dash line',
      item: '  - # note\n    { title: B, datetime: "2026-01-05 10:00" }\n',
    },
    {
      shape: 'a block event after a comment on its dash line',
      item: '  - # note\n    title: B\n    datetime: 2026-01-05 10:00 # booked\n',
    },
    {
      shape: 'an anchored event with a comment on its dash line',
      item: '  - &b # note\n    title: B\n    datetime: 2026-01-05 10:00\n',
    },
  ])('removes $shape and keeps the rest of the document byte for byte', ({ item }) => {
    expect(removeEvent(`${before}${item}${after}`, 1)).toBe(`${before}${after}`)
  })

  test('removes the last line of a file without a trailing newline', () => {
    const source =
      'events:\n  - { title: A, datetime: "2026-01-05 08:00" }\n  - &b { title: B, datetime: "2026-01-05 10:00" }'

    expect(removeEvent(source, 1)).toBe('events:\n  - { title: A, datetime: "2026-01-05 08:00" }\n')
  })

  test('finds the right event when comments sit between and after the items', () => {
    const source = 'events:\n  - &a { title: A, datetime: "2026-01-05 08:00" }\n# lunch\n  - # note\n    title: B\n    datetime: 2026-01-05 12:00\n  # end\n'

    expect(removeEvent(source, 1)).toBe('events:\n  - &a { title: A, datetime: "2026-01-05 08:00" }\n# lunch\n  # end\n')
  })

  test('rewrites a flow sequence without the event', () => {
    const source =
      'events: [ { title: A, datetime: "2026-01-05 08:00" }, { title: B, datetime: "2026-01-05 10:00" } ]\n'

    expect(removeEvent(source, 0)).toBe('events: [ { title: B, datetime: "2026-01-05 10:00" } ]\n')
  })

  test.each([
    {
      name: 'an alias inside the event itself',
      index: 0,
      source: 'events:\n  - { title: &t A, datetime: "2026-01-05 08:00", label: *t }\n  - { title: B, datetime: "2026-01-05 10:00" }\n',
      expected: 'events:\n  - { title: B, datetime: "2026-01-05 10:00" }\n',
    },
    {
      name: 'an alias to another event',
      index: 1,
      source: 'events:\n  - &a { title: A, datetime: "2026-01-05 08:00" }\n  - &b { title: B, datetime: "2026-01-05 10:00" }\nfavorite: *a\n',
      expected: 'events:\n  - &a { title: A, datetime: "2026-01-05 08:00" }\nfavorite: *a\n',
    },
    {
      name: 'an alias to a later anchor with the same name',
      index: 0,
      source: 'events:\n  - &x { title: A, datetime: "2026-01-05 08:00" }\n  - &x { title: B, datetime: "2026-01-05 10:00" }\nfavorite: *x\n',
      expected: 'events:\n  - &x { title: B, datetime: "2026-01-05 10:00" }\nfavorite: *x\n',
    },
  ])('removes an event despite $name', ({ source, index, expected }) => {
    expect(removeEvent(source, index)).toBe(expected)
  })

  test.each([
    { name: 'invalid YAML', source: 'events: [', index: 0 },
    { name: 'events that are not a list', source: 'events: 5', index: 0 },
    { name: 'a missing event', source: 'events:\n  - { title: A, datetime: "2026-01-05 08:00" }\n', index: 1 },
    {
      name: 'an anchored event used by an alias elsewhere',
      source: 'events:\n  - &a { title: A, datetime: "2026-01-05 08:00" }\n  - { title: B, datetime: "2026-01-05 10:00" }\nfavorite: *a\n',
      index: 0,
    },
    {
      name: 'an event whose title is used by an alias in another event',
      source: 'events:\n  - { title: &t A, datetime: "2026-01-05 08:00" }\n  - { title: *t, datetime: "2026-01-05 10:00" }\n',
      index: 0,
    },
    {
      name: 'an anchored event of a flow sequence used by an alias elsewhere',
      source: 'events: [ &a { title: A, datetime: "2026-01-05 08:00" }, { title: B, datetime: "2026-01-05 10:00" } ]\nfavorite: *a\n',
      index: 0,
    },
  ])('keeps $name', ({ source, index }) => {
    expect(removeEvent(source, index)).toBeNull()
  })
})
