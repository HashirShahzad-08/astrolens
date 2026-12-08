import { ExoplanetTablePlaceholder } from '../components/explorer/ExoplanetTablePlaceholder.jsx'
import { ExoplanetChartDemo } from '../components/illustrations/ExoplanetChartDemo.jsx'
import { FeatureSplit } from '../components/ui/FeatureSplit.jsx'
import { PageActions } from '../components/ui/PageActions.jsx'
import { PageHeader } from '../components/ui/PageHeader.jsx'

// Header on black, then how the explorer will work (illustration), then the table area
// that will hold the real data in the next stage.
export default function SpaceExplorer() {
  return (
    <>
      <PageHeader
        title="Space Explorer"
        line="Search, filter and compare real exoplanets from the NASA Exoplanet Archive, with tables and charts."
        action={<PageActions />}
      />
      <FeatureSplit label="How it will work" title="Filter, then compare" media={<ExoplanetChartDemo />}>
        <p>
          Pick filters such as radius or orbital period. Python filters the rows from the NASA Exoplanet Archive, and
          the chart plots only those real values.
        </p>
        <p>If the archive has no value for a planet, AstroLens shows “unavailable” instead of guessing.</p>
      </FeatureSplit>
      <ExoplanetTablePlaceholder />
    </>
  )
}
