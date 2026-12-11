import { useState } from 'react'
import { ClipboardCopy, Download, Printer } from 'lucide-react'
import { buildMarkdown, downloadText, markdownFileName, summaryText } from '../../lib/reportMarkdown.js'

const BUTTON =
  'caps inline-flex min-h-10 items-center gap-2 border border-hairline-strong px-3.5 text-[10.5px] text-fg transition-colors hover:border-fg hover:bg-white/10'

// Copy text to the clipboard; older browsers (or blocked clipboard access) use a hidden text box.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.opacity = '0'
    document.body.appendChild(box)
    box.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    box.remove()
    return ok
  }
}

// Export the selected report: Markdown file, the browser's print dialog (for PDF), or the summary as text.
export function ExportBar({ record }) {
  const [copyStatus, setCopyStatus] = useState(null)

  async function copySummary() {
    const ok = await copyText(summaryText(record))
    setCopyStatus(ok ? 'Summary copied.' : 'Could not copy: the browser blocked the clipboard.')
    setTimeout(() => setCopyStatus(null), 2500)
  }

  return (
    <div className="border border-hairline bg-black/70 p-3 sm:p-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => downloadText(markdownFileName(record), buildMarkdown(record))} className={BUTTON}>
          <Download aria-hidden="true" className="size-3.5" />
          Download Markdown
        </button>
        <button type="button" onClick={() => window.print()} className={BUTTON}>
          <Printer aria-hidden="true" className="size-3.5" />
          Save as PDF (print)
        </button>
        <button type="button" onClick={copySummary} className={BUTTON}>
          <ClipboardCopy aria-hidden="true" className="size-3.5" />
          Copy summary
        </button>
      </div>
      {/* Print hints: the browser's own "Save as PDF" keeps real text; "Microsoft Print to PDF" makes pictures. */}
      <p className="mt-2 text-xs leading-relaxed text-fg-faint">
        For a PDF, choose the browser’s own “Save as PDF” as the destination, not “Microsoft Print to PDF” (that one
        turns the page into pictures, so the text cannot be copied). Tip: untick “Headers and footers” for a clean page.
        {copyStatus && (
          <span role="status" className="ml-2 text-fg-muted">
            {copyStatus}
          </span>
        )}
      </p>
    </div>
  )
}
