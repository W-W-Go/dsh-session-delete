# session-delete-plugin — DSH 会话永久删除（三入口）

把官方核心 API `ctx.workspaceRegistry.deleteSession()` 包装为**三个删除入口**，
共用一份删除逻辑。DSH 官方 GUI 没有删除入口（会话只能归档），本插件是当前唯一删除通道。

| 入口 | 形态 | 说明 |
|---|---|---|
| Agent 工具 | `session_delete` | 模型工具；仅在用户明确要求删除特定会话时调用 |
| 人用命令 | `/session-delete <session-id>` | 输入框斜杠命令（带参数） |
| GUI 右键菜单 | 「删除会话…」 | 侧边栏会话条目右键；红色危险样式 + 原生确认框；删除后客户端自动 refresh（无幽灵条目） |

## 背景

- DSH 0.4.0-rc.1 内置删除 API（`dsh-workspace` 包 `deleteSession`）：连同 subagent /
  侧边对话后代、已存储历史、全部注册表引用一起删，跨进程写锁保护——但 GUI 和工具都未暴露
- 官方守卫：拒绝删调用者自身；拒绝单独删创建者仍存在的子代理；保温会话（持写句柄）须先释放

## 前提

- DSH `^0.4.0-rc.1`（engines）
- 会话持久化后端支持删除：默认 JSONL 后端支持（`capabilities().delete = true`）；
  SQLite 后端不支持（会以 `WorkspaceSessionDeleteUnsupportedError` 拒绝）

## 安装

desktop app → Plugins →「Add plugin」→ 选本目录（或 `dsh plugin --profile desktop add <本目录>`）

## 验证

- Settings → Plugins → Plugin list：`@w-w-go/dsh-session-delete` Enabled
  （loader entry：`wwgo-session-delete-tool` / `wwgo-session-delete-controller`）
- agent 工具列表出现 `session_delete`；输入框键入 `/session-delete` 有参数提示
- 端到端：三入口各删一个测试会话——GUI 路径删除后列表即时消失、投影缓存自动清理

## 架构

- `src/delete-core.ts` — 删除核心（官方 API 调用 + 6 类错误友好映射），工具/命令共用
- `src/index.ts` — host 主模块：工具 + 命令注册 + `workspace/session-deleted` 监听（投影缓存自动清理）
- `src/controller.ts` — Remote 控制器（命名空间 `sessionDelete`）；tsc 单独编译（装饰器不被 rolldown/oxc 转换）
- `src/client/index.ts` — client 半：右键菜单项 + 确认框 + 直连 RPC 删除 + `sessions.refresh()`

防御式注册：三入口的用户面名字被未来官方功能抢占时优雅让位（跳过该入口、插件其余照常）；
loader entry id 带 `wwgo-` 前缀，避免与官方撞名。

## 已知限制（官方 API 边界）

- **保温会话删不掉**：当前 DSH 运行内创建/打开过的会话被应用保温（持写句柄），须先重启 DSH 再删
- **附件不随删清理**：被删会话的图片/文件附件留在共享附件存储（归属映射删后丢失，无法精确摘除）

## 开发

```bash
pnpm install && pnpm build
# = tsdown（index + client）+ tsc（controller，装饰器需 tsc）
```

## License

MIT — 见 [LICENSE](LICENSE)