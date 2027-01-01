# Agent Note: 桌面准备任务在 CI 和打包之后执行

Status: implemented

[English](2027-01-01-desktop-prepare-job-dependencies.md) | 中文

## Problem

统一的 `ci.yml` 工作流独立启动 `desktop-prepare`，不依赖 `ci` 和 `release-pack`。手动运行且 `run_desktop=true` 时，桌面安装包可能在选定的检查和打包验证完成前构建。非 tag 的 push 即使 CI 和打包已经成功，事件条件也会跳过桌面准备，导致所有后续 Desktop jobs 没有日志。若只添加普通 `needs` 依赖而不处理可选任务，又会因为 `ci` 和 `release-pack` 的事件和输入条件，在仅标签或仅桌面手动运行时跳过桌面准备。

## Decision

`desktop-prepare` 需要 `[ci, release-pack]`。其条件保留标签、非 tag push 和 `run_desktop` 门控，并使用 `always()` 以及显式的 `success` 和 `skipped` 结果检查。桌面准备等待选定的 CI 和打包任务，容忍未选任务被跳过，并仍会被失败或取消的依赖阻断。非 tag push 现在会在 CI/打包后请求平台构建，但拉取请求仍不会请求。平台构建和发布依赖链不变，GitHub Release 的发布仍由 `publish_release` 或桌面标签门控。

## Alternatives considered

**让 `ci` 和 `release-pack` 无条件运行。** 这会在仅标签或仅桌面手动调度时运行昂贵任务，并改变其事件契约。

**仅添加 `needs` 而不使用 `always()`。** GitHub 的隐式成功条件会在可选依赖被跳过时跳过桌面准备。

**在每个拉取请求上构建桌面版。** 这会改变现有发布触发条件，并在没有发布请求时增加原生平台构建成本。

## Consequences

非 tag push 和手动桌面运行按照选定的 CI/打包 → 桌面准备 → 平台构建的顺序执行。可选的 CI/打包选择仍相互独立，选定的检查失败会阻止桌面准备。只有请求发布或使用桌面标签时，GitHub Release 才会运行。工作流回归测试固定依赖和结果条件；本地无法观察托管 GitHub Actions 的执行。

## Testing

`pnpm exec vitest run scripts/ci-workflow.spec.ts apps/desktop/tests/github-release-workflow.spec.ts` 覆盖依赖图和可选依赖条件。
