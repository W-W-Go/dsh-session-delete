/**
 * session-delete —— DSH 会话永久删除插件（自研插件 03）host 主模块。
 *
 * v0.3.0 入口：
 * - 模型工具 `session_delete`（agent 层）
 * - 人用命令 `/session-delete <session-id>`（输入框斜杠命令）
 * - `workspace/session-deleted` 监听：自动清投影缓存残留（官方缺口②的 workaround）
 * 客户端菜单入口走独立模块 src/controller.ts（Remote sessionDelete.delete）。
 *
 * 防御式注册：命令/工具名被未来官方功能抢占时优雅让位（跳过该入口），
 * 不让整个插件挂掉——撞名即意味着官方同功能已就位，本插件该退休了。
 *
 * 删除逻辑唯一实现在 delete-core.ts（三个入口共用）。
 * 规范见 Obsidian `DSH配置/DSH 自研插件开发指南`；缺口与撞车预案见 `DSH配置/03-会话删除插件`。
 */

import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import type { CommandDefinitionId } from '@deepseek-ai/dsh-commands/types'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineTool, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-workspace'
import { performSessionDelete } from './delete-core.ts'

/** Cordis plugin name. */
export const name = 'tool-session-delete'
/** Services used by the deletion tool, command, and cache-cleanup listener. */
export const inject: string[] = ['tools', 'workspaceRegistry', 'commands']

const USAGE = 'Usage: /session-delete <session-id> — copy the ID by right-clicking the session in the sidebar.'

/** Delete the projection-cache file of a gone session (official gap ② workaround). */
function cleanupProjectionCache(sessionIds: readonly string[]): void {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const dir = join(home, 'storages', 'session_projcache', 'sessions')
  for (const id of sessionIds) {
    try {
      rmSync(join(dir, `${id}.json`), { force: true })
    } catch {
      // A missing or locked file must never break the deletion flow; the
      // residue is inert and can be cleaned manually (see vault note 03).
    }
  }
}

/**
 * Register the deletion tool, command, and cache-cleanup listener.
 * @param ctx - host context.
 */
export function apply(ctx: Context): void {
  // 工具入口（防御式：官方若抢占 session_delete，让位）
  try {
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
        if (args.session_id.trim() === caller.id) {
          throw new HarnessError('session_delete cannot delete the calling session', 'SESSION_DELETE_SELF')
        }
        const outcome = await performSessionDelete(ctx, args.session_id)
        if (!outcome.ok) throw new HarnessError(outcome.message ?? 'deletion failed', outcome.code ?? 'SESSION_DELETE_FAILED')
        return { deleted: (outcome.deleted ?? []).join(', ') }
      },
    }))
  } catch (error: unknown) {
    ctx.logger?.warn('session-delete: tool name taken by another plugin (official feature?) — entry yielded', error)
  }

  // 人用命令入口（防御式：官方若抢占 session-delete，让位；input 声明是带参数开关——踩坑⑰）
  ctx.effect(function* () {
    try {
      yield ctx.commands.register({
        definitionId: brandString<CommandDefinitionId>('@w-w-go/dsh-session-delete'),
        name: 'session-delete',
        description: 'Permanently delete a session by ID (irreversible)',
        input: { hint: '<session-id>' },
        handler: async (invocation: CommandInvocation): Promise<CommandResult> => {
          const raw = invocation.rawInput.trim()
          if (raw.length === 0) return { kind: 'error', text: USAGE }
          const id = raw.split(/\s+/)[0]
          if (id === invocation.agent.id) {
            return { kind: 'error', text: 'Cannot delete the session you are typing in — open another session and delete this one from there.' }
          }
          const outcome = await performSessionDelete(ctx, id)
          return outcome.ok
            ? { kind: 'success', text: `Deleted session(s): ${(outcome.deleted ?? []).join(', ')}` }
            : { kind: 'error', text: outcome.message ?? 'Deletion failed' }
        },
      })
    } catch (error: unknown) {
      ctx.logger?.warn('session-delete: command name taken by another plugin (official feature?) — entry yielded', error)
    }
  }, 'session-delete command lifecycle')

  // 投影缓存自动清理（官方缺口② workaround：删除后清 session_projcache 残留文件）
  ctx.on('workspace/session-deleted', ({ sessionIds }) => {
    cleanupProjectionCache(sessionIds)
  })
}