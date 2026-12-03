/** @vitest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STATUS_LABEL, SUPPORT_GROUPS, allSupportItems } from '../shared/supportMatrix'
import { SupportScopePanel } from '../src/components/SupportScopePanel'
import { UnsupportedBlock } from '../src/components/UnsupportedBlock'
import { isSupportView, pushSupportView } from '../src/supportNav'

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

describe('SupportScopePanel', () => {
  it('renders every group in two columns and lists every matrix item', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const el = await render(<SupportScopePanel onClose={() => undefined} />)
    expect(el.querySelector('#support-scope-title')?.textContent).toBe('支持范围')
    expect(el.textContent).toContain('不会')
    expect(el.textContent).toContain(STATUS_LABEL.supported)
    expect(el.querySelectorAll('.support-group')).toHaveLength(SUPPORT_GROUPS.length)
    for (const group of SUPPORT_GROUPS) {
      expect(el.textContent).toContain(group.title)
      const supported = group.items.filter((item) => item.status !== 'unsupported')
      const unsupported = group.items.filter((item) => item.status === 'unsupported')
      for (const item of [...supported, ...unsupported]) {
        expect(el.textContent, item.id).toContain(item.label)
      }
    }
    expect(el.querySelectorAll('.support-card')).toHaveLength(allSupportItems().length)
    expect(el.querySelectorAll('.support-cols')).toHaveLength(SUPPORT_GROUPS.length)
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('closes on Escape and the close button', async () => {
    const onClose = vi.fn()
    const el = await render(<SupportScopePanel onClose={onClose} />)
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    await act(async () => {
      el.querySelector<HTMLButtonElement>('.support-scope-close')!.click()
    })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('UnsupportedBlock', () => {
  it('links the placeholder to the support-scope panel without a full navigation', async () => {
    const el = await render(<UnsupportedBlock type="template" />)
    const link = Array.from(el.querySelectorAll('a')).find((a) => a.textContent === '查看支持范围')
    expect(link).toBeTruthy()
    expect(link!.getAttribute('href')).toBe('?view=support')
    window.history.replaceState(null, '', '/?p=abc')
    await act(async () => {
      link!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(isSupportView()).toBe(true)
    expect(window.location.search).toContain('view=support')
    expect(window.location.search).toContain('p=abc')
    pushSupportView(false)
    expect(isSupportView()).toBe(false)
  })
})
