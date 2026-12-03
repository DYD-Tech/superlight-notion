import type { Env } from './env'

export const PAGE_CACHE_TTL_SECONDS = 120
export const IMAGE_CACHE_TTL_SECONDS = 50 * 60

const MEMORY = new Map<string, { body: string; expires: number }>()
/** In-memory index of block-children keys fetched for a page (this isolate only). */
const CHILD_KEYS = new Map<string, Set<string>>()

export interface CacheStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSeconds: number): Promise<void>
  delete(key: string): Promise<void>
}

export function pageCacheKey(pageId: string, tenant = 'internal'): string {
  return `page:v3:${tenant}:${pageId}`
}

/** Read-only database page: first page (schema + rows) or one cursor page of rows. */
export function databaseCacheKey(databaseId: string, tenant = 'internal', cursor?: string): string {
  return cursor
    ? `database:v1:${tenant}:${databaseId}:rows:${cursor}`
    : `database:v1:${tenant}:${databaseId}`
}

export function blockChildrenCacheKey(blockId: string, tenant = 'internal'): string {
  return `block-children:v1:${tenant}:${blockId}`
}

export function rememberBlockChildrenKey(
  pageId: string,
  blockId: string,
  tenant = 'internal'
): string {
  const key = blockChildrenCacheKey(blockId, tenant)
  const idx = `${tenant}:${pageId}`
  let keys = CHILD_KEYS.get(idx)
  if (!keys) {
    keys = new Set()
    CHILD_KEYS.set(idx, keys)
  }
  keys.add(key)
  return key
}

export function createCache(env: Env, cachesApi?: Cache | null): CacheStore {
  const kv = env.PAGE_CACHE
  return {
    async get(key) {
      const mem = MEMORY.get(key)
      if (mem && mem.expires > Date.now()) return mem.body
      if (mem) MEMORY.delete(key)
      if (kv) {
        const hit = await kv.get(key)
        if (hit) return hit
      }
      if (cachesApi) {
        const res = await cachesApi.match(cacheUrl(key))
        if (res && res.ok) return res.text()
      }
      return null
    },
    async set(key, value, ttlSeconds) {
      MEMORY.set(key, { body: value, expires: Date.now() + ttlSeconds * 1000 })
      if (kv) {
        await kv.put(key, value, { expirationTtl: Math.max(60, ttlSeconds) })
      }
      if (cachesApi) {
        await cachesApi.put(
          cacheUrl(key),
          new Response(value, {
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': `max-age=${ttlSeconds}`
            }
          })
        )
      }
    },
    async delete(key) {
      MEMORY.delete(key)
      if (kv) await kv.delete(key)
      if (cachesApi) await cachesApi.delete(cacheUrl(key))
    }
  }
}

export async function openCacheApi(): Promise<Cache | null> {
  try {
    if (typeof caches === 'undefined') return null
    const store = caches as CacheStorage & { default?: Cache }
    if (store.default) return store.default
    return await store.open('superlight-notion')
  } catch {
    return null
  }
}

export async function invalidatePage(store: CacheStore, pageId: string, tenant = 'internal'): Promise<void> {
  await store.delete(pageCacheKey(pageId, tenant))
  const keys = CHILD_KEYS.get(`${tenant}:${pageId}`)
  if (keys) {
    for (const key of keys) await store.delete(key)
    CHILD_KEYS.delete(`${tenant}:${pageId}`)
  }
}

export async function invalidateBlockChildren(
  store: CacheStore,
  blockId: string,
  tenant = 'internal'
): Promise<void> {
  await store.delete(blockChildrenCacheKey(blockId, tenant))
}

function cacheUrl(key: string): string {
  return `https://superlight-notion.cache/${encodeURIComponent(key)}`
}

/** Test helper. */
export function _clearMemoryCache() {
  MEMORY.clear()
  CHILD_KEYS.clear()
}
