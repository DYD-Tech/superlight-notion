import { convertPage, NotionCompatAPI } from 'notion-compat'
import type { ExtendedRecordMap } from 'notion-types'
import {
  APPEND_CHILDREN_MAX,
  DATABASE_QUERY_PAGE_SIZE,
  type DatabaseRowsPage,
  type DatabaseView
} from '../../shared/types'
import {
  databaseTitleFromSchema,
  emptyDatabaseView,
  orderDatabaseProperties,
  propertiesFromRows
} from '../../shared/database'
import { parentRefFromNotion, type AncestorRef } from '../../shared/ancestors'
import { parsePageId, toUuid } from '../../shared/ids'
import { HttpError } from './env'
import { requestWith429Retry, type SleepFn } from './rateLimit'
import { describeNotionCall, peekRateLimitReason, type RequestMetrics } from './notionMetrics'

export const NOTION_VERSION = '2022-06-28'
const API = 'https://api.notion.com/v1'

export interface NotionList<T> {
  object: 'list'
  results: T[]
  next_cursor: string | null
  has_more: boolean
}

export interface OfficialBlock {
  object: 'block'
  id: string
  type: string
  has_children?: boolean
  archived?: boolean
  in_trash?: boolean
  last_edited_time?: string
  created_time?: string
  parent?: {
    type: string
    page_id?: string
    block_id?: string
    database_id?: string
    data_source_id?: string
    workspace?: boolean
  }
  [key: string]: unknown
}

