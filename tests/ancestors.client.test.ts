import { describe, expect, it, vi } from 'vitest'
import type { AncestorNode, AncestorsRequest, AncestorsResponse } from '../shared/ancestors'
import type { SearchPage } from '../shared/types'
import { AncestorStore, buildTrail, ensureTrail, type AncestorFetcher } from '../src/ancestors'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const HOME = id(1)
const WORK = id(2)
const DB = id(3)
const TOGGLE = id(5)
const ROW = id(6)
const OUTSIDE = id(7)
const LEAF = id(8)

const sp = (pid: string, title: string, parentId: string | null, extra: Partial<SearchPage> = {}): SearchPage => ({
  id: pid,
  title,
  parentId,
  icon: null,
  ...extra
})

/** A fetcher that answers from a table of nodes, climbing like the server and honouring `known`. */
function serverLike(table: Record<string, AncestorNode>) {
  const calls: AncestorsRequest[] = []
  const fetcher: AncestorFetcher = async (req) => {
    calls.push(req)
    const known = new Set((req.known ?? []).map((k) => k.replace(/-/g, '')))
    const nodes: AncestorNode[] = []
    let reachedId: string | null = null
    let ref: AncestorNode['parent'] = req.start
    while (ref && nodes.length < (req.max ?? 8)) {
      if (ref.type === 'page' && known.has(ref.id.replace(/-/g, ''))) {
        reachedId = ref.id
        break
      }
      const node: AncestorNode =
        table[ref.id] ?? { id: ref.id, kind: ref.type, title: '', parent: null, unreachable: true }
      nodes.push(node)
      if (node.unreachable) break
      ref = node.parent
    }
    return { nodes, reachedId, truncated: false } satisfies AncestorsResponse
  }
  return { fetcher, calls }
}

const input = (pages: SearchPage[], pageId: string, over = {}) => ({
  pages,
  pageId,
  title: 'Open page',
  pageParent: undefined,
  ...over
})

