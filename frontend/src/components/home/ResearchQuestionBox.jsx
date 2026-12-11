import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

// The research question input on Home. Submitting opens the AI Scientist page with the
// question (?q=...). Soft, borderless look: a light translucent fill, rounded corners, and a
// soft ring when focused with the keyboard.
export function ResearchQuestionBox({ className }) {
  const [question, setQuestion] = useState('')
  const navigate = useNavigate()

  function handleSubmit(event) {
    event.preventDefault()
    const trimmed = question.trim()
    if (!trimmed) return
    navigate(`/ai-scientist?q=${encodeURIComponent(trimmed)}`)
  }

  return (
    <div className={className}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="research-question" className="sr-only">
          Your research question
        </label>
        <input
          id="research-question"
          type="text"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about a planet, star or galaxy"
          autoComplete="off"
          className="h-12 w-full min-w-0 rounded-xl bg-white/[0.06] px-4 text-base text-fg backdrop-blur-sm transition-[background-color,box-shadow] placeholder:text-fg-faint hover:bg-white/[0.09] focus:outline-none focus:ring-2 focus:ring-white/45 sm:w-auto sm:flex-1"
        />
        <button
          type="submit"
          disabled={!question.trim()}
          className="caps inline-flex h-12 shrink-0 items-center justify-center gap-3 rounded-xl bg-fg px-6 text-ink-950 transition-[background-color,box-shadow,opacity] hover:bg-fg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:pointer-events-none disabled:opacity-40"
        >
          <span>Investigate</span>
          <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
        </button>
      </form>
    </div>
  )
}
