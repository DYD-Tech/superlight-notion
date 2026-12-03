import { useEffect, useRef, useState } from 'react'
import {
  REASON_LABEL,
  STATUS_ICON,
  STATUS_LABEL,
  SUPPORT_GROUPS,
  previewKind,
  type PreviewKind,
  type SupportGroup,
  type SupportItem,
  type SupportStatus
} from '@shared/supportMatrix'
import { pushAppView } from '../supportNav'

const HEADING_COLORS = [
  'blue_background',
  'yellow_background',
  'orange_background',
  'teal_background',
  'purple_background',
  'pink_background',
  'gray_background',
  'brown_background'
] as const

export function SupportScopePanel({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))

  useEffect(() => {
    const prev = document.activeElement
    closeRef.current?.focus()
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
  }, [onClose])

  return (
    <article
      className={`support-scope notion${dark ? ' dark-mode' : ''}`}
      aria-labelledby="support-scope-title"
    >
      <div className="support-scope-head">
        <h1 id="support-scope-title" className="support-scope-title">
          支持范围
        </h1>
        <button ref={closeRef} type="button" className="support-scope-close" onClick={onClose}>
          关闭
        </button>
      </div>
      <p className="support-scope-lead">
        Superlight 对照官方 Notion 的能力一览。每种块都按官方样式展示，方便一眼认出。本页数据写在前端，打开时
        <strong>不会</strong>请求 Notion API。也可先看
        <a
          href="?view=guide"
          onClick={(event) => {
            event.preventDefault()
            pushAppView('guide')
          }}
        >
          使用说明
        </a>
        。
      </p>
      <p className="support-scope-legend" aria-label="图例">
        <span>
          <i aria-hidden="true">{STATUS_ICON.supported}</i> {STATUS_LABEL.supported}
        </span>
        <span>
          <i aria-hidden="true">{STATUS_ICON.partial}</i> {STATUS_LABEL.partial}
        </span>
        <span>
          <i aria-hidden="true">{STATUS_ICON.unsupported}</i> {STATUS_LABEL.unsupported}
        </span>
      </p>
      {SUPPORT_GROUPS.map((group, index) => (
        <GroupSection
          key={group.id}
          group={group}
          color={HEADING_COLORS[index % HEADING_COLORS.length] ?? 'gray_background'}
        />
      ))}
    </article>
  )
}

function GroupSection({ group, color }: { group: SupportGroup; color: string }) {
  const supported = group.items.filter((item) => item.status === 'supported')
  const partial = group.items.filter((item) => item.status === 'partial')
  const unsupported = group.items.filter((item) => item.status === 'unsupported')
  return (
    <section className="support-group" aria-labelledby={`support-group-${group.id}`}>
      <h2 id={`support-group-${group.id}`} className={`notion-h notion-h2 notion-${color} support-scope-h`}>
        {group.title}
      </h2>
      {group.intro ? <p className="support-group-intro">{group.intro}</p> : null}
      <div className="support-cols">
        <Column title="支持" items={supported} empty="这一组里没有完全支持的项。" />
        <Column title="部分支持" items={partial} empty="这一组里没有部分支持的项。" />
        <Column title="不支持" items={unsupported} empty="这一组里没有不支持的项。" />
      </div>
    </section>
  )
}

