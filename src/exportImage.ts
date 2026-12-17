import { toBlob } from 'html-to-image'
import type { Plan } from './plan.ts'

export function planFileName(plan: Plan): string {
  const slug = plan.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${slug || 'plan'}.png`
}

export async function downloadPlanImage(node: HTMLElement, fileName: string): Promise<void> {
  const blob = await toBlob(node, {
    backgroundColor: '#ffffff',
    pixelRatio: 2,
    cacheBust: true,
  })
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
