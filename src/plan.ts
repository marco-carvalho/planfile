import { parse as parseYaml } from 'yaml'
import { z } from 'zod'
import {
  addDays,
  daysBetween,
  formatMinutes,
  MINUTES_PER_DAY,
  resolveEnd,
  toIsoDate,
  type Moment,
} from './time.ts'

export const MAX_SOURCE_LENGTH = 200_000
const MAX_EVENTS = 800
const MAX_TEXT_LENGTH = 300
const MAX_DAYS = 120

export const MAX_DURATION_MINUTES = MAX_DAYS * MINUTES_PER_DAY

export const PALETTE = {
  violet: { bg: 'bg-violet-200', border: 'border-violet-400', text: 'text-violet-900' },
  indigo: { bg: 'bg-indigo-200', border: 'border-indigo-400', text: 'text-indigo-900' },
  cyan: { bg: 'bg-cyan-200', border: 'border-cyan-400', text: 'text-cyan-900' },
  teal: { bg: 'bg-teal-200', border: 'border-teal-400', text: 'text-teal-900' },
  green: { bg: 'bg-green-200', border: 'border-green-400', text: 'text-green-900' },
  lime: { bg: 'bg-lime-200', border: 'border-lime-400', text: 'text-lime-900' },
  yellow: { bg: 'bg-yellow-200', border: 'border-yellow-400', text: 'text-yellow-900' },
  orange: { bg: 'bg-orange-200', border: 'border-orange-400', text: 'text-orange-900' },
  red: { bg: 'bg-red-200', border: 'border-red-400', text: 'text-red-900' },
  pink: { bg: 'bg-pink-200', border: 'border-pink-400', text: 'text-pink-900' },
  slate: { bg: 'bg-slate-200', border: 'border-slate-400', text: 'text-slate-900' },
} as const

type ColorName = keyof typeof PALETTE

const COLOR_NAMES = Object.keys(PALETTE) as [ColorName, ...ColorName[]]
const DEFAULT_COLOR: ColorName = 'indigo'
const colorSchema = z.enum(COLOR_NAMES)

export type PlanEvent = z.infer<typeof eventSchema> & { id: string; index: number }

export type Plan = {
  title: string
  days: string[]
  events: PlanEvent[]
}

export type Issue = {
  message: string
  line?: number
}

export type Bounds = { start: number; end: number }

const DATETIME_PATTERN = /^(\d{4}-\d{2}-\d{2})[ tT](\d{1,2}):(\d{2})$/

const textSchema = z
  .union([z.string(), z.number().finite()], { error: 'is required' })
  .transform((value) => String(value).trim().slice(0, MAX_TEXT_LENGTH))
  .refine((value) => value.length > 0, 'is required')

const isoDateSchema = z.iso.date()

const DATETIME_FORMAT_ERROR = 'must use the YYYY-MM-DD HH:MM format'

function momentFromDate(value: Date): Moment {
  return { date: toIsoDate(value), minutes: value.getUTCHours() * 60 + value.getUTCMinutes() }
}

function momentFromText(text: string, ctx: z.RefinementCtx): Moment {
  const match = DATETIME_PATTERN.exec(text.trim())
  if (!match) {
    ctx.addIssue({ code: 'custom', message: DATETIME_FORMAT_ERROR })
    return z.NEVER
  }
  const date = isoDateSchema.safeParse(match[1])
  const hours = Number(match[2])
  const minutes = Number(match[3])
  if (!date.success || hours > 23 || minutes > 59) {
    ctx.addIssue({ code: 'custom', message: 'invalid datetime' })
    return z.NEVER
  }
  return { date: date.data, minutes: hours * 60 + minutes }
}

const momentSchema = z
  .union([z.date(), z.string()], { error: DATETIME_FORMAT_ERROR })
  .transform((value, ctx): Moment => (value instanceof Date ? momentFromDate(value) : momentFromText(value, ctx)))

const DURATION_ERROR = 'must be a number of minutes, such as 90'

const durationSchema = z
  .number({ error: DURATION_ERROR })
  .finite()
  .transform((value) => Math.round(value))
  .refine((value) => value > 0 && value <= MAX_DURATION_MINUTES, DURATION_ERROR)

const documentSchema = z.object({
  title: z.unknown().optional(),
  events: z.array(z.unknown()),
})

export function planSummary(plan: Plan | null): string {
  const eventCount = plan?.events.length ?? 0
  const eventLabel = eventCount === 1 ? '1 event' : `${eventCount} events`
  const dayCount = plan?.days.length ?? 0
  if (dayCount === 0) return eventLabel
  return `${eventLabel} · ${dayCount} ${dayCount === 1 ? 'day' : 'days'}`
}

