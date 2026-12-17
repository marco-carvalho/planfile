export const MINUTES_PER_DAY = 1440

export type Moment = { date: string; minutes: number }

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function dateFromIso(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

export function addDays(iso: string, amount: number): string {
  const date = dateFromIso(iso)
  date.setUTCDate(date.getUTCDate() + amount)
  return toIsoDate(date)
}

export function daysBetween(from: string, to: string): number {
  const diff = dateFromIso(to).getTime() - dateFromIso(from).getTime()
  return Math.round(diff / 86_400_000)
}

export function formatMinutes(minutes: number): string {
  const normalized = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const hours = Math.floor(normalized / 60)
  const mins = normalized % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

const DAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

export function formatDayLabel(iso: string): string {
  return DAY_FORMATTER.format(dateFromIso(iso))
}

export function formatMoment(moment: Moment): string {
  return `${moment.date} ${formatMinutes(moment.minutes)}`
}

export function resolveEnd(date: string, startMinutes: number, duration?: number): Moment {
  if (duration === undefined) {
    return { date, minutes: Math.min(startMinutes + 60, MINUTES_PER_DAY) }
  }

  const absolute = startMinutes + duration
  return {
    date: addDays(date, Math.floor(absolute / MINUTES_PER_DAY)),
    minutes: absolute % MINUTES_PER_DAY,
  }
}
