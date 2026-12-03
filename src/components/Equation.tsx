import { useMemo } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { equationClassName, texFromEquationProps, type EquationProps } from './equationUtils'

export type { EquationProps } from './equationUtils'
export { equationClassName, texFromEquationProps } from './equationUtils'

export default function Equation(props: EquationProps) {
  const { inline = false, className } = props
  const math = texFromEquationProps(props)
  const html = useMemo(() => {
    if (!math) return null
    try {
      return katex.renderToString(math, {
        throwOnError: true,
        displayMode: !inline,
        strict: false,
        trust: false
      })
    } catch {
      return null
    }
  }, [math, inline])

  if (!math) return null
  const cls = equationClassName(inline, className)
  if (html) {
    return <span className={cls} dangerouslySetInnerHTML={{ __html: html }} />
  }
  return (
    <span className={cls} data-katex-error="">
      {math}
    </span>
  )
}
