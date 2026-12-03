/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { NotionRenderer } from 'react-notion-x'

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

function rule(selector: string): string {
  const start = css.indexOf(selector)
  expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0)
  return css.slice(start, css.indexOf('}', start))
}

describe('Notion restyle', () => {
  it('turns coloured heading/text blocks into full-width rounded bars', () => {
    const bar = rule('.notion-h[class*="_background"]')
    expect(bar).toMatch(/display:\s*block/)
    expect(bar).toMatch(/width:\s*100%/)
    expect(bar).toMatch(/border-radius:\s*\d+px/)
    expect(bar).toMatch(/padding:/)
  })

  it('gives a rendered coloured heading the class the bar rule targets', async () => {
    const now = Date.now()
    const ROOT = '01234567-89ab-cdef-0123-456789abcdef'
    const H = '11111111-1111-4111-8111-111111111111'
    const base = { alive: true, created_time: now, last_edited_time: now, version: 1 }
    const recordMap = {
      block: {
        [ROOT]: { role: 'reader', value: { ...base, id: ROOT, type: 'page', content: [H], properties: { title: [['Home']] }, parent_id: 'x', parent_table: 'space' } },
        [H]: { role: 'reader', value: { ...base, id: H, type: 'header', properties: { title: [['Daily']] }, format: { block_color: 'teal_background' }, parent_id: ROOT, parent_table: 'block' } }
      },
      collection: {},
      collection_view: {},
      collection_query: {},
      signed_urls: {},
      notion_user: {}
    }
    const host = document.createElement('div')
    document.body.appendChild(host)
    const r = createRoot(host)
    await act(async () => {
      r.render(<NotionRenderer recordMap={recordMap as never} fullPage disableHeader />)
    })
    const h = host.querySelector('.notion-h1')!
    expect(h.className).toContain('notion-teal_background')
    expect(h.textContent).toContain('Daily')
    await act(async () => r.unmount())
    host.remove()
  })

  it('uses a 700 page title, Notion font stack with CJK fallback, 46px columns and a faint divider', () => {
    expect(rule('.notion-title')).toMatch(/font-weight:\s*700/)
    const stack = css.match(/--sans:\s*([^;]+);/)![1]!
    expect(stack.startsWith('ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Display", "Segoe UI"')).toBe(true)
    expect(stack.indexOf('"PingFang SC"')).toBeGreaterThan(-1)
    expect(stack.indexOf('"PingFang SC"')).toBeLessThan(stack.indexOf(', sans-serif'))
    expect(stack).toContain('"Noto Sans SC"')
    expect(rule('.notion-spacer')).toMatch(/min\(46px,\s*4vw\)/)
    expect(css).toMatch(/--divider:\s*rgba\(55, 53, 47, 0\.09\)/)
    expect(css).toMatch(/--bg-sidebar:\s*#f9f8f7/)
    expect(css).toMatch(/--sb-hover:\s*#eeeceb/)
    expect(css).toMatch(/--sb-text:\s*#5f5e59/)
    expect(css).toMatch(/--sb-label:\s*#7d7a75/)
  })

  it('removes the hard sidebar border and top bar border', () => {
    expect(rule('.sidebar {')).not.toMatch(/border-right/)
    expect(rule('.topbar {')).not.toMatch(/border-bottom/)
  })
})
