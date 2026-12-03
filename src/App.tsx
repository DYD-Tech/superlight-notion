import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ExtendedRecordMap } from 'notion-types'
import { toUuid } from '@shared/ids'
import type { DatabaseView, SearchPage } from '@shared/types'
import { api, ApiError } from './api'
import { relabelLastAction } from './metrics'
import type { DatabasePagePayload, PagePayload } from './api'
import { LoginForm } from './components/LoginForm'
import { PageView } from './components/PageView'
import { SaveStatus } from './components/SaveStatus'
import { RequestMeter } from './components/RequestMeter'
import { Breadcrumb } from './components/Breadcrumb'
import { Sidebar } from './components/Sidebar'
import { useBreadcrumbTrail } from './useBreadcrumbTrail'
import type { SaveStatus as Status } from './editor/saveQueue'
import { pushAppView, viewFromUrl, type AppView } from './supportNav'

const SupportScopePanel = lazy(() => import('./components/SupportScopePanel'))
const GuidePanel = lazy(() => import('./components/GuidePanel'))
const DatabasePage = lazy(() => import('./components/DatabasePage'))

type PageKind = 'page' | 'database'

const SEARCH_DEBOUNCE_MS = 250

function pageIdFromUrl(): string | null {
  const p = new URLSearchParams(window.location.search).get('p')
  return p ? toUuid(p) : null
}

/** `?p=<id>&k=db` is a database page; anything else is an ordinary page. */
function kindFromUrl(): PageKind {
  return new URLSearchParams(window.location.search).get('k') === 'db' ? 'database' : 'page'
}

function oauthErrorFromUrl(): string | null {
  const code = new URLSearchParams(window.location.search).get('oauth_error')
  if (!code) return null
  if (code === 'state') return '登录校验失败，请再试一次。'
  if (code === 'access_denied') return '你取消了 Notion 授权。'
  if (code === 'exchange') return '无法完成 Notion 授权，请重试。'
  return 'Notion 授权失败，请重试。'
}

function stripOAuthErrorFromUrl() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('oauth_error')) return
  url.searchParams.delete('oauth_error')
  window.history.replaceState(window.history.state, '', url)
}

