/** @vitest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import Equation from '../src/components/Equation'
import { LazyEquation } from '../src/components/LazyEquation'
import { equationClassName, texFromEquationProps } from '../src/components/equationUtils'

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
    await act(async () => {
      current.unmount()
    })
  }
  root = null
  host?.remove()
  host = null
})

describe('equation helpers', () => {
  it('reads TeX from math or the block title decorations', () => {
    expect(texFromEquationProps({ math: 'E=mc^2' })).toBe('E=mc^2')
    expect(
      texFromEquationProps({
        block: { properties: { title: [['a^2+b^2=c^2']] } }
      })
    ).toBe('a^2+b^2=c^2')
    expect(texFromEquationProps({})).toBe('')
    expect(equationClassName(true, 'extra')).toBe(
      'notion-equation notion-equation-inline extra'
    )
  })
})

describe('Equation', () => {
  it('renders a block equation with KaTeX', async () => {
    const el = await render(<Equation math="E=mc^2" />)
    const node = el.querySelector('.notion-equation-block') as HTMLElement
    expect(node).toBeTruthy()
    expect(node.querySelector('.katex')).toBeTruthy()
    expect(node.textContent).toContain('E')
    expect(node.getAttribute('data-katex-error')).toBeNull()
  })

  it('renders an inline equation with the inline class', async () => {
    const el = await render(<Equation math="x^2" inline />)
    const node = el.querySelector('.notion-equation-inline') as HTMLElement
    expect(node).toBeTruthy()
    expect(node.querySelector('.katex')).toBeTruthy()
    expect(el.querySelector('.notion-equation-block')).toBeNull()
  })

  it('falls back to the raw TeX when KaTeX cannot parse it', async () => {
    const el = await render(<Equation math={'\\notacommand{'} />)
    const node = el.querySelector('[data-katex-error]') as HTMLElement
    expect(node).toBeTruthy()
    expect(node.textContent).toBe('\\notacommand{')
    expect(node.querySelector('.katex')).toBeNull()
  })

  it('renders nothing when there is no expression', async () => {
    const el = await render(<Equation />)
    expect(el.querySelector('.notion-equation')).toBeNull()
    expect(el.textContent).toBe('')
  })
})

describe('LazyEquation', () => {
  it('shows the raw TeX while loading, then renders KaTeX', async () => {
    const el = await render(<LazyEquation math="\\frac{1}{2}" />)
    if (el.querySelector('[data-equation-loading]')) {
      expect(el.textContent).toContain('\\frac{1}{2}')
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const node = el.querySelector('.notion-equation-block') as HTMLElement
    expect(node).toBeTruthy()
    expect(node.querySelector('.katex')).toBeTruthy()
    expect(el.querySelector('[data-equation-loading]')).toBeNull()
  })
})
