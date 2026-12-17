import { expect, test } from 'vitest'
import { parsePlan } from '../plan.ts'
import { svgToPng } from './png.ts'
import { planToSvg } from './svg.ts'
import { pngSize, SMALL_PLAN, svgSize } from './testing/cli.ts'

test('rasterizes the SVG into a PNG at twice its size', async () => {
  const svg = planToSvg(parsePlan(SMALL_PLAN).plan!)
  const png = await svgToPng(svg)

  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  expect(pngSize(png)).toEqual({ width: 708, height: 1192 })
  expect(pngSize(png)).toEqual({ width: svgSize(svg).width * 2, height: svgSize(svg).height * 2 })
})
