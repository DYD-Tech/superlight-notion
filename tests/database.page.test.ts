import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { _clearMemoryCache } from '../functions/_lib/cache'
import { handleGetDatabase, handleSearch } from '../functions/_lib/handlers'
import { DATABASE_QUERY_PAGE_SIZE } from '../shared/types'
import type { DatabaseRowsPage, DatabaseView } from '../shared/types'
import { ctx, jsonResponse, pageObject, ROOT, testEnv } from './helpers'

const DB = 'dddddddd-1111-1111-1111-dddddddddddd'
const PARENT = 'eeeeeeee-2222-2222-2222-eeeeeeeeeeee'

interface Call {
  method: string
  path: string
  body: Record<string, unknown> | null
}

const realFetch = globalThis.fetch

function schema(overrides: Record<string, unknown> = {}) {
  return {
    object: 'database',
    id: DB,
    title: [{ type: 'text', text: { content: '任务库' }, plain_text: '任务库' }],
    icon: { type: 'emoji', emoji: '🗂' },
    parent: { type: 'page_id', page_id: PARENT },
    properties: {
      Name: { id: 'title', name: 'Name', type: 'title' },
      Status: { id: 's', name: 'Status', type: 'select' }
    },
    ...overrides
  }
}

function row(n: number) {
  const id = `ffffffff-0000-0000-0000-${String(n).padStart(12, '0')}`
  return {
    object: 'page',
    id,
    url: `https://www.notion.so/${id.replace(/-/g, '')}`,
    last_edited_time: '2026-01-02T00:00:00.000Z',
    parent: { type: 'database_id', database_id: DB },
    properties: {
      Name: { type: 'title', title: [{ type: 'text', text: { content: `Row ${n}` }, plain_text: `Row ${n}` }] },
      Status: { type: 'select', select: { name: 'Open' } }
    }
  }
}

function list(results: unknown[], next: string | null) {
  return { object: 'list', results, next_cursor: next, has_more: next !== null }
}

/** Installs a fetch mock; `onQuery` answers each `POST /databases/:id/query`. */
function install(opts: {
  retrieve?: () => Response
  onQuery: (body: Record<string, unknown>, nth: number) => Response
}) {
  const calls: Call[] = []
  let queries = 0
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = (init?.method || 'GET').toUpperCase()
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
    calls.push({ method, path: url.pathname, body })
    if (url.pathname === `/v1/databases/${DB}` && method === 'GET') {
      return opts.retrieve ? opts.retrieve() : jsonResponse(schema())
    }
    if (url.pathname === `/v1/databases/${DB}/query` && method === 'POST') {
      queries += 1
      return opts.onQuery(body ?? {}, queries)
    }
    return jsonResponse({ object: 'error', status: 404, code: 'object_not_found', message: 'nope' }, 404)
  }) as typeof fetch
  return calls
}

function get(cursor?: string) {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
  return handleGetDatabase(ctx(new Request(`https://example.com/api/database/${DB}${qs}`), { id: DB }))
}

const notionCalls = (calls: Call[]) => calls.map((c) => `${c.method} ${c.path.replace(DB, ':db')}`)

beforeEach(() => _clearMemoryCache())
afterEach(() => {
  globalThis.fetch = realFetch
})

