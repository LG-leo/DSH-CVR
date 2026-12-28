# DeepSeek Harness - CVR

## 来源：

- GNU General Public License v3.0:`clash verge rev/clash verge rev` <see license.md>

- MIT:`DeepSeek/DeepSeek Harness` <see LICENSE>

- MIT:`kanghelyu/dsh-deepseek-flow` <see LICENSE>

--all fork/clone in github.com

--技术验证：clash verge rev-llm repo [CVR-LLM][(https://github.com/LG-leo/clash-verge-rev-llm)]

- Other change:<see LICENSE>:MIT; 相关deepseek harness 少部分代码进行了修复和重构处理，并进行修改，硬连接/减少硬连接将会在明年1～2月删除。该repo永久不会随官方更新 [12月28日因action多轮出错后声明]

---

# Bug Report

1. - System.Text.Json 11.0.0 出现了 NU1903 高危漏洞警告。<windows><官方自带>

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
2. desktop打包流程验证《成功》
3. 成功打包desktop《一半成功》
- windows:这意味着我们不能简单地说官方漏写了宏。

>  至少有三个待验证方向：
> 
> 1. CI 实际 checkout 的 build.mjs 是否包含这个宏。
> 2. cl 最终收到的参数是否包含这个宏。
> 3. MSVC 是否在某个头文件中通过其他方式触发了 STL1011，或者该宏没有覆盖触发位置。
>
> - 而其中，我不知道这个仓库的代码如此糟糕透顶
> 
> 宏确实传进 cl.exe 了，但 STL1011 照样炸：说明是 MSVC 14.52 + C++17 + 依赖链里那个过渡头本身已经不吃这套抑制，属于工具链与源码的硬冲突。<暂时无法解决>
>
> 但问题范围已经明显收窄：
> - MSVC 14.52.37025；
> - /std:c++17；
> - 依赖链间接触发 <experimental/coroutine>；
> - 微软 STL 的 STL1011；
> - 官方构建脚本试图用兼容宏处理旧接口，却仍然失败。
> 
> 这已经是一个需要认真处理的工具链兼容性问题，而不是简单补一行宏就能解决的问题。

4. 添加新功能
5. 发布DeepSeek-Harness-Clash-Verge-Rev(DSH-CVR)0.1r.c.

> 7+ 个互保复活的 Hook、还有瞎搞的多层 system prompt / mode 存储，都不知道怎么简化<期待有人提交Pull request>

**桌面端打包配置（按需）**：运行 `pnpm --filter @deepseek-ai/dsh-desktop run check:package` 或正式打包前，需将 `apps/desktop/.env.macos.example` 复制为本地 `apps/desktop/.env.macos` 并填写配置（切勿提交到仓库）。

---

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

# **DeepSeek Harness（官方 DSH）工程问题与异常行为清单**

> 不要只看机制声称保护什么，要看它实际阻止谁、允许谁修改，以及谁承担维护成本。

- **已观察到**：有文件、命令输出或 CI 日志支持。
- **结构性问题**：从仓库配置和依赖关系中发现。
- **待验证**：目前有异常迹象，但还没有完整证据。

## **1. 仓库结构与依赖管理**

| # | 花活 / 问题        | 已知情况                                                                 |
| - | -------------- | -------------------------------------------------------------------- |
| 1 | Workspace 配置缺失 | 曾发现 `pnpm-workspace.yaml` 缺失，需要恢复。                                   |
| 2 | Lockfile 缺失    | `pnpm-lock.yaml` 缺失，依赖复现受到影响。                                        |
| 3 | 路径硬编码          | 部分文件硬编码特定目录、文件和配置，缺少对应路径就无法正常运行。                                     |
| 4 | Workspace 耦合   | 大约 211 个 workspace packages，多个子项目之间存在复杂依赖关系。                         |
| 5 | Alias 规模庞大     | `cvr-proxy` 涉及 744 个 TypeScript aliases，部分需要重新指向 `.d.ts` 类型入口。       |
| 6 | 项目引用复杂         | Desktop 使用 solution tsconfig，Host、Client 分别通过 project references 构建。 |

## **2. 构建系统与平台兼容性**

\| # | 花活 / 问题 | 已知情况 |\
\|---|---|---|\
\| 8 | Native 平台依赖复杂 | 不同 OS/CPU 对应不同 native packages，安装时出现 Unsupported platform warnings。 |\
\| 9 | Windows C++ 构建失败 | MSVC 14.52 触发 STL1011，涉及已弃用的 `<experimental/coroutine>`。 |\
\| 10 | Slim 与 With-kernel 同时失败 | 两种构建模式都在 `app-cast` 阶段失败，说明不是 kernel 独有问题。 |\
\| 11 | 构建链依赖边界不清晰 | `app-cast` 同时依赖 Windows API、C++/WinRT、LibreOffice Kit SDK 和 MSVC。 |\
\| 12 | 编译配置存在疑点 | 本地 `build.mjs` 已传入 `_SILENCE_EXPERIMENTAL_COROUTINE_DEPRECATION_WARNINGS`，但 CI 仍报 STL1011，原因尚未查明。 |

## **3. 依赖质量与安全告警**

| #  | 花活 / 问题  | 已知情况                                                                 |
| -- | -------- | -------------------------------------------------------------------- |
| 13 | 高危依赖漏洞告警 | `System.Text.Json 11.0.0` 出现 NU1903，涉及两个 GitHub Security Advisories。 |
| 14 | 上游依赖维护问题 | 该依赖来自官方项目，不是 DSH-CVR 自行引入的修改。                                        |
| 15 | 依赖升级风险   | 不能只为了消除警告就盲目升级，否则可能引入新的兼容性问题。                                        |

## **4. 架构与工程维护**

| #  | 花活 / 问题             | 已知情况                                       |
| -- | ------------------- | ------------------------------------------ |
| 16 | Host / Client 双编译体系 | Desktop 内部有不同编译目标和配置。                      |
| 17 | Runtime 与打包耦合       | Runtime、Native、Desktop packaging 之间存在复杂关联。 |
| 18 | 多层配置相互依赖            | 打包涉及 preset、环境变量、独立配置目录、签名和发布记录等。          |
| 19 | 平台构建行为不一致           | macOS 本地成功不代表 Windows CI 或其他平台同样成功。        |
| 20 | 社区恢复成本高             | Fork、二次开发和独立构建需要恢复大量目录、配置和 workspace 关系。   |

## **我认为最值得单独强调的五项**

## **核心问题 TOP 5**

1. **依赖与仓库结构不完整**

   Workspace、Lockfile、目录引用等基础工程信息需要恢复。
2. **复杂的跨项目编译关系**

   744 个 aliases、Host/Client 双编译、project references。
3. **跨平台构建可靠性不足**

   Windows 的 MSVC STL1011 让 Slim 和 With-kernel 同时失败。
4. **依赖安全质量问题**

   官方依赖出现 NU1903 高危漏洞告警。
5. **社区维护负担**

   社区需要自行恢复、修复、验证和维护大量上游工程关系。

## **一个重要的分类原则**

我建议最终 list 不要把所有事情混成一个「官方代码很烂」的结论，而是分成：

1. **Repository defects**：仓库文件、目录、配置、依赖管理问题。
2. **Architecture defects**：模块耦合、编译关系、硬编码。
3. **Build defects**：Windows、macOS、Linux 构建失败。
4. **Dependency & security**：漏洞、版本兼容、依赖维护。
5. **Maintenance burden**：社区为恢复和独立维护付出的成本。

这样以后每条都可以补充：证据、影响范围、复现方式、修复成本。

- 对二次开发：硬连接、路径约束、恢复机制、自检契约，设计得相当细。
- 对依赖管理：却出现 System.Text.Json 11.0.0 的 NU1903 高危漏洞警告。
- 对跨平台构建：Windows 的 MSVC 14.52 仍然卡在 STL1011。
- 对工程可复现性：Workspace、Lockfile、Node 版本和 CI 配置之间还需要额外核对。
- 对社区维护：大量恢复和兼容性工作最终落到了二次开发者身上。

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