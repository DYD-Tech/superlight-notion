import {
  ANCESTOR_KNOWN_MAX,
  ANCESTOR_MAX_HOPS,
  parentRefFromNotion,
  type AncestorNode,
  type AncestorRef,
  type AncestorsResponse
} from '../../shared/ancestors'
import { databaseTitleFromSchema, emptyDatabaseView } from '../../shared/database'
import { splitRichTextItems } from '../../shared/richText'
import { toUuid, notionPageUrl } from '../../shared/ids'
import { normalizePageIcon } from '../../shared/icons'
import type { DatabaseRowsPage, DatabaseView, OfficialRichText, SearchPage } from '../../shared/types'
import { isEditableOfficialType } from '../../shared/types'
import {
  attachCookies,
  errorResponse,
  HttpError,
  json,
  oauthEnabled,
  type Env
} from './env'
import {
  blockChildrenCacheKey,
  createCache,
  databaseCacheKey,
  invalidateBlockChildren,
  invalidatePage,
  openCacheApi,
  pageCacheKey,
  PAGE_CACHE_TTL_SECONDS,
  rememberBlockChildrenKey
} from './cache'
import {
  createNotionClient,
  fetchBlockChildren,
  getRecordMap,
  pageTitle,
  parentIdOf,
  queryDatabaseRows,
  retrieveDatabaseWithParent,
  type NotionClient,
  type OfficialBlock,
  type OfficialDatabase,
  type OfficialPage
} from './notion'
import { refreshIfNeeded, resolveAccessToken, type AccessResolution } from './auth'
import {
  attachMetrics,
  createRequestMetrics,
  debugMetricsPayload,
  type NotionAction
} from './notionMetrics'

export interface PagesContext {
  request: Request
  env: Env
  params: Record<string, string>
  waitUntil?: (p: Promise<unknown>) => void
}


async function withNotion(
  ctx: PagesContext,
  fn: (client: NotionClient, access: AccessResolution) => Promise<Response>,
  action: NotionAction = 'unknown'
): Promise<Response> {
  const metrics = createRequestMetrics(action)
  try {
    let access = await resolveAccessToken(ctx.request, ctx.env)
    try {
      const res = await fn(createNotionClient(access.token, fetch, { metrics }), access)
      return attachCookies(await attachMetrics(res, metrics), access.cookies)
    } catch (err) {
      if (!(err instanceof HttpError) || err.status !== 401) throw err
      const refreshed = await refreshIfNeeded(ctx.env, ctx.request, access)
      if (!refreshed) throw err
      const res = await fn(createNotionClient(refreshed.token, fetch, { metrics }), refreshed)
      return attachCookies(await attachMetrics(res, metrics), refreshed.cookies)
    }
  } catch (err) {
    return errorResponse(err)
  }
}

export async function handleGetPage(ctx: PagesContext): Promise<Response> {
  const rawId = ctx.params.id || ''
  const pageId = toUuid(decodeURIComponent(rawId))
  if (!pageId) return json({ error: '无效的页面 ID' }, 400)
  return withNotion(ctx, async (client, access) => {
    const cache = createCache(ctx.env, await openCacheApi())
    const key = pageCacheKey(pageId, access.tenant)
    const hit = await cache.get(key)
    if (hit) {
      return new Response(hit, {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'x-cache': 'HIT',
          'cache-control': 'no-store'
        }
      })
    }
    const payload = await getRecordMap(client, pageId)
    const body = JSON.stringify(payload)
    const ttl = PAGE_CACHE_TTL_SECONDS
    const write = cache.set(key, body, ttl)
    if (ctx.waitUntil) ctx.waitUntil(write)
    else await write
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'x-cache': 'MISS',
        'cache-control': 'no-store'
      }
    })
  }, 'page_open')
}

export interface DatabasePayload {
  databaseId: string
  view: DatabaseView
  /** Where the database says its parent is; lets the breadcrumb climb without another lookup. */
  parentRef: AncestorRef | null
}

/** Notion cursors are opaque but short and URL-safe-ish; reject anything else before it reaches Notion. */
const DATABASE_CURSOR_RE = /^[A-Za-z0-9_\-:=.+/]{1,256}$/

