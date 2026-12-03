import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { _clearMemoryCache } from '../functions/_lib/cache'
import { handleGetDatabase } from '../functions/_lib/handlers'
import { createNotionClient, loadDatabaseViews } from '../functions/_lib/notion'
import { propertiesFromRows } from '../shared/database'
import type { DatabaseRowsPage, DatabaseView } from '../shared/types'
import { ctx, jsonResponse } from './helpers'

const LINKED = '424ba6e6-9eac-8102-9621-d9503cc21380'
const SOURCE = '424ba6e6-9eac-81c0-a1f9-fc95ed3dde36'
const realFetch = globalThis.fetch

interface Call {
  method: string
  path: string
  body: Record<string, unknown> | null
}

const LINKED_400 = {
  object: 'error',
  status: 400,
  code: 'validation_error',
  message: `Database with ID ${LINKED} is a linked database. Database retrievals do not support linked databases.`
}

function row(n: number, parent: string = SOURCE) {
  return {
    object: 'page',
    id: `ffffffff-0000-0000-0000-${String(n).padStart(12, '0')}`,
    last_edited_time: '2026-01-02T00:00:00.000Z',
    parent: { type: 'database_id', database_id: parent },
    // Deliberately not in a nice order: columns must come out stable (title first, then by name).
    properties: {
      状态: { id: 'LOIq', type: 'select', select: { name: '待配置' } },
      '账号/链接': { id: 'DOMu', type: 'rich_text', rich_text: [] },
      服务: { id: 'title', type: 'title', title: [{ type: 'text', text: { content: `服务 ${n}` }, plain_text: `服务 ${n}` }] },
      排序: { id: '%7DZwl', type: 'number', number: n }
    }
  }
}

function list(results: unknown[], next: string | null) {
  return { object: 'list', results, next_cursor: next, has_more: next !== null }
}

function install(handler: (call: Call) => Response) {
  const calls: Call[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const call: Call = {
      method: (init?.method || 'GET').toUpperCase(),
      path: url.pathname.replace('/v1/databases/', '').replace(LINKED, ':linked').replace(SOURCE, ':source'),
      body: init?.body ? (JSON.parse(String(init.body)) as Call['body']) : null
    }
    calls.push(call)
    return handler(call)
  }) as typeof fetch
  return calls
}

const get = (id: string, cursor?: string) =>
  handleGetDatabase(
    ctx(new Request(`https://example.com/api/database/${id}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`), { id })
  )

beforeEach(() => _clearMemoryCache())
afterEach(() => {
  globalThis.fetch = realFetch
})

describe('linked views are shown as the raw source table', () => {
  it('rows name their source database: the schema is never requested (1 request) and columns come from the rows', async () => {
    const calls = install(() => jsonResponse(list([row(1), row(2), row(3)], null)))
    const res = await get(LINKED)
    expect(res.status).toBe(200)
    const { view } = (await res.json()) as { view: DatabaseView }
    expect(view.error).toBeUndefined()
    expect(view.linked).toBe(true)
    expect(view.sourceId).toBe(SOURCE)
    expect(view.id).toBe(LINKED)
    expect(view.rows).toHaveLength(3)
    // Title first, then the rest sorted by name; every property of the rows is a column (no view hiding).
    expect(view.properties.map((p) => p.name)).toEqual(['服务', ...['状态', '账号/链接', '排序'].sort((a, b) => a.localeCompare(b, 'zh-Hans'))])
    expect(view.properties[0]).toEqual({ id: 'title', name: '服务', type: 'title' })
    // No view filter / sorts are sent: the raw query only.
    expect(calls).toEqual([{ method: 'POST', path: ':linked/query', body: { page_size: 50 } }])
  })

  it('a linked view with 0 rows is detected by the 400 on the schema request, and is not an error', async () => {
    const calls = install((call) =>
      call.path.endsWith('/query') ? jsonResponse(list([], null)) : jsonResponse(LINKED_400, 400)
    )
    const { view } = (await (await get(LINKED)).json()) as { view: DatabaseView }
    expect(view.error).toBeUndefined()
    expect(view.linked).toBe(true)
    expect(view.sourceId).toBeNull()
    expect(view.rows).toEqual([])
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST :linked/query', 'GET :linked'])
  })

  it('load more on a linked view is one raw query with the cursor on the linked id', async () => {
    const calls = install((call) =>
      call.body?.start_cursor ? jsonResponse(list([row(51), row(52)], null)) : jsonResponse(list([row(1)], 'cur-1'))
    )
    const first = (await (await get(LINKED)).json()) as { view: DatabaseView }
    expect(first.view.hasMore).toBe(true)
    expect(first.view.nextCursor).toBe('cur-1')
    const before = calls.length
    const more = (await (await get(LINKED, 'cur-1')).json()) as DatabaseRowsPage
    expect(more.rows).toHaveLength(2)
    expect(more.hasMore).toBe(false)
    expect(calls.length - before).toBe(1)
    expect(calls[calls.length - 1]).toEqual({
      method: 'POST',
      path: ':linked/query',
      body: { page_size: 50, start_cursor: 'cur-1' }
    })
  })

  it('an inline linked view (page open / toggle expand) is loaded the same way, next to a normal database', async () => {
    install((call) => {
      if (call.path === ':source') {
        return jsonResponse({
          object: 'database',
          id: SOURCE,
          title: [{ plain_text: '工作台条目' }],
          properties: { 服务: { id: 'title', name: '服务', type: 'title' } }
        })
      }
      return jsonResponse(list([row(1)], null))
    })
    const client = createNotionClient('secret_test')
    const dbs = await loadDatabaseViews(client, [LINKED, SOURCE])
    expect(dbs[LINKED]).toMatchObject({ linked: true, sourceId: SOURCE })
    expect(dbs[LINKED]!.rows).toHaveLength(1)
    expect(dbs[SOURCE]).toMatchObject({ title: '工作台条目' })
    expect(dbs[SOURCE]!.linked).toBeUndefined()
  })

  it('a real 404 or 403 is still unreadable (query and schema paths), and other failures are not mislabelled', async () => {
    for (const status of [404, 403]) {
      _clearMemoryCache()
      install(() => jsonResponse({ object: 'error', status, code: 'object_not_found', message: 'x' }, status))
      const { view } = (await (await get(LINKED)).json()) as { view: DatabaseView }
      expect(view.error).toBe('unreadable')
      expect(view.linked).toBeUndefined()
      const dbs = await loadDatabaseViews(createNotionClient('secret_test'), [LINKED])
      expect(dbs[LINKED]!.error).toBe('unreadable')
    }
    // A 400 that is not the linked-database message is not swallowed as a linked view.
    _clearMemoryCache()
    install((call) =>
      call.path.endsWith('/query')
        ? jsonResponse(list([], null))
        : jsonResponse({ object: 'error', status: 400, code: 'validation_error', message: 'something else' }, 400)
    )
    expect((await get(LINKED)).status).toBe(400)
  })
})

describe('propertiesFromRows', () => {
  it('is stable across row order, merges rows, and tolerates odd values', () => {
    const a = propertiesFromRows([{ properties: { b: { id: '2', type: 'number' }, t: { id: 'title', type: 'title' } } }])
    const b = propertiesFromRows([
      { properties: { t: { id: 'title', type: 'title' } } },
      { properties: { b: { id: '2', type: 'number' }, c: null as unknown as object, d: 'x' } }
    ])
    expect(a).toEqual(b)
    expect(a.map((p) => p.name)).toEqual(['t', 'b'])
    expect(propertiesFromRows([])).toEqual([])
  })
})
