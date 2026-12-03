import { fromPages } from '../../_lib/context'
import type { Env } from '../../_lib/env'
import { handleGetDatabase } from '../../_lib/handlers'

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  return handleGetDatabase(fromPages(ctx))
}