function cachedJson(body: string, cache: 'HIT' | 'MISS'): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-cache': cache,
      'cache-control': 'no-store'
    }
  })
}

/**
 * GET /api/database/:id            — schema + first page of rows (2 Notion requests).
 * GET /api/database/:id?cursor=…   — the next page of rows only (1 Notion request).
 * Read-only. A database the connection cannot read (403/404) answers 200 with `view.error`,
 * so the page can show a clear message instead of a generic failure.
 */
export async function handleGetDatabase(ctx: PagesContext): Promise<Response> {
  const databaseId = toUuid(decodeURIComponent(ctx.params.id || ''))
  if (!databaseId) return json({ error: '无效的数据库 ID' }, 400)
  const cursor = new URL(ctx.request.url).searchParams.get('cursor') || undefined
  if (cursor !== undefined && !DATABASE_CURSOR_RE.test(cursor)) return json({ error: '无效的翻页游标' }, 400)
  return withNotion(
    ctx,
    async (client, access) => {
      const cache = createCache(ctx.env, await openCacheApi())
      const key = databaseCacheKey(databaseId, access.tenant, cursor)
      const hit = await cache.get(key)
      if (hit) return cachedJson(hit, 'HIT')
      let body: string
      if (cursor) {
        const page: DatabaseRowsPage = await queryDatabaseRows(client, databaseId, cursor)
        body = JSON.stringify(page)
      } else {
        let payload: DatabasePayload
        try {
          const { view, parentRef } = await retrieveDatabaseWithParent(client, databaseId)
          payload = { databaseId, view, parentRef }
        } catch (err) {
          if (!(err instanceof HttpError) || (err.status !== 403 && err.status !== 404)) throw err
          // Not shared with the integration (or deleted): a clear in-page message, not an error banner.
          return json(
            { databaseId, view: emptyDatabaseView(databaseId, 'unreadable'), parentRef: null } satisfies DatabasePayload
          )
        }
        body = JSON.stringify(payload)
      }
      const write = cache.set(key, body, PAGE_CACHE_TTL_SECONDS)
      if (ctx.waitUntil) ctx.waitUntil(write)
      else await write
      return cachedJson(body, 'MISS')
    },
    cursor ? 'database_more' : 'database_open'
  )
}

export async function handleGetBlockChildren(ctx: PagesContext): Promise<Response> {
  const rawId = ctx.params.id || ''
  const blockId = toUuid(decodeURIComponent(rawId))
  if (!blockId) return json({ error: '无效的块 ID' }, 400)
  const pageId = toUuid(new URL(ctx.request.url).searchParams.get('pageId') || '')
  return withNotion(ctx, async (client, access) => {
    const cache = createCache(ctx.env, await openCacheApi())
    const key = pageId
      ? rememberBlockChildrenKey(pageId, blockId, access.tenant)
      : blockChildrenCacheKey(blockId, access.tenant)
    const hit = await cache.get(key)
    if (hit) {
      return new Response(hit, {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'x-cache': 'HIT',
          'cache-control': 'no-store'
        }
      })
    }
    const payload = await fetchBlockChildren(client, blockId)
    const body = JSON.stringify(payload)
    const ttl = PAGE_CACHE_TTL_SECONDS
    const write = cache.set(key, body, ttl)
    if (ctx.waitUntil) ctx.waitUntil(write)
    else await write
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'x-cache': 'MISS',
        'cache-control': 'no-store'
      }
    })
  }, 'toggle_expand')
}

export async function handleSearch(ctx: PagesContext): Promise<Response> {
  const url = new URL(ctx.request.url)
  const q = (url.searchParams.get('q') || '').trim()
  const root = toUuid(ctx.env.NOTION_ROOT_PAGE_ID || '')
  return withNotion(ctx, async (client) => {
    const useSearch = oauthEnabled(ctx.env) || !root
    const pages = useSearch
      ? await listPagesBySearch(client, q)
      : await listPagesUnderRoot(client, root!, q)
    return json({ pages, rootPageId: root })
  }, 'sidebar_load')
}


function isDatabaseRowParent(parent: OfficialPage['parent'] | undefined): boolean {
  const type = parent?.type
  return type === 'database_id' || type === 'data_source_id'
}

