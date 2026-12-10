import { useState } from 'react'
import { Check, CircleAlert, ShieldCheck, TriangleAlert, X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { fieldName, splitByNumbers } from '../../lib/reportData.js'
import { formatNumber } from '../../lib/format.js'

// The Report Fact-Checker on the page. The checking itself happens in the AstroLens BACKEND
// (backend/fact_checker.py, plain Python, no Gemini); this file only shows its results.
//
//   VERIFIED   -> solid underline + small check: the number is in the retrieved data
//   DERIVED    -> dotted underline: a ratio/difference of two retrieved values
//   UNVERIFIED -> amber highlight + warning icon: not found for that planet and quantity

const STATUS = {
  verified: { label: 'Verified', className: 'underline decoration-fg/50 decoration-1 underline-offset-[5px]' },
  derived: { label: 'Derived', className: 'underline decoration-dotted decoration-fg/80 decoration-2 underline-offset-[5px]' },
  unverified: { label: 'Unverified', className: 'bg-warn-400/15 px-0.5 text-warn-200' },
}

// ---------- the bar at the top of the report ----------
export function FactCheckBar({ factCheck }) {
  if (!factCheck) return null

  if (!factCheck.ok) {
    return (
      <div role="status" className="flex gap-2.5 border border-warn-400/50 bg-warn-400/[0.07] p-3 text-sm leading-relaxed">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
        <p className="text-warn-200">
          <span className="font-semibold">Fact check could not run</span>
          {factCheck.error ? ` (${factCheck.error})` : ''}. The report is shown without number checks, so none of its
          numbers are marked. This is a problem in the AstroLens backend's checker, not in the data.
        </p>
      </div>
    )
  }

  const { checked, verified, derived, unverified, ignored } = factCheck.summary
  return (
    <div className="border border-hairline-strong bg-white/[0.03] p-3 sm:p-4">
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="caps inline-flex items-center gap-1.5 text-[10.5px] text-fg-muted">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          Fact check
        </span>
        <span className="text-sm text-fg">
          {checked === 0 ? (
            'No numbers to check in this report.'
          ) : (
            <>
              <span className="font-mono tabular-nums">{checked}</span> number{checked === 1 ? '' : 's'} checked:{' '}
              <span className="font-mono tabular-nums">{verified}</span> verified,{' '}
              <span className="font-mono tabular-nums">{derived}</span> derived,{' '}
              <span className={cn('font-mono tabular-nums', unverified > 0 && 'text-warn-300')}>{unverified}</span> unverified
            </>
          )}
        </span>
      </p>
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-fg-muted" aria-label="Legend">
        <li className="inline-flex items-center gap-1.5">
          <span className={cn('font-mono text-fg', STATUS.verified.className)}>1.02</span>
          <Check aria-hidden="true" className="size-3 text-fg-muted" /> verified: in the retrieved data
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className={cn('font-mono text-fg', STATUS.derived.className)}>1.51</span> derived: ratio or difference of
          two retrieved values
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className={cn('inline-flex items-center gap-1 font-mono', STATUS.unverified.className)}>
            9.8 <TriangleAlert aria-hidden="true" className="size-3" />
          </span>
          unverified: not found for that planet and quantity
        </li>
      </ul>
      <p className="mt-2.5 text-xs leading-relaxed text-fg-faint">
        Checked by the AstroLens backend in Python, not by Gemini. It only confirms that a number exists in the
        retrieved data, not that the sentence around it is right. Hover or tap a marked number for details.
        {ignored > 0 && ` ${ignored} number${ignored === 1 ? ' was' : 's were'} not checked (call ids, list numbers, years).`}
      </p>
    </div>
  )
}

// ---------- report text with its checked numbers marked ----------
// The text itself is never changed: it is only cut into pieces around the numbers.
export function CheckedText({ text, numbers, as: Tag = 'p', className }) {
  const [active, setActive] = useState(null) // { index, pinned }: which number's details are shown
  const pieces = splitByNumbers(text ?? '', numbers ?? [])
  const shown = active ? pieces[active.index]?.number : null

  function hover(index, entering) {
    setActive((current) => {
      if (current?.pinned) return current // a tapped number stays open
      return entering ? { index, pinned: false } : null
    })
  }
  function toggle(index) {
    setActive((current) => (current?.pinned && current.index === index ? null : { index, pinned: true }))
  }

  return (
    <>
      <Tag className={className}>
        {pieces.map((piece, index) =>
          piece.number ? (
            <NumberMark
              key={index}
              piece={piece}
              open={active?.index === index}
              onEnter={() => hover(index, true)}
              onLeave={() => hover(index, false)}
              onToggle={() => toggle(index)}
            />
          ) : (
            <span key={index}>{piece.text}</span>
          ),
        )}
      </Tag>
      {shown && <NumberDetail number={shown} pinned={active.pinned} onClose={() => setActive(null)} />}
    </>
  )
}

function NumberMark({ piece, open, onEnter, onLeave, onToggle }) {
  const status = STATUS[piece.number.status] ?? STATUS.unverified
  return (
    <button
      type="button"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`${piece.text}: ${status.label}. Show fact-check details`}
      className={cn(
        'inline cursor-help font-[inherit] text-inherit outline-offset-2 transition-colors',
        status.className,
        open && 'bg-white/10',
      )}
    >
      {piece.text}
      {piece.number.status === 'verified' && (
        <Check aria-hidden="true" strokeWidth={2.5} className="ml-0.5 inline size-2.5 -translate-y-1.5 text-fg-muted" />
      )}
      {piece.number.status === 'unverified' && (
        <TriangleAlert aria-hidden="true" className="ml-0.5 inline size-3 -translate-y-px text-warn-300" />
      )}
    </button>
  )
}

