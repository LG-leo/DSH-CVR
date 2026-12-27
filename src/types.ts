export interface OverviewCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface OverviewData {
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
  hasLocalKernelDirs: {
    linux: boolean;
    windows: boolean;
    macos: boolean;
  };
  checks: OverviewCheck[];
  availableFiles: string[];
}

export interface PackageInfo {
  name: string;
  version: string;
  description: string;
  group: string;
  relPath: string;
  private: boolean;
}

export interface ExtensionsData {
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
