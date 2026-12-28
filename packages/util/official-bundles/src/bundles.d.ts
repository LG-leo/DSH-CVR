/** The bundle package names the dsh installation selects, offers, installs on demand, or retires. */
/** Installation-owned defaults used when a shipped profile is first opened. */
export interface ProfileTemplate {
    /** Ordered bundle layer list. */
    bundles: readonly string[];
}
/** The shipped profile templates auto-initialized on first use, by name. */
export declare const PROFILE_TEMPLATES: {
    readonly acp: {
        readonly bundles: readonly ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-acp-app"];
    };
    readonly web: {
        readonly bundles: readonly ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "deepseek-flow"];
    };
    readonly headless: {
        readonly bundles: readonly ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-headless"];
    };
    readonly sdk: {
        readonly bundles: readonly ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-sdk-app"];
    };
    readonly 'sdk-preset': {
        readonly bundles: readonly ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-sdk-app", "@deepseek-ai/dsh-sdk-preset"];
    };
    readonly 'sdk-minimal': {
        readonly bundles: readonly ["@deepseek-ai/dsh-sdk-minimal"];
    };
    readonly 'cua-mcp': {
        readonly bundles: readonly ["@deepseek-ai/dsh-cua-mcp"];
    };
};
/**
 * Installation-owned bundle tuples that an earlier release wrote into a shipped profile; app-boot replaces an exact
 * match with the {@link PROFILE_TEMPLATES} entry of the same name and leaves every other list untouched.
 */
export declare const INSTALLATION_OWNED_PROFILE_TUPLES: Readonly<Record<string, readonly string[]>>;
/** Bundles an earlier release shipped and the installation no longer carries; app-boot removes them from profiles. */
export declare const RETIRED_BUNDLES: ReadonlySet<string>;
/** The bundle list a `dsh plugin` init uses for a name with no shipped template. */
export declare const DEFAULT_PROFILE_BUNDLES: readonly string[];
/**
 * The bundles the dsh installation ships for a person to switch on: each a
 * runtime dependency of the installation that declares `dsh.bundle.patch`,
 * an `icon`, and `./locale/*.json` display metadata, selected by no shipped
 * template, and offered switched off by the plugin manager when listed
 * ([rationale](../../../../.agents/notes/archived/process/2026-09-15-shipped-optional-bundles.md),
 * [admission](../../../../.agents/notes/implemented/architecture/2026-09-21-experimental-capabilities-as-optional-bundles.md)).
 */
export declare const OPTIONAL_BUNDLES: readonly ["@deepseek-ai/dsh-timeline", "@deepseek-ai/dsh-office-frame-forwarding-bundle", "@deepseek-ai/dsh-experimental-session-search", "@deepseek-ai/dsh-experimental-terminal-bundle", "@deepseek-ai/dsh-experimental-badge-skill-bundle", "@deepseek-ai/dsh-experimental-session-titles-bundle", "@deepseek-ai/dsh-experimental-voice-input-bundle", "@deepseek-ai/dsh-read-aloud-bundle", "@deepseek-ai/dsh-experimental-cot-translation-bundle", "@deepseek-ai/dsh-experimental-auto-review", "@deepseek-ai/dsh-experimental-inspector-profile", "@deepseek-ai/dsh-experimental-liveshare", "@deepseek-ai/dsh-experimental-plugin-market-bundle", "@deepseek-ai/dsh-experimental-tool-worktree", "@deepseek-ai/dsh-experimental-forge-bundle", "@deepseek-ai/dsh-session-auto-resume", "@deepseek-ai/dsh-client-ui-connectors", "@deepseek-ai/dsh-client-ui-exec-host"];
/** Public DSH release members available through the ordinary on-demand bundle installer. */
export declare const ON_DEMAND_BUNDLES: readonly ["@deepseek-ai/dsh-subagent-claude-code", "@deepseek-ai/dsh-subagent-codex"];
/**
 * The official connector bundles: public DSH release members published at the DSH version and installed separately.
 * The installation does not ship them, and the plugin manager does not list one until a profile installs it.
 * `OFFICIAL_CONNECTOR_CATALOG` embeds their metadata in this order.
 */
export declare const CONNECTOR_BUNDLES: readonly ["@deepseek-ai/dsh-feishu", "@deepseek-ai/dsh-wecom", "@deepseek-ai/dsh-dingtalk", "@deepseek-ai/dsh-tencent-meeting", "@deepseek-ai/dsh-notion", "@deepseek-ai/dsh-tencent-docs", "@deepseek-ai/dsh-linear"];
//# sourceMappingURL=bundles.d.ts.map