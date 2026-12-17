import { createHash } from 'node:crypto'
import type { Plan, PlanEvent } from '../plan.ts'
import { addDays, formatMinutes, MINUTES_PER_DAY } from '../time.ts'

const PRODUCT_ID = '-//marco-carvalho//planfile//EN'
const MAX_LINE_OCTETS = 75
const LINE_BREAK = '\r\n'

const TEXT_ESCAPES: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  ';': '\\;',
  ',': '\\,',
  '\r\n': '\\n',
  '\r': '\\n',
  '\n': '\\n',
}

export function escapeIcsText(text: string): string {
  return text.replace(/\r\n|[\\;,\r\n]/g, (match) => TEXT_ESCAPES[match]!)
}

export function foldIcsLine(line: string): string {
  const segments = ['']
  let octets = 0
  for (const glyph of line) {
    const size = Buffer.byteLength(glyph)
    const limit = segments.length === 1 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1
    if (octets + size > limit) {
      segments.push('')
      octets = 0
    }
    segments[segments.length - 1] += glyph
    octets += size
  }
  return segments.join(`${LINE_BREAK} `)
}

function floatingDateTime(date: string, minutes: number): string {
  const day = addDays(date, Math.floor(minutes / MINUTES_PER_DAY))
  return `${day.replaceAll('-', '')}T${formatMinutes(minutes).replace(':', '')}00`
}

function utcStamp(now: Date): string {
  return now.toISOString().replace(/\.\d{3}/, '').replace(/[-:]/g, '')
}

function eventUid(plan: Plan, event: PlanEvent): string {
  const key = JSON.stringify([plan.title, event.title, event.date, event.startMinutes])
  return `${createHash('sha256').update(key).digest('hex').slice(0, 32)}@planfile`
}

function eventLines(plan: Plan, event: PlanEvent, stamp: string): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${eventUid(plan, event)}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${floatingDateTime(event.date, event.startMinutes)}`,
    `DTEND:${floatingDateTime(event.endDate, event.endMinutes)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    'END:VEVENT',
  ]
}

export function planToIcs(plan: Plan, now: Date): string {
  const stamp = utcStamp(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODUCT_ID}`,
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(plan.title)}`,
    ...plan.events.flatMap((event) => eventLines(plan, event, stamp)),
    'END:VCALENDAR',
  ]
  return lines.map((line) => `${foldIcsLine(line)}${LINE_BREAK}`).join('')
}
