#!/usr/bin/env bash
set -euo pipefail

# Run this script from the root of a fresh clone of https://github.com/LG-leo/DSH-CVR
# It applies all structural fixes cleanly without committing large binaries or lockfile noise.

if [[ ! -f "package.json" || ! -f "pnpm-workspace.yaml" ]]; then
  echo "Error: run this script from the root directory of DSH-CVR." >&2
  exit 1
fi

echo "==> 1. Remove dead check-structure-tool.js files (missing tools/check_structure.py)"
rm -f \
  "analysis-mode/dsh-ds-analysis-mode/check-structure-tool.js" \
  "analysis-mode/dsh-gemini-analysis-mode/check-structure-tool.js" \
  "analysis-mode/dsh-gpt-analysis-mode/check-structure-tool.js"

echo "==> 2. Normalize deepseek-flow into extensions/deepseek-flow"
mkdir -p extensions
if [[ -d "package of dsh-workflow(需要内置)" && ! -d "extensions/deepseek-flow" ]]; then
  mv "package of dsh-workflow(需要内置)" "extensions/deepseek-flow"
fi
rm -f "extensions/deepseek-flow/pnpm-lock.yaml" "extensions/deepseek-flow/pnpm-workspace.yaml" "bun.lock"

echo "==> 3. Wire deepseek-flow into root workspace, apps/cli, and official-bundles"
node -e '
const fs = require("fs");
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const writeJson = (p, d) => fs.writeFileSync(p, JSON.stringify(d, null, 2) + "\n");

// Root package.json
const rootPkg = readJson("package.json");
rootPkg.workspaces = Array.isArray(rootPkg.workspaces) ? rootPkg.workspaces : [];
if (!rootPkg.workspaces.includes("extensions/deepseek-flow")) {
  const idx = rootPkg.workspaces.indexOf("apps/*");
  if (idx >= 0) rootPkg.workspaces.splice(idx + 1, 0, "extensions/deepseek-flow");
  else rootPkg.workspaces.push("extensions/deepseek-flow");
}
if (rootPkg.devDependencies) {
  for (const k of [
    "@deepseek-ai/dsh-dingtalk",
    "@deepseek-ai/dsh-feishu",
    "@deepseek-ai/dsh-wecom",
    "@deepseek-ai/dsh-tencent-meeting",
    "@deepseek-ai/dsh-linear",
    "@deepseek-ai/dsh-notion",
    "@deepseek-ai/dsh-tencent-docs",
  ]) delete rootPkg.devDependencies[k];
}
if (rootPkg.scripts) {
  for (const k of Object.keys(rootPkg.scripts)) {
    if (/bench/i.test(k)) delete rootPkg.scripts[k];
  }
}
writeJson("package.json", rootPkg);

// extensions/deepseek-flow/package.json
if (fs.existsSync("extensions/deepseek-flow/package.json")) {
  const df = readJson("extensions/deepseek-flow/package.json");
  df.dependencies = { ...(df.dependencies || {}), "@deepseek-ai/dsh-typert-protocol": "workspace:*" };
  df.peerDependencies = { ...(df.peerDependencies || {}), "@deepseek-ai/dsh-tools": "workspace:*", react: ">=18.2.0 <20" };
  df.devDependencies = {
    ...(df.devDependencies || {}),
    "@deepseek-ai/cordis": "workspace:~",
    "@deepseek-ai/dsh-error": "workspace:*",
    "@deepseek-ai/dsh-llm": "workspace:*",
    "@deepseek-ai/dsh-scope": "workspace:*",
    "@deepseek-ai/dsh-tools": "workspace:*",
  };
  writeJson("extensions/deepseek-flow/package.json", df);
}

// apps/cli/package.json
const cliPkg = readJson("apps/cli/package.json");
cliPkg.dependencies = { ...(cliPkg.dependencies || {}), "deepseek-flow": "workspace:*" };
writeJson("apps/cli/package.json", cliPkg);

// packages/bundle/base/package.json
if (fs.existsSync("packages/bundle/base/package.json")) {
  const basePkg = readJson("packages/bundle/base/package.json");
  if (basePkg.dependencies) {
    delete basePkg.dependencies["@deepseek-ai/dsh-cli-account"];
    delete basePkg.dependencies["@deepseek-ai/dsh-upstream-skills"];
  }
  writeJson("packages/bundle/base/package.json", basePkg);
}

