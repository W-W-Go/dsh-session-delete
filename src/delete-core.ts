/**
 * session-delete —— 共享删除核心（host 半三个入口共用）。
 *
 * `performSessionDelete` 是唯一的删除实现：工具（session_delete）、
 * 人用命令（/session-delete）、客户端菜单（Remote sessionDelete.delete）
 * 三个入口都调它——用户操作规范「One operation, two callers」：
 * 操作逻辑只此一份，入口只做参数解析与结果呈现。
 */

import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-workspace'

/** Structured outcome shared by all three entry points. */
export interface DeleteOutcome {
  readonly ok: boolean
  /** Deleted session ids (root first) on success. */
  readonly deleted?: readonly string[]
  /** Stable machine code on failure. */
  readonly code?: string
  /** Human-readable message on failure. */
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

/**
 * Delete one session through the official registry API, mapping every known
 * failure to a stable code plus a human message. Never throws for registry
 * failures — the outcome object carries them.
 * @param ctx - host context carrying the workspace registry.
 * @param rawId - raw session id text from any entry point.
 * @returns the structured deletion outcome.
 */
export async function performSessionDelete(ctx: Context, rawId: string): Promise<DeleteOutcome> {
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