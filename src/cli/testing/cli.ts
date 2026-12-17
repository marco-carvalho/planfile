import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { text } from 'node:stream/consumers'
import { main } from '../main.ts'

export type CliResult = { code: number; stdout: string; stderr: string }

export type Workspace = {
  path: (name: string) => string
  write: (name: string, content: string) => Promise<string>
  remove: () => Promise<void>
}

export const SMALL_PLAN = `title: Lima weekend

events:
  - { title: "Flight, LA2414", datetime: "2026-08-21 22:30", duration: 90, color: indigo }
  - title: Ceviche; at Isolina
    datetime: 2026-08-22 13:00
    color: yellow
`

export async function runCli(args: string[], stdin: string | Readable): Promise<CliResult> {
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  const stdoutText = text(stdout)
  const stderrText = text(stderr)
  const input = typeof stdin === 'string' ? Readable.from([stdin]) : stdin
  const code = await main(args, { stdin: input, stdout, stderr })
  stdout.end()
  stderr.end()
  return { code, stdout: await stdoutText, stderr: await stderrText }
}

export async function createWorkspace(): Promise<Workspace> {
  const root = await mkdtemp(join(tmpdir(), 'planfile-cli-'))
  const path = (name: string): string => join(root, name)
  return {
    path,
    write: async (name, content) => {
      await writeFile(path(name), content)
      return path(name)
    },
    remove: () => rm(root, { recursive: true, force: true }),
  }
}

export function pngSize(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

export function svgSize(svg: string): { width: number; height: number } {
  const [, width, height] = /<svg[^>]* width="([\d.]+)" height="([\d.]+)"/.exec(svg)!
  return { width: Number(width), height: Number(height) }
}

