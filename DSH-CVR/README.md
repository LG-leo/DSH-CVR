# DeepSeek Harness - CVR

## 来源：

- GNU General Public License v3.0:`clash verge rev/clash verge rev` <see license.md>

- MIT:`DeepSeek/DeepSeek Harness` <see LICENSE>

- MIT:`kanghelyu/dsh-deepseek-flow` <see LICENSE>

--all fork/clone in github.com

--技术验证：clash verge rev-llm repo [CVR-LLM][(https://github.com/LG-leo/clash-verge-rev-llm)]

- Other change:<see LICENSE>:MIT

---

---

## DSH-CVR 定制状态

### 已完成

- **内置 `deepseek-flow` 工作流插件**
  - 已迁移至 `extensions/deepseek-flow/` 并接入根 `pnpm-workspace.yaml`（移除嵌套锁文件，统一使用 `workspace:*` 保持 `@deepseek-ai/dsh-tools` 单例）。
  - 已加入 `apps/cli/package.json`、`PROFILE_TEMPLATES.web.bundles`（`packages/util/official-bundles/src/bundles.ts`）和 `HIDDEN_BUNDLES`（`plugin-manager.ts`），Web profile 默认启用。
  - 已将 `skills/deepseek-flow/SKILL.md` 及测试（`document-workflow.test.mjs`、`editor-contract.test.mjs`、`execution-contract.test.mjs`、`rsi.test.mjs`）统一对齐到 **RSI v2**（`recorded` / `promoted` / `rollback` / `reset` + `candidate: true`），并改用 `tmpdir()` 与 `import.meta.url` 避免污染工作区。
- **GitHub Action 自动拉取 Mihomo 内核**
  - 已内置 `.github/workflows/fetch-mihomo-kernels.yml`，支持按 `stable_version`（默认 `v1.19.36`，支持 `latest`）和 `alpha_version`（默认 `latest`）拉取 Linux/Windows 共 8 个二进制并输出 `SHA256SUMS.txt` 与 artifact `mihomo-kernels-linux-windows`。
- **目录级 Node 24 / pnpm 隔离**
  - 已提供 `.node-version`、`.nvmrc`（`24.24.0`）、`.envrc`、`env.sh`；`.local/` 与内核目录已加入 `.gitignore`，不污染系统全局 Node 环境。
- **工作区清理**
  - 已移除重复锁文件 `bun.lock`，统一使用 `pnpm-lock.yaml`。
  - 已删除依赖不存在脚本 `tools/check_structure.py` 的 3 个 `analysis-mode/*/check-structure-tool.js`（保留空数组 `cordis.patch.yml` 与 `restrict.js`）。
  - 已断开并移除 `benchmarks/` 与 `packages/connector/`（静态离线目录暂保留以兼容单测快照）。
- **构建与测试验证（macOS arm64，Node `v24.24.0`，pnpm `11.28.5`）**
  - Host 构建（56 个 Typert 产物 + 全部 host 包）、Client / Web（Vite 8.72s）/ Desktop（welcome 3.39s）构建通过。
  - `packages/computer-use/cua-mcp/tests/composition.spec.ts:153` 已按 `createNativeFixture(selectorPid)` 传入 `undefined`。
  - `official-bundles.spec.ts`（6/6）与 `extensions/deepseek-flow/test/*.test.mjs` 回归通过。

### 待办 / 还缺什么

1. 验证web的基础功能
2. desktop打包流程验证
3. 成功打包desktop
4. 添加新功能
5. 发布DeepSeek-Harness-Clash-Verge-Rev(DSH-CVR)0.1r.c.

**桌面端打包配置（按需）**：运行 `pnpm --filter @deepseek-ai/dsh-desktop run check:package` 或正式打包前，需将 `apps/desktop/.env.macos.example` 复制为本地 `apps/desktop/.env.macos` 并填写配置（切勿提交到仓库）。

---

#### web - 验证：

1. clash verge rev mihomo-MetaCubeX core没有加入到里面
2. 插件类正常运作
3. 不知道为什么，deepseek harness账号是同步官方版本的
4. 但是model不同步官方版本
5. 然后到话，extension（dsh-deepseek-flow）没有被正确加载


### 常用验证命令（zsh）

```zsh
pnpm run build:check
```

完整的 DSH-CVR Desktop 应用，还需要解决剩余构建错误，并验证 Desktop 打包流程。

`pnpm --filter @deepseek-ai/website dev`

`pnpm run start:web`

website wrong:project-doc-site: docs/user/guide/index.zh.md
links to missing path "../../../README.zh.md".

`pnpm --filter @deepseek-ai/website build`