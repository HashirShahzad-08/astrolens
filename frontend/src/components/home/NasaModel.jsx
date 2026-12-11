import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { CreditLink, MediaCredit } from '../ui/MediaCredit.jsx'
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx'

// A NASA 3D model turning slowly (drawn by modelScene.js), with its caption and credit.
// Used on Home; the models and their settings are in nasaModels.js.
// Nothing heavy loads until the section comes near the screen; then the 3D code, three.js and
// the model file are downloaded.
//   - Laptops and tablets: turns once every 60 s.
//   - Phones and "reduce motion": the same model, drawn once in a still pose.
//   - No WebGL, or the model fails to load: a short note with a link to NASA's model page
//     (never an empty panel).
// A short credit line is always shown; the full caption and credit open from its (i) button.
//
// Props: url (.glb file), sizeMb (its download size), name, shortName (for the short credit line), note (one factual line), modelTitle and pageUrl (credit),
// look (framing and light settings).

function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}

function NasaModelBase({ url, sizeMb, name, shortName, note, modelTitle, pageUrl, look }) {
  const boxRef = useRef(null)
  const holderRef = useRef(null)
  const phone = useMediaQuery('(max-width: 767px)')
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const still = phone || reducedMotion
  // null until the section is (almost) on screen; then 'webgl' or 'no-webgl'
  const [near, setNear] = useState(null)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'failed'
  const failed = status === 'failed' || near === 'no-webgl'

  // Start only when the box is (almost) on screen.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        observer.disconnect()
        setNear(hasWebGL() ? 'webgl' : 'no-webgl')
      },
      { rootMargin: '50px 0px' }, // small, so two models never load at the same time
    )
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  // Build the scene; the cleanup takes everything down again (safe to run twice in a row).
  useEffect(() => {
    if (near !== 'webgl') return undefined
    let cancelled = false
    let scene = null
    import('./modelScene.js')
      .then(({ createModelScene }) => {
        if (cancelled || !holderRef.current) return
        scene = createModelScene(holderRef.current, {
          url,
          look,
          still,
          onReady: () => !cancelled && setStatus('ready'),
          onError: () => {
            if (cancelled) return
            scene?.destroy()
            scene = null
            setStatus('failed')
          },
        })
      })
      .catch(() => !cancelled && setStatus('failed'))
    return () => {
      cancelled = true
      scene?.destroy()
      scene = null
    }
  }, [near, still, url, look])

  return (
    <figure className="flex flex-col items-center">
      <div
        ref={boxRef}
        data-animation="nasa 3d model"
        data-model={name}
        data-status={failed ? 'failed' : status}
        className="relative aspect-square w-[min(86vw,32rem)] lg:w-[min(100%,40rem,68svh)]"
      >
        <div
          ref={holderRef}
          className={`absolute inset-0 transition-opacity duration-700 ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
        />
        {status === 'loading' && !failed && (
          <p role="status" className="absolute inset-0 flex items-center justify-center font-mono text-[11px] tracking-[0.14em] text-fg-faint uppercase">
            Loading NASA 3D model, {sizeMb.toFixed(1)} MB…
          </p>
        )}
        {failed && (
          <p className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center text-sm text-fg-muted">
            The 3D model cannot be shown on this device.
            <a href={pageUrl} target="_blank" rel="noreferrer" className="caps text-[11px] text-fg underline underline-offset-4">
              View it on NASA Science
            </a>
          </p>
        )}
      </div>
      {/* One short line; the full caption and credit are in the (i) popover. */}
      <figcaption className="mt-4 text-center">
        <MediaCredit short={`${shortName} · NASA · 3D illustration`} label={`About the ${name} 3D model`}>
          <p className="text-fg">NASA 3D model of the {name}.</p>
          <p className="mt-1">{note} Illustration, not live data.</p>
          <p className="mt-2">
            Model: &ldquo;{modelTitle}&rdquo; &middot; <CreditLink href={pageUrl}>NASA Science 3D Resources</CreditLink> &middot; NASA
          </p>
        </MediaCredit>
      </figcaption>
    </figure>
  )
}

// Safety net: if this picture fails to draw, the rest of the page keeps working.
export function NasaModel(props) {
  return (
    <ErrorBoundary variant="media" fallback={<p className="mx-auto max-w-xs py-10 text-center text-sm text-fg-muted">The 3D model cannot be shown. <a href={props.pageUrl} target="_blank" rel="noreferrer" className="text-fg underline underline-offset-4">View it on NASA Science</a></p>}>
      <NasaModelBase {...props} />
    </ErrorBoundary>
  )
}
