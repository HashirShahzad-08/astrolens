import { CircleAlert, History, Info } from 'lucide-react'
import { formatNumber, formatRetrievedAt } from '../../lib/format.js'
import { SourceLine, Value } from '../explorer/Values.jsx'
import { UnavailableChip } from '../ui/Chips.jsx'
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx'
import { CreditLink, MediaCredit } from '../ui/MediaCredit.jsx'

// RETRIEVED FACTS: data fetched by the backend from SIMBAD and the NASA Image Library.
// Nothing here is written by Gemini, and nothing is computed or picked by this page.
// linksOnly (Report page): NASA images are listed as plain links (no thumbnails).
export function RetrievedFacts({ facts, linksOnly = false }) {
  const simbad = facts?.simbad ?? []
  return (
    <section aria-labelledby="facts-title" className="space-y-6">
      <div>
        <h2 id="facts-title" className="font-display text-2xl font-bold tracking-[0.04em] uppercase">
          Retrieved facts
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fg-faint">
          Fetched by the AstroLens backend from real databases. SIMBAD confirms what is known about a named object; it
          does not confirm that your image shows that object.
        </p>
      </div>

      {simbad.length === 0 ? (
        <p className="panel p-4 text-sm text-fg-muted">
          SIMBAD was not searched: there was no object name to look up.
        </p>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          {simbad.map((result) => (
            <ErrorBoundary key={result.query_name}>
              <SimbadCard result={result} />
            </ErrorBoundary>
          ))}
        </div>
      )}

      <ErrorBoundary>
        <NasaImages images={facts?.nasa_images} linksOnly={linksOnly} />
      </ErrorBoundary>
    </section>
  )
}

