import { Database, ShieldCheck, Sparkles } from 'lucide-react'
import { FOOTER, HOW_TO_READ, localDateTime, recordTitle } from '../../lib/reportMarkdown.js'
import { AiInterpretation } from '../investigation/AiInterpretation.jsx'
import { ImageLimitations, ImageNotes } from '../investigation/ImageNotes.jsx'
import { RetrievedFacts } from '../investigation/RetrievedFacts.jsx'
import { ResearchReport } from '../scientist/ResearchReport.jsx'

const NO_STEPS = new Set()
const ICONS = { RETRIEVED: Database, 'AI INTERPRETATION': Sparkles, 'FACT CHECK': ShieldCheck }

// One saved report shown as a single clean document (read-only: no follow-ups, all sections open).
// It reuses the same components as the AI Scientist and Image Investigation pages.
export function ReportDocument({ record }) {
  const isImage = record.type === 'image'
  const turns = record.turns ?? []
  return (
    <article className="report-document border border-hairline bg-black/70 p-4 sm:p-8">
      <p className="caps text-[10.5px] text-fg-faint">{isImage ? 'Image Investigation' : 'AI Scientist'} report</p>
      <h2 className="mt-2 font-display text-[clamp(1.6rem,3.5vw,2.4rem)] leading-tight font-bold tracking-[0.03em] uppercase">
        {recordTitle(record)}
      </h2>
      <p className="mt-2 font-mono text-[11px] text-fg-faint">
        {localDateTime(record.created_at)}
        {record.updated_at && record.updated_at !== record.created_at && ` · last follow-up ${localDateTime(record.updated_at)}`}
        {' '}(local time)
      </p>

      <section className="mt-6">
        <h3 className="caps text-[10.5px] text-fg-faint">Question</h3>
        {isImage ? (
          <ul className="mt-2 space-y-1 text-sm text-fg-muted">
            <li>
              Image file: <span className="text-fg">{record.file_name ?? 'unavailable'}</span>{' '}
              <span className="text-fg-faint">(the image itself is not saved)</span>
            </li>
            <li>
              Object name given: <span className="text-fg">{record.object_name ?? 'none'}</span>
            </li>
          </ul>
        ) : (
          <p className="mt-2 text-lg leading-snug text-fg">{turns[0]?.question ?? 'Question unavailable'}</p>
        )}
      </section>

      <HowToRead isImage={isImage} />

      {isImage ? (
        <ImageBody record={record} />
      ) : (
        <div className="mt-8 space-y-10">
          {turns.map((turn, index) => (
            <section key={index} className="space-y-3">
              {index > 0 && (
                <div className="border-t border-hairline pt-6">
                  <p className="font-mono text-[11px] tracking-[0.12em] text-fg-faint uppercase">
                    Question {index + 1}
                    {turn.follow_up && ' · follow-up'}
                  </p>
                  <p className="mt-1 text-lg leading-snug text-fg">{turn.question}</p>
                </div>
              )}
              <ResearchReport
                turn={{
                  id: `${record.id}-${index}`,
                  question: turn.question,
                  running: false,
                  error: null,
                  ...turn.response,
                }}
                knownStepIds={NO_STEPS}
                readOnly
                showTitle={index > 0}
              />
            </section>
          ))}
        </div>
      )}

      <footer className="mt-10 border-t border-hairline pt-4 text-xs leading-relaxed text-fg-faint">{FOOTER}</footer>
    </article>
  )
}

function HowToRead({ isImage }) {
  return (
    <aside aria-label="How to read this report" className="avoid-break mt-6 border border-hairline-strong bg-white/[0.03] p-4">
      <h3 className="caps text-[10.5px] text-fg-muted">How to read this report</h3>
      <dl className="mt-3 space-y-2 text-sm leading-relaxed">
        {HOW_TO_READ.map(([label, text]) => {
          const Icon = ICONS[label]
          return (
            <div key={label} className="flex gap-2">
              <dt className="inline-flex shrink-0 items-start gap-1.5 font-mono text-[11px] tracking-[0.08em] text-fg uppercase">
                <Icon aria-hidden="true" className="mt-0.5 size-3.5" />
                {label}
              </dt>
              <dd className="text-fg-muted">
                = {text}
                {isImage && label === 'FACT CHECK' && ' (Used for AI Scientist reports only.)'}
              </dd>
            </div>
          )
        })}
      </dl>
    </aside>
  )
}

function ImageBody({ record }) {
  const result = record.response ?? {}
  return (
    <div className="mt-8 space-y-10">
      {result.ai_interpretation && (
        <AiInterpretation ai={result.ai_interpretation} objectNameFromUser={result.input?.object_name_from_user} readOnly />
      )}
      <RetrievedFacts facts={result.retrieved_facts} linksOnly />
      <ImageNotes notes={result.notes} />
      <ImageLimitations result={result} />
    </div>
  )
}
