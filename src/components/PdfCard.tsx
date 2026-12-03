/**
 * Lightweight PDF block: a link card, not an embedded viewer.
 * react-notion-x's Asset only passes `{ file }` (the source URL).
 * Notion-hosted file URLs are signed and typically expire in about an hour;
 * we open them directly rather than routing through `/api/img`, which would
 * hit the same expiry and is only needed for in-page image embedding.
 */

export type PdfCardProps = {
  file?: string
  name?: string
  caption?: string
  block?: {
    properties?: {
      title?: Array<[string, ...unknown[]]>
      caption?: Array<[string, ...unknown[]]>
      source?: Array<[string, ...unknown[]]>
    }
  }
}

export function firstDecorationText(value: Array<[string, ...unknown[]]> | undefined): string {
  if (!Array.isArray(value)) return ''
  return value
    .map((token) => (Array.isArray(token) ? String(token[0] ?? '') : ''))
    .join('')
    .trim()
}

export function sourceFromPdfProps(props: PdfCardProps): string {
  if (props.file) return props.file
  return firstDecorationText(props.block?.properties?.source)
}

export function filenameFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    const named = parsed.searchParams.get('name') || parsed.searchParams.get('filename')
    if (named) return named
    const last = parsed.pathname.split('/').filter(Boolean).pop()
    if (!last) return undefined
    const decoded = decodeURIComponent(last)
    if (!decoded || decoded === 'f' || decoded === 's') return undefined
    return decoded
  } catch {
    return undefined
  }
}

export function isNotionHostedFileUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase()
    if (host === 'file.notion.so' || host === 'www.notion.so' || host === 'notion.so') return true
    if (host.endsWith('.notion-static.com')) return true
    if (host.endsWith('.amazonaws.com') && (host.startsWith('prod-files-secure') || host.includes('notion'))) {
      return true
    }
    return false
  } catch {
    return false
  }
}

export function labelFromPdfProps(props: PdfCardProps, url: string): string {
  if (props.name?.trim()) return props.name.trim()
  if (props.caption?.trim()) return props.caption.trim()
  const fromBlock =
    firstDecorationText(props.block?.properties?.title) ||
    firstDecorationText(props.block?.properties?.caption)
  if (fromBlock) return fromBlock
  return filenameFromUrl(url) || 'PDF'
}

export function PdfCard(props: PdfCardProps) {
  const url = sourceFromPdfProps(props)
  const label = labelFromPdfProps(props, url)
  const hosted = Boolean(url) && isNotionHostedFileUrl(url)
  return (
    <div className="pdf-card">
      <span className="pdf-card-icon" aria-hidden="true">
        📄
      </span>
      <div className="pdf-card-body">
        <div className="pdf-card-name">{label}</div>
        {hosted ? <div className="pdf-card-note">Notion 托管的文件链接约 1 小时后失效</div> : null}
      </div>
      {url ? (
        <a className="pdf-card-open" href={url} target="_blank" rel="noreferrer">
          打开
        </a>
      ) : (
        <span className="pdf-card-missing">无法获取文件地址</span>
      )}
    </div>
  )
}
