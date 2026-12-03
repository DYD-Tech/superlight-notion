import { useEffect, useMemo, useState } from 'react'
import type { AncestorRef } from '@shared/ancestors'
import type { PageIcon } from '@shared/icons'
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
  pageKind = 'page',
  pageIcon,
  ready,
  fetcher = api.ancestors
}: {
  pages: SearchPage[]
  pageId: string | null
  title: string
  pageParent: AncestorRef | null | undefined
  pageKind?: 'page' | 'database'
  pageIcon?: PageIcon | null
  ready: boolean
  fetcher?: AncestorFetcher
}): Crumb[] {
  const [version, setVersion] = useState(0)
  const crumbs = useMemo(
    () => buildTrail({ pages, pageId, title, pageParent, pageKind, pageIcon }, sessionAncestors).crumbs,
    // `version` bumps when the session store gains ancestors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pages, pageId, title, pageParent, pageKind, pageIcon, version]
  )

  useEffect(() => {
    if (!ready || !pageId) return
    let cancelled = false
    void ensureTrail({ pages, pageId, title, pageParent, pageKind, pageIcon }, sessionAncestors, fetcher)
      .then(() => {
        if (!cancelled) setVersion((v) => v + 1)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
    // `title` only labels the open page; it must not trigger a re-fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, pageId, pageParent, pageKind, ready, fetcher])

  return crumbs
}
