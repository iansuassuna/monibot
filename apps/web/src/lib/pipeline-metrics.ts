/** The pipeline version that the page Métricas shows, in its address. */
export const PIPELINE_PARAM = 'pipeline'

export const analyticsHref = (versionId?: string) =>
  versionId
    ? `/dashboard/analytics?${new URLSearchParams({ [PIPELINE_PARAM]: versionId })}`
    : '/dashboard/analytics'
