import { useEffect, useMemo, useState } from 'react'
import type { AncestorRef } from '@shared/ancestors'
import type { SearchPage } from '@shared/types'
import { api } from './api'
import { buildTrail, ensureTrail, sessionAncestors, type AncestorFetcher, type Crumb } from './ancestors'

/**
 * Breadcrumb trail for the open page. The in-memory trail (sidebar list + session
 * store) is returned immediately; missing ancestors are fetched afterwards, only once
 * the page itself has loaded, and the trail is filled in when they arrive. On error
 * the in-memory (possibly truncated) trail stays.
 */
export function useBreadcrumbTrail({
  pages,
  pageId,
  title,
  pageParent,
  ready,
  fetcher = api.ancestors
}: {
  pages: SearchPage[]
  pageId: string | null
  title: string
  pageParent: AncestorRef | null | undefined
  ready: boolean
  fetcher?: AncestorFetcher
}): Crumb[] {
  const [version, setVersion] = useState(0)
  const crumbs = useMemo(
    () => buildTrail({ pages, pageId, title, pageParent }, sessionAncestors).crumbs,
    // `version` bumps when the session store gains ancestors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pages, pageId, title, pageParent, version]
  )

  useEffect(() => {
    if (!ready || !pageId) return
    let cancelled = false
    void ensureTrail({ pages, pageId, title, pageParent }, sessionAncestors, fetcher)
      .then(() => {
        if (!cancelled) setVersion((v) => v + 1)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
    // `title` only labels the open page; it must not trigger a re-fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, pageId, pageParent, ready, fetcher])

  return crumbs
}
