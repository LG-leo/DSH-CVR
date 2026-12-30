# DeepSeek Harness - CVR

BUG-UNKNOWN-005
Category: Geomancy / Infrastructure
Location: GitHub Storage Region, Southeast Corner
Root Cause: Poor drainage; insufficient water proximity
Impact:
- Intermittent build failures
- Spontaneous bug disappearance
- Unexplained successful packaging runs
Mitigation:
- Relocate repository to northwest corner
- Improve water circulation
Status: Pending geomantic validation，总之，这个repo风水不好

## 该repo正在进行对比其他第三方社区版本源码和文件树，进行减少对官方包的基础依赖。

1. DSH-CVR.txt — 254,790 行（28.65 MB；其中 157,034 行是 node_modules、969 行是 .git，其余 96,787 行）
2. DSH-tauri-example-.txt — 38,258 行（2.99 MB；其中 .git 693 行）
3. DSHU--example-.txt — 32,110 行（1.80 MB；其中 .git 45 行）
4. deepseek-harness-desktop.txt — 6,492 行（0.32 MB；其中 .git 44 行）
5. deepseek-harness-studio.txt — 9,763 行（0.56 MB；其中 .git 44 行）

## 来源：

- GNU General Public License v3.0:`clash verge rev/clash verge rev` <see license.md>

- MIT:`DeepSeek/DeepSeek Harness` <see LICENSE>

- MIT:`kanghelyu/dsh-deepseek-flow` <see LICENSE>

--all fork/clone in github.com

