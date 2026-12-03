/**
 * Honest support matrix for Superlight vs official Notion.
 * Keep this aligned with the actual code (PageView, editor types, handlers, notion.ts).
 * The in-app panel and tests both import from here.
 */

export const SUPPORT_STATUSES = ['supported', 'partial', 'unsupported'] as const
export type SupportStatus = (typeof SUPPORT_STATUSES)[number]

export const SUPPORT_REASONS = ['by_design', 'api_limit', 'not_built'] as const
export type SupportReason = (typeof SUPPORT_REASONS)[number]

export const STATUS_ICON: Record<SupportStatus, string> = {
  supported: '✅',
  partial: '◐',
  unsupported: '—'
}

export const STATUS_LABEL: Record<SupportStatus, string> = {
  supported: '支持',
  partial: '部分支持',
  unsupported: '不支持'
}

export const REASON_LABEL: Record<SupportReason, string> = {
  by_design: '刻意保持轻量',
  api_limit: '官方 API 限制',
  not_built: '尚未实现'
}

export type Capability = 'yes' | 'partial' | 'no'

export interface SupportItem {
  /** Stable id; official Notion block type when the row is a block. */
  id: string
  label: string
  status: SupportStatus
  /** Short note shown in the panel. */
  note: string
  render: Capability
  edit: Capability
  /** Whether the official public API exposes this at all. */
  api: Capability
  /** Notion API request cost relative to opening the page. */
  requests: string
  reason?: SupportReason
}

export interface SupportGroup {
  id: string
  title: string
  intro?: string
  items: SupportItem[]
}

/** Official `BlockObjectResponse` types from @notionhq/client 2.3.0. */
export const OFFICIAL_BLOCK_TYPES = [
  'paragraph',
  'heading_1',
  'heading_2',
  'heading_3',
  'bulleted_list_item',
  'numbered_list_item',
  'quote',
  'to_do',
  'toggle',
  'template',
  'synced_block',
  'child_page',
  'child_database',
  'equation',
  'code',
  'callout',
  'divider',
  'breadcrumb',
  'table_of_contents',
  'column_list',
  'column',
  'link_to_page',
  'table',
  'table_row',
  'embed',
  'bookmark',
  'image',
  'video',
  'pdf',
  'file',
  'audio',
  'link_preview',
  'unsupported'
] as const

export type OfficialBlockType = (typeof OFFICIAL_BLOCK_TYPES)[number]

/**
 * react-notion-x component overrides in PageView.
 * `Modal` is the library's image-zoom shell, not an official Notion block;
 * zoom is disabled, and the override is a placeholder.
 */
export const PAGE_VIEW_COMPONENT_ENTRIES: Record<string, string | null> = {
  Code: 'code',
  Collection: 'child_database',
  Equation: 'equation',
  Pdf: 'pdf',
  Modal: null
}

const contained = '含在页面拉取中（每 100 块翻一页）'

