/**
 * session-delete —— DSH 会话永久删除工具（自研插件 03）。
 *
 * 把官方核心 API `ctx.workspaceRegistry.deleteSession()` 包装为模型工具
 * `session_delete`：永久删除一个会话连同其 subagent / 侧边对话后代，
 * 移除已存储历史与全部注册表引用。不可逆。
 *
 * API 语义见 dsh-workspace README（删除顺序、写锁、失败语义、已知限制）；
 * 开发规范见 Obsidian `DSH配置/DSH 自研插件开发指南`。
 */

import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-workspace'

/** Cordis plugin name. */
export const name = 'tool-session-delete'
/** Services used by the session deletion tool. */
export const inject: string[] = ['tools', 'workspaceRegistry']

/**
 * Register the permanent session deletion tool for a Web composition.
 * @param ctx - context providing the tool registry and the Workspace registry.
 */
export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'session_delete',
    host: 'independent',
    description:
      'Permanently delete one session together with its subagent and side-conversation ' +
      'descendants, removing their stored history and every workspace reference. This is ' +
      'irreversible. Use this tool only when the user explicitly asks to delete a specific session.',
    parameters: {
      session_id: {
        type: 'string',
        required: true,
        description:
          'The session ID to delete. The calling session is refused; a subagent whose creator ' +
          'still exists is refused; a session held by another process, or one whose live holders ' +
          'do not finish releasing in time, is refused before any state changes.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          deleted: {
            type: 'string',
            required: true,
            description: 'The deleted session ids as a comma-separated list, root first.',
          },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    presentCall: args => ({
      card: 'generic',
      kind: 'other',
      title: 'Delete session',
      rawInput: args.session_id,
      content: [{ type: 'text', text: `Permanently delete session ${args.session_id} and its descendants` }],
    }),
    async execute(args, exec) {
      const caller = exec.agent
      if (caller === undefined) throw new ToolContextUnavailableError('session_delete requires a calling agent')
      const id = brandString<SessionId>(args.session_id.trim())
      if (id.length === 0) throw new ToolArgsError(['session_id must not be empty'])
      if (id === caller.id) {
        throw new HarnessError('session_delete cannot delete the calling session', 'SESSION_DELETE_SELF')
      }
      try {
        const deleted = await ctx.workspaceRegistry.deleteSession(id)
        return { deleted: deleted.join(', ') }
      } catch (error: unknown) {
        throw new HarnessError(
          `cannot delete session '${id}': ${error instanceof Error ? error.message : String(error)}`,
          'SESSION_DELETE_FAILED',
          { cause: error },
        )
      }
    },
  }))
}