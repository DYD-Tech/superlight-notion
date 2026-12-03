import type { PageIcon } from './icons'

/** Where a page/database/block says its parent lives. Enough to climb one step. */
export interface AncestorRef {
  type: 'page' | 'database' | 'data_source' | 'block'
  id: string
}

/** One resolved hop on the way up. Block hops carry no title and are not shown as crumbs. */
export interface AncestorNode {
  id: string
  kind: 'page' | 'database' | 'data_source' | 'block'
  title: string
  icon?: PageIcon | null
  /** Next hop up, or null at the workspace (or when Notion gives no usable parent). */
  parent: AncestorRef | null
  /** The integration cannot read it (404/403) — the climb stops here. */
  unreachable?: boolean
}

export interface AncestorsRequest {
  start: AncestorRef
  /** Page ids already in the sidebar list; the climb stops before fetching any of them. */
  known?: string[]
  max?: number
}

export interface AncestorsResponse {
  /** Climb order: nearest ancestor first. */
  nodes: AncestorNode[]
  /** Set when the climb stopped because the next page is already in the client's list. */
  reachedId: string | null
  /** True when the depth cap, a loop, or an unreadable ancestor ended the climb early. */
  truncated: boolean
}

export const ANCESTOR_MAX_HOPS = 8
export const ANCESTOR_KNOWN_MAX = 500

interface NotionParent {
  type?: string
  page_id?: string
  block_id?: string
  database_id?: string
  data_source_id?: string
}

/** Map Notion's `parent` object to a ref we can climb (null for workspace / unknown). */
export function parentRefFromNotion(parent: NotionParent | null | undefined): AncestorRef | null {
  if (!parent) return null
  switch (parent.type) {
    case 'page_id':
      return parent.page_id ? { type: 'page', id: parent.page_id } : null
    case 'database_id':
      return parent.database_id ? { type: 'database', id: parent.database_id } : null
    case 'data_source_id':
      return parent.data_source_id ? { type: 'data_source', id: parent.data_source_id } : null
    case 'block_id':
      return parent.block_id ? { type: 'block', id: parent.block_id } : null
    default:
      return null
  }
}
