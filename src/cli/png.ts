import { imageScale } from '../imageScale.ts'

export async function svgToPng(svg: string): Promise<Uint8Array> {
  const { Resvg } = await import('@resvg/resvg-js')
  const value = imageScale(new Resvg(svg))
  return new Resvg(svg, { fitTo: { mode: 'zoom', value } }).render().asPng()
}
