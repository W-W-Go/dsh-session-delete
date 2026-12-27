/**
 * session-delete —— client 半（v0.3.0）：侧边栏会话右键菜单「删除会话…」项。
 *
 * 流程：原生确认框 → Remote sessionDelete.delete → 成功则 sessions.refresh()
 * 重拉宿主权威列表（消幽灵条目——官方删除无客户端联动缺口）→ 失败 alert 友好错误。
 *
 * 防御式注册：菜单 id 被未来官方功能抢占时优雅让位（官方同功能就位，本插件该退休）。
 * 撞车预案见 Obsidian `DSH配置/03-会话删除插件`。
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'

/** Dictionary namespace owned by this plugin. */
const NS = 'sessionDelete'

/** Cordis plugin name. */
export const name = 'session-delete-client'

/** Services required before registration. */
export const inject: string[] = ['contextMenus', 'sessions', 'locale']

const DICT = {
  en: {
    'menu.deleteSession': 'Delete session…',
    'confirm.delete': 'Permanently delete session "{title}" ({id}) together with its subagent and side descendants?\n\nThis removes the stored history and every workspace reference. This cannot be undone.',
    'delete.failed': 'Deletion failed',
    'delete.unavailable': 'session-delete controller unavailable',
  },
  zh: {
    'menu.deleteSession': '删除会话…',
    'confirm.delete': '确定永久删除会话「{title}」（{id}）及其子代理/侧边对话后代吗？\n\n这会移除已存储历史和全部工作区引用，不可撤销。',
    'delete.failed': '删除失败',
    'delete.unavailable': 'session-delete 控制器不可用',
  },
} as const

/**
 * Register the sidebar session delete menu entry.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, DICT), 'session-delete: dictionaries')

  try {
    ctx.contextMenus.register({
      id: 'session.delete',
      target: 'session',
      order: 900,
      observe: () => [ctx.locale],
      resolve: (target) => {
        const t = ctx.locale.bind(NS)
        return [{
          id: 'delete',
          label: t('menu.deleteSession'),
          danger: true,
          separatorBefore: true,
          run: () => { void performDelete(ctx, target.sessionId) },
        }]
      },
    })
  } catch (error) {
    console.warn('session-delete: menu id "session.delete" taken (official feature?) — entry yielded', error)
  }
}

/** Confirm → remote delete → refresh list (ghost fix) / alert friendly failure. */
async function performDelete(ctx: ClientContext, sessionId: string): Promise<void> {
  const t = ctx.locale.bind(NS)
  const title = ctx.sessions.list.getSnapshot().byId[sessionId]?.title ?? sessionId
  if (!window.confirm(t('confirm.delete', { title, id: sessionId }))) return
  const endpoint = ctx.remote?.sessionDelete
  if (endpoint === undefined) {
    window.alert(t('delete.unavailable'))
    return
  }
  try {
    const result = await endpoint.delete(sessionId)
    if (result !== undefined && result.ok === true) {
      // Ghost fix: re-pull the Host-authoritative session list so the removed
      // entry disappears from every client surface without a page reload.
      await ctx.sessions.refresh()
    } else {
      window.alert(result !== undefined && result.message !== undefined ? result.message : t('delete.failed'))
    }
  } catch (error) {
    window.alert(error instanceof Error ? error.message : String(error))
  }
}