import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { OutlineButton } from '../ui/OutlineButton.jsx'

// Three short example chips. The label is short; clicking puts the full question in the box.
// They match tools the backend really has (exoplanet search, SIMBAD lookup, planet comparison).
const EXAMPLES = [
  { label: 'Earth-sized exoplanets', question: 'Which known exoplanets are closest to Earth in size?' },
  { label: 'What is M31?', question: 'What kind of object is M31, and how far away is it?' },
  { label: 'Compare TRAPPIST-1', question: 'How do the TRAPPIST-1 planets compare with each other?' },
]

// The research question input. Submitting opens the AI Scientist page with the question (?q=...).
export function ResearchQuestionBox({ className }) {
  const [question, setQuestion] = useState('')
  const inputRef = useRef(null)
  const navigate = useNavigate()

  function handleSubmit(event) {
    event.preventDefault()
    const trimmed = question.trim()
    if (!trimmed) return
    navigate(`/ai-scientist?q=${encodeURIComponent(trimmed)}`)
  }

  function pickExample(text) {
    setQuestion(text)
    inputRef.current?.focus()
  }

  return (
    <div className={className}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="research-question" className="sr-only">
          Your research question
        </label>
        <input
          id="research-question"
          ref={inputRef}
          type="text"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about a planet, star or galaxy"
          autoComplete="off"
          className="h-12 w-full min-w-0 border border-hairline-strong bg-black/60 px-4 text-base sm:w-auto sm:flex-1 text-fg backdrop-blur-sm transition-colors placeholder:text-fg-faint hover:border-white/60 focus:border-fg focus:outline-none"
        />
        <OutlineButton type="submit" disabled={!question.trim()}>
          Investigate
        </OutlineButton>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example.label}
            type="button"
            onClick={() => pickExample(example.question)}
            title={example.question}
            className="caps border border-hairline-strong px-3 py-2 text-[10.5px] text-fg-muted transition-colors hover:border-fg hover:text-fg"
          >
            {example.label}
          </button>
        ))}
      </div>
    </div>
  )
}
