import {
  isMap,
  isNode,
  isScalar,
  isSeq,
  parseDocument,
  type Pair,
  type Scalar,
  type YAMLMap,
} from 'yaml'
import { formatMoment, type Moment } from './time.ts'

export type EventEdit = {
  index: number
  datetime: Moment
  duration?: number
}

type TextChange = { from: number; to: number; text: string }

type ScalarPair = Pair<Scalar, unknown>

type DatetimeField = { pair: ScalarPair; change: TextChange }

const SCALAR_QUOTES: Partial<Record<Scalar.Type, string>> = {
  PLAIN: '',
  QUOTE_DOUBLE: '"',
  QUOTE_SINGLE: "'",
}

function scalarChange(node: unknown, text: string): TextChange | null {
  if (!isScalar(node)) return null
  const quote = SCALAR_QUOTES[node.type!]
  if (quote === undefined) return null
  const [from, to] = node.range!
  return { from, to, text: `${quote}${text}${quote}` }
}

function findPair(item: YAMLMap, key: string): ScalarPair | undefined {
  return item.items.find((pair): pair is ScalarPair => isScalar(pair.key) && pair.key.value === key)
}

function lineStartOf(source: string, offset: number): number {
  return source.lastIndexOf('\n', offset - 1) + 1
}

function nextLineStart(source: string, offset: number): number {
  const lineEnd = source.indexOf('\n', offset)
  return lineEnd === -1 ? source.length : lineEnd + 1
}

function lineIndent(source: string, offset: number): string {
  return ' '.repeat(offset - lineStartOf(source, offset))
}

function insertDuration(
  source: string,
  item: YAMLMap,
  datetime: DatetimeField,
  duration: number,
): TextChange {
  const valueEnd = datetime.change.to

  if (item.flow) {
    return { from: valueEnd, to: valueEnd, text: `, duration: ${duration}` }
  }

  const lineEnd = source.indexOf('\n', valueEnd)
  const at = lineEnd === -1 ? source.length : lineEnd
  const indent = lineIndent(source, datetime.pair.key.range![0])
  return { from: at, to: at, text: `\n${indent}duration: ${duration}` }
}

function durationChange(
  source: string,
  item: YAMLMap,
  datetime: DatetimeField,
  duration: number,
): TextChange | null {
  const existing = findPair(item, 'duration')
  if (existing) return scalarChange(existing.value, String(duration))
  return insertDuration(source, item, datetime, duration)
}

function eventChanges(source: string, item: YAMLMap, edit: EventEdit): TextChange[] | null {
  const pair = findPair(item, 'datetime')
  const change = pair && scalarChange(pair.value, formatMoment(edit.datetime))
  if (!pair || !change) return null
  if (edit.duration === undefined) return [change]

  const duration = durationChange(source, item, { pair, change }, edit.duration)
  return duration ? [change, duration] : null
}

function applyChanges(source: string, changes: TextChange[]): string {
  return [...changes]
    .sort((a, b) => b.from - a.from)
    .reduce((text, change) => text.slice(0, change.from) + change.text + text.slice(change.to), source)
}

function parseSourceDocument(source: string): ReturnType<typeof parseDocument> | null {
  const document = parseDocument(source, { merge: false })
  return document.errors.length > 0 ? null : document
}

export function applyEventEdit(source: string, edit: EventEdit): string | null {
  const item = parseSourceDocument(source)?.getIn(['events', edit.index], true)
  if (!isMap(item)) return null

  const changes = eventChanges(source, item, edit)
  return changes ? applyChanges(source, changes) : null
}

function itemDash(source: string, start: number): number {
  let index = start - 1
  while (index >= 0 && /\s/.test(source[index]!)) index -= 1
  return source[index] === '-' ? index : -1
}

function itemRemoval(source: string, range: [number, number, number], itemCount: number): TextChange | null {
  const [start, end] = range
  const dash = itemDash(source, start)
  if (dash === -1) return null

  if (itemCount === 1) {
    const contentEnd = source[end - 1] === '\n' ? end - 1 : end
    return { from: dash, to: contentEnd, text: '[]' }
  }

  return { from: lineStartOf(source, dash), to: nextLineStart(source, end - 1), text: '' }
}

export function removeEvent(source: string, index: number): string | null {
  const document = parseSourceDocument(source)
  const events = document?.get('events', true)
  if (!document || !isSeq(events)) return null

  if (events.flow) {
    document.deleteIn(['events', index])
    return String(document)
  }

  const item = events.items[index]
  const change = isNode(item) ? itemRemoval(source, item.range!, events.items.length) : null
  return change ? applyChanges(source, [change]) : null
}