function NumberDetail({ number, pinned, onClose }) {
  const status = STATUS[number.status] ?? STATUS.unverified
  const matched = number.matched
  return (
    <div
      role="status"
      className={cn(
        'mt-2 border p-3 text-xs leading-relaxed',
        number.status === 'unverified' ? 'border-warn-400/40 bg-warn-400/[0.06]' : 'border-hairline-strong bg-white/[0.04]',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="font-mono text-[11px] tracking-[0.08em] uppercase">
          <span className={number.status === 'unverified' ? 'text-warn-300' : 'text-fg'}>{status.label}</span>
          <span className="text-fg-faint"> · “{number.text}”</span>
        </p>
        {pinned && (
          <button type="button" onClick={onClose} aria-label="Close details" className="text-fg-faint hover:text-fg">
            <X aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </div>

      {number.status === 'verified' && matched && (
        <p className="mt-1.5 font-mono text-fg-muted">
          {matched.call_id} · {matched.planet ?? 'whole result'} · {fieldName(matched.field)} ={' '}
          <span className="text-fg">{formatNumber(matched.retrieved_value, 6)}</span>
        </p>
      )}
      {number.status === 'derived' && matched && (
        <div className="mt-1.5 font-mono text-fg-muted">
          <p>
            {matched.operation === 'ratio' ? 'Ratio' : 'Difference'} of two retrieved values ={' '}
            <span className="text-fg">{formatNumber(matched.retrieved_value, 4)}</span>
          </p>
          <ul className="mt-1 space-y-0.5">
            {(matched.from ?? []).map((value, index) => (
              <li key={index}>
                {index === 0 ? '' : matched.operation === 'ratio' ? '÷ ' : '− '}
                {value.call_id} · {value.planet} · {fieldName(value.field)} = {formatNumber(value.retrieved_value, 6)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {number.status === 'unverified' && (
        <p className="mt-1.5 text-warn-200">{number.note || 'Not found in the retrieved data.'}</p>
      )}
      {number.status !== 'unverified' && number.note && <p className="mt-1.5 text-fg-faint">{number.note}</p>}
      <p className="mt-2 text-fg-faint">Checked by the AstroLens backend (Python), not by Gemini.</p>
    </div>
  )
}
