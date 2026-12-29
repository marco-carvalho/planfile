const GLYPH_WIDTH_GROUPS: Readonly<Record<string, number>> = {
  ijl: 0.222,
  " ftI.,:;'!|/[]\\": 0.278,
  'r-()"`{}*': 0.333,
  'cksvxyzJ?_': 0.5,
  'abdeghnopqu0123456789$#L': 0.556,
  '+<>=~^': 0.584,
  FTZ: 0.611,
  'ABEKPSVXY&': 0.667,
  CDHNRUw: 0.722,
  GOQ: 0.778,
  mM: 0.833,
  '%': 0.889,
  W: 0.944,
  '@': 1.015,
}

const GLYPH_WIDTHS = new Map(
  Object.entries(GLYPH_WIDTH_GROUPS).flatMap(([glyphs, width]) => [...glyphs].map((glyph) => [glyph, width] as const)),
)

const DEFAULT_GLYPH_WIDTH = 0.6

const XML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}

export function textWidth(text: string, fontSize: number): number {
  return [...text].reduce((total, glyph) => total + (GLYPH_WIDTHS.get(glyph) ?? DEFAULT_GLYPH_WIDTH), 0) * fontSize
}

export function wrapText(text: string, fontSize: number, maxWidth: number, firstLineWidth = maxWidth): string[] {
  const words = text.trim().split(/\s+/)
  const startsBelow = firstLineWidth < maxWidth && textWidth(words[0]!, fontSize) > firstLineWidth
  const lines = startsBelow ? ['', words[0]!] : [words[0]!]
  for (const word of words.slice(1)) {
    const candidate = `${lines.at(-1)} ${word}`
    const limit = lines.length === 1 ? firstLineWidth : maxWidth
    if (textWidth(candidate, fontSize) <= limit) lines[lines.length - 1] = candidate
    else lines.push(word)
  }
  return lines
}

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (glyph) => XML_ESCAPES[glyph]!)
}
