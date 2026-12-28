import { toBlob } from 'html-to-image'
import { imageScale, MIN_SCALE } from './imageScale.ts'

function renderImage(node: HTMLElement, pixelRatio: number): Promise<Blob | null> {
  return toBlob(node, { backgroundColor: '#ffffff', pixelRatio, cacheBust: true })
}

export async function downloadPlanImage(node: HTMLElement, fileName: string): Promise<void> {
  const scale = imageScale({ width: node.offsetWidth, height: node.offsetHeight })
  const blob = (await renderImage(node, scale)) ?? (await renderImage(node, MIN_SCALE))
  if (!blob) throw new Error('The image could not be generated.')

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
