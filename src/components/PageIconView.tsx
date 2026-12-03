import { useState } from 'react'
import type { PageIcon } from '@shared/icons'
import { isNotionHostedFileUrl } from './PdfCard'

/**
 * Where an icon image is loaded from. Notion-hosted (signed) files and custom
 * emoji go through the existing `/api/img` proxy; Notion's native icons and
 * third-party external URLs are public, so the browser fetches them directly.
 * None of these are Notion API calls.
 */
export function iconImageSrc(icon: PageIcon): string | null {
  switch (icon.type) {
    case 'native':
      return `https://www.notion.so/icons/${icon.name}_${icon.color}.svg`
    case 'image':
      if (icon.source === 'external' && !isNotionHostedFileUrl(icon.url)) return icon.url
      return `/api/img?u=${encodeURIComponent(icon.url)}`
    default:
      return null
  }
}

export function DocIcon({ className = 'tree-doc-icon', size = 16 }: { className?: string; size?: number }) {
  return (
    <svg className={className} viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path
        d="M4.25 2.5h5.1L12 5.2v8.3a.8.8 0 0 1-.8.8H4.8a.8.8 0 0 1-.8-.8V3.3a.8.8 0 0 1 .8-.8z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M9.2 2.6v2.8H12" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * A page's own icon: emoji as plain text (system font, no assets), images lazily,
 * and the document glyph when there is no icon or an image fails to load.
 */
export function PageIconView({
  icon,
  size = 16
}: {
  icon?: PageIcon | null
  size?: number
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (icon?.type === 'emoji') {
    return (
      <span className="page-icon page-icon-emoji" style={{ fontSize: size - 2 }} aria-hidden="true">
        {icon.emoji}
      </span>
    )
  }
  const src = icon ? iconImageSrc(icon) : null
  if (src && src !== failedSrc) {
    return (
      <img
        className={`page-icon page-icon-img${icon?.type === 'native' ? ' page-icon-native' : ''}`}
        src={src}
        width={size}
        height={size}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
      />
    )
  }
  return <DocIcon size={size} />
}
