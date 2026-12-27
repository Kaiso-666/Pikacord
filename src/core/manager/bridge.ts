import { awaitStorage as awaitLegacyStorage, createMMKVBackend, createStorage, wrapSync } from "@core/vendetta/storage";
import { VdPluginManager } from "@core/vendetta/plugins";
import {
    disablePlugin as disableBunnyPlugin,
    enablePlugin as enableBunnyPlugin,
    getPluginSettingsComponent,
    installPlugin as installBunnyPlugin,
    isPluginEnabled as isBunnyPluginEnabled,
    isPluginInstalled as isBunnyPluginInstalled,
    pluginInstances,
    pluginRepositories,
    pluginSettings,
    refreshPlugin as refreshBunnyPlugin,
    registeredPlugins,
    uninstallPlugin as uninstallBunnyPlugin,
} from "@lib/addons/plugins";
import { selectTheme, themes as vdThemes } from "@lib/addons/themes";
import { awaitStorage as awaitBunnyStorage } from "@lib/api/storage";
import { NativeFileModule } from "@lib/api/native/modules";
import { loaderConfig, settings } from "@lib/api/settings";
import { bootLog } from "@lib/utils/bootLog";
import { version } from "bunny-build-info";

// PikacordManager is a separate app (no root), so it talks to Pikacord through
// JSON files in the shared Android/media/com.discord dir (same place as pikacord.log).
// Manager writes pikacord-control.json; Pikacord applies it, then writes pikacord-state.json.
const MEDIA_DIR = "/storage/emulated/0/Android/media/com.discord";
const CONTROL_PATH = `${MEDIA_DIR}/pikacord-control.json`;
// writeFile("documents", rel) joins without normalizing, same trick as bootLog.
const STATE_REL = "../../../../../storage/emulated/0/Android/media/com.discord/pikacord-state.json";
const POLL_MS = 1500;

type ControlSettings = {
    developerSettings?: boolean;
    enableDiscordDeveloperSettings?: boolean;
    enableEvalCommand?: boolean;
    debuggerUrl?: string;
    safeModeEnabled?: boolean;
    customLoadUrlEnabled?: boolean;
    customLoadUrl?: string;
    loadReactDevTools?: boolean;
};

type ActionSet = {
    enable?: string[];
    disable?: string[];
    remove?: string[];
    uninstall?: string[];
    install?: Array<string | { url?: string; enabled?: boolean }>;
    update?: string[];
};

type Control = {
    schema?: number;
    id?: string;
    settings?: ControlSettings;
    vendetta?: ActionSet;
    bunny?: ActionSet;
    theme?: string;
};

const bridgeStore = wrapSync(createStorage<{ lastCommandId?: string }>(createMMKVBackend("PIKACORD_MANAGER")));

let lastControlRaw = "";
let lastPayload = "";
let lastErrors: string[] = [];
let busy = false;
let timer: ReturnType<typeof setInterval> | undefined;

function errText(e: any): string {
    return e?.message ?? String(e);
}

function applySettings(patch: ControlSettings, errors: string[]) {
    try {
        if (typeof patch.debuggerUrl === "string" && patch.debuggerUrl !== settings.debuggerUrl) settings.debuggerUrl = patch.debuggerUrl;
        if (typeof patch.developerSettings === "boolean") settings.developerSettings = patch.developerSettings;
        if (typeof patch.enableDiscordDeveloperSettings === "boolean") settings.enableDiscordDeveloperSettings = patch.enableDiscordDeveloperSettings;
        if (typeof patch.enableEvalCommand === "boolean") settings.enableEvalCommand = patch.enableEvalCommand;
        if (typeof patch.safeModeEnabled === "boolean") {
            const current = settings.safeMode ?? { enabled: false };
            settings.safeMode = { ...current, enabled: patch.safeModeEnabled };
        }
        const loadUrl = loaderConfig.customLoadUrl ?? { enabled: false, url: "" };
        if (typeof patch.customLoadUrlEnabled === "boolean") loaderConfig.customLoadUrl = { ...loadUrl, enabled: patch.customLoadUrlEnabled };
        if (typeof patch.customLoadUrl === "string") loaderConfig.customLoadUrl = { ...(loaderConfig.customLoadUrl ?? loadUrl), url: patch.customLoadUrl };
        if (typeof patch.loadReactDevTools === "boolean") loaderConfig.loadReactDevTools = patch.loadReactDevTools;
    } catch (e: any) {
        errors.push(`settings: ${errText(e)}`);
    }
}

