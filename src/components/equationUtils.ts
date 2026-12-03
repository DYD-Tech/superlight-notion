export type EquationProps = {
  block?: {
    properties?: {
      title?: Array<[string, ...unknown[]]>
    }
  }
  math?: string
  inline?: boolean
  className?: string
}

export function texFromEquationProps(props: EquationProps): string {
  if (props.math) return props.math
  const title = props.block?.properties?.title
  if (!Array.isArray(title)) return ''
  return title
    .map((token) => (Array.isArray(token) ? String(token[0] ?? '') : ''))
    .join('')
}

export function equationClassName(inline?: boolean, className?: string): string {
  return ['notion-equation', inline ? 'notion-equation-inline' : 'notion-equation-block', className]
    .filter(Boolean)
    .join(' ')
}
