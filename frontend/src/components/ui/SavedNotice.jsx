import { Link } from 'react-router-dom'
import { CircleAlert, FileText } from 'lucide-react'
import { saveProblemText } from '../../lib/savedReports.js'

// One line under a finished result: it was saved for the Report page (with a link), or why not.
export function SavedNotice({ saved }) {
  if (!saved) return null
  const problem = saveProblemText(saved)
  if (problem && !saved.ok) {
    return (
      <p role="status" className="flex items-start gap-2 text-xs leading-relaxed text-warn-300">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        {problem} The result is still shown here.
      </p>
    )
  }
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed text-fg-faint">
      <FileText aria-hidden="true" className="size-3.5 shrink-0" />
      {problem ?? 'Saved to the Report page (this browser tab only).'}
      <Link to="/report" className="text-fg-muted underline decoration-hairline-strong underline-offset-4 hover:text-fg">
        Open the Report page
      </Link>
    </p>
  )
}
