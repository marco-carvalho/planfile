import { yaml } from '@codemirror/lang-yaml'
import { EditorView } from '@codemirror/view'
import CodeMirror from '@uiw/react-codemirror'
import type { Issue } from './plan.ts'

const editorExtensions = [
  yaml(),
  EditorView.lineWrapping,
  EditorView.theme({
    '&': { height: '100%', fontSize: '13px' },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      lineHeight: '1.6',
    },
    '.cm-gutters': { backgroundColor: '#f8fafc', border: 'none' },
    '&.cm-focused': { outline: 'none' },
  }),
]

export function YamlEditor({
  value,
  onChange,
  issues,
}: {
  value: string
  onChange: (next: string) => void
  issues: Issue[]
}) {
  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <CodeMirror
          className="absolute inset-0 overflow-hidden"
          value={value}
          onChange={onChange}
          extensions={editorExtensions}
          height="100%"
          basicSetup={{ foldGutter: true, highlightActiveLine: true }}
        />
      </div>

      {issues.length > 0 && (
        <div className="max-h-40 shrink-0 overflow-auto border-t border-amber-200 bg-amber-50 px-4 py-2">
          <p className="text-xs font-semibold text-amber-900">
            {issues.length === 1 ? '1 issue' : `${issues.length} issues`}
          </p>
          <ul className="mt-1 space-y-1">
            {issues.map((issue, index) => (
              <li key={index} className="text-xs text-amber-800">
                {issue.line !== undefined && (
                  <span className="mr-1 font-mono font-semibold">line {issue.line}:</span>
                )}
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
