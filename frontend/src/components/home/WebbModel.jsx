import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'

// The media of the Space Explorer section on Home: NASA's 3D model of the James Webb Space
// Telescope, turning slowly (webbScene.js). Nothing heavy loads until the section comes near
// the screen; then the 3D code, three.js and the model (about 1 MB) are downloaded.
//   - Laptops and tablets: turns once every 60 s.
//   - Phones and "reduce motion": the same model, drawn once in a still pose.
//   - No WebGL, or the model fails to load: a short note with a link to NASA's model page
//     (never an empty panel).
// The caption and credit are always shown.

const NASA_MODEL_PAGE = 'https://science.nasa.gov/3d-resources/james-webb-space-telescope-b/'

function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}

export function WebbModel() {
  const boxRef = useRef(null)
  const holderRef = useRef(null)
  const phone = useMediaQuery('(max-width: 767px)')
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const still = phone || reducedMotion
  // null until the section is (almost) on screen; then 'webgl' or 'no-webgl'
  const [near, setNear] = useState(null)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'failed'
  const failed = status === 'failed' || near === 'no-webgl'

  // Start only when the box comes within 400 px of the screen.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        observer.disconnect()
        setNear(hasWebGL() ? 'webgl' : 'no-webgl')
      },
      { rootMargin: '400px 0px' },
    )
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  // Build the scene; the cleanup takes everything down again (safe to run twice in a row).
  useEffect(() => {
    if (near !== 'webgl') return undefined
    let cancelled = false
    let scene = null
    import('./webbScene.js')
      .then(({ createWebbScene }) => {
        if (cancelled || !holderRef.current) return
        scene = createWebbScene(holderRef.current, {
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
  }, [near, still])

  return (
    <figure className="flex flex-col items-center">
      <div
        ref={boxRef}
        data-animation="nasa webb model"
        data-status={failed ? 'failed' : status}
        className="relative aspect-square w-[min(86vw,32rem)] lg:w-[min(100%,40rem,68svh)]">
        <div
          ref={holderRef}
          className={`absolute inset-0 transition-opacity duration-700 ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
        />
        {status === 'loading' && !failed && (
          <p role="status" className="absolute inset-0 flex items-center justify-center font-mono text-[11px] tracking-[0.14em] text-fg-faint uppercase">
            Loading NASA 3D model…
          </p>
        )}
        {failed && (
          <p className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center text-sm text-fg-muted">
            The 3D model cannot be shown on this device.
            <a href={NASA_MODEL_PAGE} target="_blank" rel="noreferrer" className="caps text-[11px] text-fg underline underline-offset-4">
              View it on NASA Science
            </a>
          </p>
        )}
      </div>
      <figcaption className="mt-4 max-w-md text-center text-[12px] leading-relaxed text-fg-muted">
        NASA 3D model of the James Webb Space Telescope. Webb studies exoplanets, including the light
        that passes through some planets&rsquo; atmospheres. Illustration, not live data.
        <span className="mt-1 block font-mono text-[10px] text-fg-faint">
          Model: &ldquo;James Webb Space Telescope (B)&rdquo; &middot;{' '}
          <a href={NASA_MODEL_PAGE} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-fg">
            NASA Science 3D Resources
          </a>{' '}
          &middot; NASA
        </span>
      </figcaption>
    </figure>
  )
}