// pnpm-workspace.yaml
let ws = fs.readFileSync("pnpm-workspace.yaml", "utf8");
ws = ws.replace(/\n\s*# Private package owning repository-level benchmark dependencies\.\n\s*- benchmarks/, "");
ws = ws.replace(/\n\s*- benchmarks/, "");
if (!ws.includes("extensions/deepseek-flow")) {
  ws = ws.replace("- apps/*", "- apps/*\n  - extensions/deepseek-flow");
}
fs.writeFileSync("pnpm-workspace.yaml", ws);

// packages/util/official-bundles/src/bundles.ts
const bundlesPath = "packages/util/official-bundles/src/bundles.ts";
let bundles = fs.readFileSync(bundlesPath, "utf8");
if (!bundles.includes("deepseek-flow")) {
  bundles = bundles.replace(
    "bundles: [\x27@deepseek-ai/dsh-base\x27, \x27@deepseek-ai/dsh-web-app\x27],",
    "bundles: [\x27@deepseek-ai/dsh-base\x27, \x27@deepseek-ai/dsh-web-app\x27, \x27deepseek-flow\x27],"
  );
  fs.writeFileSync(bundlesPath, bundles);
}

// packages/util/official-bundles/src/plugin-manager.ts
const pmPath = "packages/util/official-bundles/src/plugin-manager.ts";
let pm = fs.readFileSync(pmPath, "utf8");
if (!pm.includes("\x27deepseek-flow\x27")) {
  pm = pm.replace(
    "\x27@deepseek-ai/dsh-client-ui-exec-host\x27,",
    "\x27@deepseek-ai/dsh-client-ui-exec-host\x27,\n  \x27deepseek-flow\x27,"
  );
  fs.writeFileSync(pmPath, pm);
}

// packages/util/official-bundles/tests/official-bundles.spec.ts
const specPath = "packages/util/official-bundles/tests/official-bundles.spec.ts";
if (fs.existsSync(specPath)) {
  let spec = fs.readFileSync(specPath, "utf8");
  if (!spec.includes("deepseek-flow")) {
    spec = spec.replace(
      "web: { bundles: [\x27@deepseek-ai/dsh-base\x27, \x27@deepseek-ai/dsh-web-app\x27] },",
      "web: { bundles: [\x27@deepseek-ai/dsh-base\x27, \x27@deepseek-ai/dsh-web-app\x27, \x27deepseek-flow\x27] },"
    );
    fs.writeFileSync(specPath, spec);
  }
}
'

echo "==> 4. Write GitHub Action & folder-scoped Node 24 config files"
mkdir -p .github/workflows

cat > .github/workflows/fetch-mihomo-kernels.yml <<'__DSH_EOF_WF__'
name: Fetch Clash (Mihomo) Kernels (Linux & Windows)

on:
  workflow_dispatch:
    inputs:
      stable_version:
        description: 'MetaCubeX/mihomo stable release tag (e.g. v1.19.36, or "latest")'
        required: false
        default: 'v1.19.36'
        type: string
      alpha_version:
        description: 'Alpha build suffix (e.g. alpha-500a0d7, or "latest" to auto-resolve from rolling Prerelease-Alpha)'
        required: false
        default: 'latest'
        type: string
  workflow_call:
    inputs:
      stable_version:
        required: false
        default: 'v1.19.36'
        type: string
      alpha_version:
        required: false
        default: 'latest'
        type: string

permissions:
  contents: read

jobs:
  fetch-kernels:
    name: Download & verify 8 mihomo kernels
    runs-on: ubuntu-latest
    steps:
      - name: Download, extract, and verify Linux & Windows mihomo kernels
        env:
          GH_TOKEN: ${{ github.token }}
          STABLE_REQ: ${{ inputs.stable_version || 'v1.19.36' }}
          ALPHA_REQ: ${{ inputs.alpha_version || 'latest' }}
        run: |
          set -euo pipefail

          OUT_ROOT="mihomo-kernels"
          LINUX_DIR="$OUT_ROOT/clash-verge-内核- Linux"
          WIN_DIR="$OUT_ROOT/clash-verge-内核- Windows"
          TMP_DIR="$(mktemp -d)"
          trap 'rm -rf "$TMP_DIR"' EXIT

          mkdir -p \
            "$LINUX_DIR/amd64" \
            "$LINUX_DIR/arm64" \
            "$WIN_DIR/amd64" \
            "$WIN_DIR/arm64"

          # Query MetaCubeX/mihomo releases for exact asset URLs and SHA-256 digests.
          fetch_release_json() {
            local url="$1"
            local out="$2"
            curl -sSfL \
              -H "Accept: application/vnd.github+json" \
              -H "Authorization: Bearer ${GH_TOKEN}" \
              "$url" \
              -o "$out"
          }

          if [ "$STABLE_REQ" = "latest" ]; then
            fetch_release_json "https://api.github.com/repos/MetaCubeX/mihomo/releases/latest" "$TMP_DIR/stable.json"
            STABLE_TAG="$(node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(!d.tag_name) process.exit(1); console.log(d.tag_name);' "$TMP_DIR/stable.json")"
          else
            STABLE_TAG="$STABLE_REQ"
            fetch_release_json "https://api.github.com/repos/MetaCubeX/mihomo/releases/tags/${STABLE_TAG}" "$TMP_DIR/stable.json"
          fi

          fetch_release_json "https://api.github.com/repos/MetaCubeX/mihomo/releases/tags/Prerelease-Alpha" "$TMP_DIR/alpha.json"

          if [ "$ALPHA_REQ" = "latest" ]; then
            ALPHA_VER="$(node -e '
              const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
              const hit = (d.assets || []).find(a => /^mihomo-linux-amd64-(alpha-[a-z0-9]+)\.gz$/.test(a.name));
              if (!hit) { console.error("Could not find linux-amd64 alpha asset"); process.exit(1); }
              console.log(hit.name.match(/alpha-[a-z0-9]+/)[0]);
            ' "$TMP_DIR/alpha.json")"
          else
            ALPHA_VER="$ALPHA_REQ"
          fi

          echo "Using stable tag: $STABLE_TAG"
          echo "Using alpha build: $ALPHA_VER"

          download_and_verify() {
            local json_file="$1"
            local asset_name="$2"
            local dest_archive="$TMP_DIR/$asset_name"

            local meta url digest
            meta="$(node -e '
              const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
              const asset = (d.assets || []).find(a => a.name === process.argv[2]);
              if (!asset) { console.error("Missing release asset:", process.argv[2]); process.exit(1); }
              console.log(asset.browser_download_url + "\t" + (asset.digest || ""));
            ' "$json_file" "$asset_name")"
            url="${meta%%$'\t'*}"
            digest="${meta#*$'\t'}"

            echo "Downloading $asset_name ..."
            curl -sSfL --retry 3 -o "$dest_archive" "$url"

            if [[ "$digest" == sha256:* ]]; then
              expected="${digest#sha256:}"
              actual="$(sha256sum "$dest_archive" | awk '{print $1}')"
              if [ "$expected" != "$actual" ]; then
                echo "SHA-256 mismatch for $asset_name: expected $expected, got $actual" >&2
                exit 1
              fi
              echo "  SHA-256 OK: $actual"
            fi
          }

          extract_gz() {
            local archive="$TMP_DIR/$1"
            local target="$2"
            gzip -dc "$archive" > "$target"
            chmod +x "$target"
          }

          extract_zip_exe() {
            local archive="$TMP_DIR/$1"
            local target="$2"
            local unpack_dir="$TMP_DIR/unzip-$(basename "$archive" .zip)"
            mkdir -p "$unpack_dir"
            unzip -q -o "$archive" -d "$unpack_dir"
            local exe
            exe="$(find "$unpack_dir" -maxdepth 2 -type f -name '*.exe' | head -n 1)"
            if [ -z "$exe" ]; then
              echo "No .exe found inside $archive" >&2
              exit 1
            fi
            mv "$exe" "$target"
          }

          # 4 Stable (v1.19.36)
          download_and_verify "$TMP_DIR/stable.json" "mihomo-linux-amd64-${STABLE_TAG}.gz"
          extract_gz "mihomo-linux-amd64-${STABLE_TAG}.gz" "$LINUX_DIR/amd64/verge-mihomo"

          download_and_verify "$TMP_DIR/stable.json" "mihomo-linux-arm64-${STABLE_TAG}.gz"
          extract_gz "mihomo-linux-arm64-${STABLE_TAG}.gz" "$LINUX_DIR/arm64/verge-mihomo"

          download_and_verify "$TMP_DIR/stable.json" "mihomo-windows-amd64-${STABLE_TAG}.zip"
          extract_zip_exe "mihomo-windows-amd64-${STABLE_TAG}.zip" "$WIN_DIR/amd64/verge-mihomo.exe"

          download_and_verify "$TMP_DIR/stable.json" "mihomo-windows-arm64-${STABLE_TAG}.zip"
          extract_zip_exe "mihomo-windows-arm64-${STABLE_TAG}.zip" "$WIN_DIR/arm64/verge-mihomo.exe"

          # 4 Alpha (alpha-500a0d7 or latest)
          download_and_verify "$TMP_DIR/alpha.json" "mihomo-linux-amd64-${ALPHA_VER}.gz"
          extract_gz "mihomo-linux-amd64-${ALPHA_VER}.gz" "$LINUX_DIR/amd64/verge-mihomo-alpha"

          download_and_verify "$TMP_DIR/alpha.json" "mihomo-linux-arm64-${ALPHA_VER}.gz"
          extract_gz "mihomo-linux-arm64-${ALPHA_VER}.gz" "$LINUX_DIR/arm64/verge-mihomo-alpha"

          download_and_verify "$TMP_DIR/alpha.json" "mihomo-windows-amd64-${ALPHA_VER}.zip"
          extract_zip_exe "mihomo-windows-amd64-${ALPHA_VER}.zip" "$WIN_DIR/amd64/verge-mihomo-alpha.exe"

          download_and_verify "$TMP_DIR/alpha.json" "mihomo-windows-arm64-${ALPHA_VER}.zip"
          extract_zip_exe "mihomo-windows-arm64-${ALPHA_VER}.zip" "$WIN_DIR/arm64/verge-mihomo-alpha.exe"

          # Verify expected binary format and CPU architecture (case-insensitive).
          check_arch() {
            local f="$1"
            local expected_fmt="$2"
            local expected_arch="$3"
            local info
            info="$(file -b "$f")"
            echo "$f -> $info"
            shopt -s nocasematch
            if [[ "$info" != *"$expected_fmt"* || "$info" != *"$expected_arch"* ]]; then
              shopt -u nocasematch
              echo "Architecture check failed for $f: expected '$expected_fmt' + '$expected_arch', got '$info'" >&2
              exit 1
            fi
            shopt -u nocasematch
          }

          check_arch "$LINUX_DIR/amd64/verge-mihomo" "ELF 64-bit" "x86-64"
          check_arch "$LINUX_DIR/amd64/verge-mihomo-alpha" "ELF 64-bit" "x86-64"
          check_arch "$LINUX_DIR/arm64/verge-mihomo" "ELF 64-bit" "aarch64"
          check_arch "$LINUX_DIR/arm64/verge-mihomo-alpha" "ELF 64-bit" "aarch64"
          check_arch "$WIN_DIR/amd64/verge-mihomo.exe" "PE32+" "x86-64"
          check_arch "$WIN_DIR/amd64/verge-mihomo-alpha.exe" "PE32+" "x86-64"
          check_arch "$WIN_DIR/arm64/verge-mihomo.exe" "PE32+" "aarch64"
          check_arch "$WIN_DIR/arm64/verge-mihomo-alpha.exe" "PE32+" "aarch64"

          test -x "$LINUX_DIR/amd64/verge-mihomo"
          test -x "$LINUX_DIR/amd64/verge-mihomo-alpha"
          test -x "$LINUX_DIR/arm64/verge-mihomo"
          test -x "$LINUX_DIR/arm64/verge-mihomo-alpha"

          (
            cd "$OUT_ROOT"
            sha256sum \
              "clash-verge-内核- Linux/amd64/verge-mihomo" \
              "clash-verge-内核- Linux/amd64/verge-mihomo-alpha" \
              "clash-verge-内核- Linux/arm64/verge-mihomo" \
              "clash-verge-内核- Linux/arm64/verge-mihomo-alpha" \
              "clash-verge-内核- Windows/amd64/verge-mihomo.exe" \
              "clash-verge-内核- Windows/amd64/verge-mihomo-alpha.exe" \
              "clash-verge-内核- Windows/arm64/verge-mihomo.exe" \
              "clash-verge-内核- Windows/arm64/verge-mihomo-alpha.exe" \
              > SHA256SUMS.txt
          )

          {
            echo "### Mihomo kernels fetched"
            echo ""
            echo "- Stable: \`${STABLE_TAG}\`"
            echo "- Alpha: \`${ALPHA_VER}\`"
            echo ""
            echo '```'
            cat "$OUT_ROOT/SHA256SUMS.txt"
            echo '```'
            echo ""
            echo "> Note: GitHub Actions artifact zip strips POSIX \`+x\` bits; run \`chmod +x\` on the 4 Linux binaries after extracting on Linux/macOS."
          } >> "$GITHUB_STEP_SUMMARY"

      - name: Upload kernels artifact
        uses: actions/upload-artifact@v4
        with:
          name: mihomo-kernels-linux-windows
          path: mihomo-kernels/
          if-no-files-found: error
          retention-days: 30
__DSH_EOF_WF__

cat > env.sh <<'__DSH_EOF_ENV__'
#!/usr/bin/env sh
# Source this file inside DSH-CVR (`source ./env.sh` or `. ./env.sh`)
# to activate the folder-scoped Node v24.24.0 + pnpm@11.28.5 for the current shell only.
# System Node and other directories are never modified.

_dsh_cvr_root="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE:-$0}")" && pwd)"

