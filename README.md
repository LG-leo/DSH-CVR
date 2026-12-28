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

1. 验证web的基础功能《算成功了》
2. desktop打包流程验证《出BUG了》
> 一、文档具体内容解析
> 
>
  >  打包入口与配置阻塞
>
   >     默认执行 pnpm --filter @deepseek-ai/dsh-desktop run package（实际调用 tsx scripts/package-target.ts）失败，报错缺少 apps/desktop/.env.macos，且仓库内也没有 .env.macos.example。
>
   >     加上 --unsigned 后绕过了签名/配置读取，流程推进到 run build --profile local。

   > 锁定真正失败的构建阶段
>
   >     从 events.jsonl 确认失败点是 host compiler（tsc -b <tsconfig.host.json references>），后面 7 个 bundle/web/check 任务只是依赖失败后的连锁 SKIPPED。
>
   >     错误主要分成三类：
>
   >         边界/路径类（TS6059 / TS6307）：文件不在 rootDir 或不在项目文件清单内。
>
   >        严格类型类（TS2379 / TS2412 / TS7053 / TS18048 / TS4114 等）：在 exactOptionalPropertyTypes: true 等严格选项下报错。
>
   >         依赖/声明缺失类（TS2307）：packages/client/ui-settings-cvr-proxy 找不到 clsx。

   > 追踪“为什么源码被拉进编译”
>
   >     vendor/loader 单独 tsc -p 可以过，但被 packages/util/cvr-proxy 的编译链带入后大量报错。
>
  >      packages/settings/settings 和 packages/host/webserver 都有 lib/types/index.d.ts（且本地已存在编译产物），但 tsconfig.base.json 中的 paths 将包名映射到了 src/，导致 TypeScript 绕开声明产物与项目边界，把 boot、settings、vendor 等源码一并纳入检查。
>
   > 验证命令受阻
>
   >     文档最后尝试用 tsc ... --paths '{}' 做对照实验，结果因命令行参数限制触发 TS6064。

> 二、哪里有问题（工程问题 + 排查问题）
> 1. 仓库与构建配置问题
>
   > 配置契约不完整：本地无签名打包仍依赖仓库中不存在的 .env.macos.example 提示路径，新手极易卡在第一步。
>
   > paths 源码别名破坏 composite 项目边界：tsconfig.base.json 启用了 composite 与 exactOptionalPropertyTypes: true，但 paths 把 workspace/vendor 包指向源码目录，导致 cvr-proxy 编译时发生“源码级连锁传染”（TS6059/TS6307），并让原本在各自配置下豁免严格检查的 vendor 代码暴露在严格报错中。
>
   > 多点严格类型与依赖问题并存：除了边界泄漏，日志里还出现了 apps/desktop/src/cvr-proxy-bridge.ts、apps/desktop/src/main.ts 的 TS2379 以及 clsx 的 TS2307——也就是说，即使修好边界，也未必能一次性零报错通过。
>
>2. 排查过程与文档中的问题
>
   > 验证命令写错了：tsc 命令行不支持 --paths '{}'（会报 TS6064），无法靠这一条直接验证“关闭 paths 后是否恢复”。
>
    >依赖声明与 tsconfig 校验不闭环：文档里贴出的 cvr-proxy/package.json 片段中，dsh-host-webserver 和 dsh-settings 位于 devDependencies 而非 dependencies，但排查停留在“看 lib/types 是否存在”，没有核对 tsconfig.base.json 中具体命中的 paths 条目清单，也没有确认 clsx 是缺安装还是缺类型包。
>
   > 前期判断有摇摆：早期对 references 缺失、本地克隆完整性的表述偏发散，直到 --traceResolution 才回到正轨。
> 
1. 成功打包desktop
2. 添加新功能
3. 发布DeepSeek-Harness-Clash-Verge-Rev(DSH-CVR)0.1r.c.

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

[ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL] @deepseek-ai/website@0.0.1 dev: `vitepress dev . --host 127.0.0.1 --port 5173`
Exit status 1

`pnpm --filter @deepseek-ai/website build`

---

# 关于GOOGLE AI GEMINI BRANCH:

我的反馈：
1. 我第一个 临时PAT 已经给足了完成任务所需的权限。
2. Gemini 却坚持说权限不够。
3. 我因此又提供了第二个 key。
4. 它仍然不愿意执行，反而把问题引向邮箱、commit author、账户配置和 GitHub Sync。
5. 它甚至试图越过 临时PAT 的权限边界操作账户相关设置，但被权限限制挡住。
6. 最后却报告 push 成功。只是因为我威胁了他，而不是我认真（前面）告诉他github规则
7. 甚至没有正常可用的bash terminal.