export const SUPPORT_GROUPS: SupportGroup[] = [
  {
    id: 'text',
    title: '文本与列表',
    intro: '这类块随页面一次拉回。段落、标题、列表、引用和待办可以点击编辑。',
    items: [
      {
        id: 'paragraph',
        label: '段落',
        status: 'supported',
        note: '可阅读，可点击编辑。Enter 在后面插入新段落，空块 Backspace 删除。',
        render: 'yes',
        edit: 'yes',
        api: 'yes',
        requests: contained
      },
      {
        id: 'heading_1',
        label: '标题 1',
        status: 'supported',
        note: '可阅读、可改文字。折叠标题会按需加载子内容（展开时多 1 次请求）。',
        render: 'yes',
        edit: 'yes',
        api: 'yes',
        requests: '含在页面拉取中；折叠标题展开时 +1'
      },
      {
        id: 'heading_2',
        label: '标题 2',
        status: 'supported',
        note: '同标题 1：可改文字；折叠标题展开时再拉子块。',
        render: 'yes',
        edit: 'yes',
        api: 'yes',
        requests: '含在页面拉取中；折叠标题展开时 +1'
      },
      {
        id: 'heading_3',
        label: '标题 3',
        status: 'supported',
        note: '同标题 1：可改文字；折叠标题展开时再拉子块。',
        render: 'yes',
        edit: 'yes',
        api: 'yes',
        requests: '含在页面拉取中；折叠标题展开时 +1'
      },
      {
        id: 'heading_4',
        label: '标题 4',
        status: 'partial',
        note: '公开 API（当前 SDK）没有 heading_4，官方客户端也主要是 H1–H3。若非官方数据里出现，渲染器可以显示，但不能编辑。',
        render: 'partial',
        edit: 'no',
        api: 'no',
        requests: contained,
        reason: 'api_limit'
      },
      {
        id: 'bulleted_list_item',
        label: '无序列表',
        status: 'supported',
        note: '可阅读，可改条目文字。不能缩进、改层级或拖动排序。',
        render: 'yes',
        edit: 'partial',
        api: 'yes',
        requests: contained
      },
      {
        id: 'numbered_list_item',
        label: '有序列表',
        status: 'supported',
        note: '可阅读，可改条目文字。不能缩进、改层级或拖动排序。',
        render: 'yes',
        edit: 'partial',
        api: 'yes',
        requests: contained
      },
      {
        id: 'to_do',
        label: '待办',
        status: 'supported',
        note: '可改文字，也可勾选复选框（会写回 Notion）。',
        render: 'yes',
        edit: 'yes',
        api: 'yes',
        requests: contained
      },
      {
        id: 'toggle',
        label: '折叠列表',
        status: 'partial',
        note: '可展开，子内容按需加载。标题本身暂不可编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '标题含在页面拉取中；展开时 +1',
        reason: 'not_built'
      },
      {
        id: 'quote',
        label: '引用',
        status: 'supported',
        note: '可阅读，可改文字。',
        render: 'yes',
        edit: 'yes',
        api: 'yes',
        requests: contained
      },
      {
        id: 'callout',
        label: '提示框',
        status: 'partial',
        note: '可阅读（含图标和颜色），标题暂不可编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: contained,
        reason: 'not_built'
      },
      {
        id: 'code',
        label: '代码块',
        status: 'supported',
        note: '按需加载语法高亮后只读展示，不加重没有代码块的页面。不可编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: contained,
        reason: 'by_design'
      },
      {
        id: 'divider',
        label: '分割线',
        status: 'supported',
        note: '按 Notion 风格渲染。无需编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: contained
      }
    ]
  },
  {
    id: 'media',
    title: '媒体、文件与嵌入',
    items: [
      {
        id: 'image',
        label: '图片',
        status: 'supported',
        note: '经 /api/img 代理显示。不能放大预览，也不能上传。Notion 托管链接约 1 小时后失效，刷新页面可换新链接。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API（浏览器走图片代理）',
        reason: 'by_design'
      },
      {
        id: 'video',
        label: '视频',
        status: 'partial',
        note: 'YouTube、Vimeo 等常见来源用播放器或 iframe；其他地址可能只显示原生 video 或空白。不能上传。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API',
        reason: 'by_design'
      },
      {
        id: 'audio',
        label: '音频',
        status: 'supported',
        note: '用浏览器播放器播放。Notion 托管链接约 1 小时后失效。不能上传。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API',
        reason: 'by_design'
      },
      {
        id: 'file',
        label: '文件',
        status: 'supported',
        note: '显示为下载链接。Notion 托管链接约 1 小时后失效。不能上传。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API',
        reason: 'by_design'
      },
      {
        id: 'pdf',
        label: 'PDF',
        status: 'supported',
        note: '轻量链接卡片（文件名和「打开」），不内嵌阅读器。托管链接约 1 小时后失效。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API',
        reason: 'by_design'
      },
      {
        id: 'bookmark',
        label: '书签',
        status: 'supported',
        note: '显示为链接卡片（标题、地址）。只读。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: contained
      },
      {
        id: 'embed',
        label: '嵌入',
        status: 'partial',
        note: '常见站点（Figma、CodePen、Google Maps、Spotify 等）用 iframe；无法识别的来源可能是空白。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API',
        reason: 'not_built'
      },
      {
        id: 'link_preview',
        label: '链接预览',
        status: 'unsupported',
        note: '官方 API 有此块，但兼容层没有转换，页面上会是空白。',
        render: 'no',
        edit: 'no',
        api: 'yes',
        requests: contained,
        reason: 'not_built'
      }
    ]
  },
  {
    id: 'structure',
    title: '页面结构与特殊块',
    items: [
      {
        id: 'column_list',
        label: '分栏',
        status: 'supported',
        note: '按列渲染，间距约 46px。不能调整列宽或编辑分栏结构。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '子列和列内块随页面一并展开',
        reason: 'by_design'
      },
      {
        id: 'column',
        label: '列',
        status: 'supported',
        note: '作为分栏的子块渲染。不能单独编辑列本身。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '随分栏一并拉取',
        reason: 'by_design'
      },
      {
        id: 'table',
        label: '简单表格',
        status: 'partial',
        note: '只读 HTML 表格，显示表头。不能编辑单元格或增删行列。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '表行作为子块随页面拉取',
        reason: 'by_design'
      },
      {
        id: 'table_row',
        label: '表格行',
        status: 'partial',
        note: '随简单表格只读展示，不能编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '随表格拉取',
        reason: 'by_design'
      },
      {
        id: 'child_page',
        label: '子页面',
        status: 'supported',
        note: '显示为可点击的页面链接，标题来自块本身，不额外请求。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外请求'
      },
      {
        id: 'child_database',
        label: '子数据库',
        status: 'partial',
        note: '只读的原始表格，首屏 50 行；有更多行时点「加载更多」，每点一次再取 50 行。不支持视图（看板、筛选、排序等），见「数据库视图」。每个数据库块都带「在 Notion 中打开」链接。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '普通库 +2（GET databases + POST databases/query）；关联视图 +1（只查询）；每次「加载更多」+1',
        reason: 'api_limit'
      },
      {
        id: 'link_to_page',
        label: '页面链接',
        status: 'partial',
        note: '链到页面时会多 1 次请求以显示标题；链到数据库时不一定有标题。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '链到页面时 +1'
      },
      {
        id: 'synced_block',
        label: '同步块',
        status: 'partial',
        note: '本页内的源同步块会展开子内容。跨页引用在无权限或源不在当前数据里时可能不完整。不可编辑。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '源块按容器展开；引用块视 has_children 可能再拉子块',
        reason: 'by_design'
      },
      {
        id: 'template',
        label: '模板按钮',
        status: 'unsupported',
        note: '官方 API 有此块，兼容层保留类型后渲染器画不出内容。',
        render: 'no',
        edit: 'no',
        api: 'yes',
        requests: contained,
        reason: 'not_built'
      },
      {
        id: 'breadcrumb',
        label: '面包屑块',
        status: 'unsupported',
        note: '页面里的面包屑块不渲染。顶栏已有我们自己的面包屑，数据来自已有页面树，不额外请求。',
        render: 'no',
        edit: 'no',
        api: 'yes',
        requests: contained,
        reason: 'not_built'
      },
      {
        id: 'table_of_contents',
        label: '目录',
        status: 'partial',
        note: '根据当前已加载的标题生成。尚未展开的折叠标题里的标题不会出现。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外请求'
      },
      {
        id: 'button',
        label: '按钮 / 自动化',
        status: 'unsupported',
        note: '公开 API 的块类型里没有 button，无法读取或执行自动化。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '不会出现在官方 API 响应中',
        reason: 'api_limit'
      },
      {
        id: 'unsupported',
        label: '未知 / 不支持的块',
        status: 'unsupported',
        note: '官方 API 对无法识别的块返回 unsupported，我们同样无法渲染。占位说明可跳到本页。',
        render: 'no',
        edit: 'no',
        api: 'yes',
        requests: contained,
        reason: 'api_limit'
      }
    ]
  },
  {
    id: 'inline',
    title: '行内文字与提及',
    items: [
      {
        id: 'rich_text',
        label: '文字样式',
        status: 'partial',
        note: '阅读可保留加粗、斜体、删除线、下划线、行内代码、颜色和链接。编辑快捷键只有 Ctrl/Cmd+B、I、E、K。',
        render: 'yes',
        edit: 'partial',
        api: 'yes',
        requests: '随所在块一起返回',
        reason: 'by_design'
      },
      {
        id: 'equation_inline',
        label: '行内公式',
        status: 'supported',
        note: '与块级公式共用按需加载的 KaTeX。加载中或失败时显示原始 TeX。不可编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API'
      },
      {
        id: 'equation',
        label: '块级公式',
        status: 'supported',
        note: '仅在页面真有公式时才加载 KaTeX，不加重首屏。不可编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: contained,
        reason: 'by_design'
      },
      {
        id: 'mention_page',
        label: '页面提及',
        status: 'partial',
        note: '已在当前页面数据里的提及可点击；否则可能没有标题。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '不额外请求被提及的页面',
        reason: 'by_design'
      },
      {
        id: 'mention_database',
        label: '数据库提及',
        status: 'partial',
        note: '按页面提及处理。若库不在当前数据里，可能没有标题。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外请求',
        reason: 'by_design'
      },
      {
        id: 'mention_date',
        label: '日期提及',
        status: 'supported',
        note: '按日期展示。不可编辑。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '随文字一起返回'
      },
      {
        id: 'mention_user',
        label: '人员提及',
        status: 'partial',
        note: '通常只能看到纯文本，没有头像和完整用户资料（页面数据里没有用户表）。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外请求',
        reason: 'not_built'
      },
      {
        id: 'mention_link_preview',
        label: '行内链接预览提及',
        status: 'partial',
        note: '当作普通链接渲染，没有预览卡片。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '随文字一起返回',
        reason: 'by_design'
      },
      {
        id: 'custom_emoji',
        label: '自定义表情',
        status: 'partial',
        note: '作为页面图标时可懒加载图片。写在正文里时往往只显示备用文字，没有图片。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '正文 0 次；页面图标按需下载图片（非 API）',
        reason: 'not_built'
      }
    ]
  },
  {
    id: 'database',
    title: '数据库视图',
    intro: '数据库视图不支持：关联视图、看板 / 日历 / 画廊 / 列表布局，以及筛选、排序、分组，一律不还原。应用只显示数据库的原始表格：每一行、每一列。',
    items: [
      {
        id: 'db_table_view',
        label: '表格视图（只读）',
        status: 'partial',
        note: '数据库的原始表格：所有行（每次 50 行，点「加载更多」再取 50 行）、所有列（标题列在前）。这不是 Notion 里保存的视图：不应用视图的筛选、排序、分组，也不还原看板等布局。单元格不可编辑。每个数据库块带「在 Notion 中打开」链接。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '+2 / 普通库；关联视图 +1；每次「加载更多」+1；「在 Notion 中打开」链接 0 次',
        reason: 'api_limit'
      },
      {
        id: 'db_page',
        label: '数据库页面（只读）',
        status: 'partial',
        note: '在侧栏、搜索结果、面包屑里点一个数据库，会用同样的只读原始表格整页打开它：标题、图标、每一行、每一列，页头有「在 Notion 中打开」链接。不支持视图（关联视图、看板、日历、画廊、列表、筛选、排序、分组）；行可点开成页面，不能编辑。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '打开 2 次（GET databases + POST databases/query；关联视图 1 次）；每次「加载更多」1 次；侧栏多 1 次数据库搜索',
        reason: 'api_limit'
      },
      {
        id: 'db_linked_view',
        label: '关联视图（Linked view）',
        status: 'partial',
        note: '不支持视图本身。页面里的关联视图会显示它指向的源数据库的原始表格（所有行、所有列），不应用视图的筛选、排序、分组，也不还原布局；表头带「在 Notion 中打开」链接，可回到 Notion 看原视图。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '1 次（POST databases/query）；每次「加载更多」+1',
        reason: 'api_limit'
      },
      {
        id: 'db_filter_sort_group',
        label: '筛选 / 排序 / 分组',
        status: 'unsupported',
        note: '视图上保存的筛选、排序、分组不会生效，也不能在应用里设置；行按 Notion 默认顺序显示。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '无',
        reason: 'api_limit'
      },
      {
        id: 'db_board_view',
        label: '看板视图',
        status: 'unsupported',
        note: '不支持：看板布局不还原；只显示原始表格。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '无',
        reason: 'api_limit'
      },
      {
        id: 'db_calendar_view',
        label: '日历视图',
        status: 'unsupported',
        note: '不支持：日历布局不还原；只显示原始表格。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '无',
        reason: 'api_limit'
      },
      {
        id: 'db_gallery_view',
        label: '画廊视图',
        status: 'unsupported',
        note: '不支持：画廊布局不还原；只显示原始表格。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '无',
        reason: 'api_limit'
      },
      {
        id: 'db_list_timeline_form',
        label: '列表 / 时间轴 / 表单等视图',
        status: 'unsupported',
        note: '不支持：这些布局都不还原，应用只提供只读的原始表格。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '无',
        reason: 'api_limit'
      },
      {
        id: 'db_properties',
        label: '数据库属性',
        status: 'partial',
        note: '标题、文字、选项、状态、日期、数字、勾选、人物、公式、摘要、文件名、ID 等以文本显示。关联只显示数量。不能编辑属性或单元格。',
        render: 'partial',
        edit: 'no',
        api: 'yes',
        requests: '含在那 2 次数据库请求里',
        reason: 'by_design'
      }
    ]
  },
  {
    id: 'editing',
    title: '编辑与页面操作',
    items: [
      {
        id: 'inline_edit',
        label: '块内编辑',
        status: 'partial',
        note: '可编辑：段落、标题 1–3、列表、引用、待办（含勾选）。保存带冲突检测（409）。不能改颜色、类型或嵌套。',
        render: 'yes',
        edit: 'partial',
        api: 'yes',
        requests: '每次保存约 2 次请求（先读取再更新）',
        reason: 'by_design'
      },
      {
        id: 'block_append_delete',
        label: '插入 / 删除块',
        status: 'partial',
        note: 'Enter 在后面插入新段落，空块 Backspace 删除。不能创建其他类型的块，也不能移动块。',
        render: 'yes',
        edit: 'partial',
        api: 'yes',
        requests: '插入或删除各约 2 次请求（先读取再写入）',
        reason: 'by_design'
      },
      {
        id: 'page_create',
        label: '创建页面',
        status: 'unsupported',
        note: '官方 API 支持创建页面，应用故意不提供，以保持轻量。',
        render: 'no',
        edit: 'no',
        api: 'yes',
        requests: '无',
        reason: 'by_design'
      },
      {
        id: 'page_move_delete',
        label: '移动 / 删除页面',
        status: 'unsupported',
        note: '官方 API 可以改父级或归档页面，应用没有这些操作。',
        render: 'no',
        edit: 'no',
        api: 'yes',
        requests: '无',
        reason: 'by_design'
      },
      {
        id: 'file_upload',
        label: '上传文件或图片',
        status: 'unsupported',
        note: '官方近年提供了文件上传接口，本应用不上传任何文件，只读取已有链接。',
        render: 'no',
        edit: 'no',
        api: 'partial',
        requests: '无',
        reason: 'by_design'
      }
    ]
  },
  {
    id: 'collab',
    title: '协作、评论与权限',
    items: [
      {
        id: 'comments',
        label: '评论',
        status: 'unsupported',
        note: '官方有评论 API（列出和发表），应用尚未接入。',
        render: 'no',
        edit: 'no',
        api: 'yes',
        requests: '无',
        reason: 'not_built'
      },
      {
        id: 'permissions_sharing',
        label: '分享与权限',
        status: 'unsupported',
        note: '没有 Share 按钮，也不能改页面权限。公开 API 对权限管理本身也覆盖有限。OAuth「授权更多」只用来增加可访问的页面。',
        render: 'no',
        edit: 'no',
        api: 'partial',
        requests: '无',
        reason: 'by_design'
      },
      {
        id: 'realtime',
        label: '实时协作',
        status: 'unsupported',
        note: '没有实时通道。保存时用 last_edited_time 检测冲突，冲突后需要刷新。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '无',
        reason: 'api_limit'
      },
      {
        id: 'offline',
        label: '离线使用',
        status: 'unsupported',
        note: '没有离线缓存或 Service Worker，断网后不能打开或编辑页面。',
        render: 'no',
        edit: 'no',
        api: 'no',
        requests: '无',
        reason: 'by_design'
      },
      {
        id: 'oauth',
        label: 'OAuth 登录与授权',
        status: 'supported',
        note: '用 Notion OAuth 登录。侧栏底部可「授权更多」以访问更多页面。也支持密码模式。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '登录和授权流程各若干次，与阅读页面分开'
      }
    ]
  },
  {
    id: 'app',
    title: '应用功能',
    items: [
      {
        id: 'search',
        label: '搜索页面',
        status: 'supported',
        note: '侧栏搜索走 POST /v1/search（OAuth），一次请求拿回嵌套页面树（约 100–200 页封顶）。不能搜块内容。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '1 次 POST /v1/search（结果多时会翻页）'
      },
      {
        id: 'dark_mode',
        label: '深色模式',
        status: 'supported',
        note: '侧栏底部可切换浅色 / 深色，不请求 Notion。',
        render: 'yes',
        edit: 'no',
        api: 'no',
        requests: '0'
      },
      {
        id: 'ctrl_k',
        label: 'Ctrl/Cmd+K',
        status: 'supported',
        note: '聚焦侧栏搜索。正在编辑某个块时仍然是插入链接。',
        render: 'yes',
        edit: 'yes',
        api: 'no',
        requests: '0（只聚焦已有搜索框）'
      },
      {
        id: 'request_meter',
        label: '请求预算条',
        status: 'supported',
        note: '右下角显示 60 秒窗口内已用的 Notion API 次数（按连接每分钟 180 次估算）。',
        render: 'yes',
        edit: 'no',
        api: 'no',
        requests: '0（只统计已发生的请求）'
      },
      {
        id: 'sidebar_icons',
        label: '侧栏页面图标',
        status: 'supported',
        note: '复用搜索响应里的 icon。emoji 当文字；图片图标懒加载，失败则退回文档图标。',
        render: 'yes',
        edit: 'no',
        api: 'yes',
        requests: '0 次额外 Notion API'
      },
      {
        id: 'support_scope',
        label: '支持范围说明',
        status: 'supported',
        note: '就是本页。数据写在前端，打开时不请求 Notion API。',
        render: 'yes',
        edit: 'no',
        api: 'no',
        requests: '0'
      }
    ]
  }
]