if [ -d "$_dsh_cvr_root/.local/opt/node24/bin" ]; then
  export PATH="$_dsh_cvr_root/.local/bin:$_dsh_cvr_root/.local/opt/node24/bin:$PATH"
else
  echo "DSH-CVR env.sh: $_dsh_cvr_root/.local/opt/node24/bin not found." >&2
  return 1 2>/dev/null || exit 1
fi

unset _dsh_cvr_root
__DSH_EOF_ENV__
chmod +x env.sh

cat > .envrc <<'__DSH_EOF_ENVRC__'
# Scoped exclusively to DSH-CVR; does not affect other directories or system Node.
PATH_add .local/bin
PATH_add .local/opt/node24/bin
__DSH_EOF_ENVRC__

printf "24.24.0\n" > .node-version
printf "24.24.0\n" > .nvmrc

echo "==> 5. Update .gitignore"
for line in   "/.local/"   "/clash-verge-内核- Linux/"   "/clash-verge-内核- Windows/"   "!/extensions/deepseek-flow/lib/**"; do
  if ! grep -Fxq "$line" .gitignore 2>/dev/null; then
    printf "%s\n" "$line" >> .gitignore
  fi
done

echo "==> 6. Optional: restore missing apps/web from upstream commit d916a73f4d63229f0c45bba17e6c51acf2e9b77e"
if [[ ! -d "apps/web" ]]; then
  echo "  apps/web is missing; fetching from upstream d916a73f4d63229f0c45bba17e6c51acf2e9b77e ..."
  TMP_UP="$(mktemp -d)"
  trap 'rm -rf "$TMP_UP"' EXIT
  git init "$TMP_UP" >/dev/null
  git -C "$TMP_UP" remote add origin https://github.com/deepseek-ai/deepseek-harness.git
  git -C "$TMP_UP" fetch --depth 1 --filter=blob:none origin d916a73f4d63229f0c45bba17e6c51acf2e9b77e
  git -C "$TMP_UP" sparse-checkout init --cone
  git -C "$TMP_UP" sparse-checkout set apps/web
  git -C "$TMP_UP" checkout d916a73f4d63229f0c45bba17e6c51acf2e9b77e
  mkdir -p apps
  cp -rn "$TMP_UP/apps/web" apps/
fi

echo ""
echo "Done! Next steps on your machine (Node 24.24.0 + pnpm 11.28.5):"
echo "  1. pnpm install --no-frozen-lockfile"
echo "  2. pnpm run build"
echo "  3. git add -A && git commit -m 'chore: wire deepseek-flow and mihomo kernel action' && git push"
