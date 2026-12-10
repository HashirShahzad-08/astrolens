// One clear sentence for each way an exoplanet request can fail (from the ApiError code in api.js).
export function explainError(error) {
  switch (error?.code) {
    case 'backend_offline':
      return 'The AstroLens backend is not connected. Start it (see "Run the backend" in the README), then try again.'
    case 'backend_timeout':
      return 'The backend did not answer in time. The NASA archive may be slow right now: please try again.'
    case 'nasa_archive_unavailable':
      return `The NASA Exoplanet Archive did not answer, so no data is shown. Please try again in a minute. (Details: ${error.message})`
    case 'invalid_input':
      return `The archive search was refused: ${error.message}`
    default:
      return error?.message || 'Something went wrong. Please try again.'
  }
}
