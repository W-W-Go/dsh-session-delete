/**
 * session-delete —— DSH 会话永久删除插件（自研插件 03）。
 *
 * 把官方核心 API `ctx.workspaceRegistry.deleteSession()` 包装为两个入口：
 * - 模型工具 `session_delete`：agent 调用，用户明确要求删除指定会话时使用
 * - 人用命令 `/session-delete <session-id>`：用户在输入框直接敲（v0.2.0 新增）
 *
 * API 语义见 dsh-workspace README（删除顺序、写锁、失败语义、已知限制）；
 * 开发规范见 Obsidian `DSH配置/DSH 自研插件开发指南`。
 */

import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import type { CommandDefinitionId } from '@deepseek-ai/dsh-commands/types'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-workspace'

/** Cordis plugin name. */
export const name = 'tool-session-delete'
/** Services used by the session deletion tool and command. */
export const inject: string[] = ['tools', 'workspaceRegistry', 'commands']

const USAGE = 'Usage: /session-delete <session-id> — copy the ID by right-clicking the session in the sidebar.'

/** Translate deletion failures into actionable human-only outcomes. */
function friendlyDeleteFailure(id: SessionId, error: unknown): CommandResult {
  const errorName = error instanceof Error ? error.name : ''
  const message = error instanceof Error ? error.message : String(error)
  switch (errorName) {
    case 'SessionAlreadyOwnedError':
      return { kind: 'error', text: `Cannot delete session '${id}': the running DSH app holds it warm (active write handle). Restart DSH, then delete again. [${message}]` }
    case 'WorkspaceUnknownSessionError':
      return { kind: 'error', text: `Session not found: '${id}'. Copy the ID again (right-click the session → Copy Session ID). [${message}]` }
    case 'WorkspaceSessionDeleteOriginError':
      return { kind: 'error', text: `Cannot delete '${id}' alone: a subagent is deleted only with the session that created it. [${message}]` }
    case 'WorkspaceSessionDeleteUnsupportedError':
      return { kind: 'error', text: `The session persistence backend does not support deletion. [${message}]` }
    case 'WorkspaceSessionReleaseTimeoutError':
      return { kind: 'error', text: `Releasing session '${id}' did not finish in time; its work is still stopping — wait a moment and try again. [${message}]` }
    default:
      return { kind: 'error', text: `Deletion failed: ${message}` }
  }
}

/** Execute one `/session-delete <id>` request over the official registry API. */
async function executeDelete(ctx: Context, invocation: CommandInvocation): Promise<CommandResult> {
  const raw = invocation.rawInput.trim()
  if (raw.length === 0) return { kind: 'error', text: USAGE }
  const id = brandString<SessionId>(raw.split(/\s+/)[0])
  if (id === invocation.agent.id) {
    return { kind: 'error', text: 'Cannot delete the session you are typing in — open another session and delete this one from there.' }
  }
  try {
    const deleted = await ctx.workspaceRegistry.deleteSession(id)
    return { kind: 'success', text: `Deleted session(s): ${deleted.join(', ')}` }
  } catch (error: unknown) {
    return friendlyDeleteFailure(id, error)
  }
}

/**
 * Register the permanent session deletion tool and command for a Web composition.
 * @param ctx - context providing the tool registry, command registry, and the Workspace registry.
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

  ctx.effect(function* () {
    yield ctx.commands.register({
      definitionId: brandString<CommandDefinitionId>('@w-w-go/dsh-session-delete'),
      name: 'session-delete',
      description: 'Permanently delete a session by ID (irreversible)',
      // input 声明是带参数命令的开关：没有它，客户端 matchEnter 对「带参数的行」
      // 直接放行给模型（踩坑⑰——见笔记库开发指南）；声明后菜单选中进入 claim
      // 模式待填参数，带参数回车也走分发。
      input: { hint: '<session-id>' },
      handler: (invocation: CommandInvocation) => executeDelete(ctx, invocation),
    })
  }, 'session-delete command lifecycle')
}