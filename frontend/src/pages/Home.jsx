import { HeroSection } from '../components/home/HeroSection.jsx'
import { HomeFooter } from '../components/home/HomeFooter.jsx'
import { RotatingGalaxy } from '../components/decor/RotatingGalaxy.jsx'
import { AgentTimelineDemo } from '../components/illustrations/AgentTimelineDemo.jsx'
import { WebbModel } from '../components/home/WebbModel.jsx'
import { FeatureSplit } from '../components/ui/FeatureSplit.jsx'
import { OutlineButton } from '../components/ui/OutlineButton.jsx'

// Home: full-screen sections on black (only the star layer behind them).
// After the hero, the three feature sections alternate: media right, left, right.
// The animations are the same components the feature pages use. Each one runs only
// while its section is on screen, and only one illustration runs at a time.
// No scientific numbers here on purpose: real data appears only once it comes from the backend.
export default function Home() {
  return (
    <>
      {/* Rotating Jupiter */}
      <HeroSection />

      {/* 1. Text left; rotating galaxy right (below the text on phones) */}
      <FeatureSplit
        fullScreen
        mediaBelowOnPhones
        mediaSide="right"
        title="Image Investigation"
        action={<OutlineButton to="/image-investigation">Explore</OutlineButton>}
        media={<RotatingGalaxy discClassName="lg:w-[min(100%,44rem,74svh)]" />}
      >
        <p>Upload a sky photo. AstroLens describes it, then checks real catalogues.</p>
      </FeatureSplit>

      {/* 2. NASA 3D model of the Webb telescope left; text right (below the text on phones) */}
      <FeatureSplit
        fullScreen
        mediaBelowOnPhones
        mediaSide="left"
        title="Space Explorer"
        action={<OutlineButton to="/space-explorer">Explore</OutlineButton>}
        media={<WebbModel />}
      >
        <p>Search and compare real exoplanets from the NASA Exoplanet Archive.</p>
      </FeatureSplit>

      {/* 3. Text left; agent timeline illustration right */}
      <FeatureSplit
        fullScreen
        mediaSide="right"
        title="AI Scientist"
        action={<OutlineButton to="/ai-scientist">Explore</OutlineButton>}
        media={<AgentTimelineDemo />}
      >
        <p>Ask a question. Gemini picks the tools; the data stays real.</p>
      </FeatureSplit>

      <HomeFooter />
    </>
  )
}
