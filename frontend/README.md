# 识舟 · 前端

识舟（Cogniship）的前端应用：React 19 + TypeScript + Vite。

完整的功能说明、目录结构、数据存储边界与设计规范见仓库根目录的 [`README.md`](../README.md)。

## 命令

```bash
pnpm install
pnpm dev       # 开发服务器，默认 http://localhost:5173
pnpm build     # tsc -b 类型检查 + vite 生产构建，输出到 dist/
pnpm preview   # 预览生产构建，默认 http://localhost:4173
pnpm lint
```

## 页面一览

| 路由 | 页面 | 是否需要登录 |
| --- | --- | --- |
| `/` | 主页 | 否 |
| `/pomodoro` | 番茄钟 | 否 |
| `/calendar` | 学习日历（含作品图上传） | 否 |
| `/blog` | 个人博客（资料 + 心得帖） | 否 |
| `/goals` | 学习目标 | 是 |
| `/goals/:goalId` | 目标详情（节点拆解 / 考核） | 是 |
| `/logs` | 学习记录 | 是 |
| `/assessments` | 自我考核 | 是 |
| `/login` · `/register` | 登录 / 注册 | — |

前四个页面的数据存在浏览器 `localStorage`（`src/lib/localStore.ts`），无需后端即可完整体验。
