import { describe, expect, test } from 'vitest'
import { parsePlan, type Plan } from '../plan.ts'
import { planToSvg } from './svg.ts'
import { SMALL_PLAN, svgSize } from './testing/cli.ts'

function planOf(source: string): Plan {
  return parsePlan(source).plan!
}

function texts(svg: string): string[] {
  return [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((match) => match[1]!)
}

function count(svg: string, fragment: string): number {
  return svg.split(fragment).length - 1
}

function blockGroup(svg: string, key: string): string {
  return new RegExp(`<g clip-path="url\\(#clip-${key}\\)">(.*?)</g>`).exec(svg)![1]!
}

describe('planToSvg', () => {
  test('draws the calendar at the site size for its days and hours', () => {
    const svg = planToSvg(planOf(SMALL_PLAN))

    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="354" height="596" viewBox="0 0 354 596"')).toBe(
      true,
    )
    expect(svgSize(svg)).toEqual({ width: 58 + 2 * 148, height: 61 + 29 + 11 * 46 })
    expect(svg.endsWith('</svg>\n')).toBe(true)
  })

  test('writes the title, the day labels and the hour labels like the site', () => {
    const svg = planToSvg(planOf(SMALL_PLAN))

    expect(svg).toContain(
      '<text x="177" y="36.3" font-size="18" font-weight="600" fill="#0f172b" text-anchor="middle">Lima weekend</text>',
    )
    expect(svg).toContain('fill="#45556c" text-anchor="middle">Fri, Aug 21</text>')
    expect(svg).toContain('fill="#45556c" text-anchor="middle">Sat, Aug 22</text>')
    expect(texts(svg).filter((text) => /^\d\d:\d\d$/.test(text))).toEqual([
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
      '19:00',
      '20:00',
      '21:00',
      '22:00',
      '23:00',
    ])
    expect(svg).toContain('<text x="49" y="139.5" font-size="10" font-weight="500" fill="#90a1b9" text-anchor="end">14:00</text>')
  })

  test('uses the site background, rules and hour lines', () => {
    const svg = planToSvg(planOf(SMALL_PLAN))

    expect(svg).toContain('<rect x="0" y="0" width="354" height="596" fill="#ffffff"/>')
    expect(svg).toContain('<rect x="58" y="61" width="148" height="29" fill="#f8fafc"/>')
    expect(svg).toContain('<rect x="0" y="60" width="354" height="1" fill="#e2e8f0"/>')
    expect(count(svg, 'fill="#f1f5f9"')).toBe(2 * 11)
  })

  test('draws each event block in its palette colours with a faded time range', () => {
    const svg = planToSvg(planOf(SMALL_PLAN))

    expect(svg).toContain('fill="#c6d2ff"/>')
    expect(svg).toContain('fill="none" stroke="#7c86ff" stroke-width="1"/>')
    expect(blockGroup(svg, 'event-0-2026-08-21')).toContain('fill="#312c85" text-anchor="start">Flight, LA2414</text>')
    expect(blockGroup(svg, 'event-0-2026-08-21')).toContain('fill="#312c85" fill-opacity="0.7" text-anchor="end">22:30 - 00:00</text>')
    expect(svg).toContain('fill="#fff085"/>')
    expect(svg).toContain('stroke="#fdc700"')
    expect(blockGroup(svg, 'event-1-2026-08-22')).toContain('fill="#733e0a" text-anchor="start">Ceviche; at</text>')
    expect(svg).toContain('<clipPath id="clip-event-1-2026-08-22"><path d="M213,91H345A5,5 0 0 1 350,96')
  })

  test('places the yellow block at the same position and size as the site', () => {
    const svg = planToSvg(planOf(SMALL_PLAN))

    expect(svg).toContain('<path d="M213,90H345A6,6 0 0 1 351,96V128A6,6 0 0 1 345,134H213A6,6 0 0 1 207,128V96A6,6 0 0 1 213,90Z" fill="#fff085"/>')
  })

  test('escapes XML in every text', () => {
    const svg = planToSvg(planOf('title: "Tom & Jerry <3"\nevents:\n  - { title: "\\"Rock\\" & \'roll\'", datetime: "2026-01-05 10:00" }\n'))

    expect(svg).toContain('>Tom &amp; Jerry &lt;3</text>')
    expect(svg).toContain('>&quot;Rock&quot; &amp; &apos;roll&apos;</text>')
  })

  test('wraps a long title over several header lines and grows the header', () => {
    const svg = planToSvg(
      planOf('title: A very long plan title that cannot fit on a single line\nevents:\n  - { title: A, datetime: "2026-01-05 10:00" }\n'),
    )
    const titleLines = texts(svg).slice(0, 3)

    expect(titleLines).toEqual(['A very long plan', 'title that cannot fit', 'on a single line'])
    expect(svgSize(svg).height).toBe(32 + 3 * 28 + 1 + 29 + 46)
  })

  test('squares the corners where an event continues on the next day and shows its time once', () => {
    const svg = planToSvg(planOf('events:\n  - { title: Sleep, datetime: "2026-01-05 22:00", duration: 600, color: violet }\n'))

    expect(blockGroup(svg, 'event-0-2026-01-05')).toContain('>22:00 - 08:00</text>')
    expect(blockGroup(svg, 'event-0-2026-01-06')).not.toContain('22:00 - 08:00')
    expect(svg).toMatch(/<path d="M65,1102H[\d.]+A6,6 [^"]*A0,0 [^"]*" fill="#ddd6ff"\/>/)
    expect(svg).toMatch(/<path d="M207,90H[\d.]+A0,0 [^"]*A6,6 [^"]*" fill="#ddd6ff"\/>/)
  })

  test('splits overlapping events into columns like the site', () => {
    const svg = planToSvg(
      planOf('events:\n  - { title: A, datetime: "2026-01-05 10:00", duration: 120 }\n  - { title: B, datetime: "2026-01-05 11:00" }\n'),
    )

    expect(svg).toContain('<path d="M65,90H')
    expect(svg).toContain('<path d="M138.5,136H')
  })

  test('clips the text of short blocks to the lines that fit', () => {
    const svg = planToSvg(
      planOf('events:\n  - { title: "Quick coffee at the corner bakery before leaving", datetime: "2026-01-05 10:00", duration: 15 }\n'),
    )

    expect(texts(blockGroup(svg, 'event-0-2026-01-05'))).toEqual(['10:00 - 10:15', 'Quick coffee at'])
  })

  test('puts the time in the top right corner and wraps the title around it', () => {
    const svg = planToSvg(
      planOf('events:\n  - { title: "Walk along the beach before lunch", datetime: "2026-01-05 10:00" }\n'),
    )
    const block = blockGroup(svg, 'event-0-2026-01-05')

    expect(texts(block)).toEqual(['10:00 - 11:00', 'Walk along the', 'beach before lunch'])
    expect(block).toMatch(/<text x="198" y="([\d.]+)" [^>]*text-anchor="end">10:00 - 11:00<\/text><text x="64" y="\1" /)
  })

  test('starts the title below the time when they do not fit side by side', () => {
    const svg = planToSvg(
      planOf('events:\n  - { title: Breakfast, datetime: "2026-01-05 10:00" }\n  - { title: B, datetime: "2026-01-05 10:00" }\n'),
    )
    const [time, title] = [...blockGroup(svg, 'event-0-2026-01-05').matchAll(/ y="([\d.]+)"/g)].map((match) => Number(match[1]))

    expect(title! - time!).toBeCloseTo(11.5)
  })

  test('shows only the start time when three events share a day column', () => {
    const event = '  - { title: A, datetime: "2026-01-05 10:00" }\n'
    const svg = planToSvg(planOf(`events:\n${event.repeat(3)}`))

    expect(texts(blockGroup(svg, 'event-0-2026-01-05'))).toEqual(['10:00', 'A'])
  })

  test('wraps words that contain characters outside the measured set', () => {
    const svg = planToSvg(
      planOf('events:\n  - { title: "Café Tortoni → Ateneo ✨ Grand Splendid", datetime: "2026-01-05 10:00", duration: 120 }\n'),
    )

    expect(texts(blockGroup(svg, 'event-0-2026-01-05'))).toEqual([
      '10:00 - 12:00',
      'Café Tortoni →',
      'Ateneo ✨ Grand Splendid',
    ])
  })
})