/** Visual sample used by the support-scope panel; one kind per matrix row. */
export const PREVIEW_KINDS = [
  'heading1',
  'heading2',
  'heading3',
  'heading4',
  'paragraph',
  'quote',
  'callout',
  'code',
  'divider',
  'bulleted',
  'numbered',
  'to_do',
  'toggle',
  'image',
  'video',
  'audio',
  'file',
  'pdf',
  'bookmark',
  'embed',
  'link_preview',
  'columns',
  'column',
  'table',
  'table_row',
  'child_page',
  'child_database',
  'link_to_page',
  'synced',
  'template',
  'breadcrumb',
  'toc',
  'button',
  'unsupported',
  'rich_text',
  'equation',
  'equation_inline',
  'mention_page',
  'mention_database',
  'mention_date',
  'mention_user',
  'mention_link',
  'custom_emoji',
  'db_table',
  'db_board',
  'db_calendar',
  'db_gallery',
  'db_other',
  'db_properties',
  'edit',
  'append',
  'page_create',
  'page_move',
  'upload',
  'comments',
  'sharing',
  'realtime',
  'offline',
  'oauth',
  'search',
  'dark_mode',
  'ctrl_k',
  'meter',
  'icons',
  'scope'
] as const

export type PreviewKind = (typeof PREVIEW_KINDS)[number]

