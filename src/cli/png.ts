const PNG_SCALE = 2

export async function svgToPng(svg: string): Promise<Uint8Array> {
  const { Resvg } = await import('@resvg/resvg-js')
  const resvg = new Resvg(svg, { fitTo: { mode: 'zoom', value: PNG_SCALE } })
  return resvg.render().asPng()
}
