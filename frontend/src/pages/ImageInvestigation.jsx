import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, KeyRound } from 'lucide-react'
import { analyzeImage, getGeminiStatus } from '../api.js'
import { saveImageReport } from '../lib/savedReports.js'
import { SavedNotice } from '../components/ui/SavedNotice.jsx'
import { ImageLimitations, ImageNotes } from '../components/investigation/ImageNotes.jsx'
import { RotatingGalaxy } from '../components/decor/RotatingGalaxy.jsx'
import { InvestigationDemo } from '../components/illustrations/InvestigationDemo.jsx'
import { AiInterpretation } from '../components/investigation/AiInterpretation.jsx'
import { ProcessingStatus } from '../components/investigation/ProcessingStatus.jsx'
import { RetrievedFacts } from '../components/investigation/RetrievedFacts.jsx'
import { UploadPanel } from '../components/investigation/UploadPanel.jsx'
import { OutlineButton } from '../components/ui/OutlineButton.jsx'
import { ErrorBoundary } from '../components/ui/ErrorBoundary.jsx'
import { BackendWakingNotice } from '../components/layout/BackendWakingNotice.jsx'
import { PageHeader } from '../components/ui/PageHeader.jsx'
import { useBackendStatus } from '../hooks/useBackendHealth.js'
import { loadUserKey, saveUserKey } from '../lib/geminiKey.js'
import { checkImageFile } from '../lib/imageUpload.js'
import { cleanImageResult } from '../lib/imageResult.js'

// Image Investigation: upload a sky photo -> POST /api/image/analyze.
// The backend asks Gemini Vision once (or reuses its cached answer for the same image + name),
// then looks the names up in SIMBAD and searches NASA images. This page only shows what comes back.

// Which kind of problem it was (chooses the title and the advice shown).
function errorKind(error) {
  const code = error?.code
  const message = String(error?.message ?? '')
  if (['unsupported_file', 'not_an_image', 'empty_file', 'file_too_large'].includes(code)) return 'file'
  if (code === 'gemini_daily_limit' || code === 'gemini_budget_used_up') return 'limit'
  if (code === 'backend_timeout' || (code === 'gemini_unavailable' && message.includes('did not answer within'))) return 'timeout'
  if (code === 'gemini_key_problem' || code === 'invalid_key_header') return 'key'
  if (code === 'rate_limited') return 'rate'
  if (code === 'backend_offline') return 'offline'
  return 'other'
}

const ERROR_TEXT = {
  file: ['This file cannot be analysed', 'Choose a JPG, JPEG or PNG image of up to 8 MB.'],
  limit: ['Daily Gemini limit reached', 'You can continue with your own free Gemini key: it stays in this browser tab only.'],
  timeout: ['Gemini took too long', 'A timeout is not retried automatically (to protect the daily quota). Please try again in a minute.'],
  key: ['Problem with the Gemini key', 'Check the key in Settings, or remove it to use the server key.'],
  rate: ['Too many requests', 'This speed limit protects the free Gemini quota. Please wait a little, then try again.'],
  offline: ['Backend not connected', 'If this is the online version, the free host may still be asleep: try again in a minute. If you run AstroLens yourself, start the backend (see "Run the backend" in the README).'],
  other: ['The analysis stopped', null],
}