--技术验证：clash verge rev-llm repo [CVR-LLM][(https://github.com/LG-leo/clash-verge-rev-llm)]

- Other change:<see LICENSE>:MIT; 相关deepseek harness 少部分代码进行了修复和重构处理，并进行修改，硬连接/减少硬连接将会在明年1～2月删除。该repo永久不会随官方更新 [12月28日因action多轮出错后声明]

--非常棒的repo，让我的大脑无法触发OOM（连逻辑树都没有，怎么可能出现OOM）

---

# Bug Report

1. - System.Text.Json 11.0.0 出现了 NU1903 高危漏洞警告。<windows><官方自带>

---

---

## DSH-CVR 定制状态

### 已完成

1. 验证web的基础功能《算成功了》
2. desktop打包流程验证《成功》

==windows版本之后会出tauri/其他版本，总之windows出的时候，就是重构版出的时候，这个仓库太难维护了。

### 待办 / 还缺什么

3. 成功打包desktop《一半成功》

`tsx scripts/package-target.ts --这个包老是因为增加新功能报错。所有情况下，只要涉及这个就报错。哪怕test全通过。而且永远都看不明白为什么这个地方报错了。而且github能跑的地方本地跑不了，本地能跑的地方github跑不了，偶尔一起出错

```bash
apps/desktop/scripts/package-target.ts

package-target.ts
  │
  ├─ build / build:official
  ├─ build:native（macOS / Windows）
  │
  ├─ pack()
  │    ├─ pack-local-packages.ts（unsigned）
  │    ├─ release:pack（其他模式）
  │    ├─ 生成 DSH / vendor / landlock tarballs
  │    └─ prepare-package-set
  │
  ├─ prepareRuntime()
  │
  ├─ prepare:packages
  ├─ prepare:dsh
  ├─ electron-builder
  └─ smoke test

pnpm run build --profile local

或：
pnpm run build:official

随后 macOS 和 Windows 还会执行 build:native。
```

```bash
DSH-CVR：打包构建链排查记录（更新版）
1. 已确认
项目	当前判断
package-target.ts 实际位置	apps/desktop/scripts/package-target.ts
根目录 scripts/package-target.ts	不存在；之前的路径不能直接使用
Node 版本	本地 24.24.0，符合仓库要求
pnpm 版本	本地 11.28.5，与 packageManager 一致
nvm / npm 配置冲突	已发现 nvm warning，可能造成环境污染，尚未证实是故障原因
Client 构建产物依赖	已确认
Client build record 机制	已确认
DSH / Vendor tarball 清理	packFamilyMembers() 会清空目标目录后重新打包
Landlock staging 清理	已确认
Package-set 清理	已确认
2. Client 构建产物校验机制
 scripts/client-build-environment.ts 中存在两项明确的强制检查：
- 缺少 CLIENT_BUILD_RECORD_PATH 时，要求先执行完整 pnpm run build。
- 当前 Client artifacts 与 build record 不一致时，同样要求重新执行完整构建。
校验范围明确涉及：
apps/web/dist/**/*


这说明项目并非单纯检查 dist 是否存在，而是试图保证构建产物与构建记录一致。

与当前问题的关联：

这支持一个重要假设：
测试可能通过源码或内存模块运行，而 Desktop 打包流程消费的是先前生成的构建产物；两者可能表现不同。

但目前还不能证明 package-target.ts 的实际失败就是由这条机制触发的。
3. package-target 的构建流程
已经确认 packageTarget() 会先执行：
pnpm run build --profile local


或：
pnpm run build:official


macOS / Windows 还会执行：
pnpm run build:native --arch ...


之后才进入 package preparation、runtime preparation 和 Electron packaging。

因此，不能简单认定打包脚本完全跳过了构建。
4. 尚未确认的关键问题
问题	当前判断
Client build record 是否覆盖所有打包入口	待确认
unsigned 与 signed 路径是否经过相同的 Client 校验	待确认
package-target.ts 是否存在未经过该机制的产物消费路径	待确认
runtime、dsh、dsh-pnpm 是否完整清理	待检查
构建产物是否全部由本次 build 生成	待确认
本地旧缓存是否造成假成功	尚未证实
GitHub 与本地是否存在构建环境差异	待对照
TypeScript 锁定版本及实际执行版本是否一致	待核对
5. 下一阶段排查重点
暂时不扩大到整个仓库，优先确认三个问题：
1. 校验覆盖范围：readClientBuildRecord() 是否覆盖所有正式打包路径？
2. 产物新鲜度：prepare:runtime、prepare:packages、prepare:dsh 是否清理并重建各自的输入目录？
3. 测试与打包的差异：测试究竟解析源码，还是解析编译后的 dist / package artifacts？
6. 当前结论
目前已经确认项目存在完整构建前置流程、Client build record 和产物一致性校验机制。

所以，下一步不应该继续泛泛地怀疑「有没有执行 build」，而应该检查：

构建记录的校验覆盖范围，以及所有实际被打包消费的产物是否都受到了这套机制保护。
```

- linux
> Linux 可能是目前唯一能让我确认「至少这条构建路径没出问题」的平台。因为这个一直都没炸

- mac:因为增加了proxy的修复，炸了
> 尚不清楚原因，正在修复中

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

```bash
Termianl输出里已经出现一个比「本地旧缓存」更具体的风险点：CI 的 Node 版本与仓库声明不一致，而且 macOS/Linux 与 Windows 的 pnpm store 策略也不完全相同。

已经能确认的差异：

| 项目 | 仓库/本地 | GitHub_workflow |
|---|---|---|
| Node | 要求 ^24.22.3 || >=26.13.1；本地 24.24.0 | release-desktop.yml 明确使用 Node 22 |
| pnpm store | Desktop target cache 下的 pnpm-store | workflow 另有持久化 store 配置 |
| Runtime store | prepare-dsh.ts 使用 BUILD_PATHS.pnpmStore | 具体传入的 cache 根目录还要核实 |

目前比较可疑的候选是持久 pnpm store 的环境差异，而不是已经被重建的 Runtime 目录

pnpm store 的清理机制
prepare-dsh.ts 的 runtime:reset 会：
- 删除 DSH_OUTPUT_ROOT；
- 删除 PNPM_BUILD_STATE；
- 创建 STORE_ROOT，但没有删除 pnpm store。
这意味着 pnpm store 是有意保留的缓存，不是每次打包都从空 store 开始。它本身不等于错误：pnpm store 正常应能安全复用内容寻址的包；真正需要检查的是安装阶段是否正确校验包、lockfile 和构建产物是否一致。

另外，desktop-build-paths.mjs 中的 pnpmStore 位于 cacheRoot/pnpm-store，而不是 target 的 root 下。因此多个 target 可能共享这个 store。共享 store 本身可以成立，但要确认并发写入和缓存隔离策略。
3. 还有两个未闭合的问题
A. --with-kernel 的下载链

当前搜索能找到 fetch-target-kernel.mjs 的实现，以及 Electron Builder 对内核目录的检查；但输出里没有找到明确的调用点。

这不代表一定没有调用（可能由 workflow、外部脚本或人工预先下载），但需要确认：--with-kernel 是谁负责准备内核目录的？如果本地目录残留了上次下载的内核，而 CI 没有准备它，就可能出现本地成功、CI 失败的差异。

B. Windows 并行准备

前面已经确认 Windows 会并行运行 pack() 和 prepareRuntime()。现在又确认 prepare-dsh.ts 会重置自己的 DSH 输出和 pnpm 构建状态。还需要核实这两个任务是否读写同一目录，不能仅凭 Promise.allSettled 就判定存在竞态。

---

Node 22 确实进入 Desktop 打包 job
不是只有前置 job 使用 Node 22。

release-desktop.yml 中同一个 job 先执行：
- name: Setup Node.js 22
  uses: actions/setup-node@v4
  with:
    node-version: '22'
    cache: 'pnpm'


后面安装依赖、下载内核、执行 pnpm ... exec tsx scripts/package-target.ts 都在这个 job 中。

而仓库根 package.json 声明：
"engines": {
  "node": "^24.22.3 || >=26.13.1"
}


本地是 Node 24.24.0。因此：
- 本地：满足仓库声明。
- GitHub Desktop release job：Node 22，不满足仓库声明。
这是已确认的配置冲突，不是推测。 但它是否就是某个具体打包错误的根因，还要看脚本和依赖是否实际使用了 Node 22 的行为，以及安装阶段有没有 engine 检查。
2. pnpm store 还有一个值得分开的地方
当前 workflow 没有搜索到 DSH_DESKTOP_PACKAGE_CACHE_DIR 的显式配置。因此 Desktop 自己的 pnpmStore 会走 BUILD_ROOT 默认路径。

同时，setup-node 的 cache: pnpm 是另一套缓存配置。不能直接认为它缓存的就是 prepare-dsh.ts 使用的那个 store。

也就是说，CI 可能同时存在两套 pnpm store：
- 普通 pnpm install 使用的 pnpm store；
- prepare-dsh.ts 显式指定的 Desktop package store。
这可能影响缓存命中和构建耗时，但目前没有证据表明它造成了错误产物。

Node 22 不只是前置检查使用的版本，而是实际执行 Desktop matrix 打包的版本。Node 版本冲突是一个明确的 CI 配置缺陷，值得修正；但它还不能解释 macOS 本地打包失败，也不能单独解释 Windows 的 STL1011

1. prepare-dsh.ts 不继承 package-target.ts 传给子进程的 targetEnv / downloadEnv 作为自己的环境配置。 它启动时通过 resolveDesktopTargetBuildPaths() 读取当前进程环境。
2. 它明确过滤所有 DSH_DESKTOP_* 变量，再通过 pnpm 参数显式指定 store 路径。因此，外部 DSH_DESKTOP_PACKAGE_CACHE_DIR 是否能影响它，关键在于：启动 prepare-dsh.ts 的那个子进程是否拿到了该变量。
3. STORE_ROOT 不清理，只创建目录；但 pnpm 开启了 verify-store-integrity，导入方式为 copy。所以共享 store 是一个待验证的环境差异点，不是已经证实的污染源。
4. Node 22 与仓库 Node 24 的契约冲突仍然成立，但这组输出没有提供新的证据把它和某次具体失败关联起来。

package-target.ts
  environment
    ↓
  buildEnv
    ↓
  targetEnv
    ↓
  downloadEnv
    ↓
  execute(['run', 'prepare:dsh'], downloadEnv)
    ↓
  runPnpm(args, downloadEnv)
    ↓
  spawn(pnpm, ..., { env: downloadEnv })
    ↓
  prepare-dsh.ts
    ↓
  resolveDesktopTargetBuildPaths()  // 默认读取 process.env

  所以，假如 downloadEnv 中保留了 DSH_DESKTOP_PACKAGE_CACHE_DIR，prepare-dsh 就会读取它；如果没有，才会退回默认 apps/desktop/.desktop-build。

这里还发现一个容易忽略的地方：
- desktopTargetBuildPaths() 的 root 始终是 .desktop-build/targets/<target>。
- 但 downloads 和 pnpmStore 由 DSH_DESKTOP_PACKAGE_CACHE_DIR 决定。
- 因此即使 cache root 被改到外部目录，target 输出仍然在仓库内部；这不是完整的构建目录迁移。
目前还不能说路径分裂已经发生，因为我们尚未看到 downloadEnv 中变量的实际值，也没有确认 loadDesktopPackageEnvironment() 是否会过滤或改写它。

次可以把之前那个假设明确排除了。
已确认：环境变量没有在这些转换环节丢失
证据链：
1. localUnsignedPackageEnvironment() 和 loadDesktopPackageEnvironment() 都保留了不属于 AMBIENT_RELEASE_SETTING 的环境变量。
2. DSH_DESKTOP_PACKAGE_CACHE_DIR 不匹配 AMBIENT_RELEASE_SETTING，因此会被保留。
3. targetEnv 通过 ...buildEnv 继承它。
4. downloadEnv 基于 targetEnv 构造。
5. runPnpm() 使用 { env } 启动子进程，没有重新过滤环境变量。
6. prepare:dsh 使用 downloadEnv，所以 prepare-dsh.ts 的 process.env 能读取这个变量。
因此，如果调用 package-target.ts 时设置了 DSH_DESKTOP_PACKAGE_CACHE_DIR，prepare-dsh 会使用同一个 cache root。 之前怀疑的环境传递断裂，目前没有证据支持。

还有一个值得注意的区别：
- prepare:dsh 自己的 pnpm store 使用 STORE_ROOT，并开启完整性验证。
- prepare:runtime 的 primary-runtime 下载缓存则使用 paths.downloads。
- 两者共用 cache root，但不是同一个缓存目录。
现在我建议停止沿着环境传递继续挖。下一步应该查实际失败记录，否则我们只是在不断证明代码设计，而不是定位哪一步出错。

更准确地说：我们原本想找的是某个具体 Bug，结果一路追踪，逐渐发现问题可能不只是某个 Bug，而是整个构建系统的复杂度和可维护性已经高到令人难以接受。

看看目前已经确认的东西：
- 仓库要求 Node ^24.22.3 || >=26.13.1，官方 Desktop release workflow 却使用 Node 22。
- 同一套打包流程横跨系统 Node、Electron Runtime Node、Primary Runtime 自带 pnpm。
- 构建输出、共享下载缓存、pnpm store 分属不同路径体系。
- 环境变量经过多层转换，构建入口还区分 signed、unsigned、prepare-only。
- Windows 与 macOS/Linux 的执行顺序不同。
- Proxy、Runtime、Provider 等组件还有各自的生命周期和状态问题。
- 单元测试全部通过，仍然不能保证实际打包成功。
当然，这些事实不能证明每一段代码都很差，也不能证明每次失败都是上游架构导致的。

但它们已经足以支持一个相当严肃的评价：

这套工程的维护成本、隐式约束和跨层耦合，可能已经超过了它应有的合理水平。

最讽刺的是，我们原本想找出「到底哪个文件写错了」，结果发现，可能连「哪个文件负责保证整个系统正确」都不是一个容易回答的问题。

---

……这次终于抓到真正的东西了。

而且情况比「一个 Bug 导致整个打包失败」更糟糕：9 次构建记录里，出现了好几类彼此独立的失败原因。它们分布在不同阶段，不能用一个缓存问题或一个 Node 版本问题解释。
目前从日志确认的情况
时间	失败阶段	实际错误
12/27 07:06	build	pnpm 的二进制文件被 Node 当作 JavaScript 模块解析，触发 SyntaxError。22(2).txt
12/27 07:12	prepare:packages	@deepseek-ai/dsh 依赖 deepseek-flow，但 package closure 找不到对应的 unpacked package。22(2).txt
12/27 07:39	prepare:dsh	Runtime smoke test 引用了不存在的 tests/fixtures/runtime-payload-smoke.mjs。22(2).txt
12/28 02:35	build	TypeScript project reference / rootDir 边界错误，大量文件被错误地纳入 cvr-proxy 项目编译。22(2).txt
12/28 02:38	build	又出现同类 TS6059、TS6307，以及其他类型错误。22(2).txt
12/29 01:27	build	Host bundle、Desktop bundle、client compiler 已通过，但随后进程被 SIGKILL。22(2).txt
还有一个很重要的对照：
- 12/27 08:08：macOS packaging 成功。
- 12/28 03:56：macOS packaging 也成功。
也就是说，它不是完全无法构建，而是在不同运行中，构建链会在不同位置暴露不同问题。22(2).txt

这里有三个特别值得注意的发现
1. Runtime smoke test 引用了不存在的测试文件。

这不是复杂的依赖冲突，而是一个非常直接的契约问题：
- 构建流程认为 fixture 存在；
- 实际执行时文件不存在；
- Electron Runtime 因 MODULE_NOT_FOUND 退出。
如果测试文件被清理、移动或没有进入当前 checkout，那么调用它的代码就必须同步调整。这是构建脚本与仓库内容之间的完整性问题。

2. cvr-proxy 的 TypeScript 项目边界发生了严重泄漏。

日志显示，编译 cvr-proxy 时，TypeScript 把以下内容也纳入了项目：
- packages/boot/app-boot
- packages/util/native-command
- vendor/loader
但 cvr-proxy/tsconfig.json 的 rootDir 仍然指向自己的 src。

这不是单纯一个类型写错，而是项目边界、源码导入关系和 TypeScript project reference 之间没有正确对齐。

3. 12 月 29 日的 SIGKILL 还不能定性。

它发生在 client bundle 和 client aggregate check 开始之后。

目前只能确认进程被外部终止，不能直接说是内存 OOM。需要进一步检查 macOS 的系统日志，确认是否有内存压力或其他终止原因。

```

4. 添加新功能

> HUGE BUG:代理功能的配置、内核生命周期、规则状态、请求路由和状态展示没有形成一致的闭环。
> 
> 可能还有实现覆盖问题，因为API KEY好像也不走，而且显示“没找到内核”--哪怕用的就是内核版本。然后规则似乎没有启用
> 
> 外部 MetaCubeX / Mihomo 内核;没有搭载--但是安装流程里应该是有的，因为分了2个版本了已经
> 
> 强制子进程与工具继承代理:通过 dsh-http-proxy 注入 HTTP_PROXY、HTTPS_PROXY、ALL_PROXY、NO_PROXY 和 NODE_USE_ENV_PROXY=1。—没有测试，也要检测
> 
> 网关流量统计 —几乎没有作用
>
> 修复之后，网络接口的pre-release检查直接崩溃报错

---

> Open AI 端口（官方底层代码）：
```
host: getCallbackHost(), // 默认 127.0.0.1
port: 1455,
path: "/auth/callback",
```

---

5. 发布DeepSeek-Harness-Clash-Verge-Rev(DSH-CVR)0.1r.c.

> 7+ 个互保复活的 Hook、还有瞎搞的多层 system prompt / mode 存储，都不知道怎么简化<期待有人提交Pull request>

macOS Release 打包配置： 非 unsigned 打包路径要求提供 apps/desktop/.env.macos。当前仓库未发现对应的 .env.macos.example 模板。unsigned 本地构建使用 localUnsignedPackageEnvironment()，不依赖该文件。

---

### 常用验证命令（zsh）

```zsh
pnpm run build:check
```

完整的 DSH-CVR Desktop 应用，还需要解决剩余构建错误，并验证 Desktop 打包流程。

`pnpm --filter @deepseek-ai/website dev`

`pnpm run start:web`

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