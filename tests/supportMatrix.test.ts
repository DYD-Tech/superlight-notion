import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ITEM_PREVIEW,
  OFFICIAL_BLOCK_TYPES,
  PAGE_VIEW_COMPONENT_ENTRIES,
  PREVIEW_KINDS,
  SUPPORT_GROUPS,
  SUPPORT_REASONS,
  SUPPORT_STATUSES,
  allSupportItems,
  officialBlockEntries,
  previewKind,
  supportItemById,
  type SupportStatus
} from '../shared/supportMatrix'

describe('supportMatrix', () => {
  it('uses only valid statuses and reasons, and unique ids', () => {
    const items = allSupportItems()
    expect(items.length).toBeGreaterThan(20)
    const ids = items.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const item of items) {
      expect(SUPPORT_STATUSES.includes(item.status)).toBe(true)
      if (item.reason) expect(SUPPORT_REASONS.includes(item.reason)).toBe(true)
      expect(item.label.trim().length).toBeGreaterThan(0)
      expect(item.note.trim().length).toBeGreaterThan(0)
      expect(['yes', 'partial', 'no']).toContain(item.render)
      expect(['yes', 'partial', 'no']).toContain(item.edit)
      expect(['yes', 'partial', 'no']).toContain(item.api)
      if (item.status === 'unsupported') {
        expect(item.render).toBe('no')
        expect(item.reason).toBeTruthy()
      }
      if (item.status === 'supported') expect(item.render).toBe('yes')
    }
    expect(SUPPORT_GROUPS.length).toBeGreaterThan(0)
  })

  it('has a row for every official Notion block type', () => {
    const rows = officialBlockEntries()
    expect(rows).toHaveLength(OFFICIAL_BLOCK_TYPES.length)
    for (const id of OFFICIAL_BLOCK_TYPES) {
      expect(supportItemById(id)?.id).toBe(id)
    }
  })

  it('has a matrix entry for every PageView component override that maps to a block', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/PageView.tsx'), 'utf8')
    const start = src.indexOf('const components = useMemo')
    const end = src.indexOf('[databases, mapPageUrl]')
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const block = src.slice(start, end)
    const keys = [...block.matchAll(/\b([A-Z][A-Za-z]+):/g)].map((m) => m[1])
    expect(new Set(keys)).toEqual(new Set(Object.keys(PAGE_VIEW_COMPONENT_ENTRIES)))
    for (const [name, id] of Object.entries(PAGE_VIEW_COMPONENT_ENTRIES)) {
      if (id) {
        expect(supportItemById(id), `${name} -> ${id}`).toBeTruthy()
      }
    }
  })

  it('gives every matrix row a native preview kind and keeps official blocks as their own entries', () => {
    const items = allSupportItems()
    expect(Object.keys(ITEM_PREVIEW).sort()).toEqual([...items.map((item) => item.id)].sort())
    for (const item of items) {
      expect(PREVIEW_KINDS.includes(previewKind(item.id))).toBe(true)
    }
    // Official block types stay one row each (not merged).
    const ids = new Set(items.map((item) => item.id))
    for (const type of OFFICIAL_BLOCK_TYPES) {
      expect(ids.has(type)).toBe(true)
    }
  })

  it('keeps status honest with render/edit: unsupported is not shown as readable', () => {
    const contradiction: string[] = []
    for (const item of allSupportItems()) {
      if (item.status === 'supported' && (item.render === 'no' || item.render === 'partial')) {
        contradiction.push(item.id)
      }
      if (item.status === 'partial' && item.render === 'no' && item.edit === 'no') {
        // partial must have something to show, unless it's an app feature with render yes
        contradiction.push(item.id)
      }
    }
    expect(contradiction).toEqual([])
  })
})

// Satisfy the type import so a typo in the module fails typecheck too.
const _status: SupportStatus = 'supported'
void _status
