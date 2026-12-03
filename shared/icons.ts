/**
 * Page icons as returned by Notion's own `page.icon` field (already part of
 * POST /v1/search and pages.retrieve). Normalising here means the sidebar
 * needs no extra Notion API calls.
 */
export type PageIcon =
  | { type: 'emoji'; emoji: string }
  | { type: 'image'; source: 'file' | 'external' | 'custom_emoji'; url: string }
  | { type: 'native'; name: string; color: string }

const EMOJI_MAX_LENGTH = 32
const NATIVE_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/i
const NATIVE_COLOR = /^[a-z]{1,16}$/i

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/** Convert a raw Notion icon object into a small, safe structure (or null). */
export function normalizePageIcon(raw: unknown): PageIcon | null {
  if (!raw || typeof raw !== 'object') return null
  const icon = raw as Record<string, unknown>
  switch (icon.type) {
    case 'emoji': {
      const emoji = icon.emoji
      if (typeof emoji === 'string' && emoji && emoji.length <= EMOJI_MAX_LENGTH) {
        return { type: 'emoji', emoji }
      }
      return null
    }
    case 'external': {
      const url = httpsUrl((icon.external as { url?: unknown } | undefined)?.url)
      return url ? { type: 'image', source: 'external', url } : null
    }
    case 'file': {
      const url = httpsUrl((icon.file as { url?: unknown } | undefined)?.url)
      return url ? { type: 'image', source: 'file', url } : null
    }
    case 'custom_emoji': {
      const url = httpsUrl((icon.custom_emoji as { url?: unknown } | undefined)?.url)
      return url ? { type: 'image', source: 'custom_emoji', url } : null
    }
    case 'icon': {
      const native = icon.icon as { name?: unknown; color?: unknown } | undefined
      const name = native?.name
      const color = native?.color ?? 'gray'
      if (
        typeof name === 'string' &&
        typeof color === 'string' &&
        NATIVE_NAME.test(name) &&
        NATIVE_COLOR.test(color)
      ) {
        return { type: 'native', name: name.toLowerCase(), color: color.toLowerCase() }
      }
      return null
    }
    default:
      return null
  }
}