function SimbadCard({ result }) {
  if (!result.found) {
    return (
      <article className="notice-warn p-4 sm:p-6">
        <p className="caps text-[11px] text-fg-faint">SIMBAD lookup</p>
        <h3 className="mt-2 text-lg font-semibold [overflow-wrap:anywhere]">{result.query_name}</h3>
        <p className="mt-3 flex gap-2 text-sm leading-relaxed text-warn-200">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
          {result.message}
        </p>
      </article>
    )
  }

  return (
    <article className="panel p-4 sm:p-6">
      <SourceLine source={result.source} />
      {result.cached && (
        <p className="tag mt-2 px-2 py-1 font-mono text-[10.5px] tracking-[0.08em] text-fg-muted uppercase">
          <History aria-hidden="true" className="size-3" />
          Cached SIMBAD result · first fetched {formatRetrievedAt(result.first_fetched_at)}
        </p>
      )}

      <p className="mt-5 caps text-[11px] text-fg-faint">SIMBAD object</p>
      <h3 className="mt-2 font-display text-2xl font-bold tracking-[0.03em] [overflow-wrap:anywhere] uppercase">{result.name}</h3>
      {result.query_name && result.query_name !== result.name && (
        <p className="mt-1 text-xs text-fg-faint">searched as “{result.query_name}”</p>
      )}

      <dl className="mt-4 divide-y divide-hairline border-y border-hairline text-sm">
        <Row label="Object type">
          {result.object_type?.label ? (
            <>
              {result.object_type.label}
              <span className="ml-2 font-mono text-[11px] text-fg-faint">(SIMBAD code: {result.object_type.code})</span>
            </>
          ) : (
            <UnavailableChip />
          )}
        </Row>
        <Row label="Right ascension (RA)">
          <Value value={result.ra_deg} decimals={5} /> {result.ra_deg != null && <span className="text-fg-faint">degrees</span>}
        </Row>
        <Row label="Declination (Dec)">
          <Value value={result.dec_deg} decimals={5} /> {result.dec_deg != null && <span className="text-fg-faint">degrees</span>}
        </Row>
      </dl>

      {result.source?.data_note && (
        <p className="box mt-4 flex gap-2 p-3 text-xs leading-relaxed text-fg-muted">
          <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          {result.source.data_note}
        </p>
      )}

      <h4 className="mt-6 caps text-[11px] text-fg-faint">Magnitudes (brightness; smaller = brighter)</h4>
      {result.magnitudes?.length ? (
        <SmallTable
          head={['Band', 'Magnitude', 'Reference']}
          rows={result.magnitudes.map((m) => [
            m.band,
            <>
              <Value value={m.magnitude} />
              {m.error != null && <span className="ml-1 font-mono text-[11px] text-fg-faint">± {formatNumber(m.error, 4)}</span>}
            </>,
            <Ref key="r" code={m.reference} />,
          ])}
        />
      ) : (
        <p className="mt-2">
          <UnavailableChip label="No magnitudes in SIMBAD" />
        </p>
      )}

      <h4 className="mt-6 caps text-[11px] text-fg-faint">
        Distances · all {result.distance_count ?? result.distances?.length ?? 0} published values
      </h4>
      <p className="mt-1 text-xs leading-relaxed text-fg-faint">
        Different studies measured different values. All are listed; AstroLens does not pick one.
      </p>
      {result.distances?.length ? (
        <div className="max-h-80 overflow-y-auto">
          <SmallTable
            head={['Distance', 'Method', 'Reference']}
            rows={result.distances.map((d) => [
              <>
                <Value value={d.value} decimals={4} /> <span className="text-fg-faint">{d.unit}</span>
                {(d.plus_error != null || d.minus_error != null) && (
                  <span className="ml-1 font-mono text-[11px] text-fg-faint">
                    +{formatNumber(Math.abs(d.plus_error ?? 0), 4)} / -{formatNumber(Math.abs(d.minus_error ?? 0), 4)}
                  </span>
                )}
              </>,
              d.method ?? <span className="text-fg-faint">not given</span>,
              <Ref key="r" code={d.reference} />,
            ])}
          />
        </div>
      ) : (
        <p className="mt-2">
          <UnavailableChip label="No distances in SIMBAD" />
        </p>
      )}

      {result.warnings?.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {result.warnings.map((warning, index) => (
            <li key={`${index}-${warning}`} className="flex gap-2 text-xs text-warn-200 [overflow-wrap:anywhere]">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-warn-300" />
              {warning}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2.5">
      <dt className="text-fg-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Ref({ code }) {
  return code ? <span className="font-mono text-[11px] break-all text-fg-faint">{code}</span> : <span className="text-fg-faint">—</span>
}

function SmallTable({ head, rows }) {
  return (
    <table className="mt-2 w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-hairline-strong">
          {head.map((cell) => (
            <th key={cell} scope="col" className="py-2 pr-3 font-mono text-[10.5px] font-normal text-fg-faint uppercase">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-hairline">
        {rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell, column) => (
              <td key={column} className="py-2 pr-3 align-top text-fg-muted">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function NasaImages({ images, linksOnly }) {
  return (
    <article className="panel p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="caps text-[11px] text-fg-muted">NASA Image and Video Library</h3>
        {/* Permanent label: these are search results, never claimed to be the same object. */}
        <span className="pill border border-transparent bg-warn-400/[0.14] px-2.5 py-1.5 font-mono text-[10px] tracking-[0.1em] text-warn-300 uppercase">
          Related search results, not verified to show the same object
        </span>
      </div>

      {!images ? (
        <p className="mt-4 text-sm text-fg-faint">NASA images were not searched: there was no name or search clue.</p>
      ) : images.error ? (
        <p className="mt-4 flex gap-2 text-sm text-warn-200">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
          {images.message}
        </p>
      ) : (
        <>
          <SourceLine source={images.source} className="mt-4" />
          {images.query && <p className="mt-2 text-xs text-fg-faint">Search used: “{images.query}”</p>}
          {images.images?.length && linksOnly ? (
            <ul className="mt-4 space-y-2 text-sm">
              {images.images.map((image, index) => (
                <li key={`${index}-${image.nasa_id}`} className="leading-relaxed">
                  <a
                    href={image.nasa_page_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-fg underline decoration-hairline-strong underline-offset-4 hover:decoration-fg"
                  >
                    {image.title}
                  </a>
                  <span className="ml-2 font-mono text-[11px] text-fg-faint">
                    {image.date_created ? image.date_created.slice(0, 10) : 'date unavailable'}
                  </span>
                  <span className="block font-mono text-[11px] break-all text-fg-faint">{image.nasa_page_url}</span>
                </li>
              ))}
            </ul>
          ) : images.images?.length ? (
            <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {images.images.map((image, index) => (
                <li key={`${index}-${image.nasa_id}`}>
                  <a href={image.nasa_page_url} target="_blank" rel="noreferrer" className="group block" aria-label={`${image.title} (NASA Images)`}>
                    <div className="aspect-square overflow-hidden rounded-soft border border-transparent bg-ink-900">
                      {image.image_url ? (
                        <img
                          src={image.image_url}
                          alt={image.title}
                          loading="lazy"
                          className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <span className="flex size-full items-center justify-center">
                          <UnavailableChip label="No preview" />
                        </span>
                      )}
                    </div>
                  </a>
                  {/* One short line; the title, date and link are in the (i) popover. */}
                  <MediaCredit
                    short={`NASA · ${image.date_created ? image.date_created.slice(0, 4) : 'date unavailable'}`}
                    label={`About this image: ${image.title}`}
                    className="mt-2"
                  >
                    <p className="text-fg">{image.title}</p>
                    <p className="mt-1">
                      Created {image.date_created ? image.date_created.slice(0, 10) : 'date unavailable'} · NASA Image and Video Library
                    </p>
                    <p className="mt-2">
                      <CreditLink href={image.nasa_page_url}>Open on NASA Images</CreditLink>
                    </p>
                  </MediaCredit>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-fg-faint">No relevant pictures were found.</p>
          )}
        </>
      )}
    </article>
  )
}
