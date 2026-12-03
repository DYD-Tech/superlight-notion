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
  onSelect: (id: string) => void
}) {
  const current = trail.length ? trail[trail.length - 1] : undefined
  const ancestors = trail.slice(0, -1)
  return (
    <nav className="breadcrumb" aria-label="页面路径">
      {ancestors.map((page) => (
        <span className="crumb-wrap" key={page.id}>
          {'kind' in page && page.kind === 'database' ? (
            // The app renders pages, not database pages, so a database crumb is a label only.
            <span className="crumb static" title={`${page.title}（数据库）`}>
              <PageIconView icon={page.icon} size={16} />
              <span className="crumb-text">{page.title || '无标题'}</span>
            </span>
          ) : (
            <button type="button" className="crumb" onClick={() => onSelect(page.id)} title={page.title}>
              <PageIconView icon={page.icon} size={16} />
              <span className="crumb-text">{page.title || '无标题'}</span>
            </button>
          )}
          <span className="crumb-sep" aria-hidden="true">
            /
          </span>
        </span>
      ))}
      <span className="crumb current" aria-current="page" title={title}>
        <PageIconView icon={current?.icon} size={16} />
        <span className="crumb-text">{title}</span>
      </span>
    </nav>
  )
}
