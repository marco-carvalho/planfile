import { PALETTE } from '../plan.ts'

const RUN = 'npx -y github:marco-carvalho/planfile'

export const HELP = `Usage: planfile <command> <file> [options]

Check, export and draw a Planfile plan: the YAML itinerary edited at
https://marco-carvalho.github.io/planfile/. The CLI uses the site's own parser
and calendar layout, so both always agree. Use - as <file> to read standard input.

Commands:
  check <file>
      Validate the plan exactly like the site. Every issue is printed as
      <file>:<line>: <message> (or <file>: <message> when it has no line) and the
      exit code is 1. A valid plan prints the site's summary, such as
      "186 events · 16 days".

  ics <file> [-o <out.ics>]
      Export an iCalendar (RFC 5545) file with one event per plan event. Times are
      floating local times without a time zone, so a 09:45 flight stays 09:45
      wherever the calendar is opened. Each event's UID comes from the plan title,
      the event title and its start, so re-importing an unchanged plan updates the
      same events. Writes to standard output unless -o is given.

  render <file> [-o <out.svg|out.png>]
      Draw the calendar like the site's "Download image". The format comes from the
      extension of -o: .svg is vector, .png is rasterized at 2x or more, so it has
      at least 3096x4128 pixels in either orientation. Without -o it writes a PNG
      next to the plan with the same name (trip.yaml becomes trip.png) and prints
      its path; when the plan comes from standard input, the PNG goes to the current
      directory, named after the plan title like the site's "Download image".

  ics and render write nothing and exit 1 when the plan has issues (printed like
  check does, but on standard error) or has no events.

Options:
  -o, --output <path>   File that ics or render writes
  -h, --help            Show this help
  -v, --version         Print the version

Plan format:
  title: Weekend in Lima
  events:
    - { title: "Flight to Lima", datetime: "2026-08-08 09:45", duration: 200, color: indigo }
    - title: Dinner at Isolina
      datetime: 2026-08-08 19:30
      color: yellow

  Every event needs a title and a datetime written as YYYY-MM-DD HH:MM. duration is
  in minutes (default: one hour, ending at midnight at the latest). color is one of
  ${Object.keys(PALETTE).join(', ')} (default: indigo).
  Overlapping events are reported as issues.

Exit codes:
  0  success
  1  the plan has issues or no events
  2  usage error: unknown command or option, missing argument, unreadable input or
     unwritable output

Examples:
  ${RUN} check trip.yaml
  ${RUN} ics trip.yaml -o trip.ics
  ${RUN} render trip.yaml
  cat trip.yaml | ${RUN} render - -o trip.svg
`
