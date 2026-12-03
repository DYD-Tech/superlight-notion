import { afterEach, describe, expect, it } from 'vitest'
import { normalizePageIcon } from '../shared/icons'
import { handleSearch } from '../functions/_lib/handlers'
import { ctx, jsonResponse, pageObject, ROOT, testEnv } from './helpers'

const origFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = origFetch
})

describe('normalizePageIcon', () => {
  it('handles every Notion icon type', () => {
    expect(normalizePageIcon({ type: 'emoji', emoji: '🏠' })).toEqual({ type: 'emoji', emoji: '🏠' })
    expect(normalizePageIcon({ type: 'external', external: { url: 'https://cdn.example.com/a.png' } })).toEqual({
      type: 'image',
      source: 'external',
      url: 'https://cdn.example.com/a.png'
    })
    expect(
      normalizePageIcon({
        type: 'file',
        file: { url: 'https://prod-files-secure.s3.us-west-2.amazonaws.com/x/i.png?sig=1', expiry_time: 'x' }
      })
    ).toMatchObject({ type: 'image', source: 'file' })
    expect(
      normalizePageIcon({ type: 'custom_emoji', custom_emoji: { id: '1', name: 'party', url: 'https://s3.example/p.png' } })
    ).toMatchObject({ type: 'image', source: 'custom_emoji', url: 'https://s3.example/p.png' })
    expect(normalizePageIcon({ type: 'icon', icon: { name: 'pizza', color: 'gray' } })).toEqual({
      type: 'native',
      name: 'pizza',
      color: 'gray'
    })
  })

  it('rejects empty, unsafe or unknown icons', () => {
    expect(normalizePageIcon(null)).toBeNull()
    expect(normalizePageIcon(undefined)).toBeNull()
    expect(normalizePageIcon({ type: 'emoji', emoji: '' })).toBeNull()
    expect(normalizePageIcon({ type: 'external', external: { url: 'http://insecure.example/a.png' } })).toBeNull()
    expect(normalizePageIcon({ type: 'external', external: { url: 'javascript:alert(1)' } })).toBeNull()
    expect(normalizePageIcon({ type: 'file', file: { url: 'data:image/png;base64,AAAA' } })).toBeNull()
    expect(normalizePageIcon({ type: 'icon', icon: { name: '../evil', color: 'gray' } })).toBeNull()
    expect(normalizePageIcon({ type: 'mystery' })).toBeNull()
  })
})

describe('search returns icons without extra Notion calls', () => {
  it('maps page.icon from the page search; the database list is one extra search', async () => {
    const calls: string[] = []
    const withIcon = { ...pageObject(ROOT, 'Home'), icon: { type: 'emoji', emoji: '🏠' } }
    const native = {
      ...pageObject('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Native'),
      icon: { type: 'icon', icon: { name: 'pizza', color: 'blue' } }
    }
    const plain = pageObject('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'Plain')
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      calls.push(`${(init?.method || 'GET').toUpperCase()} ${url.pathname}`)
      return jsonResponse({ object: 'list', results: [withIcon, native, plain], next_cursor: null, has_more: false })
    }) as typeof fetch

    const res = await handleSearch(
      ctx(new Request('https://example.com/api/search'), {}, testEnv({ NOTION_ROOT_PAGE_ID: '' }))
    )
    const data = (await res.json()) as { pages: Array<{ title: string; icon: unknown }> }
    // One search for pages, one best-effort search for databases; no per-page lookups.
    expect(calls).toEqual(['POST /v1/search', 'POST /v1/search'])
    expect(data.pages).toHaveLength(3)
    expect(data.pages.find((p) => p.title === 'Home')?.icon).toEqual({ type: 'emoji', emoji: '🏠' })
    expect(data.pages.find((p) => p.title === 'Native')?.icon).toEqual({ type: 'native', name: 'pizza', color: 'blue' })
    expect(data.pages.find((p) => p.title === 'Plain')?.icon).toBeNull()
  })
})
