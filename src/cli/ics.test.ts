import { describe, expect, test } from 'vitest'
import { parsePlan, type Plan } from '../plan.ts'
import { escapeIcsText, foldIcsLine, planToIcs } from './ics.ts'
import { SMALL_PLAN } from './testing/cli.ts'

const NOW = new Date('2026-12-17T16:33:05.123Z')

function planOf(source: string): Plan {
  return parsePlan(source).plan!
}

function physicalLines(ics: string): string[] {
  return ics.split('\r\n').slice(0, -1)
}

function unfold(ics: string): string {
  return ics.replaceAll('\r\n ', '')
}

describe('planToIcs', () => {
  test('writes an RFC 5545 calendar with floating local times', () => {
    expect(planToIcs(planOf(SMALL_PLAN), NOW)).toBe(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//marco-carvalho//planfile//EN',
        'CALSCALE:GREGORIAN',
        'X-WR-CALNAME:Lima weekend',
        'BEGIN:VEVENT',
        'UID:f6222f16a7ac7af37e902f9d1342103f@planfile',
        'DTSTAMP:20261217T163305Z',
        'DTSTART:20260821T223000',
        'DTEND:20260822T000000',
        'SUMMARY:Flight\\, LA2414',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:a09dba8cb8d4704383b58b2a6fdae568@planfile',
        'DTSTAMP:20261217T163305Z',
        'DTSTART:20260822T130000',
        'DTEND:20260822T140000',
        'SUMMARY:Ceviche\\; at Isolina',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    )
  })

  test('keeps UIDs stable across runs and distinct between events', () => {
    const first = planToIcs(planOf(SMALL_PLAN), NOW)
    const second = planToIcs(planOf(SMALL_PLAN), new Date('2027-01-01T00:00:00Z'))
    const moved = planToIcs(planOf(SMALL_PLAN.replace('2026-08-22 13:00', '2026-08-22 13:30')), NOW)
    const uids = (ics: string): string[] => ics.match(/^UID:.*$/gm)!

    expect(uids(second)).toEqual(uids(first))
    expect(new Set(uids(first)).size).toBe(2)
    expect(uids(moved)[0]).toBe(uids(first)[0])
    expect(uids(moved)[1]).not.toBe(uids(first)[1])
  })

  test('ends an event that runs to midnight on the next day', () => {
    const ics = planToIcs(planOf('events:\n  - { title: Late, datetime: "2026-01-05 23:30" }\n'), NOW)

    expect(ics).toContain('DTSTART:20260105T233000\r\nDTEND:20260106T000000\r\n')
  })

  test('keeps multi-day events on their real end date', () => {
    const ics = planToIcs(planOf('events:\n  - { title: Sleep, datetime: "2026-01-05 22:00", duration: 2000 }\n'), NOW)

    expect(ics).toContain('DTSTART:20260105T220000\r\nDTEND:20260107T072000\r\n')
  })

  test('falls back to "Untitled" as the calendar name like the site', () => {
    expect(planToIcs(planOf('events:\n  - { title: A, datetime: "2026-01-05 10:00" }\n'), NOW)).toContain(
      '\r\nX-WR-CALNAME:Untitled\r\n',
    )
  })
})

describe('escapeIcsText', () => {
  test.each([
    { text: 'plain text', escaped: 'plain text' },
    { text: 'a\\b', escaped: 'a\\\\b' },
    { text: 'a;b,c', escaped: 'a\\;b\\,c' },
    { text: 'one\ntwo\r\nthree\rfour', escaped: 'one\\ntwo\\nthree\\nfour' },
    { text: 'C:\\trip; day 1, 2\n', escaped: 'C:\\\\trip\\; day 1\\, 2\\n' },
  ])('escapes $text', ({ text, escaped }) => {
    expect(escapeIcsText(text)).toBe(escaped)
  })

  test('escapes titles that YAML turns into multi-line text', () => {
    const ics = planToIcs(planOf('title: "Lima\\\\Cusco"\nevents:\n  - { title: "Day 1\\nDay 2", datetime: "2026-01-05 10:00" }\n'), NOW)

    expect(ics).toContain('\r\nX-WR-CALNAME:Lima\\\\Cusco\r\n')
    expect(ics).toContain('\r\nSUMMARY:Day 1\\nDay 2\r\n')
  })
})

describe('foldIcsLine', () => {
  test('leaves lines of up to 75 octets alone', () => {
    const line = `SUMMARY:${'x'.repeat(67)}`

    expect(line).toHaveLength(75)
    expect(foldIcsLine(line)).toBe(line)
  })

  test('folds long lines at 75 octets with a space on each continuation line', () => {
    const line = `SUMMARY:${'abcdefghij'.repeat(20)}`
    const folded = foldIcsLine(line)
    const parts = folded.split('\r\n')

    expect(parts.map((part) => part.length)).toEqual([75, 75, 60])
    expect(parts.slice(1).every((part) => part.startsWith(' '))).toBe(true)
    expect(unfold(folded)).toBe(line)
  })

  test.each([
    { name: 'two-octet', glyph: 'é' },
    { name: 'three-octet', glyph: '€' },
    { name: 'four-octet', glyph: '🛫' },
  ])('never splits a $name UTF-8 character', ({ glyph }) => {
    const line = `SUMMARY:${glyph.repeat(60)} ${glyph.repeat(60)}`
    const folded = foldIcsLine(line)
    const parts = folded.split('\r\n')
    const octets = parts.map((part) => Buffer.byteLength(part))

    expect(parts.length).toBeGreaterThan(2)
    expect(Math.max(...octets)).toBeLessThanOrEqual(75)
    expect(octets.slice(0, -1).every((size) => size > 75 - Buffer.byteLength(glyph))).toBe(true)
    expect(parts.every((part) => Buffer.from(part).toString('utf8') === part)).toBe(true)
    expect(unfold(folded)).toBe(line)
  })

  test('folds every line of a calendar with long multi-byte titles', () => {
    const title = 'Café à Miraflores 🍽️ com vista para o Pacífico, reserva confirmada; levar passaporte'
    const ics = planToIcs(planOf(`title: "${title}"\nevents:\n  - { title: "${title}", datetime: "2026-01-05 10:00" }\n`), NOW)

    expect(physicalLines(ics).every((line) => Buffer.byteLength(line) <= 75)).toBe(true)
    expect(unfold(ics)).toContain(`\r\nSUMMARY:${escapeIcsText(title)}\r\n`)
    expect(unfold(ics)).toContain(`\r\nX-WR-CALNAME:${escapeIcsText(title)}\r\n`)
  })
})
