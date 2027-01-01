# Agent Note: Order desktop preparation after CI and pack

Status: implemented

English | [中文](2027-01-01-desktop-prepare-job-dependencies.zh.md)

## Problem

The unified `ci.yml` workflow starts `desktop-prepare` independently of `ci` and `release-pack`. A manual run with `run_desktop=true` can therefore build desktop installers before the selected checks and pack verification finish. On a non-tag push, the event condition skips desktop preparation even after CI and pack succeed, leaving every downstream Desktop job without logs. Adding a plain `needs` edge without accounting for optional jobs would instead skip desktop preparation on tag-only and desktop-only runs, because `ci` and `release-pack` have event and input conditions.

## Decision

`desktop-prepare` needs `[ci, release-pack]`. Its condition retains the tag, non-tag push, and `run_desktop` gates and uses `always()` with explicit `success` and `skipped` result checks. Desktop preparation waits for selected CI and pack jobs, tolerates unselected jobs being skipped, and remains blocked by failed or cancelled dependencies. Non-tag pushes now request platform builds after CI/pack; pull requests still do not. The platform-build and release dependency chain is unchanged, and GitHub Release publication remains gated by `publish_release` or a desktop tag.

## Alternatives considered

**Make `ci` and `release-pack` unconditional.** This would run expensive jobs for tag-only or desktop-only dispatches and change their event contract.

**Add `needs` without `always()`.** GitHub's implicit success condition would skip desktop preparation when an optional dependency is skipped.

**Run desktop builds on every pull request.** This would change the existing release trigger and add native platform build cost without a release request.

## Consequences

Non-tag pushes and manual desktop runs order selected CI/pack → desktop-prepare → platform builds. Optional CI/pack selections remain independent, and failed selected checks prevent desktop preparation. GitHub Release still runs only when publication is requested or a desktop tag is used. The workflow regression test pins the dependency and result conditions; hosted GitHub Actions execution is not observed locally.

## Testing

`pnpm exec vitest run scripts/ci-workflow.spec.ts apps/desktop/tests/github-release-workflow.spec.ts` covers the dependency graph and optional-dependency conditions.