export default function ImageInvestigation() {
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [fileProblem, setFileProblem] = useState(null)
  const [objectName, setObjectName] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [saved, setSaved] = useState(null) // was the result saved for the Report page?
  const [error, setError] = useState(null)
  const [userKey, setUserKey] = useState(loadUserKey)
  const [showSettings, setShowSettings] = useState(false)
  const [geminiStatus, setGeminiStatus] = useState(null)
  const answerRef = useRef(null)
  const abortRef = useRef(null)

  const refreshStatus = useCallback(() => {
    getGeminiStatus().then(setGeminiStatus)
  }, [])

  useEffect(() => {
    refreshStatus()
    return () => abortRef.current?.abort()
  }, [refreshStatus])

  // The backend may have been asleep (free host): read "Gemini calls left" again once it answers.
  const health = useBackendStatus()
  useEffect(() => {
    if (health === 'connected') refreshStatus()
  }, [health, refreshStatus])

  // The preview uses a temporary local address for the file; free it when it is replaced.
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl])

  function chooseFile(chosen) {
    const problem = checkImageFile(chosen)
    setFileProblem(problem)
    setResult(null)
    setError(null)
    if (problem) {
      setFile(null)
      setPreviewUrl(null)
      return
    }
    setFile(chosen)
    setPreviewUrl(URL.createObjectURL(chosen))
  }

  async function analyze(nameOverride) {
    if (!file || busy) return
    const name = (nameOverride ?? objectName).trim()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setResult(null)
    setSaved(null)
    setError(null)
    try {
      const data = await analyzeImage({
        file,
        objectName: name || null,
        userKey,
        signal: controller.signal,
      })
      // Make the answer safe to draw (every list a list, every text a text), then keep a copy for the Report page.
      const safe = cleanImageResult(data)
      setResult(safe)
      // Keep a copy for the Report page: file name and object name only, never the image itself.
      setSaved(saveImageReport({ fileName: file.name, objectName: name || null, response: safe }))
      // On phones the result is below the upload area: bring it into view.
      if (window.matchMedia('(max-width: 1023px)').matches) {
        requestAnimationFrame(() => answerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
      }
    } catch (problem) {
      if (problem?.name === 'AbortError') return
      setError({ kind: errorKind(problem), message: String(problem?.message ?? 'Unknown problem') })
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setBusy(false)
        refreshStatus()
      }
    }
  }

  function answerQuestion(answer) {
    setObjectName(answer)
    analyze(answer)
  }

  function saveKey(key) {
    saveUserKey(key)
    setUserKey(key)
  }

  function openSettings() {
    setShowSettings(true)
    requestAnimationFrame(() => document.getElementById('ai-settings')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  const ai = result?.ai_interpretation

  return (
    <>
      <PageHeader
        title="Image Investigation"
        line="Upload a sky photo: Gemini describes what it sees, then AstroLens looks the object up in SIMBAD and the NASA Image Library."
        action={
          <OutlineButton to="/" back variant="ghost">
            Back to home
          </OutlineButton>
        }
      />

      <div className="mx-auto w-full max-w-content px-gutter pt-12 pb-24 sm:pt-16">
        <BackendWakingNotice />
        <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
          <UploadPanel
            file={file}
            previewUrl={previewUrl}
            fileProblem={fileProblem}
            objectName={objectName}
            busy={busy}
            userKey={userKey}
            geminiStatus={geminiStatus}
            onFile={chooseFile}
            onObjectName={setObjectName}
            onAnalyze={() => analyze()}
            onSaveKey={saveKey}
            showSettings={showSettings}
            onToggleSettings={() => setShowSettings((value) => !value)}
          />

          <div ref={answerRef} className="scroll-mt-24 space-y-6">
            {error && <ErrorBox error={error} onOpenSettings={openSettings} />}
            {busy ? (
              <ErrorBoundary
                variant="media"
                fallback={<p className="panel p-4 text-sm text-fg-muted">Analysing… this can take up to about a minute.</p>}
              >
                <ProcessingStatus previewUrl={previewUrl} />
              </ErrorBoundary>
            ) : ai ? (
              <ErrorBoundary resetKey={result}>
                <AiInterpretation
                  ai={ai}
                  objectNameFromUser={result.input?.object_name_from_user}
                  busy={busy}
                  onAnswer={answerQuestion}
                />
              </ErrorBoundary>
            ) : (
              // Empty state: the rotating galaxy and the illustration of how an investigation works.
              <div className="space-y-8">
                <div className="mx-auto max-w-[22rem]">
                  <RotatingGalaxy first />
                </div>
                <InvestigationDemo />
              </div>
            )}
          </div>
        </div>

        {result && !busy && (
          <div className="mt-16 space-y-12">
            {/* Each section has its own safety net: one failing section never takes the others down. */}
            <ErrorBoundary resetKey={result}>
              <SavedNotice saved={saved} />
            </ErrorBoundary>
            <RetrievedFacts facts={result.retrieved_facts} />
            <ErrorBoundary resetKey={result}>
              <ImageNotes notes={result.notes} />
            </ErrorBoundary>
            <ErrorBoundary resetKey={result}>
              <ImageLimitations result={result} />
            </ErrorBoundary>
          </div>
        )}
      </div>
    </>
  )
}

function ErrorBox({ error, onOpenSettings }) {
  const [title, hint] = ERROR_TEXT[error.kind]
  return (
    <div role="alert" className="notice-warn p-4">
      <p className="flex items-center gap-2 font-display font-semibold tracking-[0.06em] text-warn-300 uppercase">
        <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
        {title}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-warn-200">{error.message}</p>
      {hint && <p className="mt-2 text-sm leading-relaxed text-fg-muted">{hint}</p>}
      {error.kind === 'limit' && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="caps btn btn-secondary mt-3 px-3 text-[10.5px]"
        >
          <KeyRound aria-hidden="true" className="size-3.5" />
          Use your own Gemini key
        </button>
      )}
    </div>
  )
}