async function applyVendetta(set: ActionSet, errors: string[]) {
    const plugins = VdPluginManager.plugins;

    for (const id of set.disable ?? []) {
        try {
            if (plugins[id]?.enabled) VdPluginManager.stopPlugin(id, true);
        } catch (e: any) { errors.push(`vendetta disable ${id}: ${errText(e)}`); }
    }
    for (const id of set.remove ?? []) {
        try {
            if (plugins[id]) await VdPluginManager.removePlugin(id);
        } catch (e: any) { errors.push(`vendetta remove ${id}: ${errText(e)}`); }
    }
    for (const id of set.update ?? []) {
        try {
            if (!plugins[id]) continue;
            const wasEnabled = plugins[id].enabled;
            await VdPluginManager.fetchPlugin(id);
            if (wasEnabled) {
                VdPluginManager.stopPlugin(id, false);
                await VdPluginManager.startPlugin(id);
            }
            bootLog(`Pikacord: manager updated vendetta plugin ${id}`);
        } catch (e: any) { errors.push(`vendetta update ${id}: ${errText(e)}`); }
    }
    for (const id of set.enable ?? []) {
        try {
            if (plugins[id] && !plugins[id].enabled) await VdPluginManager.startPlugin(id);
        } catch (e: any) { errors.push(`vendetta enable ${id}: ${errText(e)}`); }
    }
    for (const item of set.install ?? []) {
        try {
            let url = (typeof item === "string" ? item : item?.url)?.trim();
            if (!url) continue;
            if (!url.endsWith("/")) url += "/";
            const enabled = typeof item === "string" ? true : item?.enabled !== false;
            if (url in plugins) continue;
            await VdPluginManager.installPlugin(url, enabled);
            bootLog(`Pikacord: manager installed vendetta plugin ${url}`);
        } catch (e: any) { errors.push(`vendetta install: ${errText(e)}`); }
    }
}

async function applyBunny(set: ActionSet, errors: string[]) {
    for (const id of set.disable ?? []) {
        try {
            if (isBunnyPluginInstalled(id) && isBunnyPluginEnabled(id)) disableBunnyPlugin(id);
        } catch (e: any) { errors.push(`bunny disable ${id}: ${errText(e)}`); }
    }
    for (const id of set.uninstall ?? []) {
        try {
            const m: any = registeredPlugins.get(id);
            if (!m || !("parentRepository" in m) || !isBunnyPluginInstalled(id)) continue;
            await uninstallBunnyPlugin(id);
            bootLog(`Pikacord: manager uninstalled bunny plugin ${id}`);
        } catch (e: any) { errors.push(`bunny uninstall ${id}: ${errText(e)}`); }
    }
    for (const id of set.update ?? []) {
        try {
            const m: any = registeredPlugins.get(id);
            if (!m || !("parentRepository" in m) || !isBunnyPluginInstalled(id)) continue;
            // refreshPlugin asserts a started instance; enabled alone doesn't guarantee it started.
            if (isBunnyPluginEnabled(id) && pluginInstances.has(id)) await refreshBunnyPlugin(id);
            bootLog(`Pikacord: manager updated bunny plugin ${id}`);
        } catch (e: any) { errors.push(`bunny update ${id}: ${errText(e)}`); }
    }
    for (const item of set.install ?? []) {
        const id = typeof item === "string" ? item : (item as any)?.url ?? (item as any)?.id;
        try {
            const m: any = registeredPlugins.get(id);
            if (!id || !m || !("parentRepository" in m) || isBunnyPluginInstalled(id)) continue;
            await installBunnyPlugin(id, true);
            bootLog(`Pikacord: manager installed bunny plugin ${id}`);
        } catch (e: any) { errors.push(`bunny install ${id}: ${errText(e)}`); }
    }
    for (const id of set.enable ?? []) {
        try {
            if (isBunnyPluginInstalled(id) && !isBunnyPluginEnabled(id)) await enableBunnyPlugin(id, true);
        } catch (e: any) { errors.push(`bunny enable ${id}: ${errText(e)}`); }
    }
}

async function applyTheme(id: string, errors: string[]) {
    try {
        if (!id) {
            await selectTheme(null);
        } else {
            const theme = (vdThemes as any)[id];
            if (theme) await selectTheme(theme);
        }
    } catch (e: any) {
        errors.push(`theme: ${errText(e)}`);
    }
}

