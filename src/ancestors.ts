import {
  ANCESTOR_MAX_HOPS,
  type AncestorNode,
  type AncestorRef,
  type AncestorsRequest,
  type AncestorsResponse
} from '@shared/ancestors'
import type { PageIcon } from '@shared/icons'
import type { SearchPage } from '@shared/types'
import { compactId } from './pageTree'

/** One breadcrumb segment. Pages and databases are both clickable (databases open the read-only database page). */
export interface Crumb {
  id: string
  title: string
  icon?: PageIcon | null
  kind: 'page' | 'database'
}

export type AncestorFetcher = (req: AncestorsRequest) => Promise<AncestorsResponse>

const UNREACHABLE_RETRY_MS = 5 * 60_000
const FAILURE_RETRY_MS = 60_000
const MAX_ROUNDS = 3

/**
 * Session-scoped store of ancestors resolved by the server, plus in-flight and
 * failure bookkeeping, so a hop is requested at most once per session (and a
 * failing one is not retried on every navigation).
 */
export class AncestorStore {
  private nodes = new Map<string, AncestorNode & { at: number }>()
  private failures = new Map<string, number>()
  private inflight = new Map<string, Promise<void>>()
  requests = 0

  get(id: string, now = Date.now()): AncestorNode | undefined {
    const node = this.nodes.get(compactId(id))
    if (!node) return undefined
    if (node.unreachable && now - node.at > UNREACHABLE_RETRY_MS) {
      this.nodes.delete(compactId(id))
      return undefined
    }
    return node
  }

  put(node: AncestorNode, now = Date.now()) {
    this.nodes.set(compactId(node.id), { ...node, at: now })
  }

  recentlyFailed(ref: AncestorRef, now = Date.now()): boolean {
    const at = this.failures.get(compactId(ref.id))
    return at !== undefined && now - at < FAILURE_RETRY_MS
  }

  markFailed(ref: AncestorRef, now = Date.now()) {
    this.failures.set(compactId(ref.id), now)
  }

  /** Fetch `ref` (and whatever the server climbs past it) once; concurrent callers share it. */
  fetch(ref: AncestorRef, known: string[], fetcher: AncestorFetcher, max: number): Promise<void> {
    const key = compactId(ref.id)
    const pending = this.inflight.get(key)
    if (pending) return pending
    this.requests += 1
    const run = fetcher({ start: ref, known, max })
      .then((res) => {
        for (const node of res.nodes) this.put(node)
      })
      .catch(() => {
        this.markFailed(ref)
      })
      .finally(() => {
        this.inflight.delete(key)
      })
    this.inflight.set(key, run)
    return run
  }
}

export interface TrailInput {
  /** The full (unfiltered) sidebar list. */
  pages: SearchPage[]
  pageId: string | null
  /** Title of the open page, used when it is not in the list. */
  title: string
  /**
   * Parent of the open page when it is not in the list: a ref, null for the
   * workspace, undefined while the page itself is still loading.
   */
  pageParent: AncestorRef | null | undefined
  /** `database` when the open item is a database page (default `page`). */
  pageKind?: 'page' | 'database'
  /** Icon of the open item when it is not in the list (e.g. a database's emoji). */
  pageIcon?: PageIcon | null
}

export interface TrailResult {
  /** Root first, current page last. */
  crumbs: Crumb[]
  /** First ancestor that is neither in the list nor in the store, if the trail is incomplete. */
  missing: AncestorRef | null
}

function pageCrumb(page: SearchPage): Crumb {
  return { id: page.id, title: page.title, icon: page.icon, kind: page.kind === 'database' ? 'database' : 'page' }
}

/**
 * Build the trail from data already in memory: the sidebar list first, then the
 * session store. No I/O. `missing` names the next hop that would need a request.
 */
export function buildTrail(input: TrailInput, store: AncestorStore, now = Date.now()): TrailResult {
  const { pages, pageId, title, pageParent, pageKind = 'page', pageIcon } = input
  if (!pageId) return { crumbs: [], missing: null }
  const byId = new Map(pages.map((page) => [compactId(page.id), page]))
  const seen = new Set<string>()
  const climbed: Crumb[] = []
  let missing: AncestorRef | null = null
  let hops = 0

  let ref: AncestorRef | null = { type: 'page', id: pageId }
  while (ref) {
    const key = compactId(ref.id)
    if (seen.has(key)) break
    seen.add(key)

    const listed: SearchPage | undefined =
      ref.type === 'page' || ref.type === 'database' ? byId.get(key) : undefined
    if (listed) {
      climbed.push(pageCrumb(listed))
      ref = listed.parentId ? { type: 'page', id: listed.parentId } : (listed.parentRef ?? null)
      continue
    }

    if (key === compactId(pageId)) {
      // The open page is not in the list: show it from the loaded page, and climb from its parent.
      climbed.push({ id: pageId, title, icon: pageIcon, kind: pageKind })
      if (pageParent === undefined) break
      ref = pageParent
      continue
    }

    if (hops >= ANCESTOR_MAX_HOPS) break
    const node = store.get(ref.id, now)
    if (!node) {
      if (!store.recentlyFailed(ref, now)) missing = ref
      break
    }
    hops += 1
    if (node.unreachable) break
    if (node.kind === 'page' || node.kind === 'database') {
      climbed.push({ id: node.id, title: node.title || '无标题', icon: node.icon, kind: node.kind })
    }
    ref = node.parent
  }
  return { crumbs: climbed.reverse(), missing }
}

/**
 * Fill the store until the trail is complete, a hop fails, or we run out of rounds.
 * Makes no request when the trail is already fully known.
 */
export async function ensureTrail(
  input: TrailInput,
  store: AncestorStore,
  fetcher: AncestorFetcher
): Promise<TrailResult> {
  const known = input.pages.map((page) => compactId(page.id))
  let result = buildTrail(input, store)
  for (let round = 0; round < MAX_ROUNDS && result.missing; round++) {
    await store.fetch(result.missing, known, fetcher, ANCESTOR_MAX_HOPS)
    const next = buildTrail(input, store)
    // No progress (fetch failed or returned nothing new): stop rather than loop.
    if (next.missing && result.missing && compactId(next.missing.id) === compactId(result.missing.id)) {
      result = next
      break
    }
    result = next
  }
  return result
}

/** Session singleton used by the app; tests create their own. */
export const sessionAncestors = new AncestorStore()
