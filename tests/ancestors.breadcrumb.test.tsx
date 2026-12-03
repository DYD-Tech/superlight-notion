/** @vitest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Breadcrumb } from '../src/components/Breadcrumb'
import type { Crumb } from '../src/ancestors'

let root: Root | null = null
let host: HTMLDivElement | null = null
afterEach(async () => {
  if (root) await act(async () => root!.unmount())
  host?.remove()
  root = null
  host = null
})

describe('Breadcrumb with a database segment', () => {
  it('shows the database name and icon but makes it non-clickable', async () => {
    const trail: Crumb[] = [
      { id: 'a', title: 'Work', kind: 'page' },
      { id: 'b', title: 'Tasks', kind: 'database', icon: { type: 'emoji', emoji: '🗃' } },
      { id: 'c', title: 'Row', kind: 'page' }
    ]
    const onSelect = vi.fn()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => root!.render(<Breadcrumb trail={trail} title="Row" onSelect={onSelect} />))
    const buttons = Array.from(host.querySelectorAll('button.crumb')).map((b) => b.textContent)
    expect(buttons).toEqual(['Work'])
    const db = host.querySelector('.crumb.static')
    expect(db?.textContent).toContain('Tasks')
    expect(db?.querySelector('.page-icon-emoji')?.textContent).toBe('🗃')
    await act(async () => (db as HTMLElement).click())
    expect(onSelect).not.toHaveBeenCalled()
    expect(host.querySelector('.crumb.current .crumb-text')?.textContent).toBe('Row')
  })
})
