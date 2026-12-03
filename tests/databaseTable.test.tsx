/** @vitest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, expect, it, afterEach, vi } from 'vitest'
import { DatabaseTable, databaseNotionUrl } from '../src/components/DatabaseTable'
import type { DatabaseView } from '../shared/types'

const VIEW: DatabaseView = {
  id: 'db-1',
  title: '工作台条目',
  icon: '📒',
  properties: [
    { id: 'title', name: 'Name', type: 'title' },
    { id: 'st', name: 'Status', type: 'select' },
    { id: 'do', name: 'Done', type: 'checkbox' }
  ],
  rows: [
    {
      id: 'row-1',
      properties: {
        Name: { type: 'title', title: [{ type: 'text', text: { content: 'Alpha' }, plain_text: 'Alpha' }] },
        Status: { type: 'select', select: { name: 'Open' } },
        Done: { type: 'checkbox', checkbox: true }
      }
    }
  ],
  hasMore: true
}

let root: Root | null = null
let host: HTMLDivElement | null = null

async function render(view?: DatabaseView) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root!.render(<DatabaseTable view={view} mapPageUrl={(id) => `/?p=${id}`} />)
  })
  return host
}

afterEach(async () => {
  if (root) {
    const current = root
    await act(async () => {
      current.unmount()
    })
  }
  root = null
  host?.remove()
  host = null
})

describe('DatabaseTable', () => {
  it('renders title, visible columns and the row title link', async () => {
    const el = await render(VIEW)
    expect(el.textContent).toContain('工作台条目')
    expect(el.textContent).toContain('Name')
    expect(el.textContent).toContain('Status')
    expect(el.textContent).toContain('Open')
    expect(el.textContent).not.toContain('仅显示前')
    const link = el.querySelector('a.db-row-link') as HTMLAnchorElement
    expect(link).toBeTruthy()
    expect(link.textContent).toBe('Alpha')
    expect(link.getAttribute('href')).toBe('/?p=row-1')
  })

  it('shows 加载更多 only when Notion gave a cursor, fetches that cursor, appends rows and hides the button at the end', async () => {
    const row = (id: string, name: string) => ({
      id,
      properties: { Name: { type: 'title', title: [{ type: 'text', text: { content: name }, plain_text: name }] } }
    })
    const view: DatabaseView = {
      id: 'db-more',
      title: 'Big',
      properties: [{ id: 'title', name: 'Name', type: 'title' }],
      rows: [row('r1', 'One'), row('r2', 'Two')],
      hasMore: true,
      nextCursor: 'cur-1'
    }
    const fetchMore = vi
      .fn()
      .mockResolvedValueOnce({ rows: [row('r3', 'Three'), row('r2', 'Two')], hasMore: true, nextCursor: 'cur-2' })
      .mockResolvedValueOnce({ rows: [row('r4', 'Four')], hasMore: false, nextCursor: null })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => {
      root!.render(<DatabaseTable view={view} mapPageUrl={(id) => `/?p=${id}`} fetchMore={fetchMore} />)
    })
    const button = () => host!.querySelector('button.db-more-btn') as HTMLButtonElement | null
    expect(button()?.textContent).toBe('加载更多')
    expect(host.textContent).toContain('已显示 2 行')

    await act(async () => button()!.click())
    expect(fetchMore).toHaveBeenCalledTimes(1)
    expect(fetchMore).toHaveBeenLastCalledWith('db-more', 'cur-1')
    // The repeated row is not duplicated.
    expect(Array.from(host.querySelectorAll('a.db-row-link')).map((a) => a.textContent)).toEqual([
      'One',
      'Two',
      'Three'
    ])
    expect(button()).toBeTruthy()

    await act(async () => button()!.click())
    expect(fetchMore).toHaveBeenCalledTimes(2)
    expect(fetchMore).toHaveBeenLastCalledWith('db-more', 'cur-2')
    expect(host.querySelectorAll('a.db-row-link')).toHaveLength(4)
    expect(button()).toBeNull()
    expect(host.textContent).toContain('已显示 4 行（已到末尾）')
  })

  it('keeps the rows and offers a retry when loading more fails', async () => {
    const view: DatabaseView = {
      id: 'db-err',
      title: 'Flaky',
      properties: [{ id: 'title', name: 'Name', type: 'title' }],
      rows: [],
      hasMore: true,
      nextCursor: 'cur-1'
    }
    const fetchMore = vi
      .fn()
      .mockRejectedValueOnce(new Error('Notion 请求过于频繁'))
      .mockResolvedValueOnce({ rows: [], hasMore: false, nextCursor: null })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => {
      root!.render(<DatabaseTable view={view} mapPageUrl={(id) => `/?p=${id}`} fetchMore={fetchMore} />)
    })
    const button = () => host!.querySelector('button.db-more-btn') as HTMLButtonElement | null
    await act(async () => button()!.click())
    expect(host.querySelector('.db-more-error')?.textContent).toContain('Notion 请求过于频繁')
    expect(button()?.textContent).toBe('重试加载更多')
    await act(async () => button()!.click())
    expect(fetchMore).toHaveBeenCalledTimes(2)
    expect(fetchMore).toHaveBeenLastCalledWith('db-err', 'cur-1')
    expect(host.querySelector('.db-more-error')).toBeNull()
    expect(button()).toBeNull()
  })

  it('renders a permission error without crashing', async () => {
    const el = await render({
      id: 'db-2',
      title: 'Secret',
      properties: [],
      rows: [],
      hasMore: false,
      error: 'unavailable'
    })
    expect(el.textContent).toContain('无法加载此数据库')
  })

  it('explains an unreadable database and offers no load-more button', async () => {
    const el = await render({
      id: 'db-3',
      title: '',
      properties: [],
      rows: [],
      hasMore: false,
      error: 'unreadable'
    })
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('无法读取此数据库')
    expect(el.textContent).toContain('分享给')
    expect(el.querySelector('button.db-more-btn')).toBeNull()
  })
})

describe('在 Notion 中打开 link and linked views', () => {
  const rowOf = (id: string, name: string) => ({
    id,
    properties: { 服务: { type: 'title', title: [{ type: 'text', text: { content: name }, plain_text: name }] } }
  })
  const LINKED_VIEW: DatabaseView = {
    id: '424ba6e6-9eac-8102-9621-d9503cc21380',
    sourceId: '424ba6e6-9eac-81c0-a1f9-fc95ed3dde36',
    title: '',
    linked: true,
    properties: [{ id: 'title', name: '服务', type: 'title' }],
    rows: [rowOf('r1', 'Cursor'), rowOf('r2', 'GitHub')],
    hasMore: true,
    nextCursor: 'cur-1'
  }

  it('builds the URL from ids already in the data: dashes removed, source database preferred', () => {
    expect(databaseNotionUrl({ id: '424ba6e6-9eac-8102-9621-d9503cc21380', sourceId: null })).toBe(
      'https://www.notion.so/424ba6e69eac81029621d9503cc21380'
    )
    expect(databaseNotionUrl(LINKED_VIEW)).toBe('https://www.notion.so/424ba6e69eac81c0a1f9fc95ed3dde36')
    expect(databaseNotionUrl({ id: 'abc' })).toBe('https://www.notion.so/abc')
  })

  it('every table shows the link, opening in a new tab with rel=noopener', async () => {
    const el = await render(VIEW)
    const link = el.querySelector('a.db-open-link') as HTMLAnchorElement
    expect(link.textContent).toBe('在 Notion 中打开')
    expect(link.getAttribute('href')).toBe('https://www.notion.so/db1')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('a linked view shows a 关联视图 label, the raw rows, the link to the source, and load more on the linked id', async () => {
    const fetchMore = vi.fn().mockResolvedValue({ rows: [rowOf('r3', 'Notion')], hasMore: false, nextCursor: null })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => {
      root!.render(<DatabaseTable view={LINKED_VIEW} mapPageUrl={(id) => `/?p=${id}`} fetchMore={fetchMore} />)
    })
    expect(host.textContent).toContain('关联视图')
    expect(host.textContent).not.toContain('无法加载')
    expect(host.textContent).not.toContain('无权限')
    expect(host.querySelectorAll('a.db-row-link')).toHaveLength(2)
    expect((host.querySelector('a.db-open-link') as HTMLAnchorElement).getAttribute('href')).toBe(
      'https://www.notion.so/424ba6e69eac81c0a1f9fc95ed3dde36'
    )
    await act(async () => (host!.querySelector('button.db-more-btn') as HTMLButtonElement).click())
    expect(fetchMore).toHaveBeenCalledWith('424ba6e6-9eac-8102-9621-d9503cc21380', 'cur-1')
    expect(host.querySelectorAll('a.db-row-link')).toHaveLength(3)
  })

  it('a real unreadable database keeps its message and still offers the link', async () => {
    const el = await render({ id: 'db-9', title: '', properties: [], rows: [], hasMore: false, error: 'unreadable' })
    expect(el.textContent).toContain('无法读取此数据库')
    expect((el.querySelector('a.db-open-link') as HTMLAnchorElement).getAttribute('href')).toBe(
      'https://www.notion.so/db9'
    )
  })
})
