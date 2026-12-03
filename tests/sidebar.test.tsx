/** @vitest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SearchPage } from '../shared/types'
import { iconImageSrc, PageIconView } from '../src/components/PageIconView'
import { Sidebar } from '../src/components/Sidebar'
import { Breadcrumb } from '../src/components/Breadcrumb'
import { pathTo } from '../src/pageTree'

let root: Root | null = null
let host: HTMLDivElement | null = null

async function render(node: ReactNode) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root!.render(node)
  })
  return host
}

afterEach(async () => {
  if (root) {
    const current = root
    await act(async () => current.unmount())
  }
  root = null
  host?.remove()
  host = null
})

const A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const C = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
const D = 'dddddddd-dddd-dddd-dddd-dddddddddddd'

const pages: SearchPage[] = [
  { id: A, title: 'Home', parentId: null, icon: { type: 'emoji', emoji: '🏠' } },
  {
    id: B,
    title: 'Work',
    parentId: A,
    icon: { type: 'image', source: 'external', url: 'https://cdn.example.com/w.png' }
  },
  { id: C, title: 'Native', parentId: A, icon: { type: 'native', name: 'pizza', color: 'gray' } },
  { id: D, title: 'Plain', parentId: null, icon: null }
]

describe('iconImageSrc', () => {
  it('proxies Notion-hosted files and custom emoji, loads external and native icons directly', () => {
    expect(
      iconImageSrc({ type: 'image', source: 'file', url: 'https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png?x=1' })
    ).toBe('/api/img?u=' + encodeURIComponent('https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png?x=1'))
    expect(iconImageSrc({ type: 'image', source: 'custom_emoji', url: 'https://file.notion.so/e.png' })).toMatch(
      /^\/api\/img\?u=/
    )
    expect(iconImageSrc({ type: 'image', source: 'external', url: 'https://cdn.example.com/w.png' })).toBe(
      'https://cdn.example.com/w.png'
    )
    expect(iconImageSrc({ type: 'native', name: 'pizza', color: 'blue' })).toBe(
      'https://www.notion.so/icons/pizza_blue.svg'
    )
    expect(iconImageSrc({ type: 'emoji', emoji: '🏠' })).toBeNull()
  })
})

describe('PageIconView', () => {
  it('renders an emoji as plain text with no image', async () => {
    const el = await render(<PageIconView icon={{ type: 'emoji', emoji: '🏠' }} />)
    expect(el.querySelector('.page-icon-emoji')?.textContent).toBe('🏠')
    expect(el.querySelector('img')).toBeNull()
  })

  it('renders image icons lazily with explicit size', async () => {
    const el = await render(
      <PageIconView icon={{ type: 'image', source: 'external', url: 'https://cdn.example.com/w.png' }} />
    )
    const img = el.querySelector('img')!
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.getAttribute('decoding')).toBe('async')
    expect(img.getAttribute('width')).toBe('16')
    expect(img.getAttribute('height')).toBe('16')
    expect(img.getAttribute('src')).toBe('https://cdn.example.com/w.png')
  })

  it('falls back to the document glyph when there is no icon or an image fails', async () => {
    const el = await render(<PageIconView icon={null} />)
    expect(el.querySelector('svg.tree-doc-icon')).not.toBeNull()

    await act(async () => root!.unmount())
    root = null
    host?.remove()
    const el2 = await render(
      <PageIconView icon={{ type: 'image', source: 'file', url: 'https://file.notion.so/x.png' }} />
    )
    const img = el2.querySelector('img')!
    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(el2.querySelector('img')).toBeNull()
    expect(el2.querySelector('svg.tree-doc-icon')).not.toBeNull()
  })
})

describe('Sidebar', () => {
  const noop = () => {}
  const base = {
    pages,
    currentId: B,
    query: '',
    onQuery: noop,
    onSelect: noop,
    open: false,
    onToggle: noop
  }

  it('shows each page icon in the tree, with the doc glyph as the fallback', async () => {
    const el = await render(<Sidebar {...base} workspaceName="Acme" />)
    const rows = Array.from(el.querySelectorAll('.tree-row'))
    // Home is expanded (it is Work's parent), so its children are rendered too.
    expect(rows).toHaveLength(4)
    expect(rows[0]!.querySelector('.page-icon-emoji')?.textContent).toBe('🏠')
    expect(rows[1]!.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example.com/w.png')
    expect(rows[2]!.querySelector('img')?.getAttribute('src')).toBe('https://www.notion.so/icons/pizza_gray.svg')
    expect(rows[3]!.querySelector('svg.tree-doc-icon')).not.toBeNull()
  })

  it('renders only real affordances: an open-in-Notion link per row', async () => {
    const el = await render(<Sidebar {...base} />)
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.tree-open'))
    expect(links).toHaveLength(4)
    expect(links[0]!.getAttribute('href')).toBe('https://www.notion.so/' + A.replace(/-/g, ''))
    expect(el.querySelectorAll('.tree-row button').length).toBeGreaterThan(0)
  })

  it('has a section label, search row with shortcut hint and a workspace footer', async () => {
    const onToggleTheme = vi.fn()
    const onLogout = vi.fn()
    const onOpenSupport = vi.fn()
    const onOpenGuide = vi.fn()
    const el = await render(
      <Sidebar
        {...base}
        workspaceName="Acme"
        onToggleTheme={onToggleTheme}
        onLogout={onLogout}
        onOpenSupport={onOpenSupport}
        onOpenGuide={onOpenGuide}
        darkMode={false}
      />
    )
    expect(el.querySelector('.sidebar-heading')?.textContent).toBe('页面')
    expect(el.querySelector('.sidebar-kbd')?.textContent).toMatch(/K/)
    expect(el.querySelector('.workspace-label')?.textContent).toBe('Acme')
    expect(el.querySelector('.workspace-avatar')?.textContent).toBe('A')
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.footer-btn'))
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['使用说明', '支持范围', '深色', '退出'])
    buttons[0]!.click()
    buttons[1]!.click()
    buttons[2]!.click()
    buttons[3]!.click()
    expect(onOpenGuide).toHaveBeenCalledTimes(1)
    expect(onOpenSupport).toHaveBeenCalledTimes(1)
    expect(onToggleTheme).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('focuses search on Ctrl+K but leaves Ctrl+K inside contenteditable to the editor', async () => {
    const el = await render(<Sidebar {...base} />)
    const input = el.querySelector<HTMLInputElement>('.sidebar-search input')!
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    expect(document.activeElement).toBe(input)

    input.blur()
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    document.body.appendChild(editable)
    await act(async () => {
      editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    expect(document.activeElement).not.toBe(input)
    editable.remove()
  })
})

describe('Breadcrumb + pathTo', () => {
  it('orders ancestors before the current page', () => {
    expect(pathTo(pages, B).map((p) => p.title)).toEqual(['Home', 'Work'])
    expect(pathTo(pages, null)).toEqual([])
    expect(pathTo(pages, 'ffffffff-ffff-ffff-ffff-ffffffffffff')).toEqual([])
  })

  it('renders a single-line trail ending in the current page with its icon', async () => {
    const el = await render(<Breadcrumb trail={pathTo(pages, B)} title="Work" onSelect={() => {}} />)
    expect(el.querySelectorAll('.crumb')).toHaveLength(2)
    expect(el.querySelector('.crumb.current .crumb-text')?.textContent).toBe('Work')
    expect(el.querySelector('.crumb.current img')).not.toBeNull()
    expect(el.querySelector('.crumb-wrap .page-icon-emoji')?.textContent).toBe('🏠')
  })
})
