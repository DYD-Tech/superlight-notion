import { useEffect, useRef, useState } from 'react'
import { pushAppView } from '../supportNav'

const POINTS = [
  ['🔗', '连接你的 Notion 工作区'],
  ['🗂', '在侧栏浏览页面和数据库'],
  ['✏️', '日常查看和简单编辑 Notion 内容'],
  ['🤖', '复杂编辑交给 AI']
] as const

export function GuidePanel({
  onClose,
  showChrome = true
}: {
  onClose: () => void
  showChrome?: boolean
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))

  useEffect(() => {
    const prev = document.activeElement
    if (showChrome) closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onClose()
    }
    const obs = new MutationObserver(() => {
      setDark(document.documentElement.classList.contains('dark'))
    })
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      obs.disconnect()
      if (prev instanceof HTMLElement) prev.focus()
    }
  }, [onClose, showChrome])

  return (
    <article
      className={`support-scope guide-scope notion${dark ? ' dark-mode' : ''}`}
      aria-labelledby="guide-title"
    >
      {showChrome ? (
        <div className="guide-chrome">
          <nav className="breadcrumb" aria-label="页面路径">
            <button type="button" className="crumb" onClick={onClose}>
              首页
            </button>
            <span className="crumb-sep" aria-hidden="true">
              /
            </span>
            <span className="crumb current" aria-current="page">
              使用说明
            </span>
          </nav>
          <button ref={closeRef} type="button" className="support-scope-close" onClick={onClose}>
            关闭
          </button>
        </div>
      ) : null}
      <div className="guide-page-icon" aria-hidden="true">
        📖
      </div>
      <h1 id="guide-title" className="support-scope-title">
        使用说明
      </h1>
      <p className="support-scope-lead guide-intro">
        Notion 官网加上插件会占很多内存。Superlight Notion 不是另一个笔记应用，而是用更省内存的方式打开你原本的 Notion——数据、内容和编辑都还在 Notion 里，只是渲染层更轻。用它查看和简单编辑 Notion 内容，复杂编辑交给 AI。
      </p>
      <aside className="guide-callout">
        <p className="guide-callout-title">更推荐的方式：结合外部 AI 使用</p>
        <p>
          很多 AI 工具都可以连接 Notion，较复杂的内容修改或页面设计可以直接让 AI 来完成。
        </p>
      </aside>
      <ul className="guide-card">
        {POINTS.map(([icon, text]) => (
          <li key={text}>
            <span className="guide-card-icon" aria-hidden="true">
              {icon}
            </span>{' '}
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <p className="guide-more">
        想知道哪些块能用？
        <a
          href="?view=support"
          onClick={(event) => {
            event.preventDefault()
            pushAppView('support')
          }}
        >
          查看支持范围
        </a>
      </p>
    </article>
  )
}

export default GuidePanel
