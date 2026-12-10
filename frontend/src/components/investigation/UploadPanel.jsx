import { useRef, useState } from 'react'
import { CircleAlert, ImageUp, KeyRound, ScanSearch } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { SettingsPanel } from '../scientist/SettingsPanel.jsx'

// "2.4 MB" / "830 KB"
function fileSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

// The left column: choose an image (drag and drop or click), see it large, optionally type the
// object's name, and press Analyze. Also the "Gemini calls left today" counter and the key settings.
export function UploadPanel({
  file,
  previewUrl,
  fileProblem,
  objectName,
  busy,
  userKey,
  geminiStatus,
  onFile,
  onObjectName,
  onAnalyze,
  onSaveKey,
  showSettings,
  onToggleSettings,
}) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)

  function drop(event) {
    event.preventDefault()
    setDragging(false)
    if (!busy && event.dataTransfer.files?.[0]) onFile(event.dataTransfer.files[0])
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onAnalyze()
        }}
        className="border border-hairline bg-black/70 p-4 sm:p-6"
      >
        {/* ---------- drop zone / preview ---------- */}
        <div
          onDragOver={(event) => {
            event.preventDefault()
            if (!busy) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={cn(
            'relative border border-dashed transition-colors',
            dragging ? 'border-fg bg-white/[0.06]' : 'border-hairline-strong',
            fileProblem && 'border-warn-400',
          )}
        >
          <input
            ref={inputRef}
            id="image-file"
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            disabled={busy}
            onChange={(event) => {
              if (event.target.files?.[0]) onFile(event.target.files[0])
              event.target.value = '' // so choosing the same file again still counts as a change
            }}
            className="sr-only"
          />
          {previewUrl ? (
            <div className="p-3">
              <img
                src={previewUrl}
                alt="The image you chose (preview)"
                className="mx-auto max-h-[26rem] w-auto max-w-full object-contain"
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 truncate font-mono text-[11px] text-fg-faint">
                  {file.name} · {fileSize(file.size)}
                </p>
                <label
                  htmlFor="image-file"
                  className={cn(
                    'caps cursor-pointer border border-hairline-strong px-3 py-2 text-[10.5px] text-fg-muted transition-colors hover:border-fg hover:text-fg',
                    busy && 'pointer-events-none opacity-40',
                  )}
                >
                  Choose another image
                </label>
              </div>
            </div>
          ) : (
            <label htmlFor="image-file" className="flex cursor-pointer flex-col items-center gap-3 px-6 py-14 text-center">
              <ImageUp aria-hidden="true" className="size-8 text-fg-muted" strokeWidth={1.25} />
              <span className="font-display text-lg font-semibold tracking-[0.06em] uppercase">
                Drop a sky photo here
              </span>
              <span className="text-sm text-fg-muted">or click to choose a file</span>
              <span className="font-mono text-[11px] text-fg-faint">JPG, JPEG or PNG · up to 8 MB</span>
            </label>
          )}
        </div>

        {fileProblem && (
          <p role="alert" className="mt-3 flex gap-2 text-sm text-warn-200">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
            {fileProblem}
          </p>
        )}

        {/* ---------- optional name ---------- */}
        <label htmlFor="object-name" className="mt-5 block text-sm text-fg-muted">
          Do you know the object&apos;s name? <span className="text-fg-faint">(optional, e.g. M 31 or Orion Nebula)</span>
        </label>
        <input
          id="object-name"
          type="text"
          value={objectName}
          maxLength={100}
          disabled={busy}
          onChange={(event) => onObjectName(event.target.value)}
          placeholder="Leave empty if you are not sure"
          autoComplete="off"
          className="mt-2 h-11 w-full border border-hairline-strong bg-black px-3 text-sm text-fg placeholder:text-fg-faint focus:border-fg focus:outline-none disabled:opacity-50"
        />
        <p className="mt-2 text-xs leading-relaxed text-fg-faint">
          A name you type is treated as your claim, not as a fact: it is looked up in SIMBAD, and Gemini says whether
          the image looks consistent with it.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <button
            type="submit"
            disabled={!file || busy || Boolean(fileProblem)}
            className="caps inline-flex h-12 items-center gap-3 border border-fg bg-black/35 px-6 text-fg transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ScanSearch aria-hidden="true" className="size-4" strokeWidth={1.5} />
            {busy ? 'Analysing…' : 'Analyze'}
          </button>
          <span className="font-mono text-[11px] text-fg-faint">
            {userKey
              ? 'Using your own Gemini key'
              : geminiStatus
                ? `${geminiStatus.calls_left_today} Gemini calls left today`
                : 'Gemini calls left today: unavailable'}
          </span>
          <button
            type="button"
            aria-expanded={showSettings}
            aria-controls="ai-settings"
            onClick={onToggleSettings}
            className={cn(
              'caps ml-auto inline-flex items-center gap-2 border px-3 py-2 text-[10.5px] transition-colors hover:border-fg hover:text-fg',
              showSettings ? 'border-fg text-fg' : 'border-hairline-strong text-fg-muted',
            )}
          >
            <KeyRound aria-hidden="true" className="size-3.5" />
            Settings
          </button>
        </div>
        <p className="mt-3 text-xs text-fg-faint">
          One analysis uses 1 Gemini call. The same image with the same name is answered from the cache (no new call).
        </p>
      </form>

      {showSettings && (
        <SettingsPanel
          userKey={userKey}
          onSaveKey={onSaveKey}
          geminiStatus={geminiStatus}
          usageNote="One new image analysis uses 1 call."
        />
      )}
    </div>
  )
}
