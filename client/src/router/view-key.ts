import type { RouteLocationNormalizedLoaded } from 'vue-router'

function queryValue(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}

/**
 * Views are keyed by their matched path, so navigating between two params of the same route reuses
 * the mounted component. Routes marked `remountOnParamChange` opt out: the reader reads its book,
 * file and format once at setup, so moving to another book would otherwise leave it on the old file.
 * `remountOnQuery` names the query keys that also choose what such a view loads (the reader's
 * `translation` swaps the file it opens); every other query key still reuses the mounted view.
 */
export function resolveRouteViewKey(route: RouteLocationNormalizedLoaded): string {
  if (route.meta.remountOnParamChange !== true) return route.matched[0]?.path ?? route.path
  const keys = Array.isArray(route.meta.remountOnQuery) ? (route.meta.remountOnQuery as unknown[]) : []
  const parts = keys.flatMap((key) => {
    if (typeof key !== 'string') return []
    const value = queryValue(route.query?.[key])
    return value === null ? [] : [`${key}=${value}`]
  })
  return parts.length > 0 ? `${route.path}?${parts.join('&')}` : route.path
}
