import { describe, expect, test } from 'vitest'
import { imageScale } from './imageScale.ts'

describe('imageScale', () => {
  test.each([
    { name: 'a narrow', size: { width: 516, height: 1194 }, scale: 6 },
    { name: 'an almost square', size: { width: 1100, height: 1376 }, scale: 3 },
    { name: 'a landscape', size: { width: 2426, height: 1032 }, scale: 3 },
  ])('makes $name calendar reach the WhatsApp HD size on both sides', ({ size, scale }) => {
    expect(imageScale(size)).toBe(scale)
  })

  test('never goes below twice the calendar size', () => {
    expect(imageScale({ width: 6000, height: 4000 })).toBe(2)
  })
})
