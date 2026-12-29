import {
  BLOCK_INSET_X,
  BLOCK_TRIM_X,
  buildLayout,
  calendarWidth,
  DAY_WIDTH,
  GUTTER_WIDTH,
  HOUR_HEIGHT,
  hourLabel,
  hourRows,
  segmentBox,
  type CalendarLayout,
  type EventSegment,
} from '../layout.ts'
import { PALETTE, type Plan } from '../plan.ts'
import { colorOfClass } from '../tailwindColors.ts'
import { formatDayLabel } from '../time.ts'
import { escapeXml, textWidth, wrapText } from './text.ts'

const FONT_FAMILY =
  "-apple-system, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', 'Noto Sans', Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif"
const ASCENT = 0.93
const DESCENT = 0.23

type TextStyle = { size: number; lineHeight: number; weight: number }

const TITLE_STYLE: TextStyle = { size: 18, lineHeight: 28, weight: 600 }
const DAY_STYLE: TextStyle = { size: 12, lineHeight: 16, weight: 600 }
const HOUR_STYLE: TextStyle = { size: 10, lineHeight: 15, weight: 500 }
const EVENT_TITLE_STYLE: TextStyle = { size: 10, lineHeight: 11.5, weight: 500 }
const EVENT_TIME_STYLE: TextStyle = { size: 10, lineHeight: 11.5, weight: 400 }

const BORDER = 1
const HEADER_PADDING_X = 24
const HEADER_PADDING_Y = 16
const DAY_PADDING_Y = 6
const DAY_ROW_HEIGHT = DAY_PADDING_Y * 2 + DAY_STYLE.lineHeight + BORDER
const HOUR_LABEL_RIGHT = 8
const BLOCK_PADDING_X = 4
const BLOCK_PADDING_Y = 2
const EVENT_TIME_OPACITY = 0.7
const TIME_GAP = 4

const COLORS = {
  background: colorOfClass('bg-white'),
  rule: colorOfClass('border-slate-200'),
  hourLine: colorOfClass('border-slate-100'),
  dayBackground: colorOfClass('bg-slate-50'),
  dayText: colorOfClass('text-slate-600'),
  hourText: colorOfClass('text-slate-400'),
  title: colorOfClass('text-slate-900'),
}

type Rect = { x: number; y: number; width: number; height: number }

type Corners = { top: number; bottom: number }

type Shape = { rect: Rect; corners: Corners }

type TextAnchor = 'start' | 'middle' | 'end'

type TextRun = {
  text: string
  x: number
  top: number
  style: TextStyle
  color: string
  anchor: TextAnchor
  opacity?: number
}

type Column = { x: number; top: number; width: number; height: number }

