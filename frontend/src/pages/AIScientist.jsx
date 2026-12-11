import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { KeyRound, RotateCcw } from 'lucide-react'
import { getGeminiStatus, runAgent, streamAgent } from '../api.js'
import { ActivityTimeline } from '../components/scientist/ActivityTimeline.jsx'
import { ResearchReport } from '../components/scientist/ResearchReport.jsx'
import { SettingsPanel } from '../components/scientist/SettingsPanel.jsx'
import { OutlineButton } from '../components/ui/OutlineButton.jsx'
import { SavedNotice } from '../components/ui/SavedNotice.jsx'
import { BackendWakingNotice } from '../components/layout/BackendWakingNotice.jsx'
import { PageHeader } from '../components/ui/PageHeader.jsx'
import { EXAMPLE_QUESTIONS } from '../lib/exampleQuestions.js'
import { useBackendStatus } from '../hooks/useBackendHealth.js'
import { loadUserKey, saveUserKey } from '../lib/geminiKey.js'
import { saveAiScientistReport } from '../lib/savedReports.js'

// AI Scientist: ask a question, watch the agent's REAL tool calls appear live, read the report.
// Every step, number, source and note on this page comes from the backend's live events
// (POST /api/agent/stream). The page itself never invents data.

// Which kind of problem stopped a run (chooses the title and the hint shown to the user).
function errorKind(code, message = '') {
  if (code === 'gemini_daily_limit' || code === 'gemini_budget_used_up') return 'limit'
  if (code === 'gemini_unavailable' && message.includes('did not answer within')) return 'timeout'
  if (code === 'gemini_key_problem' || code === 'invalid_key_header') return 'key'
  if (code === 'rate_limited') return 'rate'
  if (code === 'backend_offline' || code === 'connection_lost') return 'offline'
  if (code === 'session_not_found') return 'session'
  return 'other'
}

// A step from the backend -> a timeline row: running, done or error.
function toRow(step) {
  return { ...step, status: step.error ? 'error' : 'done' }
}

let nextTurnId = 1

