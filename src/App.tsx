import { useState, useEffect } from 'react';
import {
  Server, Package, Workflow, FileText, CheckCircle2, AlertCircle,
  Terminal, Shield, GitBranch, RefreshCw, ExternalLink, Code,
  Download, Copy, Check, LifeBuoy
} from 'lucide-react';

interface OverviewData {
  repoExists: boolean;
  repoName: string;
  version: string;
  packageManager: string;
  requiredNode: string;
  runtimeNode: string;
  packageCount: number;
  importersTotal: number;
  importersMissing: string[];
  hasLocalNode24: boolean;
  hasLocalKernelDirs: { linux: boolean; windows: boolean; macos: boolean };
  checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
  availableFiles: string[];
}

interface PackageItem {
  name: string;
  version: string;
  description: string;
  group: string;
  relPath: string;
  private: boolean;
}

interface ExtensionsData {
  deepseekFlow: {
    name: string;
    version: string;
    description: string;
    dependencies: Record<string, string>;
    peerDependencies: Record<string, string>;
    hasLib: boolean;
    patch: string;
  } | null;
  workflow: {
    path: string;
    name: string;
    triggers: string[];
    inputs: Array<{ name: string; default: string; description: string }>;
    exists: boolean;
  };
  analysisModes: Array<{
    dir: string;
    name: string;
    description: string;
    files: string[];
    isPatchInert: boolean;
  }>;
}

