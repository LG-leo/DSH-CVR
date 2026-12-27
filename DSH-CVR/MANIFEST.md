# Local Customizations Export

Upstream base repository: `https://github.com/deepseek-ai/deepseek-harness.git`  
Exact upstream base commit: `d916a73f4d63229f0c45bba17e6c51acf2e9b77e`

## Contents

### `files/` (exact copies preserved untouched)
- `analysis-mode/dsh-ds-analysis-mode/` (`package.json`, `cordis.patch.yml`, `restrict.js`, `check-structure-tool.js`)
- `analysis-mode/dsh-gemini-analysis-mode/` (`package.json`, `cordis.patch.yml`, `restrict.js`, `check-structure-tool.js`)
- `analysis-mode/dsh-gpt-analysis-mode/` (`package.json`, `cordis.patch.yml`, `restrict.js`, `check-structure-tool.js`)
- `.env.example`
- `License.md`
- `bun.lock`
- `package.json`
- `README.md`

### Patches (unified diff against `d916a73f4d63229f0c45bba17e6c51acf2e9b77e`)
- `package.json.patch`: adds `benchmarks` & `python/sdk-runtime` workspaces, `overrides` & `patchedDependencies` mirrored from `pnpm-workspace.yaml`, and `win:arm64` desktop scripts.
- `README.md.patch`: CVR attribution README.

### Integrity
- `SHA256SUMS.txt`: SHA-256 checksums for every exported file and patch.

## Note on CRLF-only files
The following 3 Windows script files matched upstream `d916a73f4d` after normalizing line endings (no content change):
- `apps/desktop/cli/dsh.cmd`
- `apps/desktop/scripts/node-bin/node.cmd`
- `apps/desktop/scripts/windows-sign.cmd`

## Restore locally onto upstream
```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
git checkout -b local-cvr-recovery d916a73f4d63229f0c45bba17e6c51acf2e9b77e

# Copy local-only files
cp -a /path/to/local-custom-export/files/analysis-mode .
cp -a /path/to/local-custom-export/files/.env.example .
cp -a /path/to/local-custom-export/files/License.md .
# Optional (only if you use Bun instead of pnpm):
# cp -a /path/to/local-custom-export/files/bun.lock .

# Apply diffs to modified upstream files
git apply /path/to/local-custom-export/README.md.patch
# Optional (note: pnpm reads overrides/patchedDependencies from pnpm-workspace.yaml):
# git apply /path/to/local-custom-export/package.json.patch

# Verify checksums (optional)
sha256sum -c /path/to/local-custom-export/SHA256SUMS.txt
```
