import { motion } from 'motion/react'
import { RotatingGalaxy } from '../components/decor/RotatingGalaxy.jsx'
import { InvestigationDemo } from '../components/illustrations/InvestigationDemo.jsx'
import { PageActions } from '../components/ui/PageActions.jsx'
import { PAGE_TITLE_CLASS } from '../components/ui/PageHeader.jsx'

const EASE = [0.22, 1, 0.36, 1]

// Two columns on laptops (galaxy left, text and illustration right); stacked on phones.
// The real upload tool will replace the "In development" note in a later stage.
export default function ImageInvestigation() {
  return (
    <section className="mx-auto grid min-h-svh max-w-content items-center gap-x-16 gap-y-10 px-gutter pt-[calc(var(--spacing-nav)+2.5rem)] pb-20 lg:grid-cols-2">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5, ease: EASE }}
      >
        <RotatingGalaxy first />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE, delay: 0.1 }}
      >
        <h1 className={PAGE_TITLE_CLASS}>Image Investigation</h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-fg-muted sm:text-lg">
          Upload a sky photo: Gemini describes what it sees, then AstroLens looks the object up in SIMBAD and the NASA
          Image Library.
        </p>
        <InvestigationDemo className="mt-8" />
        <PageActions className="mt-8" />
      </motion.div>
    </section>
  )
}