function buildPluginsSnapshot() {
    const list: any[] = [];
    const vd = VdPluginManager.plugins as Record<string, any>;
    for (const id of Object.keys(vd)) {
        const p = vd[id];
        const authors = Array.isArray(p?.manifest?.authors) ? p.manifest.authors.map((a: any) => a?.name).filter(Boolean).join(", ") : "";
        list.push({
            kind: "vendetta",
            id,
            name: p?.manifest?.name ?? id,
            description: p?.manifest?.description ?? "",
            authors,
            enabled: !!p?.enabled,
            installed: true,
            hasSettings: !!VdPluginManager.getSettings(id),
        });
    }

    const seen = new Set<string>();
    for (const [id, manifest] of registeredPlugins) {
        const m: any = manifest;
        // Core plugins are not externally manageable; only repository plugins.
        if (!m || !("parentRepository" in m)) continue;
        seen.add(id);
        const authors = Array.isArray(m?.display?.authors) ? m.display.authors.map((a: any) => a?.name).filter(Boolean).join(", ") : "";
        list.push({
            kind: "bunny",
            id,
            name: m?.display?.name ?? m?.name ?? id,
            description: m?.display?.description ?? m?.description ?? "",
            authors,
            enabled: isBunnyPluginEnabled(id),
            installed: isBunnyPluginInstalled(id),
            hasSettings: !!getPluginSettingsComponent(id),
        });
    }
    // Installed bunny plugins whose manifest is not registered (e.g. repo not loaded yet).
    for (const id of Object.keys(pluginSettings as Record<string, any>)) {
        if (seen.has(id) || !isBunnyPluginInstalled(id)) continue;
        list.push({
            kind: "bunny",
            id,
            name: id,
            description: "",
            authors: "",
            enabled: isBunnyPluginEnabled(id),
            installed: true,
            hasSettings: !!getPluginSettingsComponent(id),
        });
    }

    list.sort((a, b) => a.kind.localeCompare(b.kind) || String(a.name).localeCompare(String(b.name)));
    return list;
}

function buildPayload(errors: string[]) {
    const pluginNames = Object.keys(VdPluginManager.plugins);
    return {
        schema: 1,
        bundle: version,
        appliedCommandId: bridgeStore.lastCommandId ?? null,
        errors,
        settings: {
            developerSettings: !!settings.developerSettings,
            enableDiscordDeveloperSettings: !!settings.enableDiscordDeveloperSettings,
            enableEvalCommand: !!settings.enableEvalCommand,
            debuggerUrl: settings.debuggerUrl ?? "",
            safeModeEnabled: !!settings.safeMode?.enabled,
            customLoadUrlEnabled: !!loaderConfig.customLoadUrl?.enabled,
            customLoadUrl: loaderConfig.customLoadUrl?.url ?? "",
            loadReactDevTools: !!loaderConfig.loadReactDevTools,
        },
        plugins: buildPluginsSnapshot(),
        pluginCount: pluginNames.length,
        themes: Object.values(vdThemes as Record<string, any>).map((t: any) => ({
            id: t.id,
            name: t?.data?.name ?? t.id,
            selected: !!t.selected,
        })),
    };
}

async function writeState() {
    const payload = buildPayload(lastErrors);
    const json = JSON.stringify(payload);
    if (json === lastPayload) return;
    try {
        await NativeFileModule.writeFile("documents", STATE_REL, JSON.stringify({ ...payload, updatedAt: Date.now() }), "utf8");
        lastPayload = json;
    } catch (e: any) {
        bootLog("Pikacord: manager state write failed:", errText(e));
    }
}

async function applyControl(ctrl: Control) {
    const errors: string[] = [];
    try {
        if (ctrl.settings) applySettings(ctrl.settings, errors);
        if (ctrl.vendetta) await applyVendetta(ctrl.vendetta, errors);
        if (ctrl.bunny) await applyBunny(ctrl.bunny, errors);
        if (typeof ctrl.theme === "string") await applyTheme(ctrl.theme, errors);
    } catch (e: any) {
        errors.push(errText(e));
    }
    // Failed commands keep the old id so the next cold start retries them.
    if (errors.length === 0) bridgeStore.lastCommandId = ctrl.id;
    lastErrors = errors;
    bootLog(`Pikacord: manager command ${ctrl.id} applied${errors.length ? ` with errors: ${errors.join(" | ")}` : ""}`);
}

async function tick() {
    if (busy) return;
    busy = true;
    try {
        let raw: string | null = null;
        try {
            if (await NativeFileModule.fileExists(CONTROL_PATH)) raw = await NativeFileModule.readFile(CONTROL_PATH, "utf8");
        } catch { /* transient */ }

        if (raw && raw !== lastControlRaw) {
            let ctrl: Control | null = null;
            try {
                ctrl = JSON.parse(raw);
            } catch { /* manager still writing; retry on next tick with the new content */ }
            if (ctrl && typeof ctrl === "object" && ctrl.id && ctrl.id !== bridgeStore.lastCommandId) {
                lastControlRaw = raw;
                await applyControl(ctrl);
            }
        }

        await writeState();
    } catch (e: any) {
        bootLog("Pikacord: manager bridge tick failed:", errText(e));
    } finally {
        busy = false;
    }
}

export async function initManagerBridge() {
    try {
        await Promise.all([
            awaitLegacyStorage(settings, loaderConfig, bridgeStore, vdThemes),
            awaitBunnyStorage(pluginSettings, pluginRepositories),
        ]);
    } catch (e: any) {
        bootLog("Pikacord: manager bridge storage wait failed:", errText(e));
    }

    await tick();
    bootLog("Pikacord: manager bridge started");

    if (timer !== undefined) clearInterval(timer);
    timer = setInterval(() => { void tick(); }, POLL_MS);
    return () => {
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
    };
}
