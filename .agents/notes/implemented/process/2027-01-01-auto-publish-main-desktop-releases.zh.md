# Agent Note: main 推送自动发布 desktop Release

Status: implemented

[English](2027-01-01-auto-publish-main-desktop-releases.md) | 中文

## Problem

ci.yml 中的 desktop release job 只在 `desktop-v<version>` tag 推送或显式 workflow_dispatch opt-in 时才发布 GitHub Release。每次推送 main 都会构建并上传各平台安装包作为 Actions artifact，但 `Desktop / GitHub Release` 保持 skipped，因此普通的 main 推送无法在没有手动打 tag 的情况下产生已发布的 Release。

## Decision

现在推送 `refs/heads/main` 会在 `desktop-prepare` 的 meta 步骤中设置 `publish_release=true`，因此在 CI、pack 校验和三个平台构建全部通过后，desktop-release job 发布 prerelease。自动发布的 Release 使用 tag `desktop-main-v<version>-dev.<short-sha>` 和标题 `DSH-CVR <version> (<short-sha>)`；签名的 `desktop-v<version>` Release 使用标题 `DSH-CVR <version>`。

`desktop-main-` 前缀刻意不匹配工作流的 `desktop-v*` tag 触发器。`gh release create --target` 会在远端创建 tag，若 tag 匹配触发器会再次进入工作流并失败 tag 校验，导致每次自动发布都产生一次多余的失败运行。

签名的 `desktop-v<version>` tag 路径保持不变，仍是正式发布路径；preview-release 的区分见 [Stage cross-platform desktop preview releases](2026-08-16-staged-desktop-preview-release.zh.md)。workflow_dispatch 和推送到其他分支仍保持由 input 驱动的 `publish_release` 和 `prerelease` 行为。

## Alternatives considered

**仅在版本变化时发布。** 复用 `desktop-v<version>` tag，在该 Release 已存在时跳过，避免 Release 列表膨胀。被拒绝，因为每次 main 推送都应留下已发布的产物轨迹，而不只是版本号 bump。

**保留 `desktop-v` 前缀并加按提交区分的后缀。** 如 `desktop-v<version>-dev.<short-sha>` 的 tag 仍匹配 `desktop-v*` 触发器，每次自动发布都会派生一次失败 tag 校验的 tag 推送运行。被拒绝，改用独立前缀。

**重复发布时覆盖已有 Release 的 assets。** release 步骤明确拒绝替换已有 Release 的 assets；削弱该保护会破坏不可变的发布历史。

## Consequences

每次成功的 main 推送都会产生一个 tag 和标题唯一的 prerelease，门控为 CI、pack 校验和三个平台构建全部通过；上游任何失败都会跳过发布。Release 列表会随推送频率增长。手动 `desktop-v<version>` Release 保持现有的校验和非 prerelease 语义。
