import { useMemo, useRef, type PointerEvent as ReactPointerEvent, type Ref } from 'react'
import { EventBlock } from './EventBlock.tsx'
import { dragViewOf, previewPlan, useEventDrag, type DragStart, type DragView } from './eventDrag.ts'
import { useEventSelection } from './eventSelection.ts'
import { buildLayout, DAY_WIDTH, GUTTER_WIDTH, HOUR_HEIGHT, withHoursOf } from './layout.ts'
import type { Plan, PlanEvent } from './plan.ts'
import { dateFromIso, formatMinutes } from './time.ts'
import type { EventEdit } from './yamlEdits.ts'

const DAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

function dragCursorClass(view: DragView | null): string {
  if (!view) return ''
  if (view.status === 'blocked') return 'cursor-not-allowed **:cursor-not-allowed'
  return view.mode === 'move'
    ? 'cursor-grabbing **:cursor-grabbing'
    : 'cursor-ns-resize **:cursor-ns-resize'
}

function isOnEvent(target: EventTarget): boolean {
  return target instanceof Element && target.closest('[data-drag-mode]') !== null
}

function calendarHint(dragged: DragView | null, selected: PlanEvent | null): string | null {
  if (dragged?.status === 'blocked') return 'Overlaps another activity · release to cancel'
  if (selected) return `“${selected.title}” selected · Delete to remove · Esc to deselect`
  return null
}

function CalendarHint({ message }: { message: string }) {
  return (
    <div className="pointer-events-none sticky bottom-0 left-0 z-40 h-0">
      <p className="absolute bottom-3 left-3 rounded-md bg-slate-900/85 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow">
        {message}
      </p>
    </div>
  )
}

export function PlanCalendar({
  plan: sourcePlan,
  onEventEdit,
  onEventDelete,
  ref,
}: {
  plan: Plan
  onEventEdit: (edit: EventEdit) => boolean
  onEventDelete: (index: number) => boolean
  ref?: Ref<HTMLDivElement>
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const selection = useEventSelection(sourcePlan, onEventDelete)
  const { drag, startDrag } = useEventDrag(sourcePlan, {
    onCommit: onEventEdit,
    onClick: selection.toggle,
  })

  const handleDragStart = (start: DragStart): void => {
    containerRef.current?.focus({ preventScroll: true })
    startDrag(start)
  }

  const handleBackgroundPointerDown = (pointer: ReactPointerEvent<HTMLElement>): void => {
    if (!isOnEvent(pointer.target)) selection.clear()
  }

  const dragged = dragViewOf(drag)
  const hint = calendarHint(dragged, selection.selected)
  const baseLayout = useMemo(() => buildLayout(sourcePlan.events, sourcePlan.days), [sourcePlan])
  const plan = useMemo(() => previewPlan(sourcePlan, drag), [sourcePlan, drag])
  const layout = useMemo(
    () => (drag ? withHoursOf(buildLayout(plan.events, plan.days), baseLayout) : baseLayout),
    [drag, plan, baseLayout],
  )

  if (plan.days.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-500">
        No events with a valid date yet. Add an item under
        <code className="mx-1 rounded bg-slate-100 px-1">events</code>
        to see the calendar.
      </div>
    )
  }

  const hours = Array.from(
    { length: Math.max(layout.endHour - layout.startHour, 1) },
    (_, index) => layout.startHour + index,
  )
  const gridHeight = hours.length * HOUR_HEIGHT
  const minWidth = GUTTER_WIDTH + plan.days.length * DAY_WIDTH

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      onKeyDown={selection.handleKeyDown}
      onPointerDown={handleBackgroundPointerDown}
      className={`h-full overflow-auto bg-white outline-none ${dragCursorClass(dragged)}`}
    >
      <div ref={ref} className="bg-white" style={{ minWidth }}>
        <header className="border-b border-slate-200 px-6 py-4 text-center">
          <h2 className="text-lg font-semibold text-slate-900">{plan.title}</h2>
        </header>

        <div
          className="grid"
          style={{
            gridTemplateColumns: `${GUTTER_WIDTH}px repeat(${plan.days.length}, minmax(${DAY_WIDTH}px, 1fr))`,
            minWidth,
          }}
        >
          <div className="sticky top-0 left-0 z-30 border-r border-b border-slate-200 bg-white" />
          {plan.days.map((date) => (
            <div
              key={`head-${date}`}
              className="sticky top-0 z-20 border-r border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-center text-xs font-semibold text-slate-600"
            >
              {DAY_FORMATTER.format(dateFromIso(date))}
            </div>
          ))}

          <div
            className="sticky left-0 z-10 border-r border-slate-200 bg-white"
            style={{ height: gridHeight }}
          >
            {hours.map((hour, index) => (
              <div
                key={`hour-${hour}`}
                className="absolute right-2 -translate-y-1/2 text-[10px] font-medium text-slate-400"
                style={{ top: index * HOUR_HEIGHT }}
              >
                {index === 0 ? '' : formatMinutes(hour * 60)}
              </div>
            ))}
          </div>

          {layout.days.map((day) => (
            <div
              key={`col-${day.date}`}
              className="relative border-r border-slate-200"
              style={{ height: gridHeight }}
            >
              {hours.map((hour, index) => (
                <div
                  key={`line-${day.date}-${hour}`}
                  className="absolute inset-x-0 border-t border-slate-100"
                  style={{ top: index * HOUR_HEIGHT }}
                />
              ))}
              {day.segments.map((segment) => (
                <EventBlock
                  key={segment.key}
                  segment={segment}
                  startHour={layout.startHour}
                  dragged={dragged}
                  selectedId={selection.selected?.id}
                  onDragStart={handleDragStart}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      {hint && <CalendarHint message={hint} />}
    </div>
  )
}
