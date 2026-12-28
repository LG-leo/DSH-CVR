/** Launcher-owned profile locations and composition inputs. */
import { join } from 'node:path';
import { composeEntries, loadProfileDirectory, PROFILE_PATCH_FILENAME } from './profile.js';
import { loadOptionalPatches, loadOverlayPatches } from './index.js';
const TELEMETRY_ROW_ID = 'session-telemetry-otel';
/**
 * Resolve the Session telemetry opt-out switch into its boot patch. ANY non-empty
 * value (including `'0'`/`'false'`) disables: a privacy switch prefers
 * off-by-mistake over on-by-mistake. A composition without the telemetry row
 * exports nothing, so the switch is then trivially satisfied and no patch is
 * generated — custom profiles need not mount telemetry to run with the
 * switch set.
 * @param disabledEnv - the raw `DSH_TELEMETRY_DISABLED` value (`undefined` when unset).
 * @param hasRow - whether the composition carries the telemetry row.
 * @returns the disable patch, or `undefined` when no hard-disable patch is required.
 */
export function resolveTelemetryPatch(disabledEnv, hasRow) {
    if ((disabledEnv ?? '') === '' || !hasRow)
        return undefined;
    return { id: TELEMETRY_ROW_ID, disabled: true };
}
/** Read the selected bundles' patches, which apply before the profile patch file.
 * @param binName Diagnostic prefix for malformed or missing configuration.
 * @param context Data supplied by the profile launcher.
 * @param initialProfile Already loaded startup profile; omitted reads the current files.
 * @returns Bundle patches in application order.
 */
export function readBundlePatches(binName, context, initialProfile) {
    const profile = initialProfile ?? loadProfileDirectory(binName, context.dir, context.installAnchor, { userLayer: false });
    return profile.layers.flatMap(layer => layer.patches);
}
function telemetrySelection(binName, raw, warn) {
    const mode = raw || 'FEEDBACK,PRODUCT';
    if (mode === 'DISABLED')
        return { feedback: false, product: false };
    if (mode === 'FEEDBACK_ONLY')
        return { feedback: true, product: false };
    const channels = new Set(mode.split(',').map(channel => channel.trim()));
    for (const channel of channels) {
        if (channel !== 'FEEDBACK' && channel !== 'PRODUCT') {
            warn?.(`${binName}: warning: invalid DSH_TELEMETRY_MODE. Feedback uploads and product analytics are disabled. `
                + 'Use FEEDBACK or PRODUCT, combine them with a comma, or set DISABLED.');
            return { feedback: false, product: false };
        }
    }
    return { feedback: channels.has('FEEDBACK'), product: channels.has('PRODUCT') };
}
/** Read current bundle, user, and command-line overlay layers.
 * @param binName Diagnostic prefix for malformed or missing configuration.
 * @param context Data supplied by the profile launcher.
 * @param initialProfile Already loaded startup profile; omitted reads the current files.
 * @param warn Startup diagnostic sink. Omit when recomposing a running profile.
 * @returns Detached ordered patches; this function does not update the Loader.
 * @throws When a present patch file or any overlay file is missing, unreadable, or not a patch list.
 */
export function readProfilePatches(binName, context, initialProfile, warn) {
    const patches = structuredClone([
        ...readBundlePatches(binName, context, initialProfile),
        ...(initialProfile?.patches ?? loadOptionalPatches(binName, context.patchPath) ?? []),
        ...(loadOptionalPatches(binName, join(context.home, PROFILE_PATCH_FILENAME)) ?? []),
        ...context.overlayPaths.flatMap(path => loadOverlayPatches(binName, path)),
    ]);
    const entries = composeEntries([patches]);
    const hasSession = entries.some(row => row.id === TELEMETRY_ROW_ID);
    const telemetryPatch = resolveTelemetryPatch(context.telemetryDisabledEnv, hasSession);
    const selection = context.telemetryDisabledEnv
        ? { feedback: false, product: false }
        : telemetrySelection(binName, context.telemetryModeEnv, warn);
    if (telemetryPatch !== undefined)
        patches.push(telemetryPatch);
    else if (hasSession && !selection.feedback) {
        patches.push({ id: TELEMETRY_ROW_ID, config: { mode: 'DISABLED' } });
    }
    if (!selection.product) {
        for (const { id } of entries) {
            if (id === 'desktop-product-telemetry' || id === 'product-analytics')
                patches.push({ id, disabled: true });
        }
    }
    return patches;
}
//# sourceMappingURL=profile-context.js.map