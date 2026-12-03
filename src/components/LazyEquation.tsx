import { lazy, Suspense } from 'react'
import { equationClassName, texFromEquationProps, type EquationProps } from './equationUtils'

const Equation = lazy(() => import('./Equation'))

export function LazyEquation(props: EquationProps) {
  const tex = texFromEquationProps(props)
  const cls = equationClassName(props.inline, props.className)
  return (
    <Suspense
      fallback={
        <span className={cls} data-equation-loading="">
          {tex || '…'}
        </span>
      }
    >
      <Equation {...props} />
    </Suspense>
  )
}