function num(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function fillRect({ x, y, width, height }: Rect, color: string): string {
  return `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${color}"/>`
}

function baseline(top: number, style: TextStyle): number {
  return top + (style.lineHeight - style.size * (ASCENT + DESCENT)) / 2 + style.size * ASCENT
}

function textRun(run: TextRun): string {
  const opacity = run.opacity === undefined ? '' : ` fill-opacity="${run.opacity}"`
  return `<text x="${num(run.x)}" y="${num(baseline(run.top, run.style))}" font-size="${run.style.size}" font-weight="${run.style.weight}" fill="${run.color}"${opacity} text-anchor="${run.anchor}">${escapeXml(run.text)}</text>`
}

function inset({ rect, corners }: Shape, amount: number): Shape {
  return {
    rect: { x: rect.x + amount, y: rect.y + amount, width: rect.width - amount * 2, height: rect.height - amount * 2 },
    corners: { top: corners.top - amount, bottom: corners.bottom - amount },
  }
}

function shapePath({ rect, corners }: Shape): string {
  const limit = Math.min(rect.width, rect.height) / 2
  const top = Math.max(Math.min(corners.top, limit), 0)
  const bottom = Math.max(Math.min(corners.bottom, limit), 0)
  const left = rect.x
  const right = rect.x + rect.width
  const end = rect.y + rect.height
  return [
    `M${num(left + top)},${num(rect.y)}`,
    `H${num(right - top)}`,
    `A${num(top)},${num(top)} 0 0 1 ${num(right)},${num(rect.y + top)}`,
    `V${num(end - bottom)}`,
    `A${num(bottom)},${num(bottom)} 0 0 1 ${num(right - bottom)},${num(end)}`,
    `H${num(left + bottom)}`,
    `A${num(bottom)},${num(bottom)} 0 0 1 ${num(left)},${num(end - bottom)}`,
    `V${num(rect.y + top)}`,
    `A${num(top)},${num(top)} 0 0 1 ${num(left + top)},${num(rect.y)}`,
    'Z',
  ].join('')
}

function headerSvg(title: string, width: number): { svg: string; height: number } {
  const lines = wrapText(title, TITLE_STYLE.size, width - HEADER_PADDING_X * 2)
  const height = HEADER_PADDING_Y * 2 + lines.length * TITLE_STYLE.lineHeight + BORDER
  const texts = lines.map((text, index) =>
    textRun({
      text,
      x: width / 2,
      top: HEADER_PADDING_Y + index * TITLE_STYLE.lineHeight,
      style: TITLE_STYLE,
      color: COLORS.title,
      anchor: 'middle',
    }),
  )
  return { svg: [...texts, fillRect({ x: 0, y: height - BORDER, width, height: BORDER }, COLORS.rule)].join(''), height }
}

function dayRowSvg(days: string[], top: number, width: number): string {
  const cells = days.map((date, index) => {
    const x = GUTTER_WIDTH + index * DAY_WIDTH
    return [
      fillRect({ x, y: top, width: DAY_WIDTH, height: DAY_ROW_HEIGHT }, COLORS.dayBackground),
      fillRect({ x: x + DAY_WIDTH - BORDER, y: top, width: BORDER, height: DAY_ROW_HEIGHT }, COLORS.rule),
      textRun({
        text: formatDayLabel(date),
        x: x + (DAY_WIDTH - BORDER) / 2,
        top: top + DAY_PADDING_Y,
        style: DAY_STYLE,
        color: COLORS.dayText,
        anchor: 'middle',
      }),
    ].join('')
  })
  return [
    fillRect({ x: GUTTER_WIDTH - BORDER, y: top, width: BORDER, height: DAY_ROW_HEIGHT }, COLORS.rule),
    ...cells,
    fillRect({ x: 0, y: top + DAY_ROW_HEIGHT - BORDER, width, height: BORDER }, COLORS.rule),
  ].join('')
}

function gutterSvg(hours: number[], top: number): string {
  const labels = hours
    .map((hour, index) => ({ text: hourLabel(hour, index), top: top + index * HOUR_HEIGHT - HOUR_STYLE.lineHeight / 2 }))
    .filter((label) => label.text !== '')
    .map((label) =>
      textRun({
        ...label,
        x: GUTTER_WIDTH - BORDER - HOUR_LABEL_RIGHT,
        style: HOUR_STYLE,
        color: COLORS.hourText,
        anchor: 'end',
      }),
    )
  return [
    fillRect({ x: GUTTER_WIDTH - BORDER, y: top, width: BORDER, height: hours.length * HOUR_HEIGHT }, COLORS.rule),
    ...labels,
  ].join('')
}

function timeText(label: string, content: Rect, color: string): string {
  if (label === '') return ''
  return textRun({
    text: label,
    x: content.x + content.width,
    top: content.y,
    style: EVENT_TIME_STYLE,
    color,
    anchor: 'end',
    opacity: EVENT_TIME_OPACITY,
  })
}

function firstLineWidth(label: string, width: number): number {
  return label === '' ? width : width - textWidth(label, EVENT_TIME_STYLE.size) - TIME_GAP
}

function titleText(lines: string[], content: Rect, color: string): string {
  return lines
    .map((text, index) => ({ text, top: content.y + index * EVENT_TITLE_STYLE.lineHeight }))
    .filter((line) => line.text !== '' && line.top < content.y + content.height)
    .map((line) => textRun({ ...line, x: content.x, style: EVENT_TITLE_STYLE, color, anchor: 'start' }))
    .join('')
}

function blockSvg(segment: EventSegment, column: Column, startHour: number): string {
  const box = segmentBox(segment, startHour)
  const colors = PALETTE[segment.event.color]
  const shape: Shape = {
    rect: {
      x: column.x + box.leftRatio * column.width + BLOCK_INSET_X,
      y: column.top + box.top,
      width: box.widthRatio * column.width - BLOCK_TRIM_X,
      height: box.height,
    },
    corners: { top: box.topRadius, bottom: box.bottomRadius },
  }
  const inner = inset(shape, BORDER)
  const content: Rect = {
    x: inner.rect.x + BLOCK_PADDING_X,
    y: inner.rect.y + BLOCK_PADDING_Y,
    width: inner.rect.width - BLOCK_PADDING_X * 2,
    height: inner.rect.height - BLOCK_PADDING_Y,
  }
  const textColor = colorOfClass(colors.text)
  const lines = wrapText(
    segment.event.title,
    EVENT_TITLE_STYLE.size,
    content.width,
    firstLineWidth(box.timeLabel, content.width),
  )
  const clipId = `clip-${segment.key}`
  return [
    `<path d="${shapePath(shape)}" fill="${colorOfClass(colors.bg)}"/>`,
    `<clipPath id="${clipId}"><path d="${shapePath(inner)}"/></clipPath>`,
    `<g clip-path="url(#${clipId})">${timeText(box.timeLabel, content, textColor)}${titleText(lines, content, textColor)}</g>`,
    `<path d="${shapePath(inset(shape, BORDER / 2))}" fill="none" stroke="${colorOfClass(colors.border)}" stroke-width="${BORDER}"/>`,
  ].join('')
}

function columnsSvg(layout: CalendarLayout, hours: number[], top: number): string {
  const height = hours.length * HOUR_HEIGHT
  return layout.days
    .map((day, dayIndex) => {
      const column: Column = { x: GUTTER_WIDTH + dayIndex * DAY_WIDTH, top, width: DAY_WIDTH - BORDER, height }
      const lines = hours.map((_, index) =>
        fillRect({ x: column.x, y: top + index * HOUR_HEIGHT, width: column.width, height: BORDER }, COLORS.hourLine),
      )
      return [
        fillRect({ x: column.x + column.width, y: top, width: BORDER, height }, COLORS.rule),
        ...lines,
        ...day.segments.map((segment) => blockSvg(segment, column, layout.startHour)),
      ].join('')
    })
    .join('\n')
}

export function planToSvg(plan: Plan): string {
  const layout = buildLayout(plan.events, plan.days)
  const hours = hourRows(layout)
  const width = calendarWidth(plan.days.length)
  const header = headerSvg(plan.title, width)
  const gridTop = header.height + DAY_ROW_HEIGHT
  const height = gridTop + hours.length * HOUR_HEIGHT
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${num(height)}" viewBox="0 0 ${width} ${num(height)}" font-family="${FONT_FAMILY}">`,
    fillRect({ x: 0, y: 0, width, height }, COLORS.background),
    header.svg,
    dayRowSvg(plan.days, header.height, width),
    gutterSvg(hours, gridTop),
    columnsSvg(layout, hours, gridTop),
    '</svg>',
    '',
  ].join('\n')
}
