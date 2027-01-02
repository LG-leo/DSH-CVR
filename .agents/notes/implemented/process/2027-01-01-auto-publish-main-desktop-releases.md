# Agent Note: Auto-publish desktop releases on main pushes

Status: implemented

English | [中文](2027-01-01-auto-publish-main-desktop-releases.zh.md)

## Problem

The desktop release job in ci.yml published a GitHub Release only for `desktop-v<version>` tag pushes or an explicit workflow_dispatch opt-in. Every push to main built and uploaded the platform installers as Actions artifacts but left `Desktop / GitHub Release` skipped, so an ordinary main push could not produce a published release without a manual tag.

## Decision

A push to `refs/heads/main` now sets `publish_release=true` in the `desktop-prepare` meta step, so the desktop-release job publishes a prerelease after CI, pack verification, and all three platform builds pass. Auto-published releases use the tag `desktop-main-v<version>-dev.<short-sha>` and the title `DSH-CVR <version> (<short-sha>)`; signed `desktop-v<version>` releases use the title `DSH-CVR <version>`.

The `desktop-main-` prefix deliberately does not match the workflow's `desktop-v*` tag trigger. `gh release create --target` creates the tag on the remote, and a tag matching the trigger would re-enter the workflow and fail tag validation, producing a spurious failed run for every auto-published release.

The signed `desktop-v<version>` tag path is unchanged and remains the formal release path; see [Stage cross-platform desktop preview releases](2026-08-16-staged-desktop-preview-release.md) for the preview-release distinction. workflow_dispatch and pushes to other branches keep the input-driven `publish_release` and `prerelease` behavior.

## Alternatives considered

**Publish only when the version changes.** Reuses the `desktop-v<version>` tag and skips when that release already exists, avoiding release list growth. Rejected because every main push should leave a published artifact trail, not only version bumps.

**Keep the `desktop-v` prefix with per-commit suffixes.** Tags such as `desktop-v<version>-dev.<short-sha>` still match the `desktop-v*` trigger, so each auto-published release would spawn an extra tag-push run that fails tag validation. Rejected in favor of the dedicated prefix.

**Overwrite existing release assets on repeat publishes.** The release step explicitly refuses to replace assets of an existing release; weakening that guard would destroy immutable release history.

## Consequences

Every successful main push produces a prerelease with a unique tag and title, gated on CI, pack verification, and all three platform builds; a failure upstream skips publication. The release list grows with push frequency. Manual `desktop-v<version>` releases keep their existing validation and non-prerelease semantics.
