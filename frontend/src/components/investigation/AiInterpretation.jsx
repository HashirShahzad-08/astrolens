import { useState } from 'react'
import { CircleHelp, History } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { formatRetrievedAt } from '../../lib/format.js'
import { AIInterpretationChip } from '../ui/Chips.jsx'

const LEVELS = ['low', 'medium', 'high']

// Gemini's reading of the image (ai_interpretation). Everything here is interpretation, not data.
// readOnly (Report page): Gemini's question is shown as text, without the answer form.
export function AiInterpretation({ ai, objectNameFromUser, busy, onAnswer, readOnly = false }) {
  return (
    <section aria-labelledby="ai-title" className="border border-dashed border-fg/30 bg-black/70 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="ai-title" className="sr-only">
          AI interpretation
        </h2>
        <AIInterpretationChip />
        <span className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-fg-faint">
          {ai.cached && (
            <span className="inline-flex items-center gap-1.5 border border-hairline-strong px-2 py-1 tracking-[0.08em] text-fg-muted uppercase">
              <History aria-hidden="true" className="size-3" />
              Cached, no new Gemini call
            </span>
          )}
          <span>
            {ai.cached ? 'originally analysed' : 'analysed'} {formatRetrievedAt(ai.analysed_at)}
            {ai.model ? ` · ${ai.model}` : ''}
          </span>
        </span>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-fg-faint">
        Written by Gemini from how the image looks. It is not a measurement and not a confirmed identification.
      </p>

      {ai.needs_user_input &&
        (readOnly ? (
          <p className="mt-5 flex gap-2 border border-hairline-strong p-3 text-sm leading-relaxed text-fg-muted">
            <CircleHelp aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Gemini asked: {ai.question_for_user || 'the object’s name or where the image comes from.'}
          </p>
        ) : (
          <NeedsInput question={ai.question_for_user} previous={objectNameFromUser} busy={busy} onAnswer={onAnswer} />
        ))}

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <ListBlock title="Visible features" items={ai.visible_features} />
        <ListBlock title="Possible categories" items={ai.possible_categories} />
        <ListBlock
          title="Possible object names"
          items={ai.possible_object_names}
          empty="No specific object suggested."
          hint="Unverified visual candidates."
        />
        <ListBlock title="Search clues" items={ai.search_clues} empty="No search clues." mono />
      </div>

      <ConfidenceMeter level={ai.confidence} fromGemini={ai.confidence_from_gemini} />
    </section>
  )
}

function ListBlock({ title, items, empty = 'None given.', hint, mono }) {
  return (
    <div>
      <h3 className="caps text-[11px] text-fg-faint">{title}</h3>
      {hint && <p className="mt-1 text-xs text-fg-faint">{hint}</p>}
      {items?.length ? (
        <ul className={cn('mt-2 space-y-1.5 text-sm leading-relaxed text-fg-muted', mono && 'font-mono text-[12.5px]')}>
          {items.map((item) => (
            <li key={item} className="flex gap-2">
              <span aria-hidden="true" className="mt-2 size-1 shrink-0 bg-fg-faint" />
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-fg-faint">{empty}</p>
      )}
    </div>
  )
}

// Three-level meter: low / medium / high. If the backend's rules lowered Gemini's own level,
// both are shown, so nothing is hidden.
function ConfidenceMeter({ level, fromGemini }) {
  const index = LEVELS.indexOf(level)
  const capped = fromGemini && fromGemini !== level
  return (
    <div className="mt-7 border-t border-hairline pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="caps text-[11px] text-fg-faint">Identification confidence</h3>
        <span className="font-display text-sm font-semibold tracking-[0.12em] uppercase">{level}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5" role="meter" aria-valuemin={1} aria-valuemax={3} aria-valuenow={index + 1} aria-valuetext={level} aria-label="Identification confidence">
        {LEVELS.map((name, position) => (
          <div key={name}>
            <div className={cn('h-2', position <= index ? 'bg-fg' : 'border border-hairline-strong')} />
            <p className={cn('mt-1.5 font-mono text-[10px] uppercase', position === index ? 'text-fg' : 'text-fg-faint')}>{name}</p>
          </div>
        ))}
      </div>
      {capped && (
        <p className="mt-3 text-xs leading-relaxed text-fg-muted">
          Gemini said <span className="font-mono">{fromGemini}</span>; the backend&apos;s rules lowered it to{' '}
          <span className="font-mono">{level}</span> (see the notes below for why).
        </p>
      )}
    </div>
  )
}

// Gemini could not suggest an object: ask the user for the name or the image source, then re-run.
function NeedsInput({ question, previous, busy, onAnswer }) {
  const [answer, setAnswer] = useState('')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (answer.trim()) onAnswer(answer.trim())
      }}
      className="mt-5 border border-fg/60 bg-white/[0.04] p-4"
    >
      <p className="flex gap-2 text-sm leading-relaxed text-fg">
        <CircleHelp aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {question || 'Do you know the object’s name, or where the image comes from?'}
      </p>
      <label htmlFor="answer-name" className="sr-only">
        The object&apos;s name or the image&apos;s source
      </label>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id="answer-name"
          type="text"
          value={answer}
          maxLength={100}
          onChange={(event) => setAnswer(event.target.value)}
          placeholder="e.g. M 42, or “Hubble, 2006”"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 border border-hairline-strong bg-black px-3 text-sm text-fg placeholder:text-fg-faint focus:border-fg focus:outline-none"
        />
        <button
          type="submit"
          disabled={!answer.trim() || busy}
          className="caps h-11 border border-fg px-5 text-[10.5px] text-fg transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Analyze again
        </button>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-fg-faint">
        {previous ? `Your earlier answer was “${previous}”. ` : ''}
        The same image with a new name is a new question for Gemini, so this uses 1 more Gemini call.
      </p>
    </form>
  )
}