function softText(value: unknown): string | undefined {
  const parsed = textSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function formatRange(event: PlanEvent): string {
  return `${formatMinutes(event.startMinutes)} - ${formatMinutes(event.endMinutes)}`
}

const eventSchema = z
  .object({
    title: textSchema,
    datetime: momentSchema,
    duration: durationSchema.optional(),
    color: colorSchema.catch(DEFAULT_COLOR).default(DEFAULT_COLOR),
  })
  .transform((raw) => {
    const { date, minutes: startMinutes } = raw.datetime
    const end = resolveEnd(date, startMinutes, raw.duration)

    return {
      title: raw.title,
      date,
      endDate: end.date,
      startMinutes,
      endMinutes: end.minutes,
      duration: raw.duration,
      color: raw.color,
    }
  })

export function eventTimeBounds(event: PlanEvent, origin: string): Bounds {
  return {
    start: daysBetween(origin, event.date) * MINUTES_PER_DAY + event.startMinutes,
    end: daysBetween(origin, event.endDate) * MINUTES_PER_DAY + event.endMinutes,
  }
}

export function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return a.start < b.end && b.start < a.end
}

function eventsOverlap(a: PlanEvent, b: PlanEvent): boolean {
  const origin = [a.date, b.date, a.endDate, b.endDate].sort()[0]!
  return boundsOverlap(eventTimeBounds(a, origin), eventTimeBounds(b, origin))
}

function findEventOverlapIssues(events: PlanEvent[]): Issue[] {
  const issues: Issue[] = []

  for (let i = 0; i < events.length; i += 1) {
    for (let j = i + 1; j < events.length; j += 1) {
      const first = events[i]!
      const second = events[j]!
      if (!eventsOverlap(first, second)) continue

      issues.push({
        message: `event #${i + 1} ("${first.title}") overlaps event #${j + 1} ("${second.title}").`,
      })
    }
  }

  return issues
}

export function buildDayRange(events: PlanEvent[], issues: Issue[]): string[] {
  let first: string | null = null
  let last: string | null = null

  for (const event of events) {
    if (!first || event.date < first) first = event.date
    if (!last || event.endDate > last) last = event.endDate
  }

  if (!first || !last) return []

  const total = daysBetween(first, last) + 1
  if (total > MAX_DAYS) {
    issues.push({
      message: `A range of ${total} days exceeds the limit of ${MAX_DAYS}; showing the first ${MAX_DAYS}.`,
    })
  }

  const days: string[] = []
  for (let i = 0; i < Math.min(total, MAX_DAYS); i += 1) {
    days.push(addDays(first, i))
  }
  return days
}

function readYamlDocument(source: string): { document?: unknown; issue?: Issue } {
  try {
    return {
      document: parseYaml(source, {
        merge: false,
        maxAliasCount: 100,
      }),
    }
  } catch (error) {
    const yamlError = error as { message: string; linePos?: [{ line: number }] }
    return {
      issue: {
        message: yamlError.message,
        line: yamlError.linePos?.[0].line,
      },
    }
  }
}

export function parsePlan(source: string): { plan: Plan | null; issues: Issue[] } {
  const issues: Issue[] = []

  if (source.length > MAX_SOURCE_LENGTH) {
    return {
      plan: null,
      issues: [
        {
          message: `The document has ${source.length} characters and exceeds the limit of ${MAX_SOURCE_LENGTH}.`,
        },
      ],
    }
  }

  if (!source.trim()) {
    return { plan: null, issues: [] }
  }

  const { document, issue } = readYamlDocument(source)
  if (issue) {
    return { plan: null, issues: [issue] }
  }

  const parsedDoc = documentSchema.safeParse(document)
  if (!parsedDoc.success) {
    const eventsIssue = parsedDoc.error.issues.some((issue) => issue.path[0] === 'events')
    return {
      plan: null,
      issues: [
        {
          message: eventsIssue
            ? 'The "events" key is required and must be a list.'
            : 'The document must be a YAML map with an "events" key.',
        },
      ],
    }
  }

  const rawEvents = parsedDoc.data.events
  if (rawEvents.length > MAX_EVENTS) {
    issues.push({
      message: `The list has ${rawEvents.length} events and exceeds the limit of ${MAX_EVENTS}; the extra ones were ignored.`,
    })
  }

  const events: PlanEvent[] = []
  rawEvents.slice(0, MAX_EVENTS).forEach((entry, index) => {
    const parsed = eventSchema.safeParse(entry)
    if (parsed.success) {
      events.push({ id: `event-${index}`, index, ...parsed.data })
      return
    }
    for (const issue of parsed.error.issues) {
      const field = issue.path.join('.')
      issues.push({
        message: `event #${index + 1}${field ? ` ("${field}")` : ''}: ${issue.message}.`,
      })
    }
  })

  issues.push(...findEventOverlapIssues(events))

  return {
    plan: {
      title: softText(parsedDoc.data.title) ?? 'Untitled',
      days: buildDayRange(events, issues),
      events,
    },
    issues,
  }
}

export function planFileName(plan: Plan): string {
  const slug = plan.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${slug || 'plan'}.png`
}
