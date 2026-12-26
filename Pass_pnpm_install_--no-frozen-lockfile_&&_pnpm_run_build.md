# Pass: `pnpm install --no-frozen-lockfile` & `pnpm run build`

## Result

**Dependency installation: PASS**\
**Build gates: PARTIAL PASS --- 10 passed, 1 failed, 0 skipped**

The dependency installation completed successfully. The build pipeline
ran 11 gates; 10 passed and the `host aggregate check` failed.

## 1. Dependency installation passed

Observed output:

-   Lockfile supply-chain policies: passed (reported as verified 19
    minutes earlier).
-   Lockfile is up to date; resolution step skipped.
-   `Already up to date`.
-   `packages/subprocess/subprocess-local` postinstall completed:
    -   `node scripts/ensure-spawn-helper.mjs`
-   Root postinstall completed:
    -   `node scripts/install-lefthook.mjs`
    -   Hooks synced: `pre-merge-commit`, `pre-push`, `pre-commit`.
-   Installation completed in **12.2 seconds** using **pnpm v11.28.5**.

## 2. Build gates that passed

The build command shown in the log was:

``` bash
tsx scripts/build.ts --stage-dsh-docs
```

The following 10 gates passed:

  Gate                       Result   Duration
  ------------------------ -------- ----------
  Native addon                 PASS      2.56s
  Host Typert                  PASS     17.63s
  Host compiler                PASS     18.06s
  Host bundle                  PASS     28.95s
  Desktop bundle               PASS      8.96s
  Computer Use animator        PASS    132.43s
  Client compiler              PASS    425.45s
  Client bundle                PASS     78.30s
  Web build                    PASS     12.94s
  Client aggregate check       PASS   1476.52s

## 3. Build gate that failed

**Host aggregate check --- FAIL**

-   Command: `tsc -p tsconfig.host.json`
-   Exit code: `2`
-   Duration: `1915.48s`

The reported errors fall into these groups:

1.  **Missing imported files (`TS2307`)**
    -   `cli/tests/profiles/web/tests/default-web-process.ts`
    -   `snapshots/session/cua-native/fixture-host.mjs`
    -   `snapshots/session/cua-run-code/native-channel.mjs`
    -   `snapshots/session/session-query-spill/resolve-spill-command.mjs`
    -   `vitepress` (module or type declarations)
2.  **Implicit `any` errors (`TS7006`, `TS7031`)**
    -   Several callback parameters in test files, including `url`,
        `request`, `entry`, `press`, `call`, `method`, `params`,
        `input`, and `event`.
    -   Some may be downstream effects of unresolved imports; the log
        alone does not establish that all are independent defects.
3.  **TypeScript project-file-list errors (`TS6307`)**
    -   `website/build.ts`
    -   `website/docs.ts`
    -   These files are imported into the host TypeScript project but
        are not included in its configured file list.

## 4. What this run establishes

-   Package installation completed successfully.
-   The lockfile was reported up to date; pnpm skipped dependency
    resolution.
-   The subprocess helper postinstall completed.
-   Lefthook installation completed and three Git hooks were synced.
-   Native addon, host compiler, host bundle, desktop bundle, Computer
    Use animator, client compiler, client bundle, Web build, and client
    aggregate check all passed.
-   The overall build did **not** pass because the host aggregate
    TypeScript check failed.

## 5. What this run does not establish

-   It does not establish that every test passed; this log reports build
    gates, not a complete test-suite result.
-   It does not prove that the missing snapshot files are safe to
    delete.
-   It does not prove that all implicit-`any` errors are merely
    secondary.
-   It does not establish that the complete application is
    production-ready.

**Overall assessment:** dependency installation passed and 10 of 11
build gates passed. The remaining blocker is specifically the host
aggregate TypeScript check.
