import { beforeEach, describe, expect, test } from 'vitest'
import { page } from 'vitest/browser'
import { HOUR_HEIGHT } from './layout.ts'
import {
  boxOf,
  dragBy,
  edgeOf,
  editorText,
  eventBlock,
  openPlan,
  PLAN,
  pressOn,
} from './testing/app.ts'

const BLOCKED_HINT = 'Overlaps another activity · release to cancel'

function calendar(): HTMLElement {
  return eventBlock('Breakfast').closest<HTMLElement>('[tabindex="-1"]')!
}

describe('with the sample plan', () => {
  beforeEach(async () => {
    await openPlan(PLAN)
  })

  test('moves an event to another day and time', async () => {
    const day = page.getByText('Mon, Jan 5').element()
    const drag = pressOn(eventBlock('Breakfast'))

    await drag.moveBy({ dx: boxOf(day).width, dy: HOUR_HEIGHT })
    expect(calendar().className).toContain('cursor-grabbing')
    await drag.release()

    await expect
      .poll(editorText)
      .toContain('{ title: "Breakfast", datetime: "2026-01-06 09:00", duration: 60, color: yellow }')
  })

  test('resizes an event from its bottom edge', async () => {
    const drag = pressOn(edgeOf(eventBlock('Breakfast'), 'end'))

    await drag.moveBy({ dx: 0, dy: HOUR_HEIGHT / 2 })
    expect(calendar().className).toContain('cursor-ns-resize')
    await drag.release()

    await expect.poll(editorText).toContain('datetime: "2026-01-05 08:00", duration: 90,')
  })

  test('does not flash the previous size when a resize ends', async () => {
    const block = eventBlock('Breakfast')
    const original = block.style.height
    const heights: string[] = []
    const observer = new MutationObserver(() => heights.push(block.style.height))
    observer.observe(block, { attributes: true, attributeFilter: ['style'] })

    await dragBy(edgeOf(block, 'end'), { dx: 0, dy: HOUR_HEIGHT })
    await expect.poll(editorText).toContain('datetime: "2026-01-05 08:00", duration: 120,')
    observer.disconnect()

    expect(heights.length).toBeGreaterThan(0)
    expect(heights).not.toContain(original)
  })

  test('clears the drag highlight when a resize changes nothing', async () => {
    for (const expected of ['duration: 15,', 'duration: 15,']) {
      await dragBy(edgeOf(eventBlock('Breakfast'), 'end'), { dx: 0, dy: -HOUR_HEIGHT * 2 })
      await expect.poll(editorText).toContain(expected)
    }

    await expect.poll(() => eventBlock('Breakfast').className).not.toMatch(/ring-2/)
  })

  test('adds a duration to a flow map event that had none', async () => {
    await dragBy(edgeOf(eventBlock('Walk'), 'end'), { dx: 0, dy: HOUR_HEIGHT })

    await expect
      .poll(editorText)
      .toContain('{ title: "Walk", datetime: "2026-01-05 10:00", duration: 120, color: green }')
  })

  test('resizes a block map event from its top edge and keeps its comment', async () => {
    await dragBy(edgeOf(eventBlock('Dinner'), 'start'), { dx: 0, dy: -HOUR_HEIGHT })

    await expect.poll(editorText).toContain('datetime: 2026-01-06 18:00 # booked')
    expect(editorText()).toContain('duration: 120')
  })

  test('resizing the bottom edge stops at the next activity', async () => {
    await dragBy(edgeOf(eventBlock('Breakfast'), 'end'), { dx: 0, dy: HOUR_HEIGHT * 3 })

    await expect.poll(editorText).toContain('datetime: "2026-01-05 08:00", duration: 120,')
  })

  test('resizing the top edge stops at the previous activity', async () => {
    await dragBy(edgeOf(eventBlock('Walk'), 'start'), { dx: 0, dy: -HOUR_HEIGHT * 3 })

    await expect
      .poll(editorText)
      .toContain('{ title: "Walk", datetime: "2026-01-05 09:00", duration: 120, color: green }')
  })

  test('moving onto another activity is blocked and reverted', async () => {
    const original = boxOf(eventBlock('Walk'))
    const drag = pressOn(eventBlock('Walk'))

    await drag.moveBy({ dx: 0, dy: -HOUR_HEIGHT * 2 })
    await expect.poll(() => eventBlock('Walk').dataset.dragStatus).toBe('blocked')
    await expect.element(page.getByText(BLOCKED_HINT)).toBeVisible()
    expect(calendar().className).toContain('cursor-not-allowed')
    await drag.release()

    await expect.poll(() => eventBlock('Walk').dataset.dragStatus).toBeUndefined()
    await expect.element(page.getByText('Overlaps another activity', { exact: false })).not.toBeInTheDocument()
    expect(editorText()).toContain('{ title: "Walk", datetime: "2026-01-05 10:00", color: green }')
    expect(boxOf(eventBlock('Walk'))).toEqual(original)
  })

  test('a cancelled drag leaves the plan unchanged', async () => {
    const drag = pressOn(eventBlock('Breakfast'))

    await drag.moveBy({ dx: 0, dy: HOUR_HEIGHT })
    await expect.poll(() => eventBlock('Breakfast').dataset.dragStatus).toBe('valid')
    await drag.cancel()

    await expect.poll(() => eventBlock('Breakfast').dataset.dragStatus).toBeUndefined()
    expect(editorText()).toContain('datetime: "2026-01-05 08:00", duration: 60,')
  })
})

test('an activity that already overlaps another can still be resized', async () => {
  await openPlan(`title: Overlap

events:
  - { title: "Museum", datetime: "2026-01-05 08:00", duration: 120 }
  - { title: "Lunch", datetime: "2026-01-05 09:00", duration: 60 }
`)

  await dragBy(edgeOf(eventBlock('Lunch'), 'end'), { dx: 0, dy: HOUR_HEIGHT })

  await expect.poll(editorText).toContain('{ title: "Lunch", datetime: "2026-01-05 09:00", duration: 120 }')
})

test('an event whose datetime cannot be rewritten snaps back after a drag', async () => {
  const source = `title: Literal

events:
  - title: Lunch
    datetime: |
      2026-01-05 12:00
`
  await openPlan(source)

  await dragBy(eventBlock('Lunch'), { dx: 0, dy: HOUR_HEIGHT })

  await expect.poll(() => eventBlock('Lunch').dataset.dragStatus).toBeUndefined()
  expect(eventBlock('Lunch').textContent).toContain('12:00 - 13:00')
  expect(editorText()).toContain('datetime: |      2026-01-05 12:00')
})
