import cors from 'cors';
import express from 'express';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, 'DSH-CVR');
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_CONFIG_FILES = [
  'AAA.md',
  'AGENTS.md',
  'package.json',
  'pnpm-workspace.yaml',
  '.gitignore',
  'env.sh',
  '.envrc',
  '.node-version',
  '.nvmrc',
  '.github/workflows/fetch-mihomo-kernels.yml',
  'apps/cli/package.json',
  'packages/bundle/base/package.json',
  'packages/bundle/base/cordis.patch.yml',
  'packages/util/official-bundles/src/bundles.ts',
  'packages/util/official-bundles/src/plugin-manager.ts',
  'packages/util/official-bundles/tests/official-bundles.spec.ts',
  'extensions/deepseek-flow/package.json',
  'extensions/deepseek-flow/cordis.patch.yml',
  'analysis-mode/dsh-ds-analysis-mode/package.json',
  'analysis-mode/dsh-ds-analysis-mode/cordis.patch.yml',
  'analysis-mode/dsh-gemini-analysis-mode/package.json',
  'analysis-mode/dsh-gpt-analysis-mode/package.json',
] as const;

const EXPORT_SINGLE_FILES = [
  'AAA.md',
  'AGENTS.md',
  'package.json',
  'pnpm-workspace.yaml',
  '.gitignore',
  'env.sh',
  '.envrc',
  '.node-version',
  '.nvmrc',
  '.github/workflows/fetch-mihomo-kernels.yml',
  'apps/cli/package.json',
  'packages/bundle/base/package.json',
  'packages/bundle/base/cordis.patch.yml',
  'packages/util/official-bundles/src/bundles.ts',
  'packages/util/official-bundles/src/plugin-manager.ts',
  'packages/util/official-bundles/tests/official-bundles.spec.ts',
] as const;

