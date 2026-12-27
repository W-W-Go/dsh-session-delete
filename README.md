# session-delete-plugin — DSH 会话永久删除工具（自研插件 03）

把官方核心 API `ctx.workspaceRegistry.deleteSession()` 包装为模型工具 `session_delete`，
让 agent 能永久删除会话。不可逆操作。

## 背景

- DSH 0.4.0-rc.1 内置删除 API（`dsh-workspace` 包），但 GUI 和工具都未暴露——会话只能归档
- 本插件是最小的 host 半包装：注册一个模型工具，无 UI、无 client 半
- API 语义（官方）：删除含 subagent / 侧边对话后代 + 已存储历史 + 全部注册表引用；
  跨进程写锁保护；拒绝删调用者自身、拒绝单独删创建者仍存在的子代理

## 前提

- DSH `^0.4.0-rc.1`（engines）
- 会话持久化后端支持删除：默认 JSONL 后端支持（`capabilities().delete = true`）；
  SQLite 后端不支持（会以 `WorkspaceSessionDeleteUnsupportedError` 拒绝）

## 安装

desktop app → Plugins →「Add plugin」→ 选本目录（或 `dsh plugin --profile desktop add <本目录>`）

## 验证

- Settings → Plugins → Plugin list 搜 `tool-session-delete` → Enabled
- agent 工具列表出现 `session_delete`
- 端到端：新建一次性会话 → 让 agent 删除它 → GUI 列表实时消失、磁盘日志目录消失

## 开发

```bash
cd /Users/wu/Documents/AI-Projects/my_DSH/DSH-plugins/session-delete-plugin
pnpm install && pnpm build   # 产出 lib/index.js
```

规范与踩坑：Obsidian `DSH配置/DSH 自研插件开发指南`；插件手册：`DSH配置/03-会话删除插件`

## 安全注意

- 工具拒绝删除调用会话自身（`SESSION_DELETE_SELF`）
- 删除失败**不撤销已发生的效果**（已停的 agent 不复活）；删除期间不阻止准入
  （见 dsh-workspace README「已知限制与延期工作」）
- agent 调用前应与用户确认目标会话；GUI 暂无删除入口，本工具是唯一删除通道