export default function App() {
  const [auth, setAuth] = useState<'loading' | 'login' | 'ok'>('loading')
  const [rootPageId, setRootPageId] = useState<string | null>(null)
  const [workspaceName, setWorkspaceName] = useState<string | null>(null)
  const [authMode, setAuthMode] = useState<'oauth' | 'password' | null>(null)
  const [oauthEnabled, setOauthEnabled] = useState(false)
  const [passwordEnabled, setPasswordEnabled] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(() => oauthErrorFromUrl())
  const [pages, setPages] = useState<SearchPage[]>([])
  /** Unfiltered sidebar list; the breadcrumb must not change while the user types a search. */
  const [allPages, setAllPages] = useState<SearchPage[]>([])
  const [query, setQuery] = useState('')
  /** The query the server is asked about: settles 250 ms after typing stops (one search per settled query). */
  const [searchQuery, setSearchQuery] = useState('')
  const [pageId, setPageId] = useState<string | null>(pageIdFromUrl)
  const [pageKind, setPageKind] = useState<PageKind>(() => (pageIdFromUrl() ? kindFromUrl() : 'page'))
  const [payload, setPayload] = useState<PagePayload | null>(null)
  const [dbPayload, setDbPayload] = useState<DatabasePagePayload | null>(null)
  /** `kind:id` that a caller is already loading, so the pageId effect does not load it a second time. */
  const loadingKey = useRef<string | null>(null)
  const [recordMap, setRecordMap] = useState<ExtendedRecordMap | null>(null)
  const [blockTimes, setBlockTimes] = useState<Record<string, string>>({})
  const [lazyBlockIds, setLazyBlockIds] = useState<string[]>([])
  const [databases, setDatabases] = useState<Record<string, DatabaseView>>({})
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [statusMsg, setStatusMsg] = useState<string | undefined>()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() =>
    window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  )
  const [loadingPage, setLoadingPage] = useState(false)
  const [panel, setPanel] = useState<AppView>(() => viewFromUrl())

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
  }, [darkMode])

  const boot = useCallback(async () => {
    try {
      const me = await api.me()
      setOauthEnabled(me.oauthEnabled)
      setPasswordEnabled(me.passwordEnabled)
      if (!me.ok) {
        setAuth('login')
        setAuthMode(null)
        setWorkspaceName(null)
        return me
      }
      setRootPageId(me.rootPageId ?? null)
      setWorkspaceName(me.workspaceName ?? null)
      setAuthMode(me.mode ?? null)
      setAuth('ok')
      stripOAuthErrorFromUrl()
      return me
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 503)) {
        setAuth('login')
        if (err.status === 503) setLoginError(err.message)
        return null
      }
      setLoginError(err instanceof Error ? err.message : '无法连接')
      setAuth('login')
      return null
    }
  }, [])

  useEffect(() => {
    void boot()
  }, [boot])

  useEffect(() => {
    if (!query) {
      setSearchQuery('')
      return
    }
    const timer = window.setTimeout(() => setSearchQuery(query), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (auth !== 'ok') return
    let cancelled = false
    void api
      .search(searchQuery)
      .then((res) => {
        if (cancelled) return
        setPages(res.pages)
        if (!searchQuery) setAllPages(res.pages)
        setRootPageId(res.rootPageId)
        setPageId((cur) => cur || res.rootPageId)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : '搜索失败')
      })
    return () => {
      cancelled = true
    }
  }, [auth, searchQuery])

  const applyDatabase = useCallback((data: DatabasePagePayload, replaceUrl: boolean) => {
    const id = toUuid(data.databaseId) ?? data.databaseId
    loadingKey.current = `database:${id}`
    setDbPayload(data)
    setPageKind('database')
    setPageId(id)
    if (data.view.title) relabelLastAction(data.view.title)
    if (replaceUrl) {
      const url = new URL(window.location.href)
      url.searchParams.set('p', id.replace(/-/g, ''))
      url.searchParams.set('k', 'db')
      window.history.pushState({ p: id, k: 'db' }, '', url)
    }
  }, [])

  const loadDatabase = useCallback(
    async (id: string, replaceUrl = true) => {
      loadingKey.current = `database:${id}`
      setLoadingPage(true)
      setError(null)
      try {
        applyDatabase(await api.database(id), replaceUrl)
      } catch (err) {
        setError(err instanceof Error ? err.message : '无法打开数据库')
      } finally {
        setLoadingPage(false)
      }
    },
    [applyDatabase]
  )

  const loadPage = useCallback(
    async (id: string, replaceUrl = true) => {
      loadingKey.current = `page:${id}`
      setLoadingPage(true)
      setError(null)
      try {
        const data = await api.page(id)
        setPayload(data)
        setRecordMap(data.recordMap)
        setBlockTimes(collectTimes(data))
        setLazyBlockIds(data.lazyBlockIds ?? [])
        setDatabases(data.databases ?? {})
        setPageKind('page')
        setPageId(data.pageId)
        const title = pageTitleFromMap(data.recordMap, data.pageId)
        if (title) relabelLastAction(title)
        if (replaceUrl) {
          const url = new URL(window.location.href)
          url.searchParams.set('p', data.pageId.replace(/-/g, ''))
          url.searchParams.delete('k')
          window.history.pushState({ p: data.pageId }, '', url)
        }
      } catch (err) {
        // A database id is not a page: before giving up, try it as a database (2 extra requests, once).
        if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
          try {
            const db = await api.database(id)
            if (!db.view.error) {
              applyDatabase(db, replaceUrl)
              return
            }
          } catch {
            // fall through to the original page error
          }
        }
        setError(err instanceof Error ? err.message : '无法打开页面')
      } finally {
        setLoadingPage(false)
      }
    },
    [applyDatabase]
  )

  useEffect(() => {
    if (auth !== 'ok' || !pageId) return
    if (loadingKey.current === `${pageKind}:${pageId}`) return
    void (pageKind === 'database' ? loadDatabase(pageId, false) : loadPage(pageId, false))
  }, [auth, pageId, pageKind, loadPage, loadDatabase])

  useEffect(() => {
    const onPop = () => {
      setPanel(viewFromUrl())
      const id = pageIdFromUrl()
      if (id) {
        loadingKey.current = null
        setPageKind(kindFromUrl())
        setPageId(id)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const openPanel = useCallback((view: Exclude<AppView, null>) => {
    if (viewFromUrl() !== view) pushAppView(view)
    else setPanel(view)
  }, [])

  const closePanel = useCallback(() => {
    if (viewFromUrl()) pushAppView(null)
    else setPanel(null)
  }, [])

  const onSelect = (id: string, kind: PageKind = 'page') => {
    const uuid = toUuid(id)
    if (!uuid) return
    setSidebarOpen(false)
    if (viewFromUrl()) pushAppView(null)
    else setPanel(null)
    setPageKind(kind)
    setPageId(uuid)
    void (kind === 'database' ? loadDatabase(uuid, true) : loadPage(uuid, true))
  }

  const refresh = useCallback(() => {
    if (!pageId) return
    void (pageKind === 'database' ? loadDatabase(pageId, false) : loadPage(pageId, false))
  }, [pageId, pageKind, loadPage, loadDatabase])

  const dbReady = Boolean(
    pageKind === 'database' &&
      pageId &&
      dbPayload &&
      dbPayload.databaseId.replace(/-/g, '') === pageId.replace(/-/g, '')
  )

  const title = useMemo(() => {
    if (pageKind === 'database') return (dbReady && dbPayload?.view.title) || 'superlight-notion'
    if (!recordMap || !pageId) return 'superlight-notion'
    const wrap = recordMap.block[pageId] as
      | { value?: { properties?: { title?: Array<[string]> } } }
      | undefined
    const t = wrap?.value?.properties?.title?.map((x) => x[0]).join('') || 'superlight-notion'
    return t
  }, [recordMap, pageId, pageKind, dbReady, dbPayload])

  useEffect(() => {
    document.title = panel === 'support' ? '支持范围' : panel === 'guide' ? '使用说明' : title
  }, [title, panel])

  const trail = useBreadcrumbTrail({
    pages: allPages,
    pageId,
    title,
    pageKind,
    pageIcon: dbReady && dbPayload?.view.icon ? { type: 'emoji', emoji: dbPayload.view.icon } : null,
    pageParent:
      pageKind === 'database'
        ? dbReady
          ? (dbPayload?.parentRef ?? null)
          : undefined
        : payload && payload.pageId === pageId
          ? (payload.parentRef ?? null)
          : undefined,
    ready:
      (pageKind === 'database' ? dbReady : Boolean(payload && payload.pageId === pageId)) && !loadingPage
  })

  const logout = useCallback(() => {
    void api.logout().then(() => {
      setAuth('login')
      setAuthMode(null)
      setWorkspaceName(null)
      setPayload(null)
      setRecordMap(null)
      setDatabases({})
    })
  }, [])

  if (auth === 'loading') {
    return <div className="centered muted">加载中…</div>
  }

  if (auth === 'login') {
    if (panel === 'guide') {
      return (
        <div className="login-shell">
          <Suspense fallback={<div className="centered muted">正在打开使用说明…</div>}>
            <GuidePanel onClose={closePanel} />
          </Suspense>
        </div>
      )
    }
    return (
      <LoginForm
        oauthEnabled={oauthEnabled}
        passwordEnabled={passwordEnabled}
        errorMessage={loginError}
        onLogin={async (password) => {
          await api.login(password)
          setLoginError(null)
          setError(null)
          await boot()
        }}
        onOpenGuide={() => openPanel('guide')}
      />
    )
  }

  return (
    <div className="app">
      <Sidebar
        pages={pages}
        currentId={pageId}
        query={query}
        onQuery={setQuery}
        onSelect={onSelect}
        open={sidebarOpen}
        onToggle={() => setSidebarOpen((v) => !v)}
        showReauth={authMode === 'oauth'}
        workspaceName={workspaceName}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((v) => !v)}
        onLogout={logout}
        onOpenSupport={() => openPanel('support')}
        onOpenGuide={() => openPanel('guide')}
      />
      <div className="main">
        <header className="topbar">
          {panel ? (
            <nav className="breadcrumb" aria-label="页面路径">
              <button type="button" className="crumb" onClick={closePanel}>
                首页
              </button>
              <span className="crumb-sep" aria-hidden="true">
                /
              </span>
              <span className="crumb current" aria-current="page">
                {panel === 'guide' ? '使用说明' : '支持范围'}
              </span>
            </nav>
          ) : (
            <Breadcrumb trail={trail} title={title} onSelect={onSelect} />
          )}
          <div className="topbar-actions">
            {panel === 'guide' ? (
              <button type="button" className="support-scope-close" onClick={closePanel}>
                关闭
              </button>
            ) : panel ? null : (
              <>
                <SaveStatus status={status} message={statusMsg} />
                {pageId ? (
                  <a
                    className="open-notion"
                    href={`https://www.notion.so/${pageId.replace(/-/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    在 Notion 中打开
                  </a>
                ) : null}
              </>
            )}
          </div>
        </header>
        {error ? (
          <div className="banner error">
            {error}{' '}
            <button type="button" onClick={refresh}>
              刷新
            </button>
          </div>
        ) : null}
        {panel === 'support' ? (
          <Suspense fallback={<div className="centered muted">正在打开支持范围…</div>}>
            <SupportScopePanel onClose={closePanel} />
          </Suspense>
        ) : panel === 'guide' ? (
          <Suspense fallback={<div className="centered muted">正在打开使用说明…</div>}>
            <GuidePanel onClose={closePanel} showChrome={false} />
          </Suspense>
        ) : (
          <>
            {loadingPage && (pageKind === 'database' ? !dbReady : !recordMap) ? (
              <div className="centered muted">{pageKind === 'database' ? '正在打开数据库…' : '正在打开页面…'}</div>
            ) : null}
            {pageKind === 'database' && dbReady && dbPayload ? (
              <Suspense fallback={<div className="centered muted">正在打开数据库…</div>}>
                <DatabasePage view={dbPayload.view} onOpenPage={(id) => onSelect(id)} />
              </Suspense>
            ) : pageKind === 'page' && recordMap && pageId ? (
              <PageView
                pageId={pageId}
                recordMap={recordMap}
                rootPageId={rootPageId}
                darkMode={darkMode}
                blockTimes={blockTimes}
                lazyBlockIds={lazyBlockIds}
                databases={databases}
                onRecordMap={setRecordMap}
                onBlockTimes={(times) => setBlockTimes((prev) => ({ ...prev, ...times }))}
                onLazyBlockIds={(ids) => setLazyBlockIds((prev) => Array.from(new Set([...prev, ...ids])))}
                onDatabases={(incoming) => setDatabases((prev) => ({ ...prev, ...incoming }))}
                onStatus={(s, m) => {
                  setStatus(s)
                  setStatusMsg(m)
                }}
                onNeedRefresh={refresh}
              />
            ) : (
              !loadingPage && <div className="centered muted">选择左侧的一个页面开始阅读。</div>
            )}
          </>
        )}
        {payload && loadingPage ? <div className="progress-bar" /> : null}
        <RequestMeter />
      </div>
    </div>
  )
}

function collectTimes(data: PagePayload): Record<string, string> {
  const times: Record<string, string> = {}
  const raw = (data.recordMap as unknown as { raw?: { page?: { last_edited_time?: string; id?: string }; block?: { last_edited_time?: string; id?: string }; children?: Array<{ id: string; last_edited_time?: string }> } }).raw
  if (raw?.page?.last_edited_time && raw.page.id) times[raw.page.id] = raw.page.last_edited_time
  if (raw?.block?.last_edited_time && raw.block.id) times[raw.block.id] = raw.block.last_edited_time
  if (Array.isArray(raw?.children)) {
    for (const c of raw.children) {
      if (c.last_edited_time) times[c.id] = c.last_edited_time
    }
  }
  if (data.lastEditedTime && data.pageId) times[data.pageId] = data.lastEditedTime
  for (const [id, wrap] of Object.entries(data.recordMap.block || {})) {
    const t = (wrap as { value?: { last_edited_time?: string | number } }).value?.last_edited_time
    if (typeof t === 'string' && t.includes('T')) times[id] = t
  }
  return times
}

function pageTitleFromMap(recordMap: ExtendedRecordMap, pageId: string): string | null {
  const wrap = recordMap.block[pageId] as
    | { value?: { properties?: { title?: Array<[string]> } } }
    | undefined
  const title = wrap?.value?.properties?.title?.map((x) => x[0]).join('')
  return title || null
}