export default function App() {
  const [tab, setTab] = useState<'overview' | 'rescue' | 'extensions' | 'packages' | 'files'>('rescue');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [extensions, setExtensions] = useState<ExtensionsData | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>('AAA.md');
  const [fileContent, setFileContent] = useState<string>('');
  const [fileLoading, setFileLoading] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [scriptContent, setScriptContent] = useState<string>('');
  const [scriptLoading, setScriptLoading] = useState<boolean>(false);
  const [copiedTarget, setCopiedTarget] = useState<'script' | 'file' | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [ovRes, pkgRes, extRes] = await Promise.all([
        fetch('/api/overview'),
        fetch('/api/packages'),
        fetch('/api/extensions')
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (pkgRes.ok) {
        const d = await pkgRes.json();
        setPackages(d.packages || []);
      }
      if (extRes.ok) setExtensions(await extRes.json());
    } catch (err) {
      console.error('Failed to load data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (tab === 'files' && selectedFile) {
      setFileLoading(true);
      fetch(`/api/file?path=${encodeURIComponent(selectedFile)}`)
        .then(res => res.json())
        .then(data => {
          if (data.content) setFileContent(data.content);
          else setFileContent(data.error || 'Failed to load file.');
        })
        .catch(err => setFileContent(String(err)))
        .finally(() => setFileLoading(false));
    }
  }, [tab, selectedFile]);

  useEffect(() => {
    if (tab === 'rescue' && !scriptContent) {
      setScriptLoading(true);
      fetch('/api/export/script-preview')
        .then(res => res.json())
        .then(data => {
          if (data.content) setScriptContent(data.content);
        })
        .catch(err => setScriptContent(`# Failed to load script: ${String(err)}`))
        .finally(() => setScriptLoading(false));
    }
  }, [tab, scriptContent]);

  const copyText = async (text: string, target: 'script' | 'file') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 2000);
    }
  };

  const groups = Array.from(new Set(packages.map(p => p.group))).sort();
  const filteredPackages = packages.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          p.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesGroup = groupFilter === 'all' || p.group === groupFilter;
    return matchesSearch && matchesGroup;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between shadow-lg">
        <div className="flex items-center space-x-3">
          <div className="bg-blue-600 p-2 rounded-xl text-white shadow-md shadow-blue-500/20">
            <Server className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              DeepSeek Harness (DSH) Control Panel
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono">
                {overview?.version || '0.4.0-alpha.1'}
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              Session Harness, Extension Manager & Configuration Inspector for DSH-CVR
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-3">
          <button 
            onClick={fetchData}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition border border-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
          <a
            href="https://github.com/LG-leo/DSH-CVR"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition shadow-sm"
          >
            <GitBranch className="w-3.5 h-3.5" />
            GitHub Repository
            <ExternalLink className="w-3 h-3 ml-0.5 opacity-80" />
          </a>
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className="bg-slate-900/60 border-b border-slate-800 px-6 flex space-x-2">
        {[
          { id: 'rescue', label: 'Rescue & Export', icon: LifeBuoy },
          { id: 'overview', label: 'System & Readiness', icon: CheckCircle2 },
          { id: 'extensions', label: 'Extensions & Workflows', icon: Workflow },
          { id: 'packages', label: `Workspace Packages (${packages.length})`, icon: Package },
          { id: 'files', label: 'Config Inspector', icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as 'overview' | 'rescue' | 'extensions' | 'packages' | 'files')}
              className={`flex items-center gap-2 py-3 px-4 border-b-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'border-blue-500 text-blue-400 bg-blue-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Main Content Area */}
      <main className="flex-1 p-6 max-w-7xl mx-auto w-full">
        {tab === 'rescue' && (
          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <LifeBuoy className="w-5 h-5 text-emerald-400" />
                    DSH-CVR Repo Rescue Kit（一键拯救与导出）
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    容器重启不影响这里保留的全部修复文件。你可以直接下载完整修复包，或复制自包含修复脚本到任意本地 clone 的 DSH-CVR 根目录执行。
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="/api/export/bundle"
                    download="dsh-cvr-fixes.tar.gz"
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    下载修复包 (.tar.gz)
                  </a>
                  <a
                    href="/api/export/script"
                    download="apply-dsh-cvr-fixes.sh"
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition shadow-sm"
                  >
                    <Terminal className="w-4 h-4" />
                    下载修复脚本 (.sh)
                  </a>
                  <button
                    onClick={() => copyText(scriptContent, 'script')}
                    disabled={!scriptContent}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition border border-slate-700 disabled:opacity-50"
                  >
                    {copiedTarget === 'script' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    {copiedTarget === 'script' ? '已复制脚本' : '复制脚本'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4">
                  <div className="text-xs font-semibold text-blue-400 uppercase tracking-wider">Step 1 · 准备完整仓库</div>
                  <p className="text-xs text-slate-300 mt-2 font-mono break-all">
                    git clone https://github.com/LG-leo/DSH-CVR
                  </p>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4">
                  <div className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">Step 2 · 应用全部修复</div>
                  <p className="text-xs text-slate-300 mt-2 font-mono">
                    bash apply-dsh-cvr-fixes.sh
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    或解压 dsh-cvr-fixes.tar.gz 覆盖到 DSH-CVR 根目录
                  </p>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4">
                  <div className="text-xs font-semibold text-amber-400 uppercase tracking-wider">Step 3 · 安装、构建并推送</div>
                  <p className="text-xs text-slate-300 mt-2 font-mono">
                    pnpm install --no-frozen-lockfile && pnpm run build
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Linux/Windows 内核请在 GitHub Actions 手动运行 Fetch Clash (Mihomo) Kernels
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="font-mono text-sm text-blue-400 font-semibold flex items-center gap-2">
                  <Terminal className="w-4 h-4" />
                  apply-dsh-cvr-fixes.sh（实时预览，可直接全选复制）
                </div>
                <span className="text-xs font-mono text-slate-400">
                  {scriptLoading ? 'Generating...' : `${scriptContent.length} bytes`}
                </span>
              </div>
              <div className="bg-slate-950 rounded-lg p-4 border border-slate-800 font-mono text-xs text-slate-300 overflow-x-auto max-h-[480px] overflow-y-auto">
                <pre>{scriptLoading ? 'Loading recovery script...' : scriptContent}</pre>
              </div>
            </div>
          </div>
        )}

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
                <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">Workspace Health</div>
                <div className="text-2xl font-bold text-white mt-1 flex items-center gap-2">
                  {overview.repoExists ? 'Active' : 'Missing'}
                  <span className="text-xs font-normal text-slate-400">({overview.packageCount} pkgs)</span>
                </div>
                <div className="text-xs text-slate-400 mt-2">PackageManager: {overview.packageManager}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
                <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">Node.js Environment</div>
                <div className="text-2xl font-bold text-white mt-1 font-mono text-sm sm:text-base">
                  {overview.runtimeNode}
                </div>
                <div className="text-xs text-slate-400 mt-2">Required: {overview.requiredNode}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
                <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">Lockfile Importers</div>
                <div className="text-2xl font-bold text-white mt-1">
                  {overview.importersTotal}
                </div>
                <div className="text-xs text-emerald-400 mt-2">
                  {overview.importersMissing.length === 0 ? 'All importers present on disk' : `${overview.importersMissing.length} missing importers`}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
                <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">Clash Kernels & Node 24</div>
                <div className="text-lg font-bold text-white mt-1 flex items-center gap-2">
                  {overview.hasLocalKernelDirs.linux ? 'Linux 🟢' : 'Linux ⚪'}
                  {overview.hasLocalKernelDirs.windows ? 'Win 🟢' : 'Win ⚪'}
                </div>
                <div className="text-xs text-slate-400 mt-2">
                  {overview.hasLocalNode24 ? 'Node 24 isolated in .local/opt' : 'Node 24 pin files present'}
                </div>
              </div>
            </div>

            {/* Checklist */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
              <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <Shield className="w-5 h-5 text-blue-400" />
                DSH-CVR Structural Readiness & Hardening Checks
              </h2>
              <div className="space-y-3">
                {overview.checks.map((check) => (
                  <div key={check.id} className="flex items-start justify-between p-3 rounded-lg bg-slate-800/50 border border-slate-700/50">
                    <div className="flex items-start gap-3">
                      {check.ok ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 mt-0.5 shrink-0" />
                      ) : (
                        <AlertCircle className="w-5 h-5 text-amber-400 mt-0.5 shrink-0" />
                      )}
                      <div>
                        <div className="font-semibold text-slate-200 text-sm">{check.label}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{check.detail}</div>
                      </div>
                    </div>
                    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                      check.ok ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    }`}>
                      {check.ok ? 'Ready' : 'Review'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'extensions' && extensions && (
          <div className="space-y-6">
            {/* DeepSeek Flow Extension */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Workflow className="w-5 h-5 text-blue-400" />
                    {extensions.deepseekFlow?.name || 'deepseek-flow'}
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono">
                      {extensions.deepseekFlow?.version}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">{extensions.deepseekFlow?.description}</p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                  Built-in Web Profile Shipped
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div className="bg-slate-800/50 p-4 rounded-lg border border-slate-700/50">
                  <div className="text-xs font-semibold text-slate-300 mb-2 uppercase tracking-wider">Cordis Patch (extensions/deepseek-flow/cordis.patch.yml)</div>
                  <pre className="text-xs font-mono bg-slate-950 p-3 rounded text-slate-300 overflow-x-auto">
                    {extensions.deepseekFlow?.patch || 'No patch content'}
                  </pre>
                </div>
                <div className="bg-slate-800/50 p-4 rounded-lg border border-slate-700/50">
                  <div className="text-xs font-semibold text-slate-300 mb-2 uppercase tracking-wider">Dependencies</div>
                  <div className="space-y-1 text-xs font-mono text-slate-300">
                    {Object.entries(extensions.deepseekFlow?.dependencies || {}).map(([k, v]) => (
                      <div key={k} className="flex justify-between py-1 border-b border-slate-700/30">
                        <span className="text-blue-300">{k}</span>
                        <span className="text-slate-400">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Mihomo Workflow */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
              <h2 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                <Terminal className="w-5 h-5 text-emerald-400" />
                Mihomo Kernel GitHub Action ({extensions.workflow.path})
              </h2>
              <p className="text-xs text-slate-400 mb-4">
                Automated stable (v1.19.36) and rolling alpha (Prerelease-Alpha) kernel fetcher with SHA-256 validation for Linux & Windows (amd64/arm64).
              </p>
              <div className="bg-slate-800/50 p-4 rounded-lg border border-slate-700/50 space-y-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400 font-medium">Triggers:</span>
                  {extensions.workflow.triggers.map(t => (
                    <span key={t} className="px-2 py-0.5 rounded bg-slate-900 text-blue-300 font-mono border border-slate-700">{t}</span>
                  ))}
                </div>
                <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider mt-2">Workflow Inputs</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {extensions.workflow.inputs.map(input => (
                    <div key={input.name} className="bg-slate-900 p-2.5 rounded border border-slate-800 text-xs">
                      <div className="font-mono text-blue-400 font-bold">{input.name}</div>
                      <div className="text-slate-300 mt-0.5">{input.description}</div>
                      <div className="text-slate-500 mt-1 font-mono">default: {input.default}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Analysis Modes */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
              <h2 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                <Code className="w-5 h-5 text-purple-400" />
                Analysis Modes ({extensions.analysisModes.length})
              </h2>
              <p className="text-xs text-slate-400 mb-4">
                Fixed analysis system prompts and tool allow-lists (check-structure-tool.js successfully removed).
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {extensions.analysisModes.map(mode => (
                  <div key={mode.dir} className="bg-slate-800/50 p-4 rounded-lg border border-slate-700/50 space-y-2">
                    <div className="font-bold text-white text-sm">{mode.dir}</div>
                    <div className="text-xs text-slate-400 line-clamp-2">{mode.description}</div>
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-700/50">
                      <span className="font-mono text-blue-400">{mode.name}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${mode.isPatchInert ? 'bg-slate-700 text-slate-300' : 'bg-emerald-500/10 text-emerald-400'}`}>
                        {mode.isPatchInert ? 'Inert Patch []' : 'Custom Patch'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'packages' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-center bg-slate-900 p-4 rounded-xl border border-slate-800">
              <input
                type="text"
                placeholder="Search packages by name or description..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full sm:w-80 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
              <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                <button
                  onClick={() => setGroupFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    groupFilter === 'all' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  All ({packages.length})
                </button>
                {groups.map(g => (
                  <button
                    key={g}
                    onClick={() => setGroupFilter(g)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                      groupFilter === g ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/50 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      <th className="p-4">Package Name</th>
                      <th className="p-4">Group</th>
                      <th className="p-4">Version</th>
                      <th className="p-4">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm">
                    {filteredPackages.map(pkg => (
                      <tr key={pkg.name} className="hover:bg-slate-800/30 transition">
                        <td className="p-4 font-mono font-medium text-blue-300">
                          {pkg.name}
                          {pkg.private && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              private
                            </span>
                          )}
                        </td>
                        <td className="p-4">
                          <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                            {pkg.group}
                          </span>
                        </td>
                        <td className="p-4 font-mono text-xs text-slate-400">{pkg.version}</td>
                        <td className="p-4 text-slate-300 text-xs max-w-md truncate">{pkg.description}</td>
                      </tr>
                    ))}
                    {filteredPackages.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-8 text-center text-slate-500">
                          No packages found matching criteria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'files' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2 h-fit">
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 px-2">Config Inspector Allowlist</div>
              {overview.availableFiles.map(file => (
                <button
                  key={file}
                  onClick={() => setSelectedFile(file)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition truncate flex items-center justify-between ${
                    selectedFile === file 
                      ? 'bg-blue-600 text-white font-bold shadow-sm' 
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{file}</span>
                  <FileText className="w-3.5 h-3.5 opacity-70 shrink-0 ml-2" />
                </button>
              ))}
            </div>

            <div className="lg:col-span-3 bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
                <div className="font-mono text-sm text-blue-400 font-semibold flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  {selectedFile}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => copyText(fileContent, 'file')}
                    disabled={fileLoading || !fileContent}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 transition disabled:opacity-50"
                  >
                    {copiedTarget === 'file' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedTarget === 'file' ? 'Copied' : 'Copy'}
                  </button>
                  <div className="text-xs text-slate-400 font-mono">
                    {fileLoading ? 'Loading...' : `${fileContent.length} bytes`}
                  </div>
                </div>
              </div>
              <div className="bg-slate-950 rounded-lg p-4 border border-slate-800 font-mono text-xs text-slate-300 overflow-x-auto max-h-[600px] overflow-y-auto">
                <pre>{fileLoading ? 'Loading file content...' : fileContent}</pre>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
