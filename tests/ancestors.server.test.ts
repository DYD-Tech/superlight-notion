import { afterEach, describe, expect, it } from 'vitest'
import type { AncestorsResponse } from '../shared/ancestors'
import { _clearMemoryCache } from '../functions/_lib/cache'
import { handleAncestors, handleSearch } from '../functions/_lib/handlers'
import { ctx, jsonResponse, pageObject, testEnv } from './helpers'

const origFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = origFetch
})

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const HOME = id(1)
const WORK = id(2)
const DB = id(3)
const COLUMN = id(4)
const TOGGLE = id(5)
const ROW = id(6)
const OUTSIDE = id(7)

type Parent = Record<string, unknown>
const WORKSPACE: Parent = { type: 'workspace', workspace: true }
const page = (pid: string, title: string, parent: Parent) => ({
  ...pageObject(pid, title),
  parent,
  icon: { type: 'emoji', emoji: '📄' }
})
const database = (did: string, title: string, parent: Parent) => ({
  object: 'database',
  id: did,
  title: [{ type: 'text', text: { content: title }, plain_text: title }],
  icon: { type: 'emoji', emoji: '🗃' },
  parent,
  properties: {}
})
const block = (bid: string, parent: Parent) => ({
  object: 'block',
  id: bid,
  type: 'column',
  has_children: true,
  parent
})

/** Install a Notion mock serving `objects` by id; returns the list of request paths. */
function mockNotion(objects: Record<string, unknown>): string[] {
  _clearMemoryCache()
  const paths: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    paths.push(url.pathname)
    const m = url.pathname.match(/^\/v1\/(pages|databases|blocks)\/([0-9a-f-]{36})$/)
    const found = m ? objects[m[2]!] : undefined
    if (found) return jsonResponse(found)
    return jsonResponse({ object: 'error', code: 'object_not_found', message: 'not found' }, 404)
  }) as typeof fetch
  return paths
}

async function ancestors(body: unknown): Promise<AncestorsResponse & { error?: string }> {
  const res = await handleAncestors(
    ctx(
      new Request('https://example.com/api/ancestors', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      }),
      {},
      testEnv({ NOTION_ROOT_PAGE_ID: '' })
    )
  )
  return (await res.json()) as AncestorsResponse & { error?: string }
}