describe('GET /api/database/:id — read-only database page', () => {
  it('0 rows: shows the schema and an empty table with no cursor (2 requests)', async () => {
    const calls = install({ onQuery: () => jsonResponse(list([], null)) })
    const res = await get()
    expect(res.status).toBe(200)
    const data = (await res.json()) as { databaseId: string; view: DatabaseView; parentRef: unknown }
    expect(data.view.title).toBe('任务库')
    expect(data.view.icon).toBe('🗂')
    expect(data.view.properties.map((p) => p.name)).toEqual(['Name', 'Status'])
    expect(data.view.rows).toEqual([])
    expect(data.view.hasMore).toBe(false)
    expect(data.view.nextCursor).toBeNull()
    expect(data.view.error).toBeUndefined()
    expect(data.parentRef).toEqual({ type: 'page', id: PARENT })
    expect(notionCalls(calls)).toEqual(['POST /v1/databases/:db/query', 'GET /v1/databases/:db'])
  })

  it('small database: one page of rows, hasMore false, no cursor', async () => {
    const calls = install({ onQuery: () => jsonResponse(list([row(1), row(2), row(3)], null)) })
    const data = (await (await get()).json()) as { view: DatabaseView }
    expect(data.view.rows.map((r) => r.id.slice(-2))).toEqual(['01', '02', '03'])
    expect(data.view.hasMore).toBe(false)
    expect(data.view.nextCursor).toBeNull()
    expect(calls.filter((c) => c.path.endsWith('/query'))).toHaveLength(1)
    expect(calls.find((c) => c.path.endsWith('/query'))!.body).toEqual({ page_size: DATABASE_QUERY_PAGE_SIZE })
  })

  it('several pages: the cursor is passed through; each load more is exactly one query request', async () => {
    const pageOf = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => row(from + i))
    const calls = install({
      onQuery: (body, nth) => {
        if (nth === 1) return jsonResponse(list(pageOf(1, 50), 'cursor-A'))
        if (nth === 2) {
          expect(body.start_cursor).toBe('cursor-A')
          return jsonResponse(list(pageOf(51, 50), 'cursor-B'))
        }
        expect(body.start_cursor).toBe('cursor-B')
        return jsonResponse(list(pageOf(101, 7), null))
      }
    })

    const first = (await (await get()).json()) as { view: DatabaseView }
    expect(first.view.rows).toHaveLength(50)
    expect(first.view.hasMore).toBe(true)
    expect(first.view.nextCursor).toBe('cursor-A')
    expect(calls).toHaveLength(2) // open = schema + first rows

    const before = calls.length
    const second = (await (await get('cursor-A')).json()) as DatabaseRowsPage
    expect(second.rows).toHaveLength(50)
    expect(second.hasMore).toBe(true)
    expect(second.nextCursor).toBe('cursor-B')
    expect(calls.length - before).toBe(1) // load more = one query, no schema refetch
    expect(calls[calls.length - 1]!.body).toEqual({ page_size: DATABASE_QUERY_PAGE_SIZE, start_cursor: 'cursor-A' })

    const third = (await (await get('cursor-B')).json()) as DatabaseRowsPage
    expect(third.rows).toHaveLength(7)
    expect(third.hasMore).toBe(false)
    expect(third.nextCursor).toBeNull()
    expect(calls).toHaveLength(4)
    expect(calls.filter((c) => c.path.endsWith('/query')).map((c) => c.body?.start_cursor)).toEqual([
      undefined,
      'cursor-A',
      'cursor-B'
    ])
  })

  it('a repeated open or load more is answered from the cache with no Notion request', async () => {
    const calls = install({ onQuery: () => jsonResponse(list([row(1)], 'c1')) })
    await get()
    await get('c1')
    const used = calls.length
    const again = await get()
    const againMore = await get('c1')
    expect(again.headers.get('x-cache')).toBe('HIT')
    expect(againMore.headers.get('x-cache')).toBe('HIT')
    expect(calls.length).toBe(used)
  })

  it('a 429 during the row fetch is retried and then succeeds', async () => {
    const calls = install({
      onQuery: (_body, nth) =>
        nth === 1
          ? new Response(JSON.stringify({ object: 'error', status: 429, code: 'rate_limited', message: 'slow down' }), {
              status: 429,
              headers: { 'content-type': 'application/json', 'retry-after': '0' }
            })
          : jsonResponse(list([row(1), row(2)], null))
    })
    const res = await get()
    expect(res.status).toBe(200)
    const data = (await res.json()) as { view: DatabaseView }
    expect(data.view.error).toBeUndefined()
    expect(data.view.rows).toHaveLength(2)
    expect(calls.filter((c) => c.path.endsWith('/query'))).toHaveLength(2) // 429 then 200
  })

  it('a 429 while loading more is retried the same way (cursor unchanged)', async () => {
    const calls = install({
      onQuery: (_body, nth) =>
        nth === 1
          ? new Response('{}', { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '0' } })
          : jsonResponse(list([row(9)], null))
    })
    const res = await get('cursor-X')
    expect(res.status).toBe(200)
    expect(((await res.json()) as DatabaseRowsPage).rows).toHaveLength(1)
    const queries = calls.filter((c) => c.path.endsWith('/query'))
    expect(queries.map((c) => c.body?.start_cursor)).toEqual(['cursor-X', 'cursor-X'])
  })

  it('a persistent 429 gives up with a clear error status instead of hanging', async () => {
    install({
      onQuery: () =>
        new Response('{}', { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '0' } })
    })
    const res = await get('cursor-X')
    expect(res.status).toBe(429)
  })

  it.each([404, 403])('an unreadable database (%i) falls back to a clear message, not an error page', async (status) => {
    const calls = install({
      retrieve: () =>
        jsonResponse({ object: 'error', status, code: status === 404 ? 'object_not_found' : 'restricted_resource', message: 'x' }, status),
      onQuery: () => jsonResponse(list([], null))
    })
    const res = await get()
    expect(res.status).toBe(200)
    const data = (await res.json()) as { view: DatabaseView; parentRef: unknown }
    expect(data.view.error).toBe('unreadable')
    expect(data.view.rows).toEqual([])
    expect(data.view.hasMore).toBe(false)
    expect(data.parentRef).toBeNull()
    // Query comes first; if it succeeds but the schema is unreadable, the page is unreadable too.
    expect(calls.map((c) => c.method)).toEqual(['POST', 'GET'])
  })

  it('rejects an invalid id and a malformed cursor before calling Notion', async () => {
    const calls = install({ onQuery: () => jsonResponse(list([], null)) })
    const badId = await handleGetDatabase(ctx(new Request('https://example.com/api/database/nope'), { id: 'nope' }))
    expect(badId.status).toBe(400)
    const badCursor = await get('x y/<script>')
    expect(badCursor.status).toBe(400)
    expect(calls).toHaveLength(0)
  })
})

