import { describe, expect, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { boxOf, eventBlock, openPlan, PLAN, renderApp, STORAGE_KEY } from './testing/app.ts'

const SAMPLE_TITLE = 'Atacama/Cusco/Lima Itinerary'

function heading(name: string) {
  return page.getByRole('heading', { name })
}

function button(name: string) {
  return page.getByRole('button', { name })
}

function storageFailure(): never {
  throw new DOMException('Storage is unavailable', 'SecurityError')
}

async function downloadedImage(link: HTMLAnchorElement): Promise<ImageBitmap> {
  const response = await fetch(link.href)
  return createImageBitmap(await response.blob())
}

async function typeAtEndOfFirstLine(text: string): Promise<void> {
  await userEvent.click(document.querySelector<HTMLElement>('.cm-line')!)
  await userEvent.keyboard(`{End}${text}`)
}

describe('drafts', () => {
  test('shows the sample plan when no draft is saved', async () => {
    await renderApp()

    await expect.element(heading(SAMPLE_TITLE)).toBeVisible()
    await expect.element(page.getByText('186 events · 16 days')).toBeVisible()
    await expect.element(button('Clear draft')).toBeDisabled()
    await expect.element(button('Download image')).toBeEnabled()
  })

  test('restores the saved draft and keeps it when clearing is not confirmed', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openPlan(PLAN)

    await expect.element(heading('Drag test')).toBeVisible()
    await expect.element(page.getByText('3 events · 2 days')).toBeVisible()
    await userEvent.click(button('Clear draft'))

    expect(confirm).toHaveBeenCalledWith('Discard the current draft and restore the sample plan?')
    await expect.element(heading('Drag test')).toBeVisible()
    expect(localStorage.getItem(STORAGE_KEY)).toBe(PLAN)
  })

  test('clearing the draft restores the sample plan', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await openPlan(PLAN)

    await userEvent.click(button('Clear draft'))

    await expect.element(heading(SAMPLE_TITLE)).toBeVisible()
    await expect.element(button('Clear draft')).toBeDisabled()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  test('discards a saved draft above the size limit', async () => {
    await openPlan(`${PLAN}#${'x'.repeat(200_000)}`)

    await expect.element(heading(SAMPLE_TITLE)).toBeVisible()
    await expect.poll(() => localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  test('falls back to the sample plan when storage cannot be read', async () => {
    localStorage.setItem(STORAGE_KEY, PLAN)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(storageFailure)

    await renderApp()

    await expect.element(heading(SAMPLE_TITLE)).toBeVisible()
  })

  test('saves edits as a draft after a short pause', async () => {
    await openPlan(PLAN)

    await typeAtEndOfFirstLine('!')

    await expect.element(heading('Drag test!')).toBeVisible()
    await expect.poll(() => localStorage.getItem(STORAGE_KEY)).toContain('title: Drag test!\n')
  })

  test('keeps working when storage cannot be written', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await openPlan(PLAN)
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(storageFailure)
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(storageFailure)

    await typeAtEndOfFirstLine('!')
    await expect.poll(() => setItem).toHaveBeenCalledWith(STORAGE_KEY, expect.stringContaining('title: Drag test!'))
    await userEvent.click(button('Clear draft'))

    await expect.element(heading(SAMPLE_TITLE)).toBeVisible()
    await expect.poll(() => removeItem.mock.calls.length).toBe(2)
  })
})

describe('issues', () => {
  test('reports YAML syntax errors with their line', async () => {
    await openPlan('title: Broken\nevents: [\n')

    await expect.element(page.getByText('1 issue', { exact: true })).toBeVisible()
    await expect.element(page.getByText(/^line \d+:$/)).toBeVisible()
    await expect.element(page.getByText('Fix the issues listed in the editor to see the calendar.')).toBeVisible()
    await expect.element(page.getByText('0 events', { exact: true })).toBeVisible()
    await expect.element(button('Download image')).toBeDisabled()
  })

  test('tells an impossible datetime apart from a malformed one', async () => {
    await openPlan(`title: Dates
events:
  - { title: "Leap", datetime: "2026-02-30 10:00" }
  - { title: "Midnight", datetime: "2026-01-05 24:00" }
  - { title: "Soon", datetime: "next week" }
`)

    await expect.element(page.getByText('3 issues')).toBeVisible()
    await expect.element(page.getByText('event #1 ("datetime"): invalid datetime.')).toBeVisible()
    await expect.element(page.getByText('event #2 ("datetime"): invalid datetime.')).toBeVisible()
    await expect
      .element(page.getByText('event #3 ("datetime"): must use the YYYY-MM-DD HH:MM format.'))
      .toBeVisible()
  })

  test('lists every invalid event and still shows the valid ones', async () => {
    await openPlan(`title: Partial
events:
  - { title: "Lunch", datetime: "2026-01-05 12:00" }
  - { datetime: "2026-01-05 15:00" }
  - { title: "Dinner", datetime: "2026-01-05 19:00", duration: -5 }
`)

    await expect.element(page.getByText('2 issues')).toBeVisible()
    await expect.element(page.getByText('event #2 ("title"): is required.')).toBeVisible()
    await expect
      .element(page.getByText('event #3 ("duration"): must be a number of minutes, such as 90.'))
      .toBeVisible()
    await expect.element(page.getByText(/^line /)).not.toBeInTheDocument()
    await expect.element(page.getByText('1 event · 1 day')).toBeVisible()
    expect(eventBlock('Lunch').textContent).toContain('12:00 - 13:00')
  })

  test('shows the time in the top right corner, beside the title', async () => {
    await openPlan('events:\n  - { title: "Lunch", datetime: "2026-01-05 12:00" }\n')
    const time = page.getByText('12:00 - 13:00', { exact: true })
    await expect.element(time).toBeVisible()

    const block = boxOf(eventBlock('Lunch'))
    const timeBox = boxOf(time.element())
    const titleBox = boxOf(page.getByText('Lunch', { exact: true }).element())

    expect(block.x + block.width - (timeBox.x + timeBox.width)).toBeCloseTo(5, 0)
    expect(timeBox.y).toBeCloseTo(titleBox.y, 0)
  })

  test('shows the start and end times in short events', async () => {
    await openPlan('events:\n  - { title: "Boat", datetime: "2026-01-05 08:30", duration: 25 }\n')

    await expect.element(page.getByText('1 event · 1 day')).toBeVisible()
    expect(eventBlock('Boat').textContent).toContain('08:30 - 08:55')
  })

  test('asks for a plan when the document is blank', async () => {
    await openPlan('  \n')

    await expect.element(page.getByText('Write a plan in YAML to get started.')).toBeVisible()
    await expect.element(page.getByText('0 events', { exact: true })).toBeVisible()
    await expect.element(button('Download image')).toBeDisabled()
  })

  test('explains an empty event list', async () => {
    await openPlan('title: Empty\nevents: []\n')

    await expect.element(page.getByText('No events with a valid date yet.', { exact: false })).toBeVisible()
    await expect.element(page.getByText('0 events', { exact: true })).toBeVisible()
    await expect.element(button('Download image')).toBeDisabled()
  })
})

describe('download image', () => {
  test.each([
    { title: 'Drag test', fileName: 'drag-test.png' },
    { title: 'Été à Paris!', fileName: 'ete-a-paris.png' },
    { title: '!!!', fileName: 'plan.png' },
  ])('downloads the calendar as $fileName', async ({ title, fileName }) => {
    await openPlan(PLAN.replace('title: Drag test', `title: "${title}"`))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })

    await userEvent.click(button('Download image'))
    await expect.poll(() => click.mock.contexts).toHaveLength(1)

    const link = click.mock.contexts[0] as HTMLAnchorElement
    expect(link.download).toBe(fileName)
    expect(link.href).toMatch(/^blob:/)
    expect(link.isConnected).toBe(false)
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(10_000)
    expect(revoke).toHaveBeenCalledWith(link.href)
    expect(page.getByRole('alert').query()).toBeNull()
  })

  test('downloads an image large enough for WhatsApp HD', async () => {
    await openPlan(PLAN)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await userEvent.click(button('Download image'))
    await expect.poll(() => click.mock.contexts).toHaveLength(1)

    const { width, height } = await downloadedImage(click.mock.contexts[0] as HTMLAnchorElement)
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(3095)
    expect(Math.max(width, height)).toBeGreaterThanOrEqual(4127)
  })

  test('falls back to twice the calendar size when the browser cannot encode the HD image', async () => {
    await openPlan(PLAN)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementationOnce((callback) => callback(null))

    await userEvent.click(button('Download image'))
    await expect.poll(() => click.mock.contexts).toHaveLength(1)

    const { width, height } = await downloadedImage(click.mock.contexts[0] as HTMLAnchorElement)
    const calendar = heading('Drag test').element().closest('header')!.parentElement!
    expect({ width, height }).toEqual({ width: calendar.offsetWidth * 2, height: calendar.offsetHeight * 2 })
  })

  test('reports when the browser cannot encode the image and clears the error with the draft', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(null))
    await openPlan(PLAN)

    await userEvent.click(button('Download image'))
    await expect.element(page.getByRole('alert')).toHaveTextContent('The image could not be generated.')

    await userEvent.click(button('Clear draft'))
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument()
  })

  test('reports when the calendar cannot be rendered to an image', async () => {
    await openPlan(PLAN.replace('title: Drag test', 'title: "Trip\\x01"'))

    await userEvent.click(button('Download image'))

    await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to generate the image.')
  })
})