function searchPageParentId(parent: OfficialPage['parent'] | undefined): string | null {
  if (parent?.type === 'page_id') return parent.page_id ?? null
  return null
}

/** Only non-page parents (block / database / data source) need a ref; page parents use parentId. */
function searchPageParentRef(
  parent: OfficialPage['parent'] | undefined
): { parentRef: AncestorRef } | Record<string, never> {
  if (parent?.type === 'page_id') return {}
  const ref = parentRefFromNotion(parent)
  return ref ? { parentRef: ref } : {}
}

async function listPagesBySearch(client: NotionClient, query: string): Promise<SearchPage[]> {
  const pages: SearchPage[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  let guard = 0
  do {
    const res = await client.search({
      query: query || undefined,
      filter: { property: 'object', value: 'page' },
      start_cursor: cursor,
      page_size: 100
    })
    for (const page of res.results as OfficialPage[]) {
      if (isDatabaseRowParent(page.parent)) continue
      if (seen.has(page.id)) continue
      seen.add(page.id)
      pages.push({
        id: page.id,
        title: pageTitle(page),
        parentId: searchPageParentId(page.parent),
        ...searchPageParentRef(page.parent),
        icon: normalizePageIcon(page.icon)
      })
    }
    cursor = res.next_cursor ?? undefined
    guard += 1
  } while (cursor && pages.length < 200 && guard < 8)
  const databases = await listDatabasesBySearch(client, query)
  for (const db of databases) {
    if (!seen.has(db.id)) {
      seen.add(db.id)
      pages.push(db)
    }
  }
  return pages
}

/**
 * Databases the connection can see: one extra `search` request (first 100 only).
 * Best effort — if it fails, the page list is still returned.
 */
async function listDatabasesBySearch(client: NotionClient, query: string): Promise<SearchPage[]> {
  try {
    const res = await client.search({
      query: query || undefined,
      filter: { property: 'object', value: 'database' },
      page_size: 100
    })
    return (res.results as unknown as OfficialDatabase[])
      .filter((db) => db.object === 'database' && !!db.id)
      .map((db) => ({
        id: db.id,
        kind: 'database' as const,
        title: databaseTitleFromSchema(db),
        parentId: searchPageParentId(db.parent as OfficialPage['parent']),
        ...searchPageParentRef(db.parent as OfficialPage['parent']),
        icon: normalizePageIcon(db.icon)
      }))
  } catch {
    return []
  }
}

const WALK_MAX = 200
const WALK_DEPTH = 8

async function listPagesUnderRoot(
  client: NotionClient,
  rootId: string,
  query: string
): Promise<SearchPage[]> {
  const pages: SearchPage[] = []
  const seen = new Set<string>()

  async function walk(pageId: string, parentId: string | null, depth: number) {
    if (depth > WALK_DEPTH || pages.length >= WALK_MAX || seen.has(pageId)) return
    seen.add(pageId)
    let title = '无标题'
    let icon: SearchPage['icon'] = null
    try {
      const page = await client.pages.retrieve({ page_id: pageId })
      title = pageTitle(page)
      icon = normalizePageIcon(page.icon)
    } catch {
      title = '无标题'
    }
    pages.push({ id: pageId, title, parentId, icon })
    let cursor: string | undefined
    do {
      const res = await client.blocks.children.list({
        block_id: pageId,
        start_cursor: cursor,
        page_size: 100
      })
      for (const child of res.results) {
        if (child.type === 'child_page') {
          const childTitle =
            (child as OfficialBlock & { child_page?: { title?: string } }).child_page?.title ||
            '无标题'
          // Prefer the title from the child_page block to skip an extra retrieve when possible.
          if (!seen.has(child.id) && pages.length < WALK_MAX) {
            // Recurse to collect grandchildren; title may be overwritten by retrieve.
            void childTitle
            await walk(child.id, pageId, depth + 1)
          }
        }
      }
      cursor = res.next_cursor ?? undefined
    } while (cursor && pages.length < WALK_MAX)
  }

  await walk(rootId, null, 0)

  if (!query) return pages

  const lowered = query.toLowerCase()
  const filtered = pages.filter((p) => p.title.toLowerCase().includes(lowered))
  if (filtered.length) return filtered

  // Fallback: workspace search (still limited to pages the integration can see).
  const found: SearchPage[] = []
  const search = await client.search({
    query,
    filter: { property: 'object', value: 'page' },
    page_size: 20
  })
  const known = new Set(pages.map((p) => p.id))
  for (const page of search.results as OfficialPage[]) {
    if (known.has(page.id) || known.size === 0) {
      found.push({
        id: page.id,
        title: pageTitle(page),
        parentId: parentIdOf(page.parent),
        icon: normalizePageIcon(page.icon)
      })
    }
  }
  // If the walk set is non-empty, keep only descendants; otherwise return search hits.
  return found.length ? found : filtered
}

export async function handlePatchBlock(ctx: PagesContext): Promise<Response> {
  const blockId = toUuid(decodeURIComponent(ctx.params.id || ''))
  if (!blockId) return json({ error: '无效的块 ID' }, 400)
  const body = (await ctx.request.json()) as {
    richText?: OfficialRichText[]
    checked?: boolean
    lastEditedTime?: string
    pageId?: string
  }
  return withNotion(ctx, async (client, access) => {
    const current = await client.blocks.retrieve({ block_id: blockId })
    if (body.lastEditedTime && current.last_edited_time && body.lastEditedTime !== current.last_edited_time) {
      return json(
        {
          error: 'conflict',
          message: '内容已在别处修改，请刷新',
          lastEditedTime: current.last_edited_time,
          block: current
        },
        409
      )
    }
    const type = current.type
    if (!isEditableOfficialType(type)) {
      return json({ error: `不支持编辑的块类型: ${type}` }, 400)
    }
    const patch: Record<string, unknown> = {}
    const fields: Record<string, unknown> = {}
    if (body.richText) {
      fields.rich_text = splitRichTextItems(body.richText)
    }
    if (type === 'to_do' && typeof body.checked === 'boolean') {
      fields.checked = body.checked
    }
    if (Object.keys(fields).length === 0) {
      return json({ error: '缺少 richText 或 checked' }, 400)
    }
    patch[type] = fields
    const updated = await client.blocks.update({ block_id: blockId, ...patch })
    await invalidateByPage(ctx, client, body.pageId, current, access.tenant)
    return json({ block: updated })
  }, 'block_edit')
}

export async function handleDeleteBlock(ctx: PagesContext): Promise<Response> {
  const blockId = toUuid(decodeURIComponent(ctx.params.id || ''))
  if (!blockId) return json({ error: '无效的块 ID' }, 400)
  const url = new URL(ctx.request.url)
  const pageId = url.searchParams.get('pageId')
  return withNotion(ctx, async (client, access) => {
    const current = await client.blocks.retrieve({ block_id: blockId })
    const deleted = await client.blocks.delete({ block_id: blockId })
    await invalidateByPage(ctx, client, pageId, current, access.tenant)
    return json({ block: deleted })
  }, 'block_delete')
}

export async function handleAppendChild(ctx: PagesContext): Promise<Response> {
  const afterId = toUuid(decodeURIComponent(ctx.params.id || ''))
  if (!afterId) return json({ error: '无效的块 ID' }, 400)
  const body = (await ctx.request.json().catch(() => ({}))) as {
    pageId?: string
    asChild?: boolean
    richText?: OfficialRichText[]
  }
  return withNotion(ctx, async (client, access) => {
    const current = await client.blocks.retrieve({ block_id: afterId })
    const rich_text = splitRichTextItems(body.richText ?? [])
    const children = [
      {
        object: 'block',
        type: 'paragraph',
        paragraph: { rich_text }
      }
    ]
    let parentId: string
    let after: string | undefined
    if (body.asChild) {
      parentId = afterId
      after = undefined
    } else {
      const p = parentIdOf(current.parent)
      if (!p) throw new HttpError(400, '无法确定该块的父级，不能插入')
      parentId = p
      after = afterId
    }
    const appended = await client.blocks.children.append({
      block_id: parentId,
      children,
      after
    })
    await invalidateByPage(ctx, client, body.pageId, current, access.tenant)
    return json({ results: appended.results, parentId })
  }, 'block_append')
}

export async function handleImageProxy(ctx: PagesContext): Promise<Response> {
  try {
    const url = new URL(ctx.request.url)
    const raw = url.searchParams.get('u')
    if (!raw) return json({ error: '缺少 u 参数' }, 400)
    let target: URL
    try {
      target = new URL(raw)
    } catch {
      return json({ error: '无效的图片地址' }, 400)
    }
    if (!isAllowedImageHost(target)) {
      return json({ error: '不允许代理该地址' }, 400)
    }
    const cacheApi = await openCacheApi()
    if (cacheApi) {
      const cached = await cacheApi.match(ctx.request)
      if (cached) return cached
    }
    const upstream = await fetch(target.toString(), {
      headers: { accept: 'image/*,*/*;q=0.8' }
    })
    if (!upstream.ok) {
      return new Response(upstream.statusText, { status: upstream.status })
    }
    const headers = new Headers()
    const ct = upstream.headers.get('content-type') || 'application/octet-stream'
    if (!ct.startsWith('image/') && ct !== 'application/octet-stream' && !ct.includes('pdf')) {
      // Still allow typical Notion file content types.
    }
    headers.set('content-type', ct)
    headers.set('cache-control', 'public, max-age=3000')
    const res = new Response(upstream.body, { status: 200, headers })
    if (cacheApi && ctx.request.method === 'GET') {
      ctx.waitUntil?.(cacheApi.put(ctx.request, res.clone()))
    }
    return res
  } catch (err) {
    return errorResponse(err)
  }
}

export function isAllowedImageHost(target: URL): boolean {
  if (target.protocol !== 'https:') return false
  const host = target.hostname.toLowerCase()
  const allowedExact = new Set([
    'www.notion.so',
    'notion.so',
    'file.notion.so',
    'secure.notion-static.com',
    'prod-files-secure.s3.us-west-2.amazonaws.com',
    's3.us-west-2.amazonaws.com',
    's3-us-west-2.amazonaws.com'
  ])
  if (allowedExact.has(host)) return true
  if (host.endsWith('.notion-static.com')) return true
  if (host.endsWith('.amazonaws.com') && host.includes('files') && host.includes('notion')) return true
  if (host.endsWith('.amazonaws.com') && (host.startsWith('prod-files-secure') || host.includes('secure.notion'))) {
    return true
  }
  return false
}

export function openInNotionLink(id: string): string {
  return notionPageUrl(id)
}

async function invalidateByPage(
  ctx: PagesContext,
  client: NotionClient,
  pageId: string | null | undefined,
  block: OfficialBlock,
  tenant = 'internal'
) {
  const cache = createCache(ctx.env, await openCacheApi())
  const ids = new Set<string>()
  if (pageId && toUuid(pageId)) ids.add(toUuid(pageId)!)
  const parent = parentIdOf(block.parent)
  if (parent) ids.add(parent)
  if (block.parent?.type === 'page_id' && block.parent.page_id) ids.add(block.parent.page_id)
  // Walk one level up if the parent is a block — cheap best-effort invalidation.
  if (block.parent?.type === 'block_id' && block.parent.block_id) {
    try {
      const parentBlock = await client.blocks.retrieve({ block_id: block.parent.block_id })
      const page = parentIdOf(parentBlock.parent)
      if (page) ids.add(page)
      if (parentBlock.parent?.type === 'page_id' && parentBlock.parent.page_id) {
        ids.add(parentBlock.parent.page_id)
      }
    } catch {
      // ignore
    }
  }
  if (toUuid(block.id)) ids.add(toUuid(block.id)!)
  for (const id of ids) {
    await invalidatePage(cache, id, tenant)
    await invalidateBlockChildren(cache, id, tenant)
  }
}


export async function handleDebugMetrics(ctx: PagesContext): Promise<Response> {
  try {
    const access = await resolveAccessToken(ctx.request, ctx.env)
    const url = new URL(ctx.request.url)
    const plan = url.searchParams.get('plan') === '600' ? 600 : 180
    const payload = debugMetricsPayload(plan)
    return attachCookies(json(payload), access.cookies)
  } catch (err) {
    return errorResponse(err)
  }
}


const ANCESTOR_TTL_SECONDS = PAGE_CACHE_TTL_SECONDS

function ancestorCacheKey(id: string, tenant: string): string {
  return `ancestor:v1:${tenant}:${id.replace(/-/g, '').toLowerCase()}`
}

async function resolveAncestorNode(
  client: NotionClient,
  ref: AncestorRef,
  id: string
): Promise<AncestorNode> {
  try {
    if (ref.type === 'page') {
      const page = await client.pages.retrieve({ page_id: id })
      return {
        id,
        kind: 'page',
        title: pageTitle(page),
        icon: normalizePageIcon(page.icon),
        parent: parentRefFromNotion(page.parent)
      }
    }
    if (ref.type === 'database') {
      const db = await client.databases.retrieve({ database_id: id })
      return {
        id,
        kind: 'database',
        title: databaseTitleFromSchema(db),
        icon: normalizePageIcon(db.icon),
        parent: parentRefFromNotion(db.parent as OfficialPage['parent'])
      }
    }
    if (ref.type === 'block') {
      const block = await client.blocks.retrieve({ block_id: id })
      return { id, kind: 'block', title: '', parent: parentRefFromNotion(block.parent) }
    }
  } catch (err) {
    // Not shared with the connection (or gone): stop climbing, keep what we have.
    if (err instanceof HttpError && (err.status === 404 || err.status === 403)) {
      return { id, kind: ref.type, title: '', parent: null, unreachable: true }
    }
    throw err
  }
  // data_source parents are not returned by the pinned API version; nothing to retrieve.
  return { id, kind: ref.type, title: '', parent: null, unreachable: true }
}

/**
 * POST /api/ancestors — climb from `start` one request per hop until the workspace,
 * a page the client already has (`known`), an unreadable ancestor, a loop, or the hop cap.
 * Resolved hops are cached per tenant, so siblings share them.
 */
export async function handleAncestors(ctx: PagesContext): Promise<Response> {
  let body: { start?: { type?: string; id?: string }; known?: unknown; max?: unknown }
  try {
    body = (await ctx.request.json()) as typeof body
  } catch {
    return json({ error: '无效的请求' }, 400)
  }
  const startType = body.start?.type
  const startId = toUuid(String(body.start?.id ?? ''))
  if (
    !startId ||
    (startType !== 'page' && startType !== 'database' && startType !== 'block' && startType !== 'data_source')
  ) {
    return json({ error: '无效的起点' }, 400)
  }
  const known = new Set<string>()
  if (Array.isArray(body.known)) {
    for (const raw of body.known.slice(0, ANCESTOR_KNOWN_MAX)) {
      const uuid = toUuid(String(raw))
      if (uuid) known.add(uuid)
    }
  }
  const requested = typeof body.max === 'number' && Number.isFinite(body.max) ? Math.floor(body.max) : ANCESTOR_MAX_HOPS
  const max = Math.min(ANCESTOR_MAX_HOPS, Math.max(1, requested))

  return withNotion(ctx, async (client, access) => {
    const cache = createCache(ctx.env, await openCacheApi())
    const nodes: AncestorNode[] = []
    const seen = new Set<string>()
    let reachedId: string | null = null
    let truncated = false
    let ref: AncestorRef | null = { type: startType, id: startId }
    while (ref) {
      const id = toUuid(ref.id)
      if (!id || seen.has(id)) {
        truncated = Boolean(id)
        break
      }
      seen.add(id)
      if (ref.type === 'page' && known.has(id)) {
        reachedId = id
        break
      }
      if (nodes.length >= max) {
        truncated = true
        break
      }
      const key = ancestorCacheKey(id, access.tenant)
      let node: AncestorNode | null = null
      const hit = await cache.get(key)
      if (hit) {
        try {
          node = JSON.parse(hit) as AncestorNode
        } catch {
          node = null
        }
      }
      if (!node) {
        node = await resolveAncestorNode(client, ref, id)
        if (!node.unreachable) {
          const write = cache.set(key, JSON.stringify(node), ANCESTOR_TTL_SECONDS)
          if (ctx.waitUntil) ctx.waitUntil(write)
          else await write
        }
      }
      nodes.push(node)
      if (node.unreachable) {
        truncated = true
        break
      }
      ref = node.parent
    }
    const payload: AncestorsResponse = { nodes, reachedId, truncated }
    return json(payload)
  }, 'breadcrumb')
}