export const ITEM_PREVIEW: Record<string, PreviewKind> = {
  paragraph: 'paragraph',
  heading_1: 'heading1',
  heading_2: 'heading2',
  heading_3: 'heading3',
  heading_4: 'heading4',
  bulleted_list_item: 'bulleted',
  numbered_list_item: 'numbered',
  to_do: 'to_do',
  toggle: 'toggle',
  quote: 'quote',
  callout: 'callout',
  code: 'code',
  divider: 'divider',
  image: 'image',
  video: 'video',
  audio: 'audio',
  file: 'file',
  pdf: 'pdf',
  bookmark: 'bookmark',
  embed: 'embed',
  link_preview: 'link_preview',
  column_list: 'columns',
  column: 'column',
  table: 'table',
  table_row: 'table_row',
  child_page: 'child_page',
  child_database: 'child_database',
  link_to_page: 'link_to_page',
  synced_block: 'synced',
  template: 'template',
  breadcrumb: 'breadcrumb',
  table_of_contents: 'toc',
  button: 'button',
  unsupported: 'unsupported',
  rich_text: 'rich_text',
  equation_inline: 'equation_inline',
  equation: 'equation',
  mention_page: 'mention_page',
  mention_database: 'mention_database',
  mention_date: 'mention_date',
  mention_user: 'mention_user',
  mention_link_preview: 'mention_link',
  custom_emoji: 'custom_emoji',
  db_table_view: 'db_table',
  db_page: 'db_table',
  db_linked_view: 'db_table',
  db_filter_sort_group: 'db_other',
  db_board_view: 'db_board',
  db_calendar_view: 'db_calendar',
  db_gallery_view: 'db_gallery',
  db_list_timeline_form: 'db_other',
  db_properties: 'db_properties',
  inline_edit: 'edit',
  block_append_delete: 'append',
  page_create: 'page_create',
  page_move_delete: 'page_move',
  file_upload: 'upload',
  comments: 'comments',
  permissions_sharing: 'sharing',
  realtime: 'realtime',
  offline: 'offline',
  oauth: 'oauth',
  search: 'search',
  dark_mode: 'dark_mode',
  ctrl_k: 'ctrl_k',
  request_meter: 'meter',
  sidebar_icons: 'icons',
  support_scope: 'scope'
}

export function previewKind(id: string): PreviewKind {
  const kind = ITEM_PREVIEW[id]
  if (!kind) throw new Error(`support matrix missing preview for: ${id}`)
  return kind
}

export function allSupportItems(): SupportItem[] {
  return SUPPORT_GROUPS.flatMap((group) => group.items)
}

export function supportItemById(id: string): SupportItem | undefined {
  return allSupportItems().find((item) => item.id === id)
}

/** Official block types that must have a matrix row with the same id. */
export function officialBlockEntries(): SupportItem[] {
  return OFFICIAL_BLOCK_TYPES.map((id) => {
    const item = supportItemById(id)
    if (!item) throw new Error(`support matrix missing official block type: ${id}`)
    return item
  })
}
