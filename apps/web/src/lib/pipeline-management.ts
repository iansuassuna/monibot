/**
 * The page that manages pipelines is a prototype whose changes are never saved. It exists only
 * under `next dev`: a production build leaves out its route and every link to it.
 */
export const PIPELINE_MANAGEMENT_ENABLED = process.env.NODE_ENV === 'development'

export const PIPELINE_MANAGEMENT_HREF = '/dashboard/pipelines'
