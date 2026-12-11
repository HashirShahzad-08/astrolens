import { CircleAlert, ExternalLink, KeyRound, ShieldCheck } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { shortUrl } from '../../lib/format.js'
import { checkedNumbersFor, planetsFromRetrieved } from '../../lib/reportData.js'
import { AIInterpretationChip, RetrievedChip, UnavailableChip } from '../ui/Chips.jsx'
import { Collapsible } from '../ui/Collapsible.jsx'
import { CheckedText, FactCheckBar } from './FactCheck.jsx'
import { RetrievedPlanets } from './RetrievedPlanets.jsx'

// The "Research report" panel of one question. Everything shown comes from the backend's
// events: the report text (Gemini), retrieved_data, fact_check and notes (the backend). Nothing is made up here.
// Layout: "Key takeaways" first (title, summary, fact-check bar), then findings, then the long
// sections as folding sections (open on desktop, closed on phones).
// readOnly (Report page): no follow-up chips, evidence ids are plain labels, every section open.
// showTitle=false hides the report title (the Report page already shows it above).
export function ResearchReport({
  turn,
  knownStepIds,
  onEvidence,
  onFollowUp,
  onOpenSettings,
  busy,
  readOnly = false,
  showTitle = true,
}) {
  const { report, error, running } = turn

  return (
    <section aria-label="Research report" className="panel min-w-0">
      <header className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3 sm:px-6">
        <h3 className="caps text-[11px] text-fg-muted">Research report</h3>
        {turn.gemini_calls_used != null && (
          <span className="font-mono text-[10.5px] text-fg-faint">
            {turn.gemini_calls_used} Gemini call{turn.gemini_calls_used === 1 ? '' : 's'}
            {turn.model ? ` · ${turn.model}` : ''}
          </span>
        )}
      </header>

      <div className="space-y-8 p-4 sm:p-6">
        {running && !report && (
          <p className="text-sm leading-relaxed text-fg-faint">
            The report appears here when the agent has finished. The steps on the left are real tool calls as they
            happen.
          </p>
        )}

        {error && <ErrorBox error={error} onOpenSettings={onOpenSettings} />}

        {report && (
          <ReportBody
            report={report}
            retrievedData={turn.retrieved_data ?? {}}
            factCheck={turn.fact_check}
            idPrefix={turn.id}
            readOnly={readOnly}
            showTitle={showTitle}
            knownStepIds={knownStepIds}
            onEvidence={onEvidence}
            onFollowUp={onFollowUp}
            busy={busy}
          />
        )}

        {turn.liveStepsUnavailable && (
          <p className="mt-3 text-xs text-fg-muted">
            Live steps were unavailable on this connection, so only the finished result is shown (the steps below are
            still the real tool calls).
          </p>
        )}

        {turn.notes?.length > 0 && (
          <Collapsible title="Notes from the backend checks" count={turn.notes.length} defaultOpen={readOnly || undefined}>
            <p className="mb-3 text-xs leading-relaxed text-fg-faint">
              Written by the AstroLens backend, not by Gemini: corrections its safety checks made, or why the run stopped.
            </p>
            <ul className="space-y-2">
              {turn.notes.map((note, index) => (
                <li key={index} className="flex gap-2 text-sm leading-relaxed text-fg-muted">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-faint" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </Collapsible>
        )}

        {Object.keys(turn.retrieved_data ?? {}).length > 0 && (
          <Sources retrievedData={turn.retrieved_data} open={readOnly || undefined} />
        )}
      </div>
    </section>
  )
}

function Block({ title, children }) {
  return (
    <div>
      <h4 className="mb-3 caps text-[11px] text-fg-faint">{title}</h4>
      {children}
    </div>
  )
}

function ReportBody({ report, retrievedData, factCheck, idPrefix, knownStepIds, onEvidence, onFollowUp, busy, readOnly, showTitle }) {
  const planets = planetsFromRetrieved(retrievedData)
  const open = readOnly || undefined // Report page: every folding section starts open
  return (
    <>
      {/* ---------- Key takeaways: what most readers need ---------- */}
      <div>
        <p className="mb-2 caps text-[10.5px] text-fg-faint">Key takeaways</p>
        {showTitle && (
          <h3 className="font-display text-2xl leading-tight font-bold tracking-[0.03em] uppercase sm:text-[1.75rem]">
            {report.title}
          </h3>
        )}
        <CheckedText
          text={report.summary}
          numbers={checkedNumbersFor(factCheck, 'summary')}
          idPrefix={idPrefix}
          section="summary"
          className="mt-3 leading-relaxed text-fg-muted"
        />
        <div className="mt-3">
          <AIInterpretationChip />
          <span className="ml-2 text-xs text-fg-faint">Title and summary are written by Gemini.</span>
        </div>
        <div className="mt-4">
          <FactCheckBar factCheck={factCheck} report={report} idPrefix={idPrefix} listOpen={readOnly} />
        </div>
      </div>

      {report.findings?.length > 0 && (
        <Block title="Findings">
          <ul className="divide-y divide-hairline border-y border-hairline">
            {report.findings.map((finding, index) => (
              <li key={index} className="space-y-2.5 py-4">
                {finding.kind === 'retrieved' ? (
                  <RetrievedChip source={sourceNames(finding.evidence, retrievedData)} />
                ) : (
                  <AIInterpretationChip />
                )}
                <CheckedText
                  text={finding.statement}
                  numbers={checkedNumbersFor(factCheck, `finding ${index + 1}`)}
                  idPrefix={idPrefix}
                  section={`finding ${index + 1}`}
                  className={cn('leading-relaxed', finding.kind === 'retrieved' ? 'text-fg' : 'text-fg-muted')}
                />
                {finding.evidence?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-mono text-[10.5px] text-fg-faint uppercase">Evidence</span>
                    {finding.evidence.map((id) =>
                      readOnly ? (
                        <span key={id} className="tag px-2 py-1 font-mono text-[11px] text-fg-muted">
                          {id}
                        </span>
                      ) : (
                      <button
                        key={id}
                        type="button"
                        disabled={!knownStepIds.has(id)}
                        onClick={() => onEvidence(id)}
                        title={knownStepIds.has(id) ? `Show step ${id}` : `${id} is not in this conversation's steps`}
                        className="tag px-2 py-1 font-mono text-[11px] text-fg-muted disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {id}
                      </button>
                      ),
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {planets.length > 0 && (
        <Collapsible title="Retrieved data" count={planets.length} defaultOpen={open}>
          <p className="mb-3 text-xs leading-relaxed text-fg-faint">
            Every planet the tools retrieved in this conversation, once each. Built by the page from retrieved_data
            (the backend's copy of the real tool results), not written by Gemini.
          </p>
          <RetrievedPlanets planets={planets} />
        </Collapsible>
      )}

      {report.comparison_notes?.length > 0 && (
        <Collapsible title="Comparison notes" count={report.comparison_notes.length} defaultOpen={open}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg-muted marker:text-fg-faint">
            {report.comparison_notes.map((note, index) => (
              <li key={index}>
                <CheckedText
                  as="span"
                  text={note}
                  numbers={checkedNumbersFor(factCheck, `comparison note ${index + 1}`)}
                  idPrefix={idPrefix}
                  section={`comparison note ${index + 1}`}
                />
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {report.missing_data?.length > 0 && (
        <Collapsible title="Missing data" count={report.missing_data.length} defaultOpen={open}>
          <ul className="space-y-2">
            {report.missing_data.map((item, index) => (
              <li key={index} className="notice-warn flex flex-col items-start gap-2 p-3 sm:flex-row sm:items-center">
                <UnavailableChip />
                <span className="text-sm leading-relaxed text-warn-200">{item}</span>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {report.limitations?.length > 0 && (
        <Collapsible title="Limitations" count={report.limitations.length} defaultOpen={open}>
          <TextList items={report.limitations} />
        </Collapsible>
      )}

      {!readOnly && report.suggested_follow_ups?.length > 0 && (
        <Block title="Suggested follow-ups">
          <div className="flex flex-wrap gap-2">
            {report.suggested_follow_ups.map((question) => (
              <button
                key={question}
                type="button"
                disabled={busy}
                onClick={() => onFollowUp(question)}
                className="btn btn-secondary justify-start px-3 py-2 text-left text-sm text-fg-muted hover:text-fg"
              >
                {question}
              </button>
            ))}
          </div>
        </Block>
      )}
    </>
  )
}

// The real source names behind a finding's evidence ids (from retrieved_data), e.g. "NASA Exoplanet Archive".
function sourceNames(evidence, retrievedData) {
  const names = [...new Set((evidence ?? []).map((id) => retrievedData[id]?.source?.name).filter(Boolean))]
  return names.length ? names.join(', ') : 'tool results'
}

function TextList({ items }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg-muted marker:text-fg-faint">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}

// Sources come from retrieved_data, which the BACKEND attaches from the real tool results.
function Sources({ retrievedData, open }) {
  return (
    <Collapsible title="Sources" count={Object.keys(retrievedData).length} defaultOpen={open}>
      <p className="mb-3 text-xs leading-relaxed text-fg-faint">
        Attached by the AstroLens backend from the real tool results, grouped by tool call. Gemini does not write these.
      </p>
      <ul className="divide-y divide-hairline border-y border-hairline">
        {Object.entries(retrievedData).map(([callId, record]) => (
          <li key={callId} className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-baseline sm:gap-4">
            <span className="w-16 shrink-0 font-mono text-[11px] text-fg-faint">{callId}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-fg">
                {record.source?.name ?? 'Source name unavailable'}
                <span className="ml-2 font-mono text-[11px] text-fg-faint">{record.tool}</span>
              </p>
              {record.source?.url ? (
                <a
                  href={record.source.url}
                  target="_blank"
                  rel="noreferrer"
                  title={record.source.url}
                  className="mt-0.5 inline-flex max-w-full items-center gap-1 font-mono text-[11.5px] break-all text-fg-muted underline decoration-hairline-strong underline-offset-4 hover:text-fg"
                >
                  {shortUrl(record.source.url)}
                  <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                </a>
              ) : (
                <p className="text-xs text-warn-300">URL unavailable</p>
              )}
              <p className="mt-0.5 font-mono text-[11px] text-fg-faint">
                retrieved {record.source?.retrieved_at ?? 'time unavailable'}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Collapsible>
  )
}

// A run that stopped: a clear message, what to do next, and (above/left) the steps it got to.
function ErrorBox({ error, onOpenSettings }) {
  const hint = ERROR_HINTS[error.kind] ?? null
  return (
    <div role="alert" className="notice-warn p-4">
      <p className="flex items-center gap-2 font-display font-semibold tracking-[0.06em] text-warn-300 uppercase">
        <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
        {ERROR_TITLES[error.kind] ?? 'The run stopped'}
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
      {error.failedStage && <p className="mt-3 font-mono text-[11px] text-fg-faint">Stopped during: {error.failedStage}</p>}
    </div>
  )
}

const ERROR_TITLES = {
  limit: 'Daily Gemini limit reached',
  rate: 'Too many requests',
  timeout: 'Gemini took too long',
  offline: 'Backend not connected',
  key: 'Problem with the Gemini key',
  session: 'Conversation expired',
}

const ERROR_HINTS = {
  limit: 'You can keep going with your own free Gemini key: it stays in this browser tab only.',
  rate: 'This speed limit protects the free Gemini quota. Please wait a little, then ask again.',
  timeout: 'Nothing is lost: the steps finished so far are shown. Try again in a minute.',
  offline:
    'If this is the online version, the free host may still be asleep: try again in a minute. If you run AstroLens yourself, start the backend (see "Run the backend" in the README).',
  key: 'Check the key in Settings, or clear it to use the server key.',
  session: 'Start a new conversation to ask again.',
}
