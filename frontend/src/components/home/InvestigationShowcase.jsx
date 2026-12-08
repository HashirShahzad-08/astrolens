import { SPACE_IMAGES } from '../../lib/spaceImages.js'
import { ImageCredit } from '../decor/ImageCredit.jsx'
import { RotatingGalaxy } from '../decor/RotatingGalaxy.jsx'
import { InvestigationDemo } from '../illustrations/InvestigationDemo.jsx'

// The media for the Image Investigation section on Home: the rotating galaxy with the
// process illustration laid over it. Both are the same components the feature page uses.
//   - large screens (xl): the galaxy sits on the right, pushed slightly past the column
//     (the screen edge may crop its faded rim); the illustration overlaps its left edge
//   - smaller screens: the galaxy is centred and the illustration overlaps its faded
//     bottom edge a little
// The galaxy's credit goes underneath both.
export function InvestigationShowcase() {
  return (
    <div className="relative">
      <RotatingGalaxy credit={false} className="xl:translate-x-[16%] xl:items-end" />
      <InvestigationDemo className="relative mx-auto -mt-[12%] w-full max-w-md xl:absolute xl:bottom-[6%] xl:left-0 xl:mt-0 xl:w-[24rem]" />
      <ImageCredit image={SPACE_IMAGES.whirlpool} className="mt-4 text-center xl:text-right" />
    </div>
  )
}
