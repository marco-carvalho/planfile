import { readFile, writeFile } from 'node:fs/promises'
import { extname, join, parse, resolve } from 'node:path'
import { text } from 'node:stream/consumers'
import { getSystemErrorMap, parseArgs } from 'node:util'
import { version } from '../../package.json'
import { parsePlan, planFileName, planSummary, type Issue, type Plan } from '../plan.ts'
import { HELP } from './help.ts'
import { planToIcs } from './ics.ts'
import { svgToPng } from './png.ts'
import { planToSvg } from './svg.ts'

export type Streams = {
  stdin: NodeJS.ReadableStream
  stdout: NodeJS.WritableStream
  stderr: NodeJS.WritableStream
}

type CommandName = 'check' | 'ics' | 'render'

type Invocation =
  | { kind: 'help' }
  | { kind: 'version' }
  | { kind: 'command'; command: CommandName; file: string; output?: string }

type CommandInvocation = Extract<Invocation, { kind: 'command' }>

type LoadedPlan = { label: string; plan: Plan | null; issues: Issue[] }

type Command = (invocation: CommandInvocation, streams: Streams) => Promise<number>

type Renderer = (plan: Plan) => Promise<string | Uint8Array>

const EXIT_SUCCESS = 0
const EXIT_PLAN_ISSUES = 1
const EXIT_USAGE = 2

const STDIN_FILE = '-'

const OPTIONS = {
  output: { type: 'string', short: 'o' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} as const

const RENDERERS = new Map<string, Renderer>([
  ['.svg', async (plan) => planToSvg(plan)],
  ['.png', (plan) => svgToPng(planToSvg(plan))],
])

function isCommandName(name: string): name is CommandName {
  return COMMANDS.has(name)
}

function parseInvocation(args: string[]): Invocation {
  const { values, positionals } = parseArgs({ args, options: OPTIONS, allowPositionals: true })
  if (values.help) return { kind: 'help' }
  if (values.version) return { kind: 'version' }

  const [command, file, ...extra] = positionals
  if (command === undefined) throw new Error('missing command')
  if (!isCommandName(command)) throw new Error(`unknown command "${command}"`)
  if (file === undefined) throw new Error(`missing <file> for "${command}"`)
  if (extra.length > 0) throw new Error(`unexpected argument "${extra[0]}"`)
  return { kind: 'command', command, file, output: values.output }
}

function systemReason(error: NodeJS.ErrnoException): string {
  return getSystemErrorMap().get(error.errno ?? 0)?.[1] ?? error.message
}

function readSource(file: string, stdin: NodeJS.ReadableStream): Promise<string> {
  return file === STDIN_FILE ? text(stdin) : readFile(file, 'utf8')
}

async function loadPlan(file: string, streams: Streams): Promise<LoadedPlan> {
  const label = file === STDIN_FILE ? '<stdin>' : file
  const source = await readSource(file, streams.stdin).catch((error: Error) => {
    throw new Error(`cannot read ${label}: ${systemReason(error)}`)
  })
  return { label, ...parsePlan(source) }
}

async function writeOutput(path: string, data: string | Uint8Array): Promise<void> {
  await writeFile(path, data).catch((error: Error) => {
    throw new Error(`cannot write ${path}: ${systemReason(error)}`)
  })
}

function issueLine(label: string, issue: Issue): string {
  const location = issue.line === undefined ? label : `${label}:${issue.line}`
  return `${location}: ${issue.message.trimEnd()}\n`
}

function reportIssues(stream: NodeJS.WritableStream, label: string, issues: Issue[]): void {
  for (const issue of issues) stream.write(issueLine(label, issue))
}

function exportProblems({ plan, issues }: LoadedPlan): Issue[] {
  if (issues.length > 0) return issues
  return plan?.events.length ? [] : [{ message: 'the plan has no events' }]
}

async function exportablePlan(invocation: CommandInvocation, streams: Streams): Promise<Plan | null> {
  const loaded = await loadPlan(invocation.file, streams)
  const problems = exportProblems(loaded)
  reportIssues(streams.stderr, loaded.label, problems)
  return problems.length === 0 ? loaded.plan : null
}

const check: Command = async (invocation, streams) => {
  if (invocation.output !== undefined) throw new Error('"check" writes no file, so it does not take -o')
  const { label, plan, issues } = await loadPlan(invocation.file, streams)
  reportIssues(streams.stdout, label, issues)
  if (issues.length > 0) return EXIT_PLAN_ISSUES
  streams.stdout.write(`${planSummary(plan)}\n`)
  return EXIT_SUCCESS
}

const ics: Command = async (invocation, streams) => {
  const plan = await exportablePlan(invocation, streams)
  if (!plan) return EXIT_PLAN_ISSUES
  const calendar = planToIcs(plan, new Date())
  if (invocation.output === undefined) streams.stdout.write(calendar)
  else await writeOutput(invocation.output, calendar)
  return EXIT_SUCCESS
}

function rendererFor(output: string): Renderer {
  const renderer = RENDERERS.get(extname(output).toLowerCase())
  if (!renderer) throw new Error(`"render" writes .svg or .png files, not "${output}"`)
  return renderer
}

function defaultOutput(file: string, plan: Plan): string {
  if (file === STDIN_FILE) return planFileName(plan)
  const { dir, name } = parse(file)
  const output = join(dir, `${name}.png`)
  if (resolve(output) === resolve(file)) throw new Error(`"render" would overwrite ${file}; pass -o <out.svg|out.png>`)
  return output
}

const render: Command = async (invocation, streams) => {
  if (invocation.output !== undefined) rendererFor(invocation.output)
  const plan = await exportablePlan(invocation, streams)
  if (!plan) return EXIT_PLAN_ISSUES
  const output = invocation.output ?? defaultOutput(invocation.file, plan)
  await writeOutput(output, await rendererFor(output)(plan))
  if (invocation.output === undefined) streams.stdout.write(`${output}\n`)
  return EXIT_SUCCESS
}

const COMMANDS = new Map<string, Command>([
  ['check', check],
  ['ics', ics],
  ['render', render],
])

async function run(args: string[], streams: Streams): Promise<number> {
  const invocation = parseInvocation(args)
  if (invocation.kind === 'help') {
    streams.stdout.write(HELP)
    return EXIT_SUCCESS
  }
  if (invocation.kind === 'version') {
    streams.stdout.write(`${version}\n`)
    return EXIT_SUCCESS
  }
  return COMMANDS.get(invocation.command)!(invocation, streams)
}

export function main(args: string[], streams: Streams): Promise<number> {
  return run(args, streams).catch((error: Error) => {
    streams.stderr.write(`planfile: ${error.message}\nRun "planfile --help" for usage.\n`)
    return EXIT_USAGE
  })
}
