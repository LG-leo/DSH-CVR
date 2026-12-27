# 缺失与已断开项目清单（MISSING.md）

本文件标注当前 `DSH-CVR` 仓库中**缺失**、**已故意断开**、或**需通过 CI / 本地另行获取**的内容（对比 `pnpm-lock.yaml` 中的 469 个原始 importer）。

## 1. 已故意断开并移除的工作区目录（10 项）

以下目录未包含在当前仓库中；对应的 `workspace:*` 依赖、脚本和运行时行已从 `package.json`、`pnpm-workspace.yaml`、`packages/bundle/base/` 移除。本地首次执行 `pnpm install --no-frozen-lockfile` 时会自动从 `pnpm-lock.yaml` 中同步剔除：

1. `benchmarks`
2. `packages/connector/cli-account`（已从 `packages/bundle/base` 依赖与 `cordis.patch.yml` 移除）
3. `packages/connector/upstream-skills`（已从 `packages/bundle/base` 依赖与 `cordis.patch.yml` 移除）
4. `packages/connector/dingtalk`（已从根 `package.json` `devDependencies` 移除）
5. `packages/connector/feishu`（已从根 `package.json` `devDependencies` 移除）
6. `packages/connector/linear`（已从根 `package.json` `devDependencies` 移除）
7. `packages/connector/notion`（已从根 `package.json` `devDependencies` 移除）
8. `packages/connector/tencent-docs`（已从根 `package.json` `devDependencies` 移除）
9. `packages/connector/tencent-meeting`（已从根 `package.json` `devDependencies` 移除）
10. `packages/connector/wecom`（已从根 `package.json` `devDependencies` 移除）

> 注：`packages/util/official-bundles/` 中保留了静态离线展示目录 `CONNECTOR_BUNDLES` / `OFFICIAL_CONNECTOR_CATALOG`（无 workspace 依赖），以免破坏 UI 单测快照。

## 2. 通过 GitHub Action 获取的二进制（不入 git）

- `clash-verge-内核- Linux/`（`amd64`/`arm64`：`verge-mihomo`、`verge-mihomo-alpha`，共 4 个文件）
- `clash-verge-内核- Windows/`（`amd64`/`arm64`：`verge-mihomo.exe`、`verge-mihomo-alpha.exe`，共 4 个文件）

获取方式：运行 `.github/workflows/fetch-mihomo-kernels.yml`（`workflow_dispatch`），下载 `mihomo-kernels-linux-windows` artifact 解压至仓库根目录；Linux/macOS 解压后需执行 `chmod +x`。

> `clash-verge-内核- MAC OS/`（`clash-verge`、`verge-mihomo`、`verge-mihomo-alpha`）仍保留在仓库内，未改动。

## 3. 需在本地环境准备的工具与配置

- **Node.js `v24.24.0` LTS + `pnpm@11.28.5`**：`.local/` 已 gitignore，不入仓库；本地可用 `nvm use` / `corepack` 或按 `AAA.md` 放入 `./.local/opt/node24`。
- **`~/.dsh/cordis.patch.yml`**：`analysis-mode/` 下三个模式的 `cordis.patch.yml` 均为空数组 `[]`（权威 preset 配置在用户主目录，未随仓库提供）。
- **`tools/check_structure.py`**：仓库中不存在，已删除三个 `analysis-mode/*/check-structure-tool.js` 引用文件。
- **`.env` / `.env.local`**：含敏感密钥或本地配置，已从 git 跟踪中移除并加入 `.gitignore`。
- **`pnpm-lock.yaml` 待刷新**：本机未完成全量 470 包安装，推送后请在本地执行 `pnpm install --no-frozen-lockfile && pnpm run build` 刷新锁文件。

## 4. 已从上游 `d916a73f4d63229f0c45bba17e6c51acf2e9b77e` 补齐的目录

- `apps/web`（`@deepseek-ai/dsh-web-frontend`）
- `apps/plugin-market-generator`
- `website`