describe('POST /api/ancestors', () => {
  it('makes no Notion request when the start page is already in the sidebar list', async () => {
    const paths = mockNotion({})
    const out = await ancestors({ start: { type: 'page', id: WORK }, known: [WORK, HOME] })
    expect(paths).toEqual([])
    expect(out.nodes).toEqual([])
    expect(out.reachedId).toBe(WORK)
  })

  it('climbs missing page ancestors one request each and stops at a known page', async () => {
    const paths = mockNotion({
      [OUTSIDE]: page(OUTSIDE, 'Outside', { type: 'page_id', page_id: WORK }),
      [WORK]: page(WORK, 'Work', { type: 'page_id', page_id: HOME })
    })
    const out = await ancestors({ start: { type: 'page', id: OUTSIDE }, known: [HOME] })
    expect(paths).toEqual([`/v1/pages/${OUTSIDE}`, `/v1/pages/${WORK}`])
    expect(out.nodes.map((n) => [n.kind, n.title])).toEqual([
      ['page', 'Outside'],
      ['page', 'Work']
    ])
    expect(out.nodes[0]?.icon).toEqual({ type: 'emoji', emoji: '📄' })
    expect(out.reachedId).toBe(HOME)
    expect(out.truncated).toBe(false)
  })

  it('returns the database name and icon for a database parent, then continues to its page', async () => {
    const paths = mockNotion({
      [DB]: database(DB, 'Tasks', { type: 'page_id', page_id: WORK })
    })
    const out = await ancestors({ start: { type: 'database', id: DB }, known: [WORK] })
    expect(paths).toEqual([`/v1/databases/${DB}`])
    expect(out.nodes).toEqual([
      {
        id: DB,
        kind: 'database',
        title: 'Tasks',
        icon: { type: 'emoji', emoji: '🗃' },
        parent: { type: 'page', id: WORK }
      }
    ])
    expect(out.reachedId).toBe(WORK)
  })

  it('climbs through block parents (column, toggle) without making them titled crumbs', async () => {
    const paths = mockNotion({
      [COLUMN]: block(COLUMN, { type: 'block_id', block_id: TOGGLE }),
      [TOGGLE]: block(TOGGLE, { type: 'page_id', page_id: WORK })
    })
    const out = await ancestors({ start: { type: 'block', id: COLUMN }, known: [WORK] })
    expect(paths).toEqual([`/v1/blocks/${COLUMN}`, `/v1/blocks/${TOGGLE}`])
    expect(out.nodes.map((n) => n.kind)).toEqual(['block', 'block'])
    expect(out.nodes.every((n) => n.title === '')).toBe(true)
    expect(out.reachedId).toBe(WORK)
  })

  it('stops at the workspace', async () => {
    const paths = mockNotion({ [HOME]: page(HOME, 'Home', WORKSPACE) })
    const out = await ancestors({ start: { type: 'page', id: HOME }, known: [] })
    expect(paths).toHaveLength(1)
    expect(out.nodes).toHaveLength(1)
    expect(out.reachedId).toBeNull()
    expect(out.truncated).toBe(false)
  })

  it('keeps what it found when an ancestor is not shared with the connection (404)', async () => {
    mockNotion({ [OUTSIDE]: page(OUTSIDE, 'Outside', { type: 'page_id', page_id: WORK }) })
    const out = await ancestors({ start: { type: 'page', id: OUTSIDE }, known: [] })
    expect(out.nodes.map((n) => [n.id, n.unreachable ?? false])).toEqual([
      [OUTSIDE, false],
      [WORK, true]
    ])
    expect(out.truncated).toBe(true)
  })

  it('guards against parent loops', async () => {
    const paths = mockNotion({
      [WORK]: page(WORK, 'A', { type: 'page_id', page_id: HOME }),
      [HOME]: page(HOME, 'B', { type: 'page_id', page_id: WORK })
    })
    const out = await ancestors({ start: { type: 'page', id: WORK }, known: [] })
    expect(paths).toHaveLength(2)
    expect(out.nodes).toHaveLength(2)
    expect(out.truncated).toBe(true)
  })

  it('caps the climb at 8 requests', async () => {
    const objects: Record<string, unknown> = {}
    for (let n = 100; n < 130; n++) {
      objects[id(n)] = page(id(n), `P${n}`, { type: 'page_id', page_id: id(n + 1) })
    }
    const paths = mockNotion(objects)
    const out = await ancestors({ start: { type: 'page', id: id(100) }, known: [], max: 99 })
    expect(paths).toHaveLength(8)
    expect(out.nodes).toHaveLength(8)
    expect(out.truncated).toBe(true)
  })

  it('reuses resolved hops from the per-tenant cache on a second call', async () => {
    const paths = mockNotion({
      [DB]: database(DB, 'Tasks', { type: 'page_id', page_id: WORK })
    })
    await ancestors({ start: { type: 'database', id: DB }, known: [WORK] })
    const again = await ancestors({ start: { type: 'database', id: DB }, known: [WORK] })
    expect(paths).toHaveLength(1)
    expect(again.nodes[0]?.title).toBe('Tasks')
  })

  it('rejects an invalid start', async () => {
    mockNotion({})
    expect((await ancestors({ start: { type: 'page', id: 'nope' } })).error).toBeTruthy()
    expect((await ancestors({ start: { type: 'weird', id: WORK } })).error).toBeTruthy()
  })
})

describe('search parentRef', () => {
  it('records a ref only for block parents; pages under pages keep parentId, rows are skipped', async () => {
    _clearMemoryCache()
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      if (url.pathname === '/v1/search') {
        return jsonResponse({
          object: 'list',
          results: [
            page(HOME, 'Home', WORKSPACE),
            page(WORK, 'Work', { type: 'page_id', page_id: HOME }),
            page(COLUMN, 'In column', { type: 'block_id', block_id: TOGGLE }),
            page(ROW, 'Row', { type: 'database_id', database_id: DB })
          ],
          next_cursor: null,
          has_more: false
        })
      }
      return jsonResponse({}, 404)
    }) as typeof fetch
    const res = await handleSearch(
      ctx(new Request('https://example.com/api/search'), {}, testEnv({ NOTION_ROOT_PAGE_ID: '' }))
    )
    const data = (await res.json()) as {
      pages: Array<{ id: string; parentId: string | null; parentRef?: unknown }>
    }
    expect(data.pages.map((p) => p.id)).toEqual([HOME, WORK, COLUMN])
    const byId = Object.fromEntries(data.pages.map((p) => [p.id, p]))
    expect(byId[HOME]).toMatchObject({ parentId: null })
    expect(byId[HOME]?.parentRef).toBeUndefined()
    expect(byId[WORK]).toMatchObject({ parentId: HOME })
    expect(byId[WORK]?.parentRef).toBeUndefined()
    expect(byId[COLUMN]).toMatchObject({ parentId: null, parentRef: { type: 'block', id: TOGGLE } })
  })
})
