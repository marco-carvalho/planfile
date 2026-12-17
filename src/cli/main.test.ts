import { readFile, stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { version } from '../../package.json'
import { parsePlan } from '../plan.ts'
import { HELP } from './help.ts'
import { planToIcs } from './ics.ts'
import { planToSvg } from './svg.ts'
import { createWorkspace, pngSize, runCli, SMALL_PLAN, svgSize, type Workspace } from './testing/cli.ts'

const NOW = new Date('2026-12-17T16:33:05.123Z')
const USAGE_HINT = 'Run "planfile --help" for usage.\n'

const BROKEN_PLAN = `title: Broken
events:
  - { title: "Lunch", datetime: "2026-02-30 12:00" }
  - { title: "Dinner", datetime: "2026-01-05 19:00", duration: -5 }
`

let workspace: Workspace

beforeEach(async () => {
  workspace = await createWorkspace()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(async () => {
  vi.useRealTimers()
  await workspace.remove()
})

function usage(message: string): { code: number; stdout: string; stderr: string } {
  return { code: 2, stdout: '', stderr: `planfile: ${message}\n${USAGE_HINT}` }
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  )
}

describe('check', () => {
  test('prints the site summary for a valid plan', async () => {
    const file = await workspace.write('plan.yaml', SMALL_PLAN)

    expect(await runCli(['check', file], '')).toEqual({ code: 0, stdout: '2 events · 2 days\n', stderr: '' })
  })

  test('summarizes a single event on a single day', async () => {
    const file = await workspace.write('plan.yaml', 'events:\n  - { title: A, datetime: "2026-01-05 10:00" }\n')

    expect(await runCli(['check', file], '')).toEqual({ code: 0, stdout: '1 event · 1 day\n', stderr: '' })
  })

  test('accepts a blank document like the site', async () => {
    const file = await workspace.write('blank.yaml', '\n')

    expect(await runCli(['check', file], '')).toEqual({ code: 0, stdout: '0 events\n', stderr: '' })
  })

  test('prints every issue with its file and exits 1', async () => {
    const file = await workspace.write('broken.yaml', BROKEN_PLAN)

    expect(await runCli(['check', file], '')).toEqual({
      code: 1,
      stdout: [
        `${file}: event #1 ("datetime"): invalid datetime.`,
        `${file}: event #2 ("duration"): must be a number of minutes, such as 90.`,
        '',
      ].join('\n'),
      stderr: '',
    })
  })

  test('prints YAML syntax errors with their line', async () => {
    const file = await workspace.write('syntax.yaml', 'title: x\nevents: [\n')
    const result = await runCli(['check', file], '')

    expect(result.code).toBe(1)
    expect(result.stdout).toMatch(new RegExp(`^${file}:3: Flow sequence in block collection must be sufficiently indented`))
    expect(result.stdout.endsWith('^\n')).toBe(true)
  })

  test('reads the plan from standard input with -', async () => {
    expect(await runCli(['check', '-'], SMALL_PLAN)).toEqual({ code: 0, stdout: '2 events · 2 days\n', stderr: '' })
    expect(await runCli(['check', '-'], 'events: 5\n')).toEqual({
      code: 1,
      stdout: '<stdin>: The "events" key is required and must be a list.\n',
      stderr: '',
    })
  })

  test('refuses -o', async () => {
    const file = await workspace.write('plan.yaml', SMALL_PLAN)

    expect(await runCli(['check', file, '-o', 'out.txt'], '')).toEqual(
      usage('"check" writes no file, so it does not take -o'),
    )
  })
})

describe('ics', () => {
  test('writes the calendar to standard output', async () => {
    const file = await workspace.write('plan.yaml', SMALL_PLAN)

    expect(await runCli(['ics', file], '')).toEqual({
      code: 0,
      stdout: planToIcs(parsePlan(SMALL_PLAN).plan!, NOW),
      stderr: '',
    })
  })

  test('writes the calendar to the -o file with the pinned clock', async () => {
    const file = await workspace.write('plan.yaml', SMALL_PLAN)
    const output = workspace.path('trip.ics')

    expect(await runCli(['ics', file, '--output', output], '')).toEqual({ code: 0, stdout: '', stderr: '' })
    const calendar = await readFile(output, 'utf8')
    expect(calendar).toBe(planToIcs(parsePlan(SMALL_PLAN).plan!, NOW))
    expect(calendar).toContain('\r\nDTSTAMP:20261217T163305Z\r\n')
  })

  test('reads standard input', async () => {
    const result = await runCli(['ics', '-'], SMALL_PLAN)

    expect(result.code).toBe(0)
    expect(result.stdout).toContain('\r\nX-WR-CALNAME:Lima weekend\r\n')
  })

  test('prints the issues on standard error and writes nothing', async () => {
    const file = await workspace.write('broken.yaml', BROKEN_PLAN)
    const output = workspace.path('trip.ics')

    expect(await runCli(['ics', file, '-o', output], '')).toEqual({
      code: 1,
      stdout: '',
      stderr: [
        `${file}: event #1 ("datetime"): invalid datetime.`,
        `${file}: event #2 ("duration"): must be a number of minutes, such as 90.`,
        '',
      ].join('\n'),
    })
    expect(await exists(output)).toBe(false)
  })

  test.each([
    { name: 'an empty event list', source: 'title: Empty\nevents: []\n' },
    { name: 'a blank document', source: '  \n' },
  ])('refuses $name', async ({ source }) => {
    expect(await runCli(['ics', '-'], source)).toEqual({
      code: 1,
      stdout: '',
      stderr: '<stdin>: the plan has no events\n',
    })
  })

  test('reports an output it cannot write', async () => {
    const file = await workspace.write('plan.yaml', SMALL_PLAN)
    const output = workspace.path('missing/trip.ics')

    expect(await runCli(['ics', file, '-o', output], '')).toEqual(
      usage(`cannot write ${output}: no such file or directory`),
    )
  })
})

describe('render', () => {
  test('writes an SVG drawn from the site layout', async () => {
    const file = await workspace.write('plan.yaml', SMALL_PLAN)
    const output = workspace.path('trip.svg')

    expect(await runCli(['render', file, '-o', output], '')).toEqual({ code: 0, stdout: '', stderr: '' })
    expect(await readFile(output, 'utf8')).toBe(planToSvg(parsePlan(SMALL_PLAN).plan!))
  })

  test('writes a PNG at twice the SVG size', async () => {
    const file = await workspace.write('plan.yaml', SMALL_PLAN)
    const output = workspace.path('trip.PNG')

    expect(await runCli(['render', file, '-o', output], '')).toEqual({ code: 0, stdout: '', stderr: '' })
    const png = await readFile(output)
    const svg = svgSize(planToSvg(parsePlan(SMALL_PLAN).plan!))
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(pngSize(png)).toEqual({ width: svg.width * 2, height: svg.height * 2 })
  })

  test('reads standard input', async () => {
    const output = workspace.path('trip.svg')

    expect((await runCli(['render', '-', '-o', output], SMALL_PLAN)).code).toBe(0)
    expect(await readFile(output, 'utf8')).toContain('>Lima weekend</text>')
  })

  test('prints the issues on standard error and writes nothing', async () => {
    const file = await workspace.write('broken.yaml', BROKEN_PLAN)
    const output = workspace.path('trip.png')
    const result = await runCli(['render', file, '-o', output], '')

    expect(result).toEqual({
      code: 1,
      stdout: '',
      stderr: expect.stringContaining(`${file}: event #1 ("datetime"): invalid datetime.\n`),
    })
    expect(await exists(output)).toBe(false)
  })

  test('refuses a plan without events', async () => {
    const output = workspace.path('trip.svg')

    expect(await runCli(['render', '-', '-o', output], 'events: []\n')).toEqual({
      code: 1,
      stdout: '',
      stderr: '<stdin>: the plan has no events\n',
    })
    expect(await exists(output)).toBe(false)
  })

  test('without -o writes a PNG next to the plan with the same name', async () => {
    const file = await workspace.write('peru.yaml', SMALL_PLAN)
    const output = workspace.path('peru.png')

    expect(await runCli(['render', file], '')).toEqual({ code: 0, stdout: `${output}\n`, stderr: '' })
    const png = await readFile(output)
    expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47])
  })

  test('without -o names the PNG after the plan title when reading standard input', async () => {
    const cwd = process.cwd()
    process.chdir(workspace.path(''))

    try {
      expect(await runCli(['render', '-'], SMALL_PLAN)).toEqual({ code: 0, stdout: 'lima-weekend.png\n', stderr: '' })
    } finally {
      process.chdir(cwd)
    }
    expect(await exists(workspace.path('lima-weekend.png'))).toBe(true)
  })

  test('without -o refuses to overwrite a plan that already ends in .png', async () => {
    const file = await workspace.write('trip.png', SMALL_PLAN)

    expect(await runCli(['render', file], '')).toEqual(
      usage(`"render" would overwrite ${file}; pass -o <out.svg|out.png>`),
    )
    expect(await readFile(file, 'utf8')).toBe(SMALL_PLAN)
  })

  test.each(['trip.pdf', 'trip', 'trip.svg.txt'])('refuses the output %s before reading the plan', async (output) => {
    expect(await runCli(['render', 'missing.yaml', '-o', output], '')).toEqual(
      usage(`"render" writes .svg or .png files, not "${output}"`),
    )
  })
})