describe('buildTrail / ensureTrail', () => {
  it('makes zero requests when the whole chain is in the sidebar list', async () => {
    const pages = [sp(HOME, 'Home', null), sp(WORK, 'Work', HOME), sp(LEAF, 'Leaf', WORK)]
    const fetcher = vi.fn<AncestorFetcher>()
    const store = new AncestorStore()
    const result = await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(fetcher).not.toHaveBeenCalled()
    expect(result.crumbs.map((c) => c.title)).toEqual(['Home', 'Work', 'Leaf'])
    expect(result.missing).toBeNull()
  })

  it('shows the in-memory (truncated) trail first, then fills in a missing page ancestor', async () => {
    // Leaf's parent (Work) is not in the list, but Work's parent (Home) is.
    const pages = [sp(HOME, 'Home', null), sp(LEAF, 'Leaf', WORK)]
    const store = new AncestorStore()
    const before = buildTrail(input(pages, LEAF), store)
    expect(before.crumbs.map((c) => c.title)).toEqual(['Leaf'])
    expect(before.missing).toEqual({ type: 'page', id: WORK })

    const { fetcher, calls } = serverLike({
      [WORK]: { id: WORK, kind: 'page', title: 'Work', parent: { type: 'page', id: HOME } }
    })
    const after = await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.start).toEqual({ type: 'page', id: WORK })
    expect(calls[0]?.known).toContain(HOME.replace(/-/g, ''))
    expect(after.crumbs.map((c) => c.title)).toEqual(['Home', 'Work', 'Leaf'])
    expect(after.missing).toBeNull()
  })

  it('caches resolved ancestors for the session: a second pass makes no request', async () => {
    const pages = [sp(HOME, 'Home', null), sp(LEAF, 'Leaf', WORK), sp(OUTSIDE, 'Sibling', WORK)]
    const store = new AncestorStore()
    const { fetcher, calls } = serverLike({
      [WORK]: { id: WORK, kind: 'page', title: 'Work', parent: { type: 'page', id: HOME } }
    })
    await ensureTrail(input(pages, LEAF), store, fetcher)
    await ensureTrail(input(pages, OUTSIDE), store, fetcher)
    await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(calls).toHaveLength(1)
  })

  it('shows a database parent as a database crumb with its name and icon', async () => {
    // A page whose parent is a database (parentRef), the database sits under Work.
    const pages = [
      sp(HOME, 'Home', null),
      sp(WORK, 'Work', HOME),
      sp(LEAF, 'Leaf', null, { parentRef: { type: 'database', id: DB } })
    ]
    const store = new AncestorStore()
    const { fetcher, calls } = serverLike({
      [DB]: {
        id: DB,
        kind: 'database',
        title: 'Tasks',
        icon: { type: 'emoji', emoji: '🗃' },
        parent: { type: 'page', id: WORK }
      }
    })
    const out = await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(calls).toHaveLength(1)
    expect(out.crumbs.map((c) => [c.kind, c.title])).toEqual([
      ['page', 'Home'],
      ['page', 'Work'],
      ['database', 'Tasks'],
      ['page', 'Leaf']
    ])
    expect(out.crumbs[2]?.icon).toEqual({ type: 'emoji', emoji: '🗃' })
  })

  it('opens a database row that is not in the list using the parent from the page payload', async () => {
    const pages = [sp(HOME, 'Home', null), sp(WORK, 'Work', HOME)]
    const store = new AncestorStore()
    // Still loading: only the open page is shown, nothing is requested.
    const loading = buildTrail(input(pages, ROW, { title: 'Row', pageParent: undefined }), store)
    expect(loading.crumbs.map((c) => c.title)).toEqual(['Row'])
    expect(loading.missing).toBeNull()

    const { fetcher, calls } = serverLike({
      [DB]: { id: DB, kind: 'database', title: 'Tasks', parent: { type: 'page', id: WORK } }
    })
    const out = await ensureTrail(
      input(pages, ROW, { title: 'Row', pageParent: { type: 'database', id: DB } }),
      store,
      fetcher
    )
    expect(calls.map((c) => c.start)).toEqual([{ type: 'database', id: DB }])
    expect(out.crumbs.map((c) => c.title)).toEqual(['Home', 'Work', 'Tasks', 'Row'])
  })

  it('climbs through a block parent without adding a crumb for the block', async () => {
    const pages = [
      sp(HOME, 'Home', null),
      sp(LEAF, 'Leaf', null, { parentRef: { type: 'block', id: TOGGLE } })
    ]
    const store = new AncestorStore()
    const { fetcher, calls } = serverLike({
      [TOGGLE]: { id: TOGGLE, kind: 'block', title: '', parent: { type: 'page', id: HOME } }
    })
    const out = await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(calls).toHaveLength(1)
    expect(out.crumbs.map((c) => c.title)).toEqual(['Home', 'Leaf'])
  })

  it('makes no request for a top-level page (no parent ref)', async () => {
    const pages = [sp(HOME, 'Home', null)]
    const fetcher = vi.fn<AncestorFetcher>()
    const out = await ensureTrail(input(pages, HOME), new AncestorStore(), fetcher)
    expect(fetcher).not.toHaveBeenCalled()
    expect(out.crumbs.map((c) => c.title)).toEqual(['Home'])
  })

  it('falls back to the truncated trail on error and does not retry on every pass', async () => {
    const pages = [sp(LEAF, 'Leaf', WORK)]
    const store = new AncestorStore()
    const fetcher = vi.fn<AncestorFetcher>().mockRejectedValue(new Error('boom'))
    const first = await ensureTrail(input(pages, LEAF), store, fetcher)
    const second = await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(first.crumbs.map((c) => c.title)).toEqual(['Leaf'])
    expect(second.crumbs.map((c) => c.title)).toEqual(['Leaf'])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('stops at an unreadable ancestor and keeps the readable part', async () => {
    const pages = [sp(LEAF, 'Leaf', WORK)]
    const store = new AncestorStore()
    const { fetcher, calls } = serverLike({
      [WORK]: { id: WORK, kind: 'page', title: 'Work', parent: { type: 'page', id: OUTSIDE } }
      // OUTSIDE missing from the table => unreachable
    })
    const out = await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(calls).toHaveLength(1)
    expect(out.crumbs.map((c) => c.title)).toEqual(['Work', 'Leaf'])
    // A later pass does not re-request the unreadable ancestor.
    await ensureTrail(input(pages, LEAF), store, fetcher)
    expect(calls).toHaveLength(1)
  })

  it('guards against loops and a runaway chain (cap ~8 fetched hops)', async () => {
    const loopTable: Record<string, AncestorNode> = {
      [WORK]: { id: WORK, kind: 'page', title: 'A', parent: { type: 'page', id: OUTSIDE } },
      [OUTSIDE]: { id: OUTSIDE, kind: 'page', title: 'B', parent: { type: 'page', id: WORK } }
    }
    const loop = serverLike(loopTable)
    const looped = await ensureTrail(input([sp(LEAF, 'Leaf', WORK)], LEAF), new AncestorStore(), loop.fetcher)
    expect(looped.crumbs.map((c) => c.title)).toEqual(['B', 'A', 'Leaf'])

    const long: Record<string, AncestorNode> = {}
    for (let n = 100; n < 140; n++) {
      long[id(n)] = { id: id(n), kind: 'page', title: `P${n}`, parent: { type: 'page', id: id(n + 1) } }
    }
    const chain = serverLike(long)
    const out = await ensureTrail(input([sp(LEAF, 'Leaf', id(100))], LEAF), new AncestorStore(), chain.fetcher)
    // Leaf + at most 8 fetched ancestors.
    expect(out.crumbs.length).toBeLessThanOrEqual(9)
    expect(chain.calls.length).toBeLessThanOrEqual(3)
  })
})

describe('database pages in the trail', () => {
  it('a listed database is a database crumb, and an open database page needs no request when its parent is listed', () => {
    const pages = [
      sp(HOME, 'Home', null),
      sp(DB, 'Tasks', HOME, { kind: 'database', icon: { type: 'emoji', emoji: '🗂' } })
    ]
    const store = new AncestorStore()
    const listed = buildTrail({ pages, pageId: DB, title: 'Tasks', pageParent: undefined, pageKind: 'database' }, store)
    expect(listed.missing).toBeNull()
    expect(listed.crumbs.map((c) => [c.title, c.kind])).toEqual([
      ['Home', 'page'],
      ['Tasks', 'database']
    ])

    // Not in the sidebar list: shown from the loaded database, climbing from its parent.
    const unlisted = buildTrail(
      {
        pages: [sp(HOME, 'Home', null)],
        pageId: DB,
        title: 'Tasks',
        pageParent: { type: 'page', id: HOME },
        pageKind: 'database',
        pageIcon: { type: 'emoji', emoji: '🗂' }
      },
      store
    )
    expect(unlisted.missing).toBeNull()
    expect(unlisted.crumbs.map((c) => [c.title, c.kind])).toEqual([
      ['Home', 'page'],
      ['Tasks', 'database']
    ])
    expect(unlisted.crumbs[1]!.icon).toEqual({ type: 'emoji', emoji: '🗂' })
  })
})