function buildRescueScript(): string {
  const workflowContent = safeReadText(path.join(REPO_ROOT, '.github/workflows/fetch-mihomo-kernels.yml')) ?? '';
  const envShContent = safeReadText(path.join(REPO_ROOT, 'env.sh')) ?? '';
  const envrcContent = safeReadText(path.join(REPO_ROOT, '.envrc')) ?? '';

  return `#!/usr/bin/env bash
set -euo pipefail

# Run this script from the root of a fresh clone of https://github.com/LG-leo/DSH-CVR
# It applies all structural fixes cleanly without committing large binaries or lockfile noise.

if [[ ! -f "package.json" || ! -f "pnpm-workspace.yaml" ]]; then
  echo "Error: run this script from the root directory of DSH-CVR." >&2
  exit 1
fi

echo "==> 1. Remove dead check-structure-tool.js files (missing tools/check_structure.py)"
rm -f \\
  "analysis-mode/dsh-ds-analysis-mode/check-structure-tool.js" \\
  "analysis-mode/dsh-gemini-analysis-mode/check-structure-tool.js" \\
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
const writeJson = (p, d) => fs.writeFileSync(p, JSON.stringify(d, null, 2) + "\\n");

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
ws = ws.replace(/\\n\\s*# Private package owning repository-level benchmark dependencies\\.\\n\\s*- benchmarks/, "");
ws = ws.replace(/\\n\\s*- benchmarks/, "");
if (!ws.includes("extensions/deepseek-flow")) {
  ws = ws.replace("- apps/*", "- apps/*\\n  - extensions/deepseek-flow");
}
fs.writeFileSync("pnpm-workspace.yaml", ws);

// packages/util/official-bundles/src/bundles.ts
const bundlesPath = "packages/util/official-bundles/src/bundles.ts";
let bundles = fs.readFileSync(bundlesPath, "utf8");
if (!bundles.includes("deepseek-flow")) {
  bundles = bundles.replace(
    "bundles: [\\x27@deepseek-ai/dsh-base\\x27, \\x27@deepseek-ai/dsh-web-app\\x27],",
    "bundles: [\\x27@deepseek-ai/dsh-base\\x27, \\x27@deepseek-ai/dsh-web-app\\x27, \\x27deepseek-flow\\x27],"
  );
  fs.writeFileSync(bundlesPath, bundles);
}

// packages/util/official-bundles/src/plugin-manager.ts
const pmPath = "packages/util/official-bundles/src/plugin-manager.ts";
let pm = fs.readFileSync(pmPath, "utf8");
if (!pm.includes("\\x27deepseek-flow\\x27")) {
  pm = pm.replace(
    "\\x27@deepseek-ai/dsh-client-ui-exec-host\\x27,",
    "\\x27@deepseek-ai/dsh-client-ui-exec-host\\x27,\\n  \\x27deepseek-flow\\x27,"
  );
  fs.writeFileSync(pmPath, pm);
}

// packages/util/official-bundles/tests/official-bundles.spec.ts
const specPath = "packages/util/official-bundles/tests/official-bundles.spec.ts";
if (fs.existsSync(specPath)) {
  let spec = fs.readFileSync(specPath, "utf8");
  if (!spec.includes("deepseek-flow")) {
    spec = spec.replace(
      "web: { bundles: [\\x27@deepseek-ai/dsh-base\\x27, \\x27@deepseek-ai/dsh-web-app\\x27] },",
      "web: { bundles: [\\x27@deepseek-ai/dsh-base\\x27, \\x27@deepseek-ai/dsh-web-app\\x27, \\x27deepseek-flow\\x27] },"
    );
    fs.writeFileSync(specPath, spec);
  }
}
'

echo "==> 4. Write GitHub Action & folder-scoped Node 24 config files"
mkdir -p .github/workflows

cat > .github/workflows/fetch-mihomo-kernels.yml <<'__DSH_EOF_WF__'
${workflowContent}__DSH_EOF_WF__

cat > env.sh <<'__DSH_EOF_ENV__'
${envShContent}__DSH_EOF_ENV__
chmod +x env.sh

cat > .envrc <<'__DSH_EOF_ENVRC__'
${envrcContent}__DSH_EOF_ENVRC__

printf "24.24.0\\n" > .node-version
printf "24.24.0\\n" > .nvmrc

echo "==> 5. Update .gitignore"
for line in \
  "/.local/" \
  "/clash-verge-内核- Linux/" \
  "/clash-verge-内核- Windows/" \
  "!/extensions/deepseek-flow/lib/**"; do
  if ! grep -Fxq "$line" .gitignore 2>/dev/null; then
    printf "%s\\n" "$line" >> .gitignore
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
`;
}

interface PackageInfo {
  name: string;
  version: string;
  description: string;
  group: string;
  relPath: string;
  private: boolean;
}

