import { PageActions } from './PageActions.jsx'
import { PageHeader } from './PageHeader.jsx'

// A page that is not built yet: a full-screen black header with a large
// uppercase title, one line, and an outlined button back home.
export function PagePlaceholder({ title, description }) {
  return <PageHeader fill title={title} line={description} action={<PageActions />} />
}
