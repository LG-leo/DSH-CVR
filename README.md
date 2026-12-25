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

# 官方repo版本问题：

仓库文件严重缺失（导入不完整）：根目录没有 package.json、pnpm-workspace.yaml、任何 lockfile（pnpm-lock.yaml / bun.lock / bun.lockb）以及 .git 目录；子目录也只保留到 apps/desktop-publisher/，缺少 packages/、vendor/、native/、apps/web/、docs/、scripts/ 等核心目录。而现有的 apps/cli、apps/desktop、apps/desktop-host 都依赖大量 workspace:* / workspace:~ 内部包（如 @deepseek-ai/cordis、@deepseek-ai/dsh-app-boot 等），没有这些目录和根配置无法解析安装。

包管理器不匹配：从 Makefile、AGENTS.md 和 apps/desktop/package.json 来看，该项目本身使用的是 pnpm workspace，而不是 bun install。

node_modules 不存在，且 211/213 个内部 workspace: 包与 9/10 个 workspace 目录、12 个 patch 文件、scripts/、vendor/、packages/、native/ 均缺失（此前执行 bun install 已直接报错：error: Workspace not found "native/system" 及 benchmarks、scripts/review-workbench、website、python/sdk-runtime）。

> 目前已解决：
>
> - packages/、vendor/、native/、apps/web/、docs/，scripts/都弄好了
> - 删除了/website, /snapshots, 部分文件夹/子文件夹下的 /tests等无关文件， 目前没有更新相关硬编码文件。
> - package.json，pnpm-workspace.yaml，lockfile（除了pnpm）都弄好了
> - workspace:~ 211个整合包，9个workspace目录，12 个 patch 文件、scripts/、vendor/、packages/、native/ 都弄好了
