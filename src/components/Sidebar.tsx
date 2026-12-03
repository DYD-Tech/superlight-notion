import { useEffect, useMemo, useRef, useState } from 'react'
import type { SearchPage } from '@shared/types'
import { notionPageUrl } from '@shared/ids'
import {
  buildPageTree,
  collectExpandIds,
  compactId,
  type PageTreeNode
} from '../pageTree'
import { PageIconView } from './PageIconView'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '')

export function Sidebar({
  pages,
  currentId,
  query,
  onQuery,
  onSelect,
  open,
  onToggle,
  showReauth,
  workspaceName,
  darkMode,
  onToggleTheme,
  onLogout,
  onOpenSupport,
  onOpenGuide
}: {
  pages: SearchPage[]
  currentId: string | null
  query: string
  onQuery: (q: string) => void
  onSelect: (id: string, kind?: 'page' | 'database') => void
  open: boolean
  onToggle: () => void
  showReauth?: boolean
  workspaceName?: string | null
  darkMode?: boolean
  onToggleTheme?: () => void
  onLogout?: () => void
  onOpenSupport?: () => void
  onOpenGuide?: () => void
}) {
  const tree = useMemo(() => buildPageTree(pages), [pages])
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const extra = collectExpandIds(pages, currentId, Boolean(query.trim()))
    setExpanded((prev) => {
      const next = new Set(prev)
      for (const id of extra) next.add(id)
      return next
    })
  }, [pages, currentId, query])

  // Ctrl/Cmd+K focuses search. The block editor owns Ctrl/Cmd+K (insert link) while a block is being edited.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      if (e.defaultPrevented) return
      const target = e.target as HTMLElement | null
      if (target?.isContentEditable || target?.closest?.('[contenteditable="true"]')) return
      e.preventDefault()
      if (window.matchMedia?.('(max-width: 800px)').matches && !open) onToggle()
      searchRef.current?.focus()
      searchRef.current?.select()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onToggle])

  function toggle(id: string) {
    const key = compactId(id)
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const searching = Boolean(query.trim())
  const initial = (workspaceName || 'N').trim().charAt(0).toUpperCase() || 'N'

  return (
    <>
      <button type="button" className="sidebar-toggle" onClick={onToggle} aria-label="切换页面列表">
        菜单
      </button>
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-head">
          <label className="sidebar-search">
            <SearchIcon />
            <input
              ref={searchRef}
              type="search"
              placeholder="搜索页面"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (query) onQuery('')
                  else (e.target as HTMLInputElement).blur()
                }
              }}
              aria-label="搜索页面"
              aria-keyshortcuts="Control+K Meta+K"
            />
            <kbd className="sidebar-kbd" aria-hidden="true">
              {IS_MAC ? '⌘K' : 'Ctrl K'}
            </kbd>
          </label>
        </div>
        <div className="sidebar-heading">{searching ? '搜索结果' : '页面'}</div>
        <nav className="sidebar-list" aria-label="页面列表">
          {pages.length === 0 ? (
            <div className="sidebar-empty">没有找到页面</div>
          ) : (
            tree.map((node) => (
              <TreeBranch
                key={node.page.id}
                node={node}
                level={0}
                currentId={currentId}
                expanded={expanded}
                onToggle={toggle}
                onSelect={onSelect}
              />
            ))
          )}
        </nav>
        <div className="sidebar-footer">
          <div className="workspace-chip" title={workspaceName || undefined}>
            <span className="workspace-avatar" aria-hidden="true">
              {initial}
            </span>
            <span className="workspace-label">{workspaceName || 'Notion'}</span>
          </div>
          <div className="sidebar-footer-actions">
            {onOpenGuide ? (
              <button type="button" className="footer-btn" onClick={onOpenGuide} title="使用说明">
                <GuideIcon />
                使用说明
              </button>
            ) : null}
            {onOpenSupport ? (
              <button type="button" className="footer-btn" onClick={onOpenSupport} title="查看支持范围">
                <ScopeIcon />
                支持范围
              </button>
            ) : null}
            {showReauth ? (
              <a className="footer-btn" href="/api/oauth/start" title="授权更多页面">
                授权更多
              </a>
            ) : null}
            {onToggleTheme ? (
              <button type="button" className="footer-btn" onClick={onToggleTheme}>
                {darkMode ? '浅色' : '深色'}
              </button>
            ) : null}
            {onLogout ? (
              <button type="button" className="footer-btn" onClick={onLogout}>
                退出
              </button>
            ) : null}
          </div>
        </div>
      </aside>
    </>
  )
}

function TreeBranch({
  node,
  level,
  currentId,
  expanded,
  onToggle,
  onSelect
}: {
  node: PageTreeNode
  level: number
  currentId: string | null
  expanded: Set<string>
  onToggle: (id: string) => void
  onSelect: (id: string, kind?: 'page' | 'database') => void
}) {
  const { page, children } = node
  const key = compactId(page.id)
  const active = currentId != null && key === compactId(currentId)
  const hasChildren = children.length > 0
  const isOpen = hasChildren && expanded.has(key)
  const pad = 8 + level * 16

  return (
    <div className="tree-branch">
      <div className={`tree-row${active ? ' active' : ''}`} style={{ paddingLeft: pad }}>
        {hasChildren ? (
          <button
            type="button"
            className="tree-chevron"
            aria-label={isOpen ? '折叠' : '展开'}
            aria-expanded={isOpen}
            onClick={(e) => {
              e.stopPropagation()
              onToggle(page.id)
            }}
          >
            <Chevron open={isOpen} />
          </button>
        ) : (
          <span className="tree-chevron spacer" aria-hidden="true" />
        )}
        <button
          type="button"
          className="tree-page"
          onClick={() => (page.kind === 'database' ? onSelect(page.id, 'database') : onSelect(page.id))}
        >
          <PageIconView icon={page.icon} kind={page.kind} />
          <span className="tree-title">{page.title || '无标题'}</span>
        </button>
        <a
          className="tree-open"
          href={notionPageUrl(page.id)}
          target="_blank"
          rel="noreferrer"
          title="在 Notion 中打开"
          aria-label="在 Notion 中打开"
        >
          <OpenIcon />
        </a>
      </div>
      {isOpen
        ? children.map((child) => (
            <TreeBranch
              key={child.page.id}
              node={child}
              level={level + 1}
              currentId={currentId}
              expanded={expanded}
              onToggle={onToggle}
              onSelect={onSelect}
            />
          ))
        : null}
    </div>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`tree-chevron-icon${open ? ' open' : ''}`}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
    >
      <path
        d="M6 4.5l4 3.5-4 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function GuideIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path
        d="M4 2.5h6.2L12.5 5v8.5H4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M10.2 2.5V5H12.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M6 7.5h4M6 10h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

function ScopeIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <rect x="2.5" y="3" width="11" height="2.2" rx="0.6" fill="currentColor" />
      <rect x="2.5" y="7" width="11" height="2.2" rx="0.6" fill="currentColor" opacity="0.75" />
      <rect x="2.5" y="11" width="7.5" height="2.2" rx="0.6" fill="currentColor" opacity="0.5" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg className="sidebar-search-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

function OpenIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        d="M9 3h4v4M13 3L7.5 8.5M11 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
