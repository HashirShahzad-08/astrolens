import { Component } from 'react'
import { CircleAlert } from 'lucide-react'

// A safety net. If something inside it throws while drawing (a missing value, an odd response...),
// React would normally remove the WHOLE page and leave a black screen. A boundary catches the
// error and shows a calm message in its place; everything outside it keeps working.
//
//   <ErrorBoundary>...</ErrorBoundary>                     a result section or a whole page: message + Reload button
//   <ErrorBoundary variant="media" fallback={...}>...      pictures, 3D and the background: a small
//                                                          fallback (or nothing) instead of a message
//   resetKey: when it changes (e.g. a new result or another page) the boundary tries drawing again.
//
// The error is always written to the browser console (and the technical text is in "Details").
const FAILURE_MESSAGE =
  'Something went wrong showing this result. Your analysis is still saved; try reloading or run it again.'

export class ErrorBoundary extends Component {
  state = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('[AstroLens] A part of the page failed to draw:', error, info?.componentStack)
    this.props.onError?.(error)
  }

  // A new resetKey (another page, a new result) clears the error, so the next try draws normally.
  static getDerivedStateFromProps(props, state) {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null
  }

  render() {
    const { error } = this.state
    const { children, variant = 'section', fallback = null, message = FAILURE_MESSAGE } = this.props
    if (!error) return children
    if (variant === 'media') return fallback

    return (
      <div role="alert" data-error-boundary="" className="notice-warn flex flex-col gap-3 p-4 text-sm leading-relaxed text-warn-200 sm:p-5">
        <p className="flex gap-2">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
          {message}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => window.location.reload()} className="caps btn btn-secondary px-4 text-[10.5px]">
            Reload
          </button>
          <details className="min-w-0 text-xs text-fg-muted">
            <summary className="cursor-pointer">Technical details</summary>
            <p className="mt-2 font-mono break-words">{String(error?.message ?? error).slice(0, 400)}</p>
          </details>
        </div>
      </div>
    )
  }
}
