/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mountInlineEditor, summaryClickKind } from '../src/editor/dom'

function toggleHeading() {
  document.body.innerHTML = `
    <details class="notion-toggle notion-block-424ba6e69eac81f28b67fcc0e699e85a">
      <summary><h3 class="notion-h notion-h2"><span><div class="notion-header-anchor"></div><span class="notion-h-title">Cloudflare</span></span></h3></summary>
      <div><p>child</p></div>
    </details>`
  const details = document.querySelector('details')!
  return {
    details,
    summary: details.querySelector('summary')!,
    title: details.querySelector('.notion-h-title') as HTMLElement
  }
}

describe('toggle arrow vs title clicks', () => {
  it('a click on the summary itself (the arrow) is arrow-only; a click on the title is a title click', () => {
    const { summary, title, details } = toggleHeading()
    expect(summaryClickKind(summary)).toBe('arrow')
    expect(summaryClickKind(title)).toBe('title')
    expect(summaryClickKind(details.querySelector('p'))).toBeNull()
    expect(summaryClickKind(null)).toBeNull()
  })

  it('mounting the title editor keeps it inside the title span, in the summary, and after the anchor', () => {
    const { summary, title } = toggleHeading()
    const session = mountInlineEditor(title, 'Cloudflare')
    expect(summary.querySelector('.sln-editor')?.parentElement).toBe(title)
    expect(summaryClickKind(session.editor)).toBe('title')
    session.teardown()
    expect(summary.querySelector('.sln-editor')).toBeNull()
  })
})

describe('toggle layout regression (the title must not move when the arrow is clicked)', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

  it('the inline editor inside a summary is inline, not a block that pushes the title below the arrow', () => {
    const rule = /(^|\n)summary \.sln-editor\s*\{([^}]*)\}/.exec(css)
    expect(rule, 'missing `summary .sln-editor` rule').toBeTruthy()
    expect(rule![2]).toMatch(/display:\s*inline;/)
    expect(rule![2]).toMatch(/width:\s*auto;/)
    // The generic editor stays a block elsewhere (paragraphs etc.), so the override must come after it.
    expect(css.indexOf('summary .sln-editor')).toBeGreaterThan(css.indexOf('\n.sln-editor {'))
  })
})
