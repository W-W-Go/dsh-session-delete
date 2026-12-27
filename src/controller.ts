/**
 * session-delete —— Remote 控制器（v0.3.0）：把宿主删除能力暴露给客户端菜单。
 *
 * 官方模式（照 dsh-api-workspace-controller 的 directory-picker 模板）：
 * 服务类继承 TypertRemoteService，构造器显式声明 Remote 命名空间，
 * @Remote 装饰方法即客户端可调的 `ctx.remote.sessionDelete.delete(...)`。
 *
 * 删除逻辑唯一实现在 delete-core.ts（工具/命令/菜单三入口共用）。
 */

import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-workspace'
import { performSessionDelete, type DeleteOutcome } from './delete-core.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host service backing the generated `ctx.remote.sessionDelete` namespace. */
    sessionDeleteController: SessionDeleteController
  }
}

/** Host service backing the generated `ctx.remote.sessionDelete` namespace. */
export class SessionDeleteController extends TypertRemoteService {
  // 显式类型标注：isolatedDeclarations 下推断 const 数组会报 TS9017（踩坑⑮）
  static inject: string[] = ['workspaceRegistry']

  private readonly hostCtx: Context

  constructor(ctx: Context) {
    super(ctx, 'sessionDeleteController', { namespace: 'sessionDelete' })
    this.hostCtx = ctx
  }

  /**
   * Permanently delete one session for a client-menu caller.
   * @param sessionId - the session to delete.
   * @param signal - caller lifetime; abort stops waiting.
   * @returns structured outcome: { ok, deleted } or { ok: false, code, message }.
   */
  @Remote('delete')
  async delete(sessionId: string, signal: AbortSignal): Promise<DeleteOutcome> {
    signal.throwIfAborted()
    return performSessionDelete(this.hostCtx, sessionId)
  }
}

export default SessionDeleteController