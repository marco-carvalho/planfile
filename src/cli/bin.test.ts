import { afterEach, expect, test, vi } from 'vitest'
import { version } from '../../package.json'

const originalArgv = process.argv

afterEach(() => {
  process.argv = originalArgv
  process.exitCode = undefined
})

test('runs the command line from process arguments and sets the exit code', async () => {
  process.argv = ['node', 'planfile', '--version']
  const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

  await import('./bin.ts')

  expect(write).toHaveBeenCalledWith(`${version}\n`)
  expect(process.exitCode).toBe(0)
})
