/**
 * session-delete —— client 半（v0.3.1）：侧边栏会话右键菜单「删除会话…」项。
 *
 * ⚠️ 调用机制（v0.3.1 修正）：客户端 `ctx.remote` 命名空间由官方包静态组装
 * （dsh-api-remotes 逐包 import /remote 存根），第三方命名空间进不去——
 * v0.3.0 的 `ctx.remote.sessionDelete` 恒为 undefined。正确路径是底层通用 RPC：
 * `connection.rpc.call('/api', '<namespace>/<method>', { args }, signal)`
 * （官方网关客户端自身就是这么调的，见 dsh-api-gateway client invoke）。
 * 端点名 = sessionDelete/delete（namespace 来自控制器构造器，method 来自 @Remote）。
 *
 * 流程：原生确认框 → RPC 删除 → 成功则 sessions.refresh() 重拉宿主权威列表
 * （消幽灵条目）→ 失败 alert + console 双通道报错。
 *
 * 防御式注册：菜单 id 被未来官方功能抢占时优雅让位。
 * 撞车预案见 Obsidian `DSH配置/03-会话删除插件`。
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'

/** Dictionary namespace owned by this plugin. */
const NS = 'sessionDelete'

/** Cordis plugin name. */
export const name = 'session-delete-client'

/** Services required before registration. */
export const inject: string[] = ['contextMenus', 'sessions', 'locale', 'connection']

/** Host endpoint of the session-delete Remote controller (namespace/method). */
const DELETE_ENDPOINT = 'sessionDelete/delete'

const DICT = {
  en: {
    'menu.deleteSession': 'Delete session…',
    'confirm.delete': 'Permanently delete session "{title}" ({id}) together with its subagent and side descendants?\n\nThis removes the stored history and every workspace reference. This cannot be undone.',
    'delete.failed': 'Deletion failed',
    'delete.unavailable': 'session-delete host controller unreachable (connection service missing)',
    'delete.noResult': 'Deletion returned no result',
  },
  zh: {
    'menu.deleteSession': '删除会话…',
    'confirm.delete': '确定永久删除会话「{title}」（{id}）及其子代理/侧边对话后代吗？\n\n这会移除已存储历史和全部工作区引用，不可撤销。',
    'delete.failed': '删除失败',
    'delete.unavailable': 'session-delete 宿主控制器不可达（connection 服务缺失）',
    'delete.noResult': '删除调用没有返回结果',
  },
} as const

/** Surface a failure both to DevTools and to the user. */
function report(message: string): void {
  console.error('session-delete:', message)
  window.alert(message)
}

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

/** Confirm → host RPC delete → refresh list (ghost fix) / report friendly failure. */
async function performDelete(ctx: ClientContext, sessionId: string): Promise<void> {
  const t = ctx.locale.bind(NS)
  const title = ctx.sessions.list.getSnapshot().byId[sessionId]?.title ?? sessionId
  if (!window.confirm(t('confirm.delete', { title, id: sessionId }))) return

  const connection = ctx.get('connection')
  if (connection === undefined) {
    report(t('delete.unavailable'))
    return
  }
  const controller = new AbortController()
  try {
    // wire 约定（dsh-api-gateway srcDescriptor）：args 是 plain-object，键 = 参数 wire 名
    // （= TS 参数名）；末尾 signal 参数是取消句柄，由网关自附，不用传。
    const wire = await connection.rpc.call('/api', DELETE_ENDPOINT, { args: { sessionId } }, controller.signal)
    if (!wire.ok) {
      const error = wire.error as { readonly message?: string } | undefined
      report(error?.message ?? t('delete.failed'))
      return
    }
    const outcome = wire.value as { readonly ok?: boolean; readonly message?: string } | undefined
    if (outcome === undefined) {
      report(t('delete.noResult'))
      return
    }
    if (outcome.ok === true) {
      // Ghost fix: re-pull the Host-authoritative session list so the removed
      // entry disappears from every client surface without a page reload.
      await ctx.sessions.refresh()
    } else {
      report(outcome.message ?? t('delete.failed'))
    }
  } catch (error) {
    report(error instanceof Error ? error.message : String(error))
  }
}