import type { DragStart, DragStatus, DragView } from './eventDrag.ts'
import { BLOCK_INSET_X, BLOCK_TRIM_X, segmentBox, type EventSegment } from './layout.ts'
import { formatRange, PALETTE, type PlanEvent } from './plan.ts'

const DRAG_HIGHLIGHT: Record<DragStatus, string> = {
  valid: 'z-10 shadow-lg ring-2 ring-indigo-500',
  blocked: 'z-10 shadow-lg ring-2 ring-red-500 opacity-80',
}

function highlightClass(event: PlanEvent, dragged: DragView | null, selectedId?: string): string {
  if (event.id === dragged?.id) return DRAG_HIGHLIGHT[dragged.status]
  if (event.id === selectedId) return 'z-10 ring-2 ring-indigo-600'
  return ''
}

export function EventBlock({
  segment,
  startHour,
  dragged,
  selectedId,
  onDragStart,
}: {
  segment: EventSegment
  startHour: number
  dragged: DragView | null
  selectedId?: string
  onDragStart: (start: DragStart) => void
}) {
  const { event } = segment
  const colors = PALETTE[event.color]
  const box = segmentBox(segment, startHour)

  return (
    <div
      data-drag-mode="move"
      data-selected={event.id === selectedId ? 'true' : undefined}
      data-drag-status={event.id === dragged?.id ? dragged.status : undefined}
      onPointerDown={(pointer) => onDragStart({ event, pointer })}
      className={`absolute cursor-grab touch-none overflow-hidden border px-1 py-0.5 text-[10px] leading-[1.15] select-none ${colors.bg} ${colors.border} ${colors.text} ${highlightClass(event, dragged, selectedId)}`}
      style={{
        top: box.top,
        height: box.height,
        left: `calc(${box.leftRatio * 100}% + ${BLOCK_INSET_X}px)`,
        width: `calc(${box.widthRatio * 100}% - ${BLOCK_TRIM_X}px)`,
        borderRadius: `${box.topRadius}px ${box.topRadius}px ${box.bottomRadius}px ${box.bottomRadius}px`,
      }}
      title={`${event.title}\n${formatRange(event)}`}
    >
      {!segment.continuesBefore && (
        <div data-drag-mode="start" className="absolute inset-x-0 top-0 h-1.5 cursor-ns-resize" />
      )}
      {box.timeLabel && <div className="float-right ml-1 whitespace-nowrap opacity-70">{box.timeLabel}</div>}
      <div className="font-medium">{event.title}</div>
      {!segment.continuesAfter && (
        <div data-drag-mode="end" className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize" />
      )}
    </div>
  )
}
