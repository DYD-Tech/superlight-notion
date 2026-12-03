/** @vitest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  PdfCard,
  filenameFromUrl,
  isNotionHostedFileUrl,
  labelFromPdfProps
} from '../src/components/PdfCard'

const S3 =
  'https://prod-files-secure.s3.us-west-2.amazonaws.com/space-id/file-id/Quarterly%20Report.pdf?X-Amz-Expires=3600'
const EXTERNAL = 'https://cdn.example.com/docs/manual.pdf'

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

describe('PDF URL helpers', () => {
  it('extracts a file name from the path or a name query param', () => {
    expect(filenameFromUrl(S3)).toBe('Quarterly Report.pdf')
    expect(filenameFromUrl(EXTERNAL)).toBe('manual.pdf')
    expect(filenameFromUrl('https://file.notion.so/f/s/abc?name=Notes.pdf')).toBe('Notes.pdf')
    expect(filenameFromUrl('not a url')).toBeUndefined()
  })

  it('detects Notion-hosted signed URLs', () => {
    expect(isNotionHostedFileUrl(S3)).toBe(true)
    expect(isNotionHostedFileUrl('https://file.notion.so/f/s/abc')).toBe(true)
    expect(isNotionHostedFileUrl(EXTERNAL)).toBe(false)
  })

  it('prefers an explicit name or caption over the URL file name', () => {
    expect(labelFromPdfProps({ name: 'Handout' }, S3)).toBe('Handout')
    expect(labelFromPdfProps({ caption: 'Week 1 slides' }, S3)).toBe('Week 1 slides')
    expect(labelFromPdfProps({}, S3)).toBe('Quarterly Report.pdf')
    expect(labelFromPdfProps({}, '')).toBe('PDF')
  })
})

describe('PdfCard', () => {
  it('renders a link card that opens the source URL directly', async () => {
    const el = await render(<PdfCard file={EXTERNAL} />)
    expect(el.textContent).toContain('manual.pdf')
    const link = el.querySelector('a.pdf-card-open') as HTMLAnchorElement
    expect(link).toBeTruthy()
    expect(link.getAttribute('href')).toBe(EXTERNAL)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.textContent).toBe('打开')
    expect(el.textContent).not.toContain('1 小时')
    expect(link.getAttribute('href')?.includes('/api/img')).toBe(false)
  })

  it('shows the expiry note for Notion-hosted files and uses the given caption', async () => {
    const el = await render(<PdfCard file={S3} caption="Q1 report" />)
    expect(el.textContent).toContain('Q1 report')
    expect(el.textContent).toContain('Notion 托管的文件链接约 1 小时后失效')
    const link = el.querySelector('a.pdf-card-open') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe(S3)
  })

  it('renders a missing-url fallback without a link', async () => {
    const el = await render(<PdfCard />)
    expect(el.textContent).toContain('无法获取文件地址')
    expect(el.querySelector('a.pdf-card-open')).toBeNull()
  })
})