function Column({ title, items, empty }: { title: string; items: SupportItem[]; empty: string }) {
  return (
    <div className="support-col">
      <h3 className="support-col-label">{title}</h3>
      {items.length === 0 ? (
        <p className="support-col-empty">{empty}</p>
      ) : (
        <ul className="support-card-list">
          {items.map((item) => (
            <li key={item.id}>
              <ItemCard item={item} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ItemCard({ item }: { item: SupportItem }) {
  const status: SupportStatus = item.status
  return (
    <div className={`support-card status-${status}`}>
      <div className="support-card-kicker">
        <span className="support-card-icon" aria-hidden="true">
          {STATUS_ICON[status]}
        </span>
        <span className="support-card-status">{STATUS_LABEL[status]}</span>
      </div>
      <div className="support-card-sample">{renderSample(item)}</div>
      <p className="support-card-note">{item.note}</p>
      <p className="support-card-meta">
        阅读 {cap(item.render)} · 编辑 {cap(item.edit)} · 官方 API {cap(item.api)}
        {item.reason ? ` · ${REASON_LABEL[item.reason]}` : ''}
        {item.requests ? ` · 请求：${item.requests}` : ''}
      </p>
    </div>
  )
}

function renderSample(item: SupportItem) {
  const kind: PreviewKind = previewKind(item.id)
  const label = item.label
  switch (kind) {
    case 'heading1':
      return <div className="notion-h notion-h1">{label}</div>
    case 'heading2':
      return <div className="notion-h notion-h2">{label}</div>
    case 'heading3':
      return <div className="notion-h notion-h3">{label}</div>
    case 'heading4':
      return <div className="notion-h notion-h4">{label}</div>
    case 'paragraph':
      return <div className="notion-text">{label}</div>
    case 'quote':
      return <blockquote className="notion-quote">{label}</blockquote>
    case 'callout':
      return (
        <div className="notion-callout notion-blue_background">
          <span className="notion-page-icon-inline" aria-hidden="true">
            💡
          </span>
          <div className="notion-callout-text">{label}</div>
        </div>
      )
    case 'code':
      return (
        <pre className="notion-code">
          <code>{label}</code>
        </pre>
      )
    case 'divider':
      return (
        <div>
          <div className="notion-text">{label}</div>
          <hr className="notion-hr" />
        </div>
      )
    case 'bulleted':
      return (
        <ul className="notion-list notion-list-disc">
          <li>{label}</li>
        </ul>
      )
    case 'numbered':
      return (
        <ol className="notion-list notion-list-numbered">
          <li>{label}</li>
        </ol>
      )
    case 'to_do':
      return (
        <div className="notion-to-do-item">
          <span className="notion-property-checkbox notion-property-checkbox-unchecked" aria-hidden="true" />
          <span className="notion-to-do-body">{label}</span>
        </div>
      )
    case 'toggle':
      return (
        <div className="support-toggle-preview">
          <span className="support-chevron" aria-hidden="true" />
          <span>{label}</span>
        </div>
      )
    case 'image':
      return (
        <figure className="support-media support-media-image">
          <div className="support-media-frame" aria-hidden="true" />
          <figcaption>{label}</figcaption>
        </figure>
      )
    case 'video':
      return (
        <figure className="support-media support-media-video">
          <div className="support-media-frame" aria-hidden="true">
            <span className="support-play" />
          </div>
          <figcaption>{label}</figcaption>
        </figure>
      )
    case 'audio':
      return (
        <div className="support-audio">
          <span className="support-audio-btn" aria-hidden="true" />
          <span className="support-audio-bar" />
          <span>{label}</span>
        </div>
      )
    case 'file':
    case 'pdf':
      return (
        <div className="support-file-card">
          <span className="support-file-icon" aria-hidden="true">
            {kind === 'pdf' ? 'PDF' : '↩'}
          </span>
          <span>{label}</span>
        </div>
      )
    case 'bookmark':
    case 'link_preview':
      return (
        <div className="notion-bookmark">
          <div>
            <div className="notion-bookmark-title">{label}</div>
            <div className="notion-bookmark-link-text">example.com</div>
          </div>
        </div>
      )
    case 'embed':
      return (
        <div className="support-embed">
          <span>{label}</span>
        </div>
      )
    case 'columns':
      return (
        <div className="support-columns-preview">
          <div>分栏 A</div>
          <div>分栏 B</div>
        </div>
      )
    case 'column':
      return (
        <div className="support-columns-preview single">
          <div>{label}</div>
        </div>
      )
    case 'table':
    case 'table_row':
    case 'db_table':
    case 'child_database':
    case 'db_properties':
      return (
        <div>
          {kind !== 'table_row' ? <div className="support-mini-caption">{label}</div> : null}
          <table className="support-mini-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              <tr className={kind === 'table_row' ? 'is-row' : undefined}>
                <td>{kind === 'table_row' ? label : '条目'}</td>
                <td>进行中</td>
              </tr>
            </tbody>
          </table>
        </div>
      )
    case 'child_page':
    case 'link_to_page':
      return (
        <div className="notion-page-link">
          <span className="support-page-icon" aria-hidden="true">
            📄
          </span>
          <span className="notion-page-title">{label}</span>
        </div>
      )
    case 'synced':
      return <div className="support-synced">{label}</div>
    case 'template':
    case 'button':
      return <span className="support-btn-preview">{label}</span>
    case 'breadcrumb':
      return (
        <nav className="support-crumbs">
          <span>Home</span>
          <span className="crumb-sep">/</span>
          <span>{label}</span>
        </nav>
      )
    case 'toc':
      return (
        <div className="notion-table-of-contents">
          <div className="notion-table-of-contents-item">{label}</div>
          <div className="notion-table-of-contents-item" style={{ marginLeft: 16 }}>
            小节
          </div>
        </div>
      )
    case 'unsupported':
      return <div className="unsupported-block">{label}</div>
    case 'rich_text':
      return (
        <div>
          <div className="support-mini-caption">{label}</div>
          <p className="notion-text support-rich">
            <strong>加粗</strong> <em>斜体</em> <s>删除线</s> <code className="notion-inline-code">代码</code>{' '}
            <a className="notion-link" href="#support-scope-title">
              链接
            </a>
          </p>
        </div>
      )
    case 'equation':
      return (
        <div className="support-eq-block">
          <span className="support-eq">
            E = mc<sup>2</sup>
          </span>
          <span className="support-eq-caption">{label}</span>
        </div>
      )
    case 'equation_inline':
      return (
        <p className="notion-text">
          行内公式{' '}
          <span className="support-eq">
            ∑n<sup>2</sup>
          </span>
        </p>
      )
    case 'mention_page':
    case 'mention_database':
    case 'mention_user':
    case 'mention_link':
    case 'mention_date':
      return (
        <span className={`support-mention ${kind}`}>
          {kind === 'mention_date' ? `${label} 2026年12月3日` : `@ ${label}`}
        </span>
      )
    case 'custom_emoji':
      return (
        <span className="support-custom-emoji">
          <span aria-hidden="true">🙂</span> {label}
        </span>
      )
    case 'db_board':
      return (
        <div>
          <div className="support-mini-caption">{label}</div>
          <div className="support-board">
            <div>
              <b>待办</b>
              <i />
            </div>
            <div>
              <b>进行中</b>
              <i />
            </div>
            <div>
              <b>完成</b>
            </div>
          </div>
        </div>
      )
    case 'db_calendar':
      return (
        <div>
          <div className="support-mini-caption">{label}</div>
          <div className="support-cal">
            {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
        </div>
      )
    case 'db_gallery':
      return (
        <div>
          <div className="support-mini-caption">{label}</div>
          <div className="support-gallery">
            <i />
            <i />
          </div>
        </div>
      )
    case 'db_other':
      return (
        <div>
          <div className="support-mini-caption">{label}</div>
          <ul className="support-list-view">
            <li>列表</li>
            <li>时间轴</li>
            <li>表单</li>
          </ul>
        </div>
      )
    case 'edit':
    case 'append':
    case 'page_create':
    case 'page_move':
    case 'upload':
    case 'comments':
    case 'sharing':
    case 'realtime':
    case 'offline':
    case 'oauth':
    case 'search':
    case 'dark_mode':
    case 'ctrl_k':
    case 'meter':
    case 'icons':
    case 'scope':
    default:
      return <div className="notion-text">{label}</div>
  }
}

function cap(value: SupportItem['render']): string {
  if (value === 'yes') return '是'
  if (value === 'partial') return '部分'
  return '否'
}

export default SupportScopePanel
