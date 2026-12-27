# DSH-CVR 本地全量构建指南（AAA）

这份文档用于在你自己的本地机器上完成 `DSH-CVR` 的完整安装、构建与内核拉取。

## 1. 环境准备

仓库要求：
- Node.js：`^24.22.3 || >=26.13.1`（推荐 `v24.24.0` LTS，已在 `.node-version` / `.nvmrc` 固定）
- pnpm：`11.28.5`（见根 `package.json` 的 `packageManager`）

### 方式 A：使用项目内隔离的 Node 24 + pnpm（不污染系统）

如果你把 Node `v24.24.0` 解压到 `./.local/opt/node24`（并在其中启用/安装 `pnpm@11.28.5`）：

```sh
# 仅在当前 shell 生效，不修改系统 Node 或其他目录
source ./env.sh

# 或者单条命令直接调用
./.local/bin/pnpm -v

# 如果某条命令需要 node 本身也是 v24
export PATH="$PWD/.local/opt/node24/bin:$PATH"
```

如果使用 `direnv`，执行一次 `direnv allow` 即可自动读取 `.envrc`（仅在进入 `DSH-CVR` 目录时生效）。

### 方式 B：使用 nvm / fnm / Volta

```sh
nvm use   # 读取 .nvmrc (24.24.0)
corepack enable
corepack prepare pnpm@11.28.5 --activate
```

## 2. 当前仓库已做好的结构改动

- **内置 `deepseek-flow`**：
  - 已从 `package of dsh-workflow(需要内置)/` 重命名为 `extensions/deepseek-flow/`。
  - 已接入根 `pnpm-workspace.yaml` 和 `package.json` `workspaces`，并将 `@deepseek-ai/*` 改为 `workspace:*` / `workspace:~`，保证 `@deepseek-ai/dsh-tools` 单例。
  - 已加入 `apps/cli/package.json` 的 `dependencies`，并加入 `packages/util/official-bundles/src/bundles.ts` 的 `PROFILE_TEMPLATES.web.bundles` 和 `plugin-manager.ts` 的 `HIDDEN_BUNDLES`，启动 `web` profile 即默认启用。
  - `extensions/deepseek-flow/lib/` 已在 `.gitignore` 中豁免（`!/extensions/deepseek-flow/lib/**`），不会被根 `lib/` 规则误忽略。
- **已断开并移除 `benchmarks` 与 `connector`**：
  - 已删除 `benchmarks/` 目录和 `package.json` 中的 `build:bench`、`test:bench*`、`check:ci:bench*` 脚本，并确认 `pnpm-workspace.yaml` 无 `- benchmarks`。
  - 已删除 `packages/connector/` 目录，移除了根 `package.json` 中 7 个 connector `devDependencies`（钉钉、飞书、企微、腾讯会议、Linear、Notion、腾讯文档），以及 `packages/bundle/base/package.json` 和 `packages/bundle/base/cordis.patch.yml` 中的 `dsh-cli-account`、`dsh-upstream-skills`。
  - 注：`packages/util/official-bundles/` 中的静态离线展示列表 `CONNECTOR_BUNDLES` / `OFFICIAL_CONNECTOR_CATALOG` 暂保留（无 workspace 依赖），以免破坏 UI 单测快照。
- **已清理 `analysis-mode` 失效引用**：
  - 删除了三个 `analysis-mode/*/check-structure-tool.js`（依赖仓库不存在的 `tools/check_structure.py`）。
  - 三个 `cordis.patch.yml` 保持空数组 `[]`，权威 preset 配置仍放在 `~/.dsh/cordis.patch.yml`。
- **已清理重复锁文件**：删除了 `bun.lock`，统一使用 `pnpm-lock.yaml`。

## 3. 拉取 Linux & Windows Clash (Mihomo) 内核

仓库已内置 GitHub Action：`.github/workflows/fetch-mihomo-kernels.yml`。

1. 推送代码到 GitHub 后，打开 **Actions -> Fetch Clash (Mihomo) Kernels (Linux & Windows) -> Run workflow**。
2. 参数默认值：
   - `stable_version`: `v1.19.36`（也可填 `latest`）
   - `alpha_version`: `latest`（自动解析滚动更新的 `Prerelease-Alpha`，也可填固定后缀如 `alpha-500a0d7`）
3. 下载生成的 `mihomo-kernels-linux-windows` artifact，解压到 `DSH-CVR/` 根目录（覆盖合并出 `clash-verge-内核- Linux/` 和 `clash-verge-内核- Windows/`，两者已 gitignore 不会误提交）。
4. **Linux / macOS 解压后记得补执行权限**（GitHub artifact zip 会丢失 `+x` 位）：

```sh
chmod +x \
  "clash-verge-内核- Linux/amd64/verge-mihomo" \
  "clash-verge-内核- Linux/amd64/verge-mihomo-alpha" \
  "clash-verge-内核- Linux/arm64/verge-mihomo" \
  "clash-verge-内核- Linux/arm64/verge-mihomo-alpha"
```

## 4. 安装依赖并全量构建

因为调整了 workspace 成员（新增 `extensions/deepseek-flow`，移除了 `benchmarks` 和 `packages/connector`），**首次安装请加 `--no-frozen-lockfile` 以更新 `pnpm-lock.yaml`**：

```sh
# 1. 安装全部 workspace 依赖并同步锁文件
pnpm install --no-frozen-lockfile

# 2. 全量构建（含 artifacts + type check + docs）
pnpm run build

# （可选）单独验证 deepseek-flow 插件单测
node --test extensions/deepseek-flow/test/*.test.mjs

# （可选）单独验证 official-bundles 单测
pnpm vitest run packages/util/official-bundles/tests/official-bundles.spec.ts
```

## 5. 启动

```sh
# 启动 Web（需在环境变量或 .env 中配置 DEEPSEEK_API_KEY）
pnpm run dev:web

# 或使用构建产物直接启动
pnpm run start:web

# 启动桌面版（需对应平台桌面环境）
pnpm run dev:desktop
```

## 6. 常见问题排查

- **提示缺少 `apps/web`（`@deepseek-ai/dsh-web-frontend`）**：当前本地工作区应已包含 `apps/web/`；若在你自己克隆的远端分支上缺失，可从上游基准提交 `d916a73f4d63229f0c45bba17e6c51acf2e9b77e`（`https://github.com/deepseek-ai/deepseek-harness.git`）单独检出 `apps/web`。
- **`deepseek-flow` 工具调用报错**：确保没有在 `extensions/deepseek-flow/node_modules/` 下产生独立嵌套的 `@deepseek-ai/dsh-tools`；通过根 workspace 安装即可保持单例。
- **`pnpm run lint` / `verify-*` 报错**：若因移除了 `packages/connector` 触发离线目录/文档检查，可按报错信息更新对应测试快照或文档引用。
