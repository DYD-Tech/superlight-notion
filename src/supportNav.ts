export const VIEW_PARAM = 'view'
export const SUPPORT_VIEW_VALUE = 'support'
export const GUIDE_VIEW_VALUE = 'guide'

export type AppView = 'support' | 'guide' | null

export function viewFromUrl(search: string = window.location.search): AppView {
  const value = new URLSearchParams(search).get(VIEW_PARAM)
  if (value === SUPPORT_VIEW_VALUE || value === GUIDE_VIEW_VALUE) return value
  return null
}

export function isSupportView(search: string = window.location.search): boolean {
  return viewFromUrl(search) === SUPPORT_VIEW_VALUE
}

export function isGuideView(search: string = window.location.search): boolean {
  return viewFromUrl(search) === GUIDE_VIEW_VALUE
}

export function pushAppView(view: AppView): void {
  const url = new URL(window.location.href)
  if (view) url.searchParams.set(VIEW_PARAM, view)
  else url.searchParams.delete(VIEW_PARAM)
  window.history.pushState(window.history.state, '', url)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function pushSupportView(open: boolean): void {
  pushAppView(open ? SUPPORT_VIEW_VALUE : null)
}

export function pushGuideView(open: boolean): void {
  pushAppView(open ? GUIDE_VIEW_VALUE : null)
}
