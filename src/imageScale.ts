export type ImageSize = { width: number; height: number }

export const MIN_SCALE = 2
const HD_SHORT_SIDE = 3096
const HD_LONG_SIDE = 4128

export function imageScale({ width, height }: ImageSize): number {
  return Math.max(
    MIN_SCALE,
    HD_SHORT_SIDE / Math.min(width, height),
    HD_LONG_SIDE / Math.max(width, height),
  )
}
