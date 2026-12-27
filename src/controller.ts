/**
 * session-delete —— Remote 控制器（v0.3.0）：把宿主删除能力暴露给客户端菜单。
 *
 * ⚠️ 构建方式特殊：本文件含 @Remote 装饰器，rolldown/oxc（tsdown）不做装饰器
 * 变换（原样透传 → Node SyntaxError），故由 **tsc 单独编译**（tsconfig.controller.json，
 * stage-3 装饰器 → __esDecorate，与官方产物一致）。因此本文件**自包含**
 * （删除核心内联，不 import delete-core.ts——tsc 单文件编译最稳）。
 * 修改删除逻辑时记得同步 src/delete-core.ts（或反过来）。
 *
 * 官方模式（照 dsh-api-workspace-controller 的 directory-picker 模板）：
 * 服务类继承 TypertRemoteService，构造器显式声明 Remote 命名空间，
 * @Remote 装饰方法即客户端可调的 `ctx.remote.sessionDelete.delete(...)`。
 */

import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-workspace'

/** Structured outcome shared with the tool/command entry points. */
interface DeleteOutcome {
  readonly ok: boolean
  readonly deleted?: readonly string[]
  readonly code?: string
  readonly message?: string
}

/** Map official registry/persistence error names to stable codes + human messages. */
const FRIENDLY: Readonly<Record<string, { readonly code: string; readonly human: (original: string) => string }>> = {
  SessionAlreadyOwnedError: {
    code: 'SESSION_ALREADY_OWNED',
    human: original => `该会话正被运行中的 DSH 保温（持有写句柄），请重启 DSH 后再删。[${original}]`,
  },
  WorkspaceUnknownSessionError: {
    code: 'SESSION_NOT_FOUND',
    human: original => `会话不存在——请重新复制会话 ID（右键会话 → 复制会话 ID）。[${original}]`,
  },
  WorkspaceSessionDeleteOriginError: {
    code: 'SUBAGENT_ORIGIN',
    human: original => `子代理会话只能随创建它的会话一起删除，不能单独删。[${original}]`,
  },
  WorkspaceSessionDeleteUnsupportedError: {
    code: 'DELETE_UNSUPPORTED',
    human: original => `当前会话持久化后端不支持删除（需 JSONL 后端）。[${original}]`,
  },
  WorkspaceSessionReleaseTimeoutError: {
    code: 'RELEASE_TIMEOUT',
    human: original => `释放该会话的工作超时，仍在后台停止中——稍等片刻再试。[${original}]`,
  },
}

/** Delete one session through the official registry API (self-contained copy of delete-core). */
async function performSessionDelete(ctx: Context, rawId: string): Promise<DeleteOutcome> {
  const id = brandString<SessionId>(rawId.trim())
  if (id.length === 0) {
    return { ok: false, code: 'INVALID_ID', message: 'session_id 不能为空' }
  }
  try {
    const deleted = await ctx.workspaceRegistry.deleteSession(id)
    return { ok: true, deleted }
  } catch (error: unknown) {
    const errorName = error instanceof Error ? error.name : ''
    const original = error instanceof Error ? error.message : String(error)
    const friendly = FRIENDLY[errorName]
    return friendly === undefined
      ? { ok: false, code: 'SESSION_DELETE_FAILED', message: `删除失败：${original}` }
      : { ok: false, code: friendly.code, message: friendly.human(original) }
  }
}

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