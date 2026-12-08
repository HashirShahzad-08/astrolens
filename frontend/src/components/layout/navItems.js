import { BrainCircuit, FileText, House, Orbit, ScanSearch } from 'lucide-react'

// The pages in the top navigation (links on desktop, drop-down menu on phones and tablets).
// "end: true" means the link is only "active" on exactly "/", not on every page.
export const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/image-investigation', label: 'Image Investigation', icon: ScanSearch },
  { to: '/space-explorer', label: 'Space Explorer', icon: Orbit },
  { to: '/ai-scientist', label: 'AI Scientist', icon: BrainCircuit },
  { to: '/report', label: 'Report', icon: FileText },
]
