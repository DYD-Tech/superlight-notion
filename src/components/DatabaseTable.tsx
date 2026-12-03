import { useEffect, useRef, useState } from 'react'
import type { DatabasePropertySchema, DatabaseRow, DatabaseRowsPage, DatabaseView } from '@shared/types'
import { notionPageUrl } from '@shared/ids'
import { api } from '../api'
import {
  checkboxChecked,
  formatPropertyValue,
  isCheckboxProperty,
  rowTitle
} from '@shared/database'

/** Where "在 Notion 中打开" goes: the source database when known, else the block/database id. Built from ids we already have. */
export function databaseNotionUrl(view: Pick<DatabaseView, 'id' | 'sourceId'>): string {
  return notionPageUrl(view.sourceId || view.id)
}

export function OpenInNotionLink({ view }: { view: Pick<DatabaseView, 'id' | 'sourceId'> }) {
  return (
    <a className="db-open-link" href={databaseNotionUrl(view)} target="_blank" rel="noopener noreferrer">
      在 Notion 中打开
    </a>
  )
}

type FetchMoreRows = (databaseId: string, cursor: string) => Promise<DatabaseRowsPage>

export function DatabaseTable({
  view,
  mapPageUrl,
  onOpenPage,
  fetchMore = api.databaseRows,
  showTitle = true
}: {
  view?: DatabaseView
  mapPageUrl: (id: string) => string
  onOpenPage?: (id: string) => void
  /** One Notion request per call; defaults to the app's `/api/database/:id?cursor=` endpoint. */
  fetchMore?: FetchMoreRows
  /** The database page draws its own large title. */
  showTitle?: boolean
}) {
  const [extraRows, setExtraRows] = useState<DatabaseRow[]>([])
  const [cursor, setCursor] = useState<string | null>(view?.nextCursor ?? null)
  const [hasMore, setHasMore] = useState(Boolean(view?.hasMore && view?.nextCursor))
  const [loading, setLoading] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  const busy = useRef(false)

  // A different (or reloaded) database starts from its own first page again.
  useEffect(() => {
    setExtraRows([])
    setCursor(view?.nextCursor ?? null)
    setHasMore(Boolean(view?.hasMore && view?.nextCursor))
    setMoreError(null)
    busy.current = false
    setLoading(false)
  }, [view])

  if (!view) {
    return <div className="db-table-empty muted">正在加载数据库…</div>
  }
  if (view.error) {
    return (
      <div className="db-table-wrap">
        <div className="db-table-title">
          {showTitle && view.title ? (
            <span>
              {view.icon ? `${view.icon} ` : ''}
              {view.title}
            </span>
          ) : null}
          <OpenInNotionLink view={view} />
        </div>
        <div className="db-table-error" role="alert">
          {view.error === 'unreadable'
            ? '无法读取此数据库：它可能没有分享给当前连接，或已被删除。请在 Notion 中把它分享给集成后重试。'
            : '无法加载此数据库（无权限或已删除）'}
        </div>
      </div>
    )
  }

  const columns = view.properties
  const titleProp = columns.find((col) => col.type === 'title')
  const rows = extraRows.length ? [...view.rows, ...extraRows] : view.rows

  const loadMore = async () => {
    if (busy.current || !cursor) return
    busy.current = true
    setLoading(true)
    setMoreError(null)
    try {
      const page = await fetchMore(view.id, cursor)
      const seen = new Set(rows.map((row) => row.id))
      setExtraRows((prev) => [...prev, ...page.rows.filter((row) => !seen.has(row.id))])
      setCursor(page.nextCursor)
      setHasMore(Boolean(page.hasMore && page.nextCursor))
    } catch (err) {
      setMoreError(err instanceof Error ? err.message : '加载失败')
    } finally {
      busy.current = false
      setLoading(false)
    }
  }

  return (
    <div className="db-table-wrap">
      <div className="db-table-title">
        {showTitle ? (
          <>
            {view.icon ? <span className="db-table-icon">{view.icon}</span> : null}
            <span>{view.title || (view.linked ? '关联视图' : '无标题')}</span>
          </>
        ) : null}
        {view.linked ? <span className="db-table-tag muted">关联视图 · 显示原数据库的全部行和列</span> : null}
        <OpenInNotionLink view={view} />
      </div>
      <div className="db-table-scroll">
        <table className="db-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.id || col.name}>{col.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="db-table-empty" colSpan={Math.max(columns.length, 1)}>
                  没有条目
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  {columns.map((col) => (
                    <td key={col.id || col.name} className={cellClass(col, row.properties[col.name])}>
                      {renderCell(col, row, titleProp, mapPageUrl, onOpenPage)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {rows.length > 0 || hasMore ? (
        <div className="db-table-more muted">
          <span className="db-table-count">已显示 {rows.length} 行{hasMore ? '' : '（已到末尾）'}</span>
          {hasMore ? (
            <button type="button" className="db-more-btn" onClick={loadMore} disabled={loading}>
              {loading ? '加载中…' : moreError ? '重试加载更多' : '加载更多'}
            </button>
          ) : null}
          {moreError ? (
            <span className="db-more-error" role="alert">
              加载失败：{moreError}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function cellClass(col: DatabasePropertySchema, property: unknown): string {
  if (col.type === 'title') return 'db-cell-title'
  if (col.type === 'checkbox' || isCheckboxProperty(property)) return 'db-cell-check'
  if (col.type === 'select' || col.type === 'status' || col.type === 'multi_select') return 'db-cell-tag'
  return ''
}

function renderCell(
  col: DatabasePropertySchema,
  row: DatabaseView['rows'][number],
  titleProp: DatabasePropertySchema | undefined,
  mapPageUrl: (id: string) => string,
  onOpenPage?: (id: string) => void
) {
  const property = row.properties[col.name]
  if (col.type === 'checkbox' || isCheckboxProperty(property)) {
    return (
      <span className={checkboxChecked(property) ? 'db-check on' : 'db-check'} aria-hidden>
        {checkboxChecked(property) ? '☑' : '☐'}
      </span>
    )
  }
  if (col.type === 'select' || col.type === 'status') {
    const label = formatPropertyValue(property)
    return label ? <span className="db-tag">{label}</span> : null
  }
  if (col.type === 'multi_select') {
    const labels = formatPropertyValue(property)
      .split(', ')
      .filter(Boolean)
    return (
      <>
        {labels.map((label) => (
          <span key={label} className="db-tag">
            {label}
          </span>
        ))}
      </>
    )
  }
  const text = col.type === 'title' ? rowTitle(row, titleProp ? [titleProp] : []) : formatPropertyValue(property)
  if (col.type === 'title' || col === titleProp) {
    return (
      <a
        className="db-row-link"
        href={mapPageUrl(row.id)}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
          event.preventDefault()
          if (onOpenPage) onOpenPage(row.id)
          else {
            const url = new URL(window.location.href)
            url.searchParams.set('p', row.id.replace(/-/g, ''))
            window.history.pushState({ p: row.id }, '', url)
            window.dispatchEvent(new PopStateEvent('popstate'))
          }
        }}
      >
        {text}
      </a>
    )
  }
  if (col.type === 'url' && text) {
    return (
      <a href={text} target="_blank" rel="noreferrer" className="db-ext-link">
        {text}
      </a>
    )
  }
  return text
}