describe('usage', () => {
  test.each([['--help'], ['-h'], ['check', 'plan.yaml', '--help']])('prints the help for %j', async (...args) => {
    expect(await runCli(args, '')).toEqual({ code: 0, stdout: HELP, stderr: '' })
  })

  test('documents every command, option and exit code in the help', () => {
    for (const fragment of ['check <file>', 'ics <file> [-o <out.ics>]', 'render <file> [-o <out.svg|out.png>]', '--output', '--help', '--version', 'Exit codes:', 'violet, indigo, cyan', 'npx -y github:marco-carvalho/planfile']) {
      expect(HELP).toContain(fragment)
    }
  })

  test.each([['--version'], ['-v']])('prints the package version for %s', async (flag) => {
    expect(await runCli([flag], '')).toEqual({ code: 0, stdout: `${version}\n`, stderr: '' })
  })

  test.each([
    { args: [], message: 'missing command' },
    { args: ['draw', 'plan.yaml'], message: 'unknown command "draw"' },
    { args: ['check'], message: 'missing <file> for "check"' },
    { args: ['ics', 'a.yaml', 'b.yaml'], message: 'unexpected argument "b.yaml"' },
    {
      args: ['check', 'plan.yaml', '--watch'],
      message: `Unknown option '--watch'. To specify a positional argument starting with a '-', place it at the end of the command after '--', as in '-- "--watch"`,
    },
    { args: ['ics', 'plan.yaml', '-o'], message: "Option '-o, --output <value>' argument missing" },
  ])('rejects $args', async ({ args, message }) => {
    expect(await runCli(args, '')).toEqual(usage(message))
  })

  test('reports a file it cannot read', async () => {
    const file = workspace.path('missing.yaml')

    expect(await runCli(['check', file], '')).toEqual(usage(`cannot read ${file}: no such file or directory`))
  })

  test('reports a directory given as the plan', async () => {
    const directory = workspace.path('')

    expect(await runCli(['check', directory], '')).toEqual(
      usage(`cannot read ${directory}: illegal operation on a directory`),
    )
  })

  test('reports standard input it cannot read', async () => {
    const stdin = new Readable({
      read() {
        this.destroy(new Error('stream closed'))
      },
    })

    expect(await runCli(['check', '-'], stdin)).toEqual(usage('cannot read <stdin>: stream closed'))
  })
})
