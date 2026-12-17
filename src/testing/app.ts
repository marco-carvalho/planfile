import { createElement } from 'react'
import { render, type RenderResult } from 'vitest-browser-react'
import App from '../App.tsx'

export const STORAGE_KEY = 'planfile:source:v4'

export const PLAN = `title: Drag test

events:
  - { title: "Breakfast", datetime: "2026-01-05 08:00", duration: 60, color: yellow }
  - { title: "Walk", datetime: "2026-01-05 10:00", color: green }
  - title: Dinner
    datetime: 2026-01-06 19:00 # booked
    color: red
`

export type Box = { x: number; y: number; width: number; height: number }

type Point = { x: number; y: number }

export type DragOffset = { dx: number; dy: number }

export type Edge = 'start' | 'end'

export type PointerDrag = {
  moveBy: (offset: DragOffset) => Promise<void>
  release: () => Promise<void>
  cancel: () => Promise<void>
}

const DRAG_STEPS = 10

export function renderApp(): Promise<RenderResult> {
  return render(createElement(App))
}

export function openPlan(source: string): Promise<RenderResult> {
  localStorage.setItem(STORAGE_KEY, source)
  return renderApp()
}

export function editorText(): string {
  return document.querySelector('.cm-content')?.textContent ?? ''
}

export function eventBlocks(title: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-drag-mode="move"]')].filter((block) =>
    block.textContent.includes(title),
  )
}

export function eventBlock(title: string): HTMLElement {
  const [block] = eventBlocks(title)
  if (!block) throw new Error(`No event block shows "${title}"`)
  return block
}

export function edgeOf(block: HTMLElement, edge: Edge): HTMLElement {
  const handle = block.querySelector<HTMLElement>(`[data-drag-mode="${edge}"]`)
  if (!handle) throw new Error(`The block has no ${edge} handle`)
  return handle
}

export function boxOf(element: Element): Box {
  const { x, y, width, height } = element.getBoundingClientRect()
  return { x, y, width, height }
}

function centerOf(element: Element): Point {
  const box = boxOf(element)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve))
}

function pointerEvent(type: string, point: Point): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: point.x,
    clientY: point.y,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
  })
}

function dispatchAt(type: string, point: Point): void {
  const target = document.elementFromPoint(point.x, point.y) ?? document.body
  target.dispatchEvent(pointerEvent(type, point))
}

export function pressOn(target: HTMLElement): PointerDrag {
  let position = centerOf(target)
  target.dispatchEvent(pointerEvent('pointerdown', position))

  const finish = async (type: string): Promise<void> => {
    dispatchAt(type, position)
    await nextTask()
  }

  return {
    moveBy: async ({ dx, dy }) => {
      const from = position
      for (let step = 1; step <= DRAG_STEPS; step += 1) {
        position = { x: from.x + (dx * step) / DRAG_STEPS, y: from.y + (dy * step) / DRAG_STEPS }
        dispatchAt('pointermove', position)
        await nextTask()
      }
    },
    release: () => finish('pointerup'),
    cancel: () => finish('pointercancel'),
  }
}

export async function dragBy(target: HTMLElement, offset: DragOffset): Promise<void> {
  const drag = pressOn(target)
  await drag.moveBy(offset)
  await drag.release()
}
