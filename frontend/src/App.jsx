import { Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout.jsx'
import AIScientist from './pages/AIScientist.jsx'
import Home from './pages/Home.jsx'
import ImageInvestigation from './pages/ImageInvestigation.jsx'
import NotFound from './pages/NotFound.jsx'
import Report from './pages/Report.jsx'
import SpaceExplorer from './pages/SpaceExplorer.jsx'

// Which page shows for which address. All pages share the AppLayout frame.
export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Home />} />
        <Route path="image-investigation" element={<ImageInvestigation />} />
        <Route path="space-explorer" element={<SpaceExplorer />} />
        <Route path="ai-scientist" element={<AIScientist />} />
        <Route path="report" element={<Report />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