export default function AIScientist() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [question, setQuestion] = useState('')
  const [sessionId, setSessionId] = useState(null) // kept for follow-ups in the same conversation
  const [turns, setTurns] = useState([]) // one per question: steps, report, error...
  const [busy, setBusy] = useState(false)
  const [userKey, setUserKey] = useState(loadUserKey)
  const [showSettings, setShowSettings] = useState(false)
  const [geminiStatus, setGeminiStatus] = useState(null)
  const [highlighted, setHighlighted] = useState(null)
  const abortRef = useRef(null)
  const turnRefs = useRef({})

  const refreshStatus = useCallback(() => {
    getGeminiStatus().then(setGeminiStatus)
  }, [])

  useEffect(() => {
    refreshStatus()
    return () => abortRef.current?.abort() // leaving the page stops listening
  }, [refreshStatus])

  // The backend may have been asleep (free host): read "Gemini calls left" again once it answers.
  const health = useBackendStatus()
  useEffect(() => {
    if (health === 'connected') refreshStatus()
  }, [health, refreshStatus])

  const updateTurn = useCallback((id, change) => {
    setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...change(turn) } : turn)))
  }, [])

  // Send a question (a new conversation, or a follow-up in the current one) and follow it live.
  const ask = useCallback(
    async (text, followUp) => {
      const trimmed = text.trim()
      if (!trimmed || busy) return
      const id = nextTurnId++
      const turn = { id, question: trimmed, followUp, running: true, stage: null, steps: [], report: null, error: null }
      setTurns((all) => (followUp ? [...all, turn] : [turn]))
      if (!followUp) setSessionId(null)
      setQuestion('')
      setBusy(true)

      const controller = new AbortController()
      abortRef.current = controller

      let gotEvent = false // did the live stream deliver anything before it broke?
      function onEvent(name, data) {
        gotEvent = true
        if (name === 'start') {
          setSessionId(data.session_id)
        } else if (name === 'status') {
          updateTurn(id, () => ({ stage: data.stage }))
        } else if (name === 'step_started') {
          updateTurn(id, (t) => ({ stage: 'tool calls', steps: [...t.steps, { ...data, status: 'running' }] }))
        } else if (name === 'step') {
          updateTurn(id, (t) => ({
            steps: t.steps.some((s) => s.id === data.id)
              ? t.steps.map((s) => (s.id === data.id ? toRow(data) : s))
              : [...t.steps, toRow(data)],
          }))
        } else if (name === 'report') {
          // Keep a copy for the Report page (this tab's sessionStorage; never the user's key).
          // A follow-up is added to the saved conversation instead of making a new entry.
          const saved = saveAiScientistReport({ question: trimmed, followUp, response: data })
          updateTurn(id, () => ({
            saved,
            running: false,
            report: data.report,
            steps: (data.steps ?? []).map(toRow),
            retrieved_data: data.retrieved_data,
            fact_check: data.fact_check ?? null, // the backend's Report Fact-Checker result
            notes: data.notes,
            gemini_calls_used: data.gemini_calls_used,
            model: data.model,
          }))
        } else if (name === 'error') {
          updateTurn(id, (t) => ({
            running: false,
            error: { kind: errorKind(data.error, data.message), message: data.message, failedStage: data.failed_stage },
            steps: data.steps ? data.steps.map(toRow) : t.steps,
            retrieved_data: data.retrieved_data,
            notes: data.notes,
            gemini_calls_used: data.gemini_calls_used,
          }))
        } else if (name === 'done') {
          updateTurn(id, () => ({ running: false }))
        }
      }

      const sid = followUp ? sessionId : null
      try {
        try {
          await streamAgent({ question: trimmed, sessionId: sid, userKey, onEvent, signal: controller.signal })
        } catch (streamError) {
          // The live stream could not start or broke before its first event (some hosts buffer or
          // cut streams): retry ONCE with the normal request and show the finished report.
          const streamBroke = streamError.code === 'connection_lost' || streamError.code === 'backend_offline'
          if (gotEvent || !streamBroke) throw streamError
          updateTurn(id, () => ({ stage: 'report (live steps unavailable)' }))
          const result = await runAgent({ question: trimmed, sessionId: sid, userKey, signal: controller.signal })
          onEvent('start', { session_id: result.session_id })
          onEvent('report', result)
          updateTurn(id, () => ({ liveStepsUnavailable: true }))
          onEvent('done', {})
        }
      } catch (error) {
        if (error.name === 'AbortError') return
        const kind = errorKind(error.code, error.message)
        if (kind === 'session') setSessionId(null)
        updateTurn(id, (t) => ({
          running: false,
          // Keep the steps that did finish; any step still "running" never got an answer.
          steps: t.steps.map((s) => (s.status === 'running' ? { ...s, status: 'error', result_summary: 'No result: the connection stopped.' } : s)),
          error: { kind, message: error.message },
        }))
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
          setBusy(false)
          refreshStatus()
        }
      }
    },
    [busy, sessionId, userKey, updateTurn, refreshStatus],
  )

  // Arriving from Home with ?q=...: run that question once, then clean the address
  // (so reloading the page does not spend Gemini calls again).
  // The short timer makes React's development double-start run it only once.
  const urlQuestion = searchParams.get('q')
  useEffect(() => {
    if (!urlQuestion) return
    const timer = setTimeout(() => {
      setSearchParams({}, { replace: true })
      ask(urlQuestion, false)
    }, 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per ?q= value only
  }, [urlQuestion])

  // A new turn scrolls into view (the newest one is at the bottom).
  const lastTurnId = turns.at(-1)?.id
  useEffect(() => {
    if (turns.length > 1) turnRefs.current[lastTurnId]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new turn is added
  }, [lastTurnId])

  function showEvidence(callId) {
    setHighlighted(callId)
    document.getElementById(`step-${callId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => setHighlighted((current) => (current === callId ? null : current)), 2400)
  }

  function saveKey(key) {
    saveUserKey(key)
    setUserKey(key)
  }

  function openSettings() {
    setShowSettings(true)
    requestAnimationFrame(() => document.getElementById('ai-settings')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  const inConversation = Boolean(sessionId) && turns.length > 0
  const knownStepIds = new Set(turns.flatMap((turn) => turn.steps.map((step) => step.id)))

  return (
    <>
      <PageHeader
        title="AI Scientist"
        line="Ask a research question and watch Gemini choose tools, query real databases and write a report with its sources."
        action={
          <OutlineButton to="/" back variant="ghost">
            Back to home
          </OutlineButton>
        }
      />

      <div className="mx-auto w-full max-w-content px-gutter pt-12 pb-24 sm:pt-16">
        <BackendWakingNotice />
        {/* ---------- question box ---------- */}
        <form
          onSubmit={(event) => {
            event.preventDefault()
            ask(question, inConversation)
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <label htmlFor="ai-question" className="sr-only">
            {inConversation ? 'Ask a follow-up question' : 'Your research question'}
          </label>
          <input
            id="ai-question"
            type="text"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={inConversation ? 'Ask a follow-up in this conversation' : 'Ask about a planet, star or galaxy'}
            autoComplete="off"
            maxLength={1000}
            className="field h-12 w-full min-w-0 px-4 text-base backdrop-blur-sm sm:flex-1"
          />
          <OutlineButton type="submit" variant="primary" disabled={!question.trim() || busy}>
            {busy ? 'Working…' : inConversation ? 'Ask follow-up' : 'Investigate'}
          </OutlineButton>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!inConversation &&
            EXAMPLE_QUESTIONS.map((example) => (
              <button
                key={example.label}
                type="button"
                disabled={busy}
                onClick={() => setQuestion(example.question)}
                title={example.question}
                className="caps btn btn-ghost px-3 text-[10.5px]"
              >
                {example.label}
              </button>
            ))}
          {inConversation && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setTurns([])
                setSessionId(null)
              }}
              className="caps btn btn-ghost px-3 text-[10.5px]"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              New conversation
            </button>
          )}

          <span className="ml-auto flex flex-wrap items-center gap-3">
            <span className="font-mono text-[11px] text-fg-faint">
              {userKey
                ? 'Using your own Gemini key'
                : geminiStatus
                  ? `${geminiStatus.approximate ? '~' : ''}${geminiStatus.calls_left_today} Gemini calls left today${geminiStatus.approximate ? ' (approx.)' : ''}`
                  : 'Gemini calls left today: unavailable'}
            </span>
            <button
              type="button"
              aria-expanded={showSettings}
              aria-controls="ai-settings"
              onClick={() => setShowSettings((value) => !value)}
              className="caps btn btn-ghost px-3 text-[10.5px]"
            >
              <KeyRound aria-hidden="true" className="size-3.5" />
              Settings
            </button>
          </span>
        </div>

        {showSettings && (
          <div className="mt-4">
            <SettingsPanel userKey={userKey} onSaveKey={saveKey} geminiStatus={geminiStatus} />
          </div>
        )}

        {/* ---------- the conversation: each question with its live steps and its report ---------- */}
        {turns.length === 0 ? (
          <p className="mt-16 max-w-xl leading-relaxed text-fg-faint">
            Gemini reads your question and decides which research tools to call (NASA Exoplanet Archive, SIMBAD, NASA
            Images). Each call and its real result appears on the left as it happens; the report on the right keeps
            retrieved facts and AI interpretation clearly apart, with the sources.
          </p>
        ) : (
          <div className="mt-14 space-y-16">
            {turns.map((turn, index) => (
              <article
                key={turn.id}
                ref={(element) => {
                  turnRefs.current[turn.id] = element
                }}
                className="scroll-mt-24"
              >
                <p className="font-mono text-[11px] tracking-[0.12em] text-fg-faint uppercase">
                  Question {index + 1}
                  {turn.followUp && ' · follow-up'}
                </p>
                <h2 className="mt-2 max-w-4xl font-display text-xl leading-snug font-semibold tracking-[0.02em] sm:text-2xl">
                  {turn.question}
                </h2>
                <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                  <div className="lg:sticky lg:top-[calc(var(--spacing-nav)+1rem)]">
                    <ActivityTimeline steps={turn.steps} running={turn.running} stage={turn.stage} highlighted={highlighted} />
                  </div>
                  <ResearchReport
                    turn={turn}
                    knownStepIds={knownStepIds}
                    onEvidence={showEvidence}
                    onFollowUp={(text) => ask(text, true)}
                    onOpenSettings={openSettings}
                    busy={busy}
                  />
                </div>
                {turn.saved && (
                  <div className="mt-3 flex lg:justify-end">
                    <SavedNotice saved={turn.saved} />
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
