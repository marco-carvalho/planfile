import { describe, expect, test } from 'vitest'
import { PALETTE } from './plan.ts'
import { colorOfClass, TAILWIND_COLORS } from './tailwindColors.ts'

function renderedHex(cssColor: string): string {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext('2d')!
  context.fillStyle = cssColor
  context.fillRect(0, 0, 1, 1)
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
  return `#${[red!, green!, blue!].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

describe('TAILWIND_COLORS', () => {
  test.each(Object.entries(TAILWIND_COLORS))('%s is the sRGB colour the site renders', (name, hex) => {
    const variable = getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim()

    expect(variable).not.toBe('')
    expect(renderedHex(variable)).toBe(hex)
  })

  test.each(Object.values(PALETTE).flatMap((colors) => Object.values(colors)))(
    'the site class %s has a known colour',
    (className) => {
      expect(colorOfClass(className)).toMatch(/^#[0-9a-f]{6}$/)
    },
  )
})
