import { beforeEach, describe, expect, test } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { HOUR_HEIGHT } from './layout.ts'
import { dragBy, editorText, eventBlock, eventBlocks, openPlan, PLAN } from './testing/app.ts'

const HINT = 'selected · Delete to remove · Esc to deselect'

function selectedState(title: string): () => string | undefined {
  return () => eventBlock(title).dataset.selected
}

describe('with the sample plan', () => {
  beforeEach(async () => {
    await openPlan(PLAN)
  })

  test('clicking an event toggles its selection', async () => {
    await userEvent.click(eventBlock('Breakfast'))
    await expect.poll(selectedState('Breakfast')).toBe('true')
    await expect.element(page.getByText(`“Breakfast” ${HINT}`)).toBeVisible()

    await userEvent.click(eventBlock('Breakfast'))
    await expect.poll(selectedState('Breakfast')).toBeUndefined()
    await expect.element(page.getByText(HINT, { exact: false })).not.toBeInTheDocument()
  })

  test('Escape and a click on the background clear the selection', async () => {
    await userEvent.click(eventBlock('Breakfast'))
    await expect.poll(selectedState('Breakfast')).toBe('true')
    await userEvent.keyboard('{Escape}')
    await expect.poll(selectedState('Breakfast')).toBeUndefined()

    await userEvent.click(eventBlock('Breakfast'))
    await expect.poll(selectedState('Breakfast')).toBe('true')
    await userEvent.click(page.getByText('Mon, Jan 5'))
    await expect.poll(selectedState('Breakfast')).toBeUndefined()
  })

  test('dragging an event does not select it', async () => {
    await dragBy(eventBlock('Breakfast'), { dx: 0, dy: HOUR_HEIGHT })

    await expect.poll(editorText).toContain('datetime: "2026-01-05 09:00"')
    expect(eventBlock('Breakfast').dataset.selected).toBeUndefined()
  })

  test('a right click neither drags nor selects an event', async () => {
    await userEvent.click(eventBlock('Breakfast'), { button: 'right' })

    expect(eventBlock('Breakfast').dataset.selected).toBeUndefined()
    expect(eventBlock('Breakfast').dataset.dragStatus).toBeUndefined()
  })

  test('Delete removes a one-line event from the YAML', async () => {
    await userEvent.click(eventBlock('Walk'))
    await expect.poll(selectedState('Walk')).toBe('true')
    await userEvent.keyboard('{Delete}')

    await expect.poll(() => eventBlocks('Walk')).toHaveLength(0)
    expect(editorText()).not.toContain('Walk')
    expect(editorText()).toContain('{ title: "Breakfast", datetime: "2026-01-05 08:00", duration: 60, color: yellow }')
    expect(editorText()).toContain('datetime: 2026-01-06 19:00 # booked')
    await expect.element(page.getByText(HINT, { exact: false })).not.toBeInTheDocument()
  })

  test('Backspace removes a multi-line event with its comment', async () => {
    await userEvent.click(eventBlock('Dinner'))
    await expect.poll(selectedState('Dinner')).toBe('true')
    await userEvent.keyboard('{Backspace}')

    await expect.poll(() => eventBlocks('Dinner')).toHaveLength(0)
    expect(editorText()).not.toContain('Dinner')
    expect(editorText()).not.toContain('# booked')
    expect(editorText()).not.toContain('color: red')
    expect(editorText()).toContain('{ title: "Walk", datetime: "2026-01-05 10:00", color: green }')
  })

  test('Backspace in the editor edits text instead of deleting the selected event', async () => {
    await userEvent.click(eventBlock('Breakfast'))
    await expect.poll(selectedState('Breakfast')).toBe('true')
    await userEvent.click(document.querySelector<HTMLElement>('.cm-line')!)
    await userEvent.keyboard('{End}{Backspace}')

    await expect.poll(editorText).toContain('title: Drag tes')
    expect(editorText()).not.toContain('title: Drag test')
    expect(eventBlocks('Breakfast')).toHaveLength(1)
  })

  test('other keys keep the selection and Delete without a selection removes nothing', async () => {
    await userEvent.click(eventBlock('Walk'))
    await expect.poll(selectedState('Walk')).toBe('true')
    await userEvent.keyboard('{ArrowDown}')
    expect(eventBlock('Walk').dataset.selected).toBe('true')

    await userEvent.keyboard('{Escape}')
    await expect.poll(selectedState('Walk')).toBeUndefined()
    await userEvent.keyboard('{Delete}')

    expect(eventBlocks('Walk')).toHaveLength(1)
    expect(editorText()).toContain('{ title: "Walk", datetime: "2026-01-05 10:00", color: green }')
  })
})

test('deleting the only event leaves an empty list', async () => {
  await openPlan('title: Solo\n\nevents:\n  - { title: "Lunch", datetime: "2026-01-05 12:00" }\n')

  await userEvent.click(eventBlock('Lunch'))
  await expect.poll(selectedState('Lunch')).toBe('true')
  await userEvent.keyboard('{Delete}')

  await expect.poll(editorText).toContain('events:  []')
  await expect.element(page.getByText('No events with a valid date yet.', { exact: false })).toBeVisible()
})

describe('with anchors and comments in the YAML', () => {
  const ANCHORED = `title: Anchored

events:
  - &lunch { title: "Lunch", datetime: "2026-01-05 12:00" }
  - # booked weeks ago
    title: Dinner
    datetime: 2026-01-05 19:00
  - { title: "Walk", datetime: "2026-01-05 21:00" }
`

  test('Delete removes a one-line anchored event', async () => {
    await openPlan(ANCHORED)

    await userEvent.click(eventBlock('Lunch'))
    await expect.poll(selectedState('Lunch')).toBe('true')
    await userEvent.keyboard('{Delete}')

    await expect.poll(() => eventBlocks('Lunch')).toHaveLength(0)
    expect(editorText()).not.toContain('&lunch')
    expect(editorText()).toContain('events:  - # booked weeks ago    title: Dinner')
    expect(eventBlocks('Dinner')).toHaveLength(1)
  })

  test('Backspace removes a multi-line event with a comment after its dash', async () => {
    await openPlan(ANCHORED)

    await userEvent.click(eventBlock('Dinner'))
    await expect.poll(selectedState('Dinner')).toBe('true')
    await userEvent.keyboard('{Backspace}')

    await expect.poll(() => eventBlocks('Dinner')).toHaveLength(0)
    expect(editorText()).not.toContain('booked weeks ago')
    expect(editorText()).toContain(
      '- &lunch { title: "Lunch", datetime: "2026-01-05 12:00" }  - { title: "Walk", datetime: "2026-01-05 21:00" }',
    )
  })

  test('an anchored event used by an alias elsewhere stays selected and the plan keeps working', async () => {
    await openPlan(`${ANCHORED}favorite: *lunch\n`)

    await userEvent.click(eventBlock('Lunch'))
    await expect.poll(selectedState('Lunch')).toBe('true')
    await userEvent.keyboard('{Delete}')

    expect(eventBlock('Lunch').dataset.selected).toBe('true')
    expect(editorText()).toContain('- &lunch { title: "Lunch", datetime: "2026-01-05 12:00" }')
    expect(editorText()).toContain('favorite: *lunch')
    await expect.element(page.getByText('3 events · 1 day')).toBeVisible()
    await expect.element(page.getByText(/^\d+ issues?$/)).not.toBeInTheDocument()
  })
})
