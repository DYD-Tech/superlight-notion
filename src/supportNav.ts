export const SUPPORT_VIEW_PARAM = 'view'
export const SUPPORT_VIEW_VALUE = 'support'

export function isSupportView(search: string = window.location.search): boolean {
  return new URLSearchParams(search).get(SUPPORT_VIEW_PARAM) === SUPPORT_VIEW_VALUE
}

export function pushSupportView(open: boolean): void {
  const url = new URL(window.location.href)
  if (open) url.searchParams.set(SUPPORT_VIEW_PARAM, SUPPORT_VIEW_VALUE)
  else url.searchParams.delete(SUPPORT_VIEW_PARAM)
  window.history.pushState(window.history.state, '', url)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
