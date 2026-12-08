// Where the REAL exoplanet table will go (next stage). For now it only shows the
// column names and says clearly that no data is loaded: no example rows, no numbers.
const COLUMNS = [
  'Planet',
  'Host star',
  'Radius (Earth radii)',
  'Mass (Earth masses)',
  'Orbital period (days)',
  'Equilibrium temp. (K)',
]

export function ExoplanetTablePlaceholder() {
  return (
    <section aria-labelledby="table-title" className="mx-auto max-w-content px-gutter pb-28">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="caps text-fg-faint">Real data</p>
          <h2 id="table-title" className="mt-3 font-display text-2xl font-bold tracking-[0.04em] uppercase sm:text-3xl">
            Exoplanet table
          </h2>
        </div>
        <span className="border border-dashed border-hairline-strong px-2.5 py-1.5 font-mono text-[10px] tracking-[0.14em] text-fg-faint uppercase">
          Placeholder · coming in a later stage
        </span>
      </div>

      {/* Only the column names scroll sideways on narrow screens; the message below always fits. */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left">
          <caption className="sr-only">Exoplanet table. No data is loaded yet.</caption>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className="caps py-5 pr-6 text-[10.5px] font-semibold text-fg-muted">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
        </table>
      </div>
      <p className="border border-dashed border-hairline-strong px-6 py-14 text-center text-sm leading-relaxed text-fg-faint">
        Real rows from the NASA Exoplanet Archive will appear here.
        <br />
        Nothing is shown until the data has been loaded.
      </p>
    </section>
  )
}
