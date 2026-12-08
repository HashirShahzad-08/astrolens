import { AgentTimelineDemo } from '../components/illustrations/AgentTimelineDemo.jsx'
import { FeatureSplit } from '../components/ui/FeatureSplit.jsx'
import { PageActions } from '../components/ui/PageActions.jsx'
import { PageHeader } from '../components/ui/PageHeader.jsx'

// Header on black, then how the agent will work (illustration). The real chat comes in a later stage.
export default function AIScientist() {
  return (
    <>
      <PageHeader
        title="AI Scientist"
        line="Ask a research question and watch Gemini choose tools, query real databases and write a report with its sources."
        action={<PageActions />}
      />
      <FeatureSplit label="How it will work" title="Watch the agent work" media={<AgentTimelineDemo />}>
        <p>
          Gemini reads your question and decides which research tools to call. Each call, and the real result it
          returns, appears in a timeline.
        </p>
        <p>The final report keeps retrieved facts and AI interpretation clearly apart, with a source for every fact.</p>
      </FeatureSplit>
    </>
  )
}
