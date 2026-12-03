/** @vitest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GuidePanel } from '../src/components/GuidePanel'
import { isGuideView, isSupportView, pushAppView, viewFromUrl } from '../src/supportNav'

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

describe('GuidePanel', () => {
  it('renders the approved short guide and does not fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const el = await render(<GuidePanel onClose={() => undefined} />)
    expect(el.querySelector('#guide-title')?.textContent).toBe('使用说明')
    expect(el.querySelector('.guide-page-icon')?.textContent).toContain('📖')
    expect(el.querySelector('.guide-chrome')?.textContent).toContain('首页')
    expect(el.querySelector('.guide-chrome')?.textContent).toContain('使用说明')
    expect(el.textContent).toContain('会占很多内存')
    expect(el.textContent).toContain('不是另一个笔记应用')
    expect(el.textContent).toContain('用更省内存的方式打开你原本的 Notion')
    expect(el.textContent).toContain('数据、内容和编辑都还在 Notion 里')
    expect(el.textContent).toContain('只是渲染层更轻')
    expect(el.textContent).toContain('用它查看和简单编辑 Notion 内容')
    expect(el.textContent).toContain('更推荐的方式：结合外部 AI 使用')
    expect(el.textContent).toContain('很多 AI 工具都可以连接 Notion')
    expect(el.textContent).not.toContain('替代')
    expect(el.textContent).not.toMatch(/\d+\s*(MB|GB|mb|gb|兆|内存占用)/)
    const callout = el.querySelector('.guide-callout')
    expect(callout?.textContent).toContain('较复杂的内容修改或页面设计可以直接让 AI 来完成')
    const items = Array.from(el.querySelectorAll('.guide-card li')).map((li) =>
      (li.textContent || '').replace(/\s+/g, ' ').trim()
    )
    expect(items).toEqual([
      '🔗 连接你的 Notion 工作区',
      '🗂 在侧栏浏览页面和数据库',
      '✏️ 日常查看和简单编辑 Notion 内容',
      '🤖 复杂编辑交给 AI'
    ])
    const link = el.querySelector('.guide-more a')
    expect(el.querySelector('.guide-more')?.textContent).toContain('想知道哪些块能用？')
    expect(link?.textContent).toBe('查看支持范围')
    expect(link?.getAttribute('href')).toBe('?view=support')
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('hides the inner breadcrumb when the app chrome is already showing it', async () => {
    const el = await render(<GuidePanel onClose={() => undefined} showChrome={false} />)
    expect(el.querySelector('.guide-chrome')).toBeNull()
    expect(el.querySelector('#guide-title')?.textContent).toBe('使用说明')
  })

  it('closes on Escape and the close button', async () => {
    const onClose = vi.fn()
    const el = await render(<GuidePanel onClose={onClose} />)
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    await act(async () => {
      el.querySelector<HTMLButtonElement>('.support-scope-close')!.click()
    })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('switches the URL to the support-scope view when the in-page link is used', async () => {
    const el = await render(<GuidePanel onClose={() => undefined} />)
    window.history.replaceState(null, '', '/?p=abc')
    await act(async () => {
      el.querySelector('.guide-more a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(isSupportView()).toBe(true)
    expect(isGuideView()).toBe(false)
    expect(window.location.search).toContain('p=abc')
    pushAppView(null)
  })
})

describe('viewFromUrl', () => {
  it('recognises guide and support views', () => {
    expect(viewFromUrl('?view=guide')).toBe('guide')
    expect(viewFromUrl('?view=support')).toBe('support')
    expect(viewFromUrl('?p=abc')).toBeNull()
  })
})
