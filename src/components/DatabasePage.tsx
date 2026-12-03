import type { DatabaseView } from '@shared/types'
import { DatabaseTable, OpenInNotionLink } from './DatabaseTable'
import { TableIcon } from './PageIconView'

const mapPageUrl = (id: string) => `/?p=${id.replace(/-/g, '')}`

/**
 * Read-only database page: the title and icon, then the same `DatabaseTable` used for inline
 * databases. Rows open as pages; nothing here edits Notion.
 */
export default function DatabasePage({
  view,
  onOpenPage
}: {
  view: DatabaseView
  onOpenPage: (id: string) => void
}) {
  return (
    <div className="db-page">
      <h1 className="db-page-title">
        {view.icon ? (
          <span className="db-page-icon" aria-hidden="true">
            {view.icon}
          </span>
        ) : (
          <TableIcon className="db-page-icon-glyph" size={36} />
        )}
        <span>{view.title || (view.linked ? '关联视图' : '无标题')}</span>
      </h1>
      <p className="db-page-note muted">
        只读表格，显示全部行和列 · 不支持视图的筛选、排序、分组，也不支持看板、日历等布局。{' '}
        <OpenInNotionLink view={view} />
      </p>
      <DatabaseTable
        view={view}
        showTitle={false}
        mapPageUrl={mapPageUrl}
        onOpenPage={onOpenPage}
      />
    </div>
  )
}
