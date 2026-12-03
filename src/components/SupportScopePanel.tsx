import { useEffect, useRef } from 'react'
import {
  REASON_LABEL,
  STATUS_ICON,
  STATUS_LABEL,
  SUPPORT_GROUPS,
  type SupportGroup,
  type SupportItem,
  type SupportStatus
} from '@shared/supportMatrix'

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

  useEffect(() => {
    const prev = document.activeElement
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (prev instanceof HTMLElement) prev.focus()
    }
  }, [onClose])

  return (
    <article className="support-scope" aria-labelledby="support-scope-title">
      <div className="support-scope-head">
        <h1 id="support-scope-title" className="support-scope-title">
          支持范围
        </h1>
        <button ref={closeRef} type="button" className="support-scope-close" onClick={onClose}>
          关闭
        </button>
      </div>
      <p className="support-scope-lead">
        Superlight 对照官方 Notion 的能力一览。本页数据写在前端，打开时
        <strong>不会</strong>请求 Notion API。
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
        <GroupSection key={group.id} group={group} color={HEADING_COLORS[index % HEADING_COLORS.length] ?? 'gray_background'} />
      ))}
    </article>
  )
}

function GroupSection({ group, color }: { group: SupportGroup; color: string }) {
  const supported = group.items.filter((item) => item.status !== 'unsupported')
  const unsupported = group.items.filter((item) => item.status === 'unsupported')
  return (
    <section className="support-group" aria-labelledby={`support-group-${group.id}`}>
      <h2 id={`support-group-${group.id}`} className={`notion-h notion-h2 notion-${color} support-scope-h`}>
        {group.title}
      </h2>
      {group.intro ? <p className="support-group-intro">{group.intro}</p> : null}
      <div className="support-cols">
        <Column title="支持" items={supported} empty="这一组里没有已支持的项。" />
        <Column title="不支持" items={unsupported} empty="这一组里没有明确不支持的项。" />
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
      <div className="support-card-title">
        <span className="support-card-icon" aria-hidden="true">
          {STATUS_ICON[status]}
        </span>
        <span className="support-card-name">{item.label}</span>
        <span className="support-card-status">{STATUS_LABEL[status]}</span>
      </div>
      <p className="support-card-note">{item.note}</p>
      <p className="support-card-meta">
        阅读 {cap(item.render)} · 编辑 {cap(item.edit)} · 官方 API {cap(item.api)}
        {item.reason ? ` · ${REASON_LABEL[item.reason]}` : ''}
        {item.requests ? ` · 请求：${item.requests}` : ''}
      </p>
    </div>
  )
}

function cap(value: SupportItem['render']): string {
  if (value === 'yes') return '是'
  if (value === 'partial') return '部分'
  return '否'
}

export default SupportScopePanel