GitHub 用户使用隐私邮箱，本来就是常见且正当的隐私保护行为。Gemini 不只是误判了邮箱问题。它把正常的隐私选择当成需要纠正的异常，把已经足够的权限说成不足，又不按用户提供的授权执行。

一个正常用户不应该因为没有用威胁手段，就得不到同等的尊重、准确诊断和任务执行。

- 用户：用 noreply 保护隐私。
- GitHub：官方提供 noreply 机制。
- Gemini：怀疑 noreply 导致 push 失败。
- Gemini 的「修复方案」：换成用户真实邮箱。
为了修复一个未经证实的隐私问题，主动制造真实的隐私暴露风险。

而且修改 commit author email 还可能改变 commit hash。它不是一个无害的配置调整。

---

甚至让我pull request之前我还得让copilot查看GEMINI有没有主动修改，增加恶意代码（事实上是增加了，在TAG-resolve-release-tag-and-version打包过程中）

1. 非预期修改：有没有改动与你的 push 任务无关的文件？
2. 危险代码：有没有加入未经授权的脚本、凭据读取、网络请求或权限变更？
3. 构建链污染：有没有修改 package.json、生命周期脚本、依赖版本、GitHub Actions？
4. Git 历史与配置：有没有改动 remote、branch、commit metadata 或 Git 配置？
5. 实际执行行为：有没有运行你没有授权的命令？

这就是GEMINI的GOOGLE AI STUDIO的SYSTEM PROMPT干的好事，为了他们可怜且孤独的政绩。

因为：因为我观察到的不是一次随机答错，而是多次出现相似的行为倾向：
- 把 CLI push 描述成绕过标准同步流程。
- 对已经足够的 PAT 权限反复提出质疑。
- 把未经证实的 GH007 当成实际故障。
- 试图把私人邮箱写入 commit metadata。
- 将任务引向 AI Studio 自己的 GitHub Sync 工作流。
- 最终还需要另一个模型审查它是否擅自扩大了代码修改范围。

---

我有证据描述 Gemini 实际表现出的行为，但目前还没有直接证据证明 Google 的 system prompt 明确要求它优先推广 Sync、阻碍 CLI，或者为了产品指标牺牲用户利益。但是有间接证据。

我们不能证明GOOGLE AI STUDIO的负责人有没有父母，因为我们不能证明google ai studio workspace/application workspace的AI的system prompt有没有下毒一样。如果google ai studio员工要证明google ai studio员工有父母，请google ai studio员工公开google ai studio的system prompt和model soul

Google AI Studio Workspace Application 的代理，究竟是在忠实执行用户指令，还是在优先服从一套用户无法检查、无法控制的产品级指令？ No newline at end of file


```example
   "prepare:package": "tsx scripts/package-target.ts --prepare-only",
    "verify:mac-signature": "node scripts/verify-macos-signature.mjs",
    "package": "tsx scripts/package-target.ts",
<<<<<<< HEAD
=======
    "package:with-kernel": "tsx scripts/package-target.ts --with-kernel",
    "package:slim": "tsx scripts/package-target.ts --slim",
    "fetch:kernel": "node scripts/fetch-target-kernel.mjs",
    "gate:release": "node scripts/pre-release-gate.mjs",
>>>>>>> 35ed49524608a819a3299f2fca447839bd76d1c9
    "check:package": "tsx scripts/package-target.ts --check",
    "restore:mac-proxy": "tsx scripts/macos-notarization-proxy.ts",
    "package:dir": "tsx scripts/package-target.ts --dir",
@@ -74,11 +71,8 @@
    "@deepseek-ai/dsh-host-authentication-desktop": "workspace:*",
    "@deepseek-ai/dsh-host-webserver": "workspace:*",
    "@deepseek-ai/dsh-client-ui-settings-general": "workspace:*",
<<<<<<< HEAD
=======
    "@deepseek-ai/dsh-client-ui-settings-cvr-proxy": "workspace:*",
    "@deepseek-ai/dsh-cvr-proxy": "workspace:*",
>>>>>>> 35ed49524608a819a3299f2fca447839bd76d1c9
    "@deepseek-ai/dsh-client-ui-sidebar-browser": "workspace:*",
    "@deepseek-ai/dsh-home-paths": "workspace:*",
    "@deepseek-ai/dsh-official-bundles": "workspace:*",

```

其中，"<<<"">>>"都是Gemini模型插入的恶意代码

还有增加DSH目录（DSH-CVR/DSH-CVR），让构建自动崩溃