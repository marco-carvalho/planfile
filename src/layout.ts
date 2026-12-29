import { formatRange, type PlanEvent } from './plan.ts'
import { daysBetween, formatMinutes, MINUTES_PER_DAY } from './time.ts'

export const HOUR_HEIGHT = 46
export const GUTTER_WIDTH = 58
export const DAY_WIDTH = 148

export type EventSegment = {
  key: string
  event: PlanEvent
  start: number
  end: number
  continuesBefore: boolean
  continuesAfter: boolean
  column: number
  columnCount: number
}

type DayColumn = {
  date: string
  segments: EventSegment[]
}

export type CalendarLayout = {
  days: DayColumn[]
  startHour: number
  endHour: number
}

type PendingSegment = Omit<EventSegment, 'column' | 'columnCount'>

type DaySegment = { date: string; segment: PendingSegment }

function splitIntoSegments(event: PlanEvent, dayIndex: Map<string, number>): DaySegment[] {
  const firstDay = dayIndex.get(event.date)
  const spanDays = daysBetween(event.date, event.endDate)
  const segments: DaySegment[] = []

  if (firstDay === undefined) return segments

  const absoluteStart = firstDay * MINUTES_PER_DAY + event.startMinutes
  const absoluteEnd = (firstDay + spanDays) * MINUTES_PER_DAY + event.endMinutes

  for (const [date, index] of dayIndex) {
    const dayStart = index * MINUTES_PER_DAY
    const dayEnd = dayStart + MINUTES_PER_DAY
    if (absoluteEnd <= dayStart || absoluteStart >= dayEnd) continue

    const start = Math.max(absoluteStart, dayStart) - dayStart
    const end = Math.min(absoluteEnd, dayEnd) - dayStart

    segments.push({
      date,
      segment: {
        key: `${event.id}-${date}`,
        event,
        start,
        end,
        continuesBefore: absoluteStart < dayStart,
        continuesAfter: absoluteEnd > dayEnd,
      },
    })
  }

  return segments
}

function packColumns(segments: PendingSegment[]): EventSegment[] {
  const sorted = [...segments].sort(
    (a, b) => a.start - b.start || b.end - a.end || a.key.localeCompare(b.key),
  )

  const packed: EventSegment[] = []
  let cluster: EventSegment[] = []
  let clusterEnd = -1
  const columnEnds: number[] = []

  const flush = (): void => {
    const columnCount = columnEnds.length
    for (const item of cluster) item.columnCount = columnCount
    packed.push(...cluster)
    cluster = []
    columnEnds.length = 0
    clusterEnd = -1
  }

  for (const segment of sorted) {
    if (cluster.length > 0 && segment.start >= clusterEnd) flush()

    let column = columnEnds.findIndex((end) => end <= segment.start)
    if (column === -1) {
      column = columnEnds.length
      columnEnds.push(segment.end)
    } else {
      columnEnds[column] = segment.end
    }

    cluster.push({ ...segment, column, columnCount: 1 })
    clusterEnd = Math.max(clusterEnd, segment.end)
  }

  if (cluster.length > 0) flush()

  return packed
}

function visibleHours(days: DayColumn[]): { startHour: number; endHour: number } {
  const segments = days.flatMap((day) => day.segments)
  if (segments.length === 0) return { startHour: 8, endHour: 20 }

  return {
    startHour: Math.floor(Math.min(...segments.map((s) => s.start)) / 60),
    endHour: Math.min(24, Math.ceil(Math.max(...segments.map((s) => s.end)) / 60)),
  }
}

export function buildLayout(events: PlanEvent[], days: string[]): CalendarLayout {
  const dayIndex = new Map(days.map((date, index) => [date, index]))
  const byDay = new Map<string, PendingSegment[]>(days.map((date) => [date, []]))

  for (const event of events) {
    for (const { date, segment } of splitIntoSegments(event, dayIndex)) {
      byDay.get(date)!.push(segment)
    }
  }

  const layoutDays: DayColumn[] = days.map((date) => ({
    date,
    segments: packColumns(byDay.get(date)!),
  }))

  return { days: layoutDays, ...visibleHours(layoutDays) }
}

export function calendarWidth(dayCount: number): number {
  return GUTTER_WIDTH + dayCount * DAY_WIDTH
}

export function hourRows(layout: CalendarLayout): number[] {
  return Array.from(
    { length: Math.max(layout.endHour - layout.startHour, 1) },
    (_, index) => layout.startHour + index,
  )
}

export function hourLabel(hour: number, index: number): string {
  return index === 0 ? '' : formatMinutes(hour * 60)
}

export const BLOCK_INSET_X = 1
export const BLOCK_TRIM_X = 3
const BLOCK_GAP = 2
const BLOCK_MIN_HEIGHT = 14
const BLOCK_RADIUS = 6
const RANGE_MIN_HEIGHT = 29
const RANGE_MAX_COLUMNS = 2

export type SegmentBox = {
  top: number
  height: number
  leftRatio: number
  widthRatio: number
  topRadius: number
  bottomRadius: number
  timeLabel: string
}

function timeLabel({ event, continuesBefore, columnCount }: EventSegment, height: number): string {
  if (continuesBefore) return ''
  if (height < RANGE_MIN_HEIGHT || columnCount > RANGE_MAX_COLUMNS) return formatMinutes(event.startMinutes)
  return formatRange(event)
}

export function segmentBox(segment: EventSegment, startHour: number): SegmentBox {
  const span = ((segment.end - segment.start) / 60) * HOUR_HEIGHT
  const height = Math.max(span - BLOCK_GAP, BLOCK_MIN_HEIGHT)

  return {
    top: ((segment.start - startHour * 60) / 60) * HOUR_HEIGHT,
    height,
    leftRatio: segment.column / segment.columnCount,
    widthRatio: 1 / segment.columnCount,
    topRadius: segment.continuesBefore ? 0 : BLOCK_RADIUS,
    bottomRadius: segment.continuesAfter ? 0 : BLOCK_RADIUS,
    timeLabel: timeLabel(segment, height),
  }
}

export function withHoursOf(layout: CalendarLayout, base: CalendarLayout): CalendarLayout {
  return {
    ...layout,
    startHour: Math.min(layout.startHour, base.startHour),
    endHour: Math.max(layout.endHour, base.endHour),
  }
}
