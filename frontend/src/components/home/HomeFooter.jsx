import { SPACE_IMAGES } from '../../lib/spaceImages.js'

// The only two NASA images on the site: both are the subject of what is shown, never a background.
const HOME_IMAGES = [SPACE_IMAGES.jupiterMap, SPACE_IMAGES.whirlpool]

// Small footer: image credits (NASA asks to be acknowledged) and a "not endorsed" note.
export function HomeFooter() {
  return (
    <footer className="border-t border-hairline bg-ink-950">
      <div className="mx-auto grid max-w-content gap-8 px-gutter py-12 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <p className="caps text-fg-muted">Images</p>
          <ul className="mt-4 space-y-1.5 font-mono text-[11px] text-fg-faint">
            {HOME_IMAGES.map((image) => (
              <li key={image.file}>
                <a href={image.nasaPage} target="_blank" rel="noreferrer" className="transition-colors hover:text-fg-muted">
                  {image.title} · {image.mission} · {image.credit}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-4 font-mono text-[11px] text-fg-faint">
            From the{' '}
            <a href="https://images.nasa.gov" target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-fg-muted hover:underline">
              NASA Image and Video Library
            </a>
            . All credits:{' '}
            <a href="/images/CREDITS.md" className="underline-offset-4 hover:text-fg-muted hover:underline">
              CREDITS.md
            </a>
          </p>
        </div>
        <p className="max-w-xs text-xs leading-relaxed text-fg-faint md:text-right">
          AstroLens is a student hackathon project. It is not affiliated with or endorsed by NASA.
        </p>
      </div>
    </footer>
  )
}