function safeReadText(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function safeReadJson(filePath: string): Record<string, unknown> | null {
  const raw = safeReadText(filePath);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function listLockfileImporters(): { total: number; missing: string[] } {
  const lockRaw = safeReadText(path.join(REPO_ROOT, 'pnpm-lock.yaml'));
  if (!lockRaw) return { total: 0, missing: [] };
  const match = lockRaw.match(/importers:\n([\s\S]*?)\npackages:\n/);
  if (!match) return { total: 0, missing: [] };
  const importers = [...match[1].matchAll(/^  ([^ \n:]+):$/gm)]
    .map((m) => m[1])
    .filter((p) => p !== '.');
  const missing = importers.filter((p) => !fs.existsSync(path.join(REPO_ROOT, p)));
  return { total: importers.length, missing };
}

function scanPackages(): PackageInfo[] {
  const results: PackageInfo[] = [];
  const seen = new Set<string>();

  const tryAdd = (pkgJsonPath: string, group: string) => {
    const resolved = path.resolve(pkgJsonPath);
    if (seen.has(resolved)) return;
    const pkg = safeReadJson(resolved);
    if (!pkg || typeof pkg.name !== 'string') return;
    seen.add(resolved);
    results.push({
      name: pkg.name,
      version: typeof pkg.version === 'string' ? pkg.version : '0.0.0',
      description: typeof pkg.description === 'string' ? pkg.description : '',
      group,
      relPath: path.relative(REPO_ROOT, path.dirname(resolved)),
      private: pkg.private === true,
    });
  };

  const scanChildren = (baseRel: string, group: string, nested = false) => {
    const baseDir = path.join(REPO_ROOT, baseRel);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(baseDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const dir = path.join(baseDir, entry.name);
      if (nested) {
        let subEntries: fs.Dirent[];
        try {
          subEntries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const sub of subEntries) {
          if (!sub.isDirectory() || sub.name.startsWith('.')) continue;
          tryAdd(path.join(dir, sub.name, 'package.json'), `${group}/${entry.name}`);
        }
      } else {
        tryAdd(path.join(dir, 'package.json'), group);
      }
    }
  };

  scanChildren('apps', 'apps');
  scanChildren('extensions', 'extensions');
  scanChildren('vendor', 'vendor');
  scanChildren('packages', 'packages', true);

  results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
}

function getOverview() {
  const repoExists = fs.existsSync(REPO_ROOT);
  const rootPkg = safeReadJson(path.join(REPO_ROOT, 'package.json'));
  const cliPkg = safeReadJson(path.join(REPO_ROOT, 'apps/cli/package.json'));
  const cliDeps = (cliPkg?.dependencies ?? {}) as Record<string, string>;
  const bundlesSrc = safeReadText(path.join(REPO_ROOT, 'packages/util/official-bundles/src/bundles.ts')) ?? '';
  const pluginMgrSrc = safeReadText(path.join(REPO_ROOT, 'packages/util/official-bundles/src/plugin-manager.ts')) ?? '';

  const importers = repoExists ? listLockfileImporters() : { total: 0, missing: [] };
  const packages = repoExists ? scanPackages() : [];

  const analysisDirs = (() => {
    try {
      return fs
        .readdirSync(path.join(REPO_ROOT, 'analysis-mode'), { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();
    } catch {
      return [];
    }
  })();

  const checks = [
    {
      id: 'deepseek-flow-dir',
      label: 'extensions/deepseek-flow normalized',
      ok: fs.existsSync(path.join(REPO_ROOT, 'extensions/deepseek-flow/package.json')),
      detail: fs.existsSync(path.join(REPO_ROOT, 'extensions/deepseek-flow/lib/index.js'))
        ? 'Source and built lib/ present'
        : 'Package manifest present',
    },
    {
      id: 'deepseek-flow-cli',
      label: 'Shipped by apps/cli',
      ok: typeof cliDeps['deepseek-flow'] === 'string',
      detail: cliDeps['deepseek-flow'] ? `deepseek-flow: ${cliDeps['deepseek-flow']}` : 'Not listed in apps/cli dependencies',
    },
    {
      id: 'deepseek-flow-web-profile',
      label: 'Enabled in web profile template',
      ok: bundlesSrc.includes("'deepseek-flow'") && pluginMgrSrc.includes("'deepseek-flow'"),
      detail:
        bundlesSrc.includes("'deepseek-flow'") && pluginMgrSrc.includes("'deepseek-flow'")
          ? 'In PROFILE_TEMPLATES.web.bundles and HIDDEN_BUNDLES'
          : 'Missing from official-bundles',
    },
    {
      id: 'mihomo-workflow',
      label: 'Mihomo kernel GitHub Action',
      ok: fs.existsSync(path.join(REPO_ROOT, '.github/workflows/fetch-mihomo-kernels.yml')),
      detail: 'Linux & Windows amd64/arm64 (stable + rolling alpha)',
    },
    {
      id: 'node-isolation',
      label: 'Folder-scoped Node 24 config files',
      ok:
        fs.existsSync(path.join(REPO_ROOT, '.node-version')) &&
        fs.existsSync(path.join(REPO_ROOT, '.nvmrc')) &&
        fs.existsSync(path.join(REPO_ROOT, '.envrc')) &&
        fs.existsSync(path.join(REPO_ROOT, 'env.sh')),
      detail: fs.existsSync(path.join(REPO_ROOT, '.local/opt/node24/bin/node'))
        ? 'Local Node 24 binary installed in .local/opt/node24'
        : 'Pin files present; local .local/opt/node24 binary not currently present',
    },
    {
      id: 'check-structure-removed',
      label: 'check-structure-tool.js removed',
      ok: analysisDirs.every(
        (d) => !fs.existsSync(path.join(REPO_ROOT, 'analysis-mode', d, 'check-structure-tool.js'))
      ),
      detail: `${analysisDirs.length} analysis-mode directories checked`,
    },
    {
      id: 'single-lockfile',
      label: 'Single pnpm lockfile',
      ok:
        fs.existsSync(path.join(REPO_ROOT, 'pnpm-lock.yaml')) &&
        !fs.existsSync(path.join(REPO_ROOT, 'bun.lock')),
      detail: fs.existsSync(path.join(REPO_ROOT, 'bun.lock'))
        ? 'Duplicate bun.lock still exists'
        : 'pnpm-lock.yaml active, bun.lock removed',
    },
  ];

  const engines = (rootPkg?.engines ?? {}) as Record<string, string>;

  return {
    repoExists,
    repoName: typeof rootPkg?.name === 'string' ? rootPkg.name : 'DSH-CVR',
    version: typeof rootPkg?.version === 'string' ? rootPkg.version : 'unknown',
    packageManager: typeof rootPkg?.packageManager === 'string' ? rootPkg.packageManager : 'unknown',
    requiredNode: engines.node ?? 'unknown',
    runtimeNode: process.version,
    packageCount: packages.length,
    importersTotal: importers.total,
    importersMissing: importers.missing,
    hasLocalNode24: fs.existsSync(path.join(REPO_ROOT, '.local/opt/node24/bin/node')),
    hasLocalKernelDirs: {
      linux: fs.existsSync(path.join(REPO_ROOT, 'clash-verge-内核- Linux')),
      windows: fs.existsSync(path.join(REPO_ROOT, 'clash-verge-内核- Windows')),
      macos: fs.existsSync(path.join(REPO_ROOT, 'clash-verge-内核- MAC OS')),
    },
    checks,
    availableFiles: ALLOWED_CONFIG_FILES.filter((rel) => fs.existsSync(path.join(REPO_ROOT, rel))),
  };
}

function getExtensionsAndWorkflows() {
  const flowPkg = safeReadJson(path.join(REPO_ROOT, 'extensions/deepseek-flow/package.json'));
  const flowPatch = safeReadText(path.join(REPO_ROOT, 'extensions/deepseek-flow/cordis.patch.yml')) ?? '';
  const workflowRaw = safeReadText(path.join(REPO_ROOT, '.github/workflows/fetch-mihomo-kernels.yml')) ?? '';

  let workflowMeta: {
    name: string;
    triggers: string[];
    inputs: Array<{ name: string; default: string; description: string }>;
  } = { name: '', triggers: [], inputs: [] };

  try {
    const parsed = yaml.load(workflowRaw) as Record<string, unknown> | null;
    if (parsed && typeof parsed === 'object') {
      const onObj = (parsed.on ?? {}) as Record<string, unknown>;
      const dispatch = (onObj.workflow_dispatch ?? {}) as Record<string, unknown>;
      const inputsObj = (dispatch.inputs ?? {}) as Record<string, Record<string, unknown>>;
      workflowMeta = {
        name: typeof parsed.name === 'string' ? parsed.name : 'fetch-mihomo-kernels.yml',
        triggers: Object.keys(onObj),
        inputs: Object.entries(inputsObj).map(([name, meta]) => ({
          name,
          default: String(meta?.default ?? ''),
          description: String(meta?.description ?? ''),
        })),
      };
    }
  } catch {
    // Keep empty fallback metadata if YAML cannot be parsed
  }

  const analysisModes = (() => {
    const base = path.join(REPO_ROOT, 'analysis-mode');
    try {
      return fs
        .readdirSync(base, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => {
          const dir = path.join(base, d.name);
          const pkg = safeReadJson(path.join(dir, 'package.json'));
          const files = fs.readdirSync(dir).sort();
          const patchRaw = safeReadText(path.join(dir, 'cordis.patch.yml')) ?? '';
          return {
            dir: d.name,
            name: typeof pkg?.name === 'string' ? pkg.name : d.name,
            description: typeof pkg?.description === 'string' ? pkg.description : '',
            files,
            isPatchInert: patchRaw.trim().endsWith('[]'),
          };
        })
        .sort((a, b) => a.dir.localeCompare(b.dir));
    } catch {
      return [];
    }
  })();

  return {
    deepseekFlow: flowPkg
      ? {
          name: String(flowPkg.name ?? 'deepseek-flow'),
          version: String(flowPkg.version ?? ''),
          description: String(flowPkg.description ?? ''),
          dependencies: (flowPkg.dependencies ?? {}) as Record<string, string>,
          peerDependencies: (flowPkg.peerDependencies ?? {}) as Record<string, string>,
          hasLib: fs.existsSync(path.join(REPO_ROOT, 'extensions/deepseek-flow/lib/index.js')),
          patch: flowPatch,
        }
      : null,
    workflow: {
      path: '.github/workflows/fetch-mihomo-kernels.yml',
      ...workflowMeta,
      exists: workflowRaw.length > 0,
    },
    analysisModes,
  };
}

async function startServer() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/api/overview', (_req, res) => {
    res.json(getOverview());
  });

  app.get('/api/packages', (_req, res) => {
    res.json({ packages: scanPackages() });
  });

  app.get('/api/extensions', (_req, res) => {
    res.json(getExtensionsAndWorkflows());
  });

  app.get('/api/file', (req, res) => {
    const requested = typeof req.query.path === 'string' ? req.query.path : '';
    if (!ALLOWED_CONFIG_FILES.includes(requested as (typeof ALLOWED_CONFIG_FILES)[number])) {
      res.status(403).json({ error: 'File is not in the read-only allowlist.' });
      return;
    }
    const target = path.resolve(REPO_ROOT, requested);
    if (!target.startsWith(REPO_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid path.' });
      return;
    }
    const content = safeReadText(target);
    if (content === null) {
      res.status(404).json({ error: 'File not found on disk.' });
      return;
    }
    res.json({ path: requested, content, bytes: Buffer.byteLength(content, 'utf8') });
  });

  app.get('/api/export/script', (_req, res) => {
    const script = buildRescueScript();
    res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="apply-dsh-cvr-fixes.sh"');
    res.send(script);
  });

  app.get('/api/export/script-preview', (_req, res) => {
    const script = buildRescueScript();
    res.json({ filename: 'apply-dsh-cvr-fixes.sh', content: script, bytes: Buffer.byteLength(script, 'utf8') });
  });

  app.get('/api/export/bundle', (_req, res) => {
    const items = [
      ...EXPORT_SINGLE_FILES.filter((rel) => fs.existsSync(path.join(REPO_ROOT, rel))),
      ...(fs.existsSync(path.join(REPO_ROOT, 'extensions/deepseek-flow')) ? ['extensions/deepseek-flow'] : []),
    ];
    if (items.length === 0) {
      res.status(404).json({ error: 'No rescue files found in DSH-CVR.' });
      return;
    }

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', 'attachment; filename="dsh-cvr-fixes.tar.gz"');

    const tar = spawn('tar', [
      '-czf',
      '-',
      '-C',
      REPO_ROOT,
      '--exclude=node_modules',
      '--exclude=.git',
      '--exclude=.env',
      '--exclude=.env.local',
      '--exclude=.local',
      ...items,
    ]);

    tar.stdout.pipe(res);
    tar.stderr.on('data', (chunk) => {
      console.error('tar stderr:', chunk.toString());
    });
    tar.on('error', (err) => {
      console.error('tar spawn error:', err);
      if (!res.headersSent) res.status(500).json({ error: 'Failed to create archive.' });
      else res.end();
    });
    tar.on('close', (code) => {
      if (code !== 0 && !res.headersSent) {
        res.status(500).json({ error: `tar exited with code ${code}` });
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DSH Control Panel listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
