import { useEffect, useState } from 'react'
import { ExportBar } from '../components/report/ExportBar.jsx'
import { ReportDocument } from '../components/report/ReportDocument.jsx'
import { SavedReportList } from '../components/report/SavedReportList.jsx'
import { OutlineButton } from '../components/ui/OutlineButton.jsx'
import { PageHeader } from '../components/ui/PageHeader.jsx'
import { recordTitle } from '../lib/reportMarkdown.js'
import { clearReports, deleteReport, loadReports } from '../lib/savedReports.js'

// Report page: the finished research saved in this browser tab (by the AI Scientist and Image
// Investigation pages), read as one clean document and exported. No database, no login.
export default function Report() {
  const [reports, setReports] = useState(loadReports)
  const [selectedId, setSelectedId] = useState(() => reports[0]?.id ?? null)
  const [problem, setProblem] = useState(null)
  const selected = reports.find((r) => r.id === selectedId) ?? reports[0] ?? null

  // While printing, the browser uses the page title as the PDF's suggested file name (and in the
  // page header), so it names the report. The normal title comes back when printing ends.
  const printTitle = selected ? `AstroLens report - ${recordTitle(selected)}` : null
  useEffect(() => {
    if (!printTitle) return undefined
    let previous = null
    const before = () => {
      if (previous === null) previous = document.title
      document.title = printTitle
    }
    const after = () => {
      if (previous !== null) document.title = previous
      previous = null
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      after()
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [printTitle])

  function remove(id) {
    const result = deleteReport(id)
    if (!result.ok) setProblem('Could not change the saved reports: this browser blocks storage for the page.')
    const left = loadReports().filter((r) => r.id !== id) // also hide it if the write failed
    setReports(left)
    if (id === selected?.id) setSelectedId(left[0]?.id ?? null)
  }

  function removeAll() {
    if (!clearReports()) setProblem('Could not clear the saved reports: this browser blocks storage for the page.')
    setReports([])
    setSelectedId(null)
  }

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Report"
          line="Finished research from the AI Scientist and Image Investigation, as one document you can read, download or print."
          action={
            <OutlineButton to="/" back>
              Back to home
            </OutlineButton>
          }
        />
      </div>

      <div className="mx-auto w-full max-w-content px-gutter pt-12 pb-24 sm:pt-16 print:max-w-none print:p-0">
        {problem && (
          <p role="alert" className="mb-6 border border-warn-400/50 bg-warn-400/[0.07] p-3 text-sm text-warn-200 print:hidden">
            {problem}
          </p>
        )}

        {!selected ? (
          <EmptyState />
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] print:block">
            <aside className="print:hidden lg:sticky lg:top-[calc(var(--spacing-nav)+1rem)]">
              <SavedReportList
                reports={reports}
                selectedId={selected.id}
                onSelect={setSelectedId}
                onDelete={remove}
                onClearAll={removeAll}
              />
            </aside>
            <div className="min-w-0 space-y-4">
              <div className="print:hidden">
                <ExportBar record={selected} />
              </div>
              {/* key: a new document for each report, so its sections start fresh */}
              <ReportDocument key={selected.id} record={selected} />
            </div>
          </div>
        )}
      </div>
    </>
  )
}

function EmptyState() {
  return (
    <div className="max-w-2xl border border-hairline bg-black/70 p-6 sm:p-8">
      <h2 className="font-display text-xl font-bold tracking-[0.04em] uppercase">No saved reports yet</h2>
      <p className="mt-3 leading-relaxed text-fg-muted">
        Every report from the AI Scientist and every Image Investigation result is saved here automatically, in this
        browser tab only. Ask a research question or investigate an image, then come back to read the result as one
        document and download it as Markdown or PDF.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <OutlineButton to="/ai-scientist">AI Scientist</OutlineButton>
        <OutlineButton to="/image-investigation">Image Investigation</OutlineButton>
      </div>
    </div>
  )
}
