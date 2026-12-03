import type { SearchPage } from '@shared/types'
import type { Crumb } from '../ancestors'
import { PageIconView } from './PageIconView'

/**
 * Single-line breadcrumb: ancestors (from the page list we already have) then the
 * current page with its icon. The current title comes from the loaded page so it
 * is right even when the sidebar list is filtered.
 */
export function Breadcrumb({
  trail,
  title,
  onSelect
}: {
  trail: Array<SearchPage | Crumb>
  title: string
  onSelect: (id: string, kind?: 'page' | 'database') => void
}) {
  const current = trail.length ? trail[trail.length - 1] : undefined
  const ancestors = trail.slice(0, -1)
  return (
    <nav className="breadcrumb" aria-label="页面路径">
      {ancestors.map((page) => (
        <span className="crumb-wrap" key={page.id}>
          <button
            type="button"
            className="crumb"
            onClick={() =>
              'kind' in page && page.kind === 'database' ? onSelect(page.id, 'database') : onSelect(page.id)
            }
            title={'kind' in page && page.kind === 'database' ? `${page.title}（数据库）` : page.title}
          >
            <PageIconView icon={page.icon} size={16} kind={'kind' in page ? page.kind : undefined} />
            <span className="crumb-text">{page.title || '无标题'}</span>
          </button>
          <span className="crumb-sep" aria-hidden="true">
            /
          </span>
        </span>
      ))}
      <span className="crumb current" aria-current="page" title={title}>
        <PageIconView icon={current?.icon} size={16} kind={current && 'kind' in current ? current.kind : undefined} />
        <span className="crumb-text">{title}</span>
      </span>
    </nav>
  )
}