export interface OfficialPage {
  object: 'page'
  id: string
  last_edited_time?: string
  archived?: boolean
  parent?: OfficialBlock['parent']
  properties?: Record<string, unknown>
  url?: string
  icon?: unknown
  [key: string]: unknown
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export interface NotionClient {
  pages: {
    retrieve: (args: { page_id: string }) => Promise<OfficialPage>
  }
  blocks: {
    retrieve: (args: { block_id: string }) => Promise<OfficialBlock>
    update: (args: { block_id: string } & Record<string, unknown>) => Promise<OfficialBlock>
    delete: (args: { block_id: string }) => Promise<OfficialBlock>
    children: {
      list: (args: {
        block_id: string
        start_cursor?: string
        page_size?: number
      }) => Promise<NotionList<OfficialBlock>>
      append: (args: {
        block_id: string
        children: unknown[]
        after?: string
      }) => Promise<NotionList<OfficialBlock>>
    }
  }
  search: (args: {
    query?: string
    filter?: { property: 'object'; value: 'page' | 'database' }
    start_cursor?: string
    page_size?: number
  }) => Promise<NotionList<OfficialPage>>
  databases: {
    retrieve: (args: { database_id: string }) => Promise<OfficialDatabase>
    query: (args: {
      database_id: string
      page_size?: number
      start_cursor?: string
    }) => Promise<NotionList<OfficialPage>>
  }
}

export interface OfficialDatabase {
  object: 'database'
  id: string
  title?: unknown
  properties?: Record<string, { id?: string; name?: string; type?: string }>
  icon?: unknown
  url?: string
  [key: string]: unknown
}

export function createNotionClient(
  token: string,
  fetchFn: FetchLike = fetch,
  opts: { sleep?: SleepFn; metrics?: RequestMetrics } = {}
): NotionClient {
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const described = describeNotionCall(method, path)
    const res = await requestWith429Retry(
      async () => {
        const attempt = await fetchFn(`${API}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            'notion-version': NOTION_VERSION,
            'content-type': 'application/json'
          },
          body: body === undefined ? undefined : JSON.stringify(body)
        })
        if (opts.metrics) {
          const rateLimitReason =
            attempt.status === 429 || attempt.status === 529
              ? await peekRateLimitReason(attempt)
              : undefined
          opts.metrics.record({
            method,
            endpoint: described.endpoint,
            query: described.query,
            status: attempt.status,
            rateLimitReason
          })
        }
        return attempt
      },
      { sleep: opts.sleep }
    )
    const text = await res.text()
    let data: unknown = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = { message: text }
      }
    }
    if (!res.ok) {
      const message =
        (data as { message?: string } | null)?.message || `Notion API ${res.status}`
      throw new HttpError(res.status, message, data)
    }
    return data as T
  }

  return {
    pages: {
      retrieve: ({ page_id }) => call('GET', `/pages/${page_id}`)
    },
    blocks: {
      retrieve: ({ block_id }) => call('GET', `/blocks/${block_id}`),
      update: ({ block_id, ...body }) => call('PATCH', `/blocks/${block_id}`, body),
      delete: ({ block_id }) => call('DELETE', `/blocks/${block_id}`),
      children: {
        list: ({ block_id, start_cursor, page_size }) => {
          const params = new URLSearchParams()
          if (start_cursor) params.set('start_cursor', start_cursor)
          if (page_size) params.set('page_size', String(page_size))
          const q = params.toString()
          return call('GET', `/blocks/${block_id}/children${q ? `?${q}` : ''}`)
        },
        append: ({ block_id, children, after }) => {
          if (children.length > APPEND_CHILDREN_MAX) {
            throw new HttpError(400, `一次最多插入 ${APPEND_CHILDREN_MAX} 个块`)
          }
          const body: Record<string, unknown> = { children }
          if (after) body.after = after
          return call('POST', `/blocks/${block_id}/children`, body)
        }
      }
    },
    search: (args) => call('POST', '/search', args),
    databases: {
      retrieve: ({ database_id }) => call('GET', `/databases/${database_id}`),
      query: ({ database_id, page_size, start_cursor }) =>
        call('POST', `/databases/${database_id}/query`, {
          page_size,
          start_cursor
        })
    }
  }
}

function memoizeRead<K, V>(map: Map<K, Promise<V>>, key: K, run: () => Promise<V>): Promise<V> {
  const existing = map.get(key)
  if (existing) return existing
  const pending = run()
  map.set(key, pending)
  return pending.catch((err) => {
    if (map.get(key) === pending) map.delete(key)
    throw err
  })
}

/**
 * Per-call wrapper that reuses in-flight/resolved read Promises so
 * NotionCompatAPI.getPage + resolvePage do not re-fetch the same endpoints.
 * Scoped to the returned client; no module-level shared state.
 */
export function withReadDedup(client: NotionClient): NotionClient {
  const pages = new Map<string, Promise<OfficialPage>>()
  const blocks = new Map<string, Promise<OfficialBlock>>()
  const children = new Map<string, Promise<NotionList<OfficialBlock>>>()
  const dbRetrieve = new Map<string, Promise<OfficialDatabase>>()
  const dbQuery = new Map<string, Promise<NotionList<OfficialPage>>>()

  return {
    pages: {
      retrieve: (args) => memoizeRead(pages, args.page_id, () => client.pages.retrieve(args))
    },
    blocks: {
      retrieve: (args) => memoizeRead(blocks, args.block_id, () => client.blocks.retrieve(args)),
      update: (args) => client.blocks.update(args),
      delete: (args) => client.blocks.delete(args),
      children: {
        list: (args) =>
          memoizeRead(
            children,
            `${args.block_id}\0${args.start_cursor ?? ''}\0${args.page_size ?? ''}`,
            () => client.blocks.children.list(args)
          ),
        append: (args) => client.blocks.children.append(args)
      }
    },
    search: (args) => client.search(args),
    databases: {
      retrieve: (args) =>
        memoizeRead(dbRetrieve, args.database_id, () => client.databases.retrieve(args)),
      query: (args) =>
        memoizeRead(
          dbQuery,
          `${args.database_id}\0${args.start_cursor ?? ''}\0${args.page_size ?? ''}`,
          () => client.databases.query(args)
        )
    }
  }
}

export function createCompat(client: NotionClient): NotionCompatAPI {
  // NotionCompatAPI only needs pages.retrieve, blocks.retrieve, blocks.children.list.
  return new NotionCompatAPI(client as unknown as ConstructorParameters<typeof NotionCompatAPI>[0])
}

export const CHILDREN_PAGE_SIZE = 100
export const RESOLVE_CONCURRENCY = 4
/** Cap concurrent schema+query jobs so POSTs stay under Notion's ~3/sec data-source limit. */
export const DATABASE_QUERY_CONCURRENCY = 2
export { DATABASE_QUERY_PAGE_SIZE }

export interface RecordMapResult {
  pageId: string
  recordMap: ExtendedRecordMap
  lastEditedTime: string | null
  lazyBlockIds: string[]
  databases: Record<string, DatabaseView>
  /** Where the page says its parent is; lets the breadcrumb climb without re-fetching the page. */
  parentRef: AncestorRef | null
}

export interface BlockChildrenResult {
  blockId: string
  content: string[]
  recordMap: ExtendedRecordMap
  lazyBlockIds: string[]
  databases: Record<string, DatabaseView>
}

export function isLazyToggleBlock(block: OfficialBlock): boolean {
  if (!block.has_children) return false
  if (block.type === 'toggle') return true
  if (block.type === 'heading_1' || block.type === 'heading_2' || block.type === 'heading_3') {
    const details = block[block.type] as { is_toggleable?: boolean } | undefined
    return details?.is_toggleable === true
  }
  return false
}

export function shouldExpandChildren(block: OfficialBlock): boolean {
  if (!block.has_children) return false
  if (block.type === 'child_database' || block.type === 'child_page') return false
  if (isLazyToggleBlock(block)) return false
  return true
}

function linkToPageId(block: OfficialBlock): string | null {
  if (block.type !== 'link_to_page') return null
  const link = (
    block as OfficialBlock & { link_to_page?: { type?: string; page_id?: string } }
  ).link_to_page
  if (link?.type === 'page_id' && link.page_id) return link.page_id
  return null
}

/**
 * Bounded queue that never holds a slot while waiting for nested work.
 * A recursive limiter deadlocks when column_list -> column -> callout
 * already fill RESOLVE_CONCURRENCY and then try to expand grandchildren.
 */
class TaskPool {
  private running = 0
  private error: unknown = null
  private readonly pending: Array<() => Promise<void>> = []
  private idleResolvers: Array<() => void> = []
  constructor(private readonly max: number) {}

  enqueue(task: () => Promise<void>): void {
    this.pending.push(task)
    this.pump()
  }

  private pump(): void {
    while (this.running < this.max && this.pending.length) {
      const task = this.pending.shift()!
      this.running += 1
      void task()
        .catch((err) => {
          if (this.error == null) this.error = err
        })
        .finally(() => {
          this.running -= 1
          this.pump()
          if (this.running === 0 && this.pending.length === 0) {
            const resolvers = this.idleResolvers
            this.idleResolvers = []
            for (const resolve of resolvers) resolve()
          }
        })
    }
  }

  onIdle(): Promise<void> {
    if (this.running === 0 && this.pending.length === 0) {
      return this.error == null ? Promise.resolve() : Promise.reject(this.error)
    }
    return new Promise((resolve, reject) => {
      this.idleResolvers.push(() => {
        if (this.error == null) resolve()
        else reject(this.error)
      })
    })
  }
}

export async function listAllChildren(
  client: NotionClient,
  blockId: string
): Promise<OfficialBlock[]> {
  const results: OfficialBlock[] = []
  let cursor: string | undefined
  do {
    const res = await client.blocks.children.list({
      block_id: blockId,
      start_cursor: cursor,
      page_size: CHILDREN_PAGE_SIZE
    })
    results.push(...res.results)
    cursor = res.has_more && res.next_cursor ? res.next_cursor : undefined
  } while (cursor)
  return results
}

function databaseIcon(icon: unknown): string | null {
  if (!icon || typeof icon !== 'object') return null
  const value = icon as { type?: string; emoji?: unknown }
  return value.type === 'emoji' && typeof value.emoji === 'string' ? value.emoji : null
}

function rowsPageFromQuery(query: NotionList<OfficialPage>): DatabaseRowsPage {
  const nextCursor = query.has_more && query.next_cursor ? query.next_cursor : null
  return {
    rows: (query.results ?? []).map((page) => ({
      id: page.id,
      properties: (page.properties ?? {}) as Record<string, unknown>,
      url: page.url,
      lastEditedTime: page.last_edited_time ?? null
    })),
    hasMore: Boolean(query.has_more) && nextCursor !== null,
    nextCursor
  }
}

/** One page of rows: exactly one `databases.query` request (no schema fetch). */
export async function queryDatabaseRows(
  client: NotionClient,
  databaseId: string,
  cursor?: string
): Promise<DatabaseRowsPage> {
  const query = await client.databases.query({
    database_id: databaseId,
    page_size: DATABASE_QUERY_PAGE_SIZE,
    ...(cursor ? { start_cursor: cursor } : {})
  })
  return rowsPageFromQuery(query)
}

function compactId(id: string): string {
  return id.replace(/-/g, '').toLowerCase()
}

/** Notion: "Database retrievals do not support linked databases." (400). */
function isLinkedDatabaseError(err: unknown): boolean {
  return err instanceof HttpError && err.status === 400 && /linked database/i.test(err.message)
}

/**
 * If the first row belongs to a different database than the one we queried, the id is a linked
 * view and the row's parent names the source database. Returns that source id, else null.
 */
function linkedSourceId(results: OfficialPage[], databaseId: string): string | null {
  const parent = results[0]?.parent as { type?: string; database_id?: string } | undefined
  if (parent?.type !== 'database_id' || !parent.database_id) return null
  return compactId(parent.database_id) === compactId(databaseId) ? null : parent.database_id
}

function linkedView(
  databaseId: string,
  query: NotionList<OfficialPage>,
  sourceId: string | null
): { view: DatabaseView; parentRef: AncestorRef | null } {
  const first = rowsPageFromQuery(query)
  return {
    view: {
      id: databaseId,
      title: '',
      icon: null,
      properties: propertiesFromRows(first.rows),
      rows: first.rows,
      hasMore: first.hasMore,
      nextCursor: first.nextCursor,
      linked: true,
      sourceId
    },
    parentRef: null
  }
}

/**
 * First page of rows plus the schema, and where the database says its parent is.
 * Query first (1 request): its rows name their source database, which tells a linked view apart
 * with no failing call. A normal database then costs 2 requests; a linked view costs 1 (its schema
 * cannot be retrieved, so columns come from the rows). A linked view with 0 rows is detected by
 * the 400 on the schema request instead.
 */
export async function retrieveDatabaseWithParent(
  client: NotionClient,
  databaseId: string
): Promise<{ view: DatabaseView; parentRef: AncestorRef | null }> {
  const query = await client.databases.query({
    database_id: databaseId,
    page_size: DATABASE_QUERY_PAGE_SIZE
  })
  const sourceId = linkedSourceId(query.results ?? [], databaseId)
  if (sourceId) return linkedView(databaseId, query, sourceId)
  let schema: OfficialDatabase
  try {
    schema = await client.databases.retrieve({ database_id: databaseId })
  } catch (err) {
    if (isLinkedDatabaseError(err)) return linkedView(databaseId, query, null)
    throw err
  }
  const first = rowsPageFromQuery(query)
  return {
    view: {
      id: schema.id || databaseId,
      title: databaseTitleFromSchema(schema),
      icon: databaseIcon(schema.icon),
      properties: orderDatabaseProperties(schema.properties),
      rows: first.rows,
      hasMore: first.hasMore,
      nextCursor: first.nextCursor
    },
    parentRef: parentRefFromNotion(schema.parent as OfficialPage['parent'])
  }
}

export async function retrieveDatabaseView(
  client: NotionClient,
  databaseId: string
): Promise<DatabaseView> {
  return (await retrieveDatabaseWithParent(client, databaseId)).view
}

/** A real 403/404 reads as "unreadable"; anything else (429, 5xx, network) stays generic. */
function unreadableOrUnavailable(err: unknown): string {
  return err instanceof HttpError && (err.status === 403 || err.status === 404) ? 'unreadable' : 'unavailable'
}

export async function loadDatabaseViews(
  client: NotionClient,
  ids: string[]
): Promise<Record<string, DatabaseView>> {
  const unique = [...new Set(ids.filter(Boolean))]
  const databases: Record<string, DatabaseView> = {}
  const pool = new TaskPool(DATABASE_QUERY_CONCURRENCY)
  const jobs = unique.map(
    (id) =>
      new Promise<void>((resolve) => {
        pool.enqueue(async () => {
          try {
            databases[id] = await retrieveDatabaseView(client, id)
          } catch (err) {
            databases[id] = emptyDatabaseView(id, unreadableOrUnavailable(err))
          } finally {
            resolve()
          }
        })
      })
  )
  await Promise.all(jobs)
  return databases
}

interface LeanMaps {
  blockMap: Record<string, OfficialBlock>
  blockChildrenMap: Record<string, string[]>
  pageMap: Record<string, OfficialPage>
  parentMap: Record<string, string>
  lazyBlockIds: string[]
  rootChildren: OfficialBlock[]
  databases: Record<string, DatabaseView>
}

async function resolveLean(client: NotionClient, rootId: string, seedPage?: OfficialPage): Promise<LeanMaps> {
  const blockMap: Record<string, OfficialBlock> = {}
  const blockChildrenMap: Record<string, string[]> = {}
  const pageMap: Record<string, OfficialPage> = {}
  const parentMap: Record<string, string> = {}
  const lazyBlockIds: string[] = []
  const seenLazy = new Set<string>()
  const databases: Record<string, DatabaseView> = {}
  const dbJobs = new Map<string, Promise<void>>()
  const pool = new TaskPool(RESOLVE_CONCURRENCY)
  const dbPool = new TaskPool(DATABASE_QUERY_CONCURRENCY)

  if (seedPage) {
    pageMap[seedPage.id] = { ...seedPage, properties: seedPage.properties ?? {} }
  }

  function scheduleDatabase(databaseId: string): void {
    if (dbJobs.has(databaseId)) return
    const job = new Promise<void>((resolve) => {
      dbPool.enqueue(async () => {
        try {
          databases[databaseId] = await retrieveDatabaseView(client, databaseId)
        } catch (err) {
          databases[databaseId] = emptyDatabaseView(databaseId, unreadableOrUnavailable(err))
        } finally {
          resolve()
        }
      })
    })
    dbJobs.set(databaseId, job)
  }

  function ingest(parentId: string, children: OfficialBlock[]): void {
    blockChildrenMap[parentId] = children.map((child) => child.id)
    for (const child of children) {
      blockMap[child.id] = child
      parentMap[child.id] = parentId
      if (child.type === 'child_database') {
        scheduleDatabase(child.id)
        continue
      }
      if (isLazyToggleBlock(child)) {
        if (!seenLazy.has(child.id)) {
          seenLazy.add(child.id)
          lazyBlockIds.push(child.id)
        }
        continue
      }
      const linked = linkToPageId(child)
      if (linked) {
        pool.enqueue(async () => {
          if (pageMap[linked]) return
          try {
            const page = await client.pages.retrieve({ page_id: linked })
            pageMap[page.id] = { ...page, properties: page.properties ?? {} }
          } catch {
            // Alias still renders without a title if the retrieve fails.
          }
        })
      }
      if (shouldExpandChildren(child)) scheduleExpand(child.id)
    }
  }

  function scheduleExpand(blockId: string): void {
    pool.enqueue(async () => {
      if (blockChildrenMap[blockId]) return
      const children = await listAllChildren(client, blockId)
      ingest(blockId, children)
    })
  }

  const rootChildren = await listAllChildren(client, rootId)
  ingest(rootId, rootChildren)
  await pool.onIdle()
  await Promise.all(dbJobs.values())
  return { blockMap, blockChildrenMap, pageMap, parentMap, lazyBlockIds, rootChildren, databases }
}

function toCompatMaps(maps: LeanMaps) {
  return {
    blockMap: maps.blockMap as unknown as Parameters<typeof convertPage>[0]['blockMap'],
    blockChildrenMap: maps.blockChildrenMap,
    pageMap: maps.pageMap as unknown as Parameters<typeof convertPage>[0]['pageMap'],
    parentMap: maps.parentMap
  }
}

function applyToggleableFormat(recordMap: ExtendedRecordMap, blockMap: Record<string, OfficialBlock>) {
  for (const block of Object.values(blockMap)) {
    if (block.type !== 'heading_1' && block.type !== 'heading_2' && block.type !== 'heading_3') continue
    const details = block[block.type] as { is_toggleable?: boolean } | undefined
    if (!details?.is_toggleable) continue
    const wrap = recordMap.block[block.id] as { value?: { format?: Record<string, unknown> } } | undefined
    if (!wrap?.value) continue
    wrap.value.format = { ...(wrap.value.format ?? {}), toggleable: true }
  }
}

function applyDatabaseViews(
  recordMap: ExtendedRecordMap,
  blockMap: Record<string, OfficialBlock>,
  databases: Record<string, DatabaseView>
) {
  for (const block of Object.values(blockMap)) {
    if (block.type !== 'child_database') continue
    const wrap = recordMap.block[block.id] as
      | { value?: { type?: string; properties?: Record<string, unknown> } }
      | undefined
    if (!wrap?.value) continue
    const rawTitle = (block as OfficialBlock & { child_database?: { title?: string } }).child_database
      ?.title
    const title =
      (typeof rawTitle === 'string' && rawTitle) || databases[block.id]?.title || '无标题'
    wrap.value.type = 'collection_view'
    wrap.value.properties = { title: [[title]] }
  }
}

type CompatBlockWrap = {
  value?: {
    type?: string
    format?: Record<string, unknown>
    properties?: Record<string, unknown>
  }
}

/** notion-compat sets PDF height to 80vh for an embedded viewer; we render a compact link card instead. */
function applyPdfBlocks(recordMap: ExtendedRecordMap, blockMap: Record<string, OfficialBlock>) {
  for (const block of Object.values(blockMap)) {
    if (block.type !== 'pdf') continue
    const wrap = recordMap.block[block.id] as CompatBlockWrap | undefined
    if (!wrap?.value) continue
    if (wrap.value.format && 'block_height' in wrap.value.format) {
      const format = { ...wrap.value.format }
      delete format.block_height
      wrap.value.format = format
    }
    const details = block.pdf as { caption?: Array<{ plain_text?: string; text?: { content?: string } }> } | undefined
    const caption = details?.caption
    if (caption?.length) {
      wrap.value.properties = {
        ...(wrap.value.properties ?? {}),
        caption: caption.map((item) => [item.plain_text || item.text?.content || ''])
      }
    }
  }
}

function buildRecordMap(pageId: string, maps: LeanMaps, raw?: unknown): ExtendedRecordMap {
  const recordMap = convertPage({ pageId, ...toCompatMaps(maps) })
  applyToggleableFormat(recordMap, maps.blockMap)
  applyDatabaseViews(recordMap, maps.blockMap, maps.databases)
  applyPdfBlocks(recordMap, maps.blockMap)
  if (raw !== undefined) {
    ;(recordMap as unknown as { raw?: unknown }).raw = raw
  }
  return recordMap
}

export async function fetchRecordMap(client: NotionClient, rawPageId: string): Promise<RecordMapResult> {
  const pageId = parsePageId(rawPageId) || toUuid(rawPageId)
  if (!pageId) {
    throw new HttpError(400, `无效的页面 ID: ${rawPageId}`)
  }
  const deduped = withReadDedup(client)
  const page = await deduped.pages.retrieve({ page_id: pageId })
  const maps = await resolveLean(deduped, pageId, page)
  const recordMap = buildRecordMap(pageId, maps, { page, children: maps.rootChildren })
  const lastEditedTime = page.last_edited_time || findBlockTime(recordMap, pageId)
  return {
    pageId,
    recordMap,
    lastEditedTime,
    lazyBlockIds: maps.lazyBlockIds,
    databases: maps.databases,
    parentRef: parentRefFromNotion(page.parent)
  }
}

export async function fetchBlockChildren(
  client: NotionClient,
  rawBlockId: string
): Promise<BlockChildrenResult> {
  const blockId = parsePageId(rawBlockId) || toUuid(rawBlockId)
  if (!blockId) {
    throw new HttpError(400, `无效的块 ID: ${rawBlockId}`)
  }
  const maps = await resolveLean(withReadDedup(client), blockId)
  const recordMap = buildRecordMap(blockId, maps)
  return {
    blockId,
    content: maps.blockChildrenMap[blockId] ?? [],
    recordMap,
    lazyBlockIds: maps.lazyBlockIds,
    databases: maps.databases
  }
}

export async function getRecordMap(client: NotionClient, rawPageId: string): Promise<RecordMapResult> {
  return fetchRecordMap(client, rawPageId)
}

function findBlockTime(recordMap: ExtendedRecordMap, pageId: string): string | null {
  const entry = recordMap.block?.[pageId] as { value?: { last_edited_time?: string | number } } | undefined
  const t = entry?.value?.last_edited_time
  if (typeof t === 'string') return t
  if (typeof t === 'number') return new Date(t).toISOString()
  return null
}

export function pageTitle(page: OfficialPage): string {
  const props = page.properties ?? {}
  for (const value of Object.values(props)) {
    const v = value as { type?: string; title?: Array<{ plain_text?: string; text?: { content?: string } }> }
    if (v?.type === 'title' || v?.title) {
      return (v.title ?? []).map((t) => t.plain_text || t.text?.content || '').join('') || '无标题'
    }
  }
  return '无标题'
}

export function parentIdOf(parent: OfficialBlock['parent'] | undefined): string | null {
  if (!parent) return null
  if (parent.type === 'page_id') return parent.page_id ?? null
  if (parent.type === 'block_id') return parent.block_id ?? null
  if (parent.type === 'database_id') return parent.database_id ?? null
  return null
}