describe('search lists databases next to pages', () => {
  it('adds one database search and marks entries with kind=database; a failing database search is harmless', async () => {
    const searches: Array<{ filter?: { value?: string } }> = []
    let failDatabases = false
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      if (url.pathname !== '/v1/search') return jsonResponse({}, 404)
      const body = JSON.parse(String(init?.body)) as { filter?: { value?: string } }
      searches.push(body)
      if (body.filter?.value === 'database') {
        if (failDatabases) return jsonResponse({ object: 'error', status: 500, code: 'internal', message: 'x' }, 500)
        return jsonResponse(list([schema()], null))
      }
      return jsonResponse(list([pageObject(ROOT, 'Home')], null))
    }) as typeof fetch

    const env = testEnv({ NOTION_ROOT_PAGE_ID: '' })
    const res = await handleSearch(ctx(new Request('https://example.com/api/search'), {}, env))
    const data = (await res.json()) as {
      pages: Array<{ id: string; kind?: string; title: string; parentId: string | null; icon?: unknown }>
    }
    expect(searches.map((s) => s.filter?.value)).toEqual(['page', 'database'])
    const db = data.pages.find((p) => p.id === DB)
    expect(db).toMatchObject({ kind: 'database', title: '任务库', parentId: PARENT })
    expect(db?.icon).toEqual({ type: 'emoji', emoji: '🗂' })
    expect(data.pages.find((p) => p.title === 'Home')?.kind).toBeUndefined()

    failDatabases = true
    const res2 = await handleSearch(ctx(new Request('https://example.com/api/search'), {}, env))
    expect(res2.status).toBe(200)
    const data2 = (await res2.json()) as { pages: Array<{ id: string }> }
    expect(data2.pages.map((p) => p.id)).toEqual([ROOT])
  })
})
