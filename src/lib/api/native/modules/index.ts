import { bootLog } from "@lib/utils/bootLog";

import { RNModules } from "./types";

const nmp = (window.nativeModuleProxy ?? {}) as Record<string, any>;

function resolveTurbo(name: string): any {
    try {
        return globalThis.__turboModuleProxy?.(name) || undefined;
    } catch {
        return undefined;
    }
}

function getNativeModule<T = any>(...names: string[]): T | undefined {
    for (const name of names) {
        const module = resolveTurbo(name) ?? nmp[name];
        if (module) return module as T;
    }

    return undefined;
}

export const NativeCacheModule = getNativeModule<RNModules.MMKVManager>(
    "NativeCacheModule", "MMKVManager"
)!;
export const NativeFileModule = getNativeModule<RNModules.FileManager>(
    "NativeFileModule", "RTNFileManager", "DCDFileManager"
)!;
export const NativeClientInfoModule = getNativeModule<RNModules.ClientInfoModule>(
    "NativeClientInfoModule", "RTNClientInfoManager", "InfoDictionaryManager"
)!;
export const NativeDeviceModule = getNativeModule(
    "NativeDeviceModule", "RTNDeviceManager", "DCDDeviceManager"
)!;
export const NativeThemeModule = getNativeModule(
    "NativeThemeModule", "RTNThemeManager", "DCDTheme"
)!;
export const BundleUpdaterManager = getNativeModule(
    "BundleUpdaterManager"
)!;

// Bridgeless RN no longer exposes the legacy `nativeModuleProxy` global that
// Bunny-era plugins (and the bn-plugins redirect stubs) reach for directly.
// Resolve legacy names through TurboModules instead of letting those plugins die
// with a silent ReferenceError/TypeError.
const LEGACY_NAMES: Record<string, string[]> = {
    NativeCacheModule: ["MMKVManager"],
    MMKVManager: ["NativeCacheModule"],
    NativeFileModule: ["RTNFileManager", "DCDFileManager"],
    RTNFileManager: ["NativeFileModule", "DCDFileManager"],
    DCDFileManager: ["NativeFileModule", "RTNFileManager"],
    NativeClientInfoModule: ["RTNClientInfoManager", "InfoDictionaryManager"],
    RTNClientInfoManager: ["NativeClientInfoModule", "InfoDictionaryManager"],
    InfoDictionaryManager: ["NativeClientInfoModule", "RTNClientInfoManager"],
    NativeDeviceModule: ["RTNDeviceManager", "DCDDeviceManager"],
    RTNDeviceManager: ["NativeDeviceModule", "DCDDeviceManager"],
    DCDDeviceManager: ["NativeDeviceModule", "RTNDeviceManager"],
    NativeThemeModule: ["RTNThemeManager", "DCDTheme"],
    RTNThemeManager: ["NativeThemeModule", "DCDTheme"],
    DCDTheme: ["NativeThemeModule", "RTNThemeManager"],
};

const SHIM_FLAG = Symbol.for("pikacord.legacyNativeModuleProxy");

function resolveLegacyNativeModule(name: string): any {
    const direct = resolveTurbo(name) ?? nmp[name];
    if (direct) return direct;

    for (const alias of LEGACY_NAMES[name] ?? []) {
        const module = resolveTurbo(alias) ?? nmp[alias];
        if (module) return module;
    }

    return undefined;
}

/** @internal */
export function installLegacyNativeModuleProxy() {
    const g = globalThis as any;
    const current = g.nativeModuleProxy;
    if (current?.[SHIM_FLAG]) return;
    if (current != null && typeof current !== "object" && typeof current !== "function") return;

    const target = current ?? {};
    const proxy = new Proxy(target, {
        get(obj, prop) {
            if (prop === SHIM_FLAG) return true;
            let value: any;
            try {
                value = Reflect.get(obj, prop);
            } catch { /* exotic host object */ }
            if (value !== undefined && value !== null) return value;
            if (typeof prop !== "string") return value;
            return resolveLegacyNativeModule(prop);
        },
        has(obj, prop) {
            if (prop === SHIM_FLAG) return true;
            if (Reflect.has(obj, prop)) return true;
            return typeof prop === "string" && resolveLegacyNativeModule(prop) !== undefined;
        }
    });

    try {
        Object.defineProperty(g, "nativeModuleProxy", {
            value: proxy,
            configurable: true,
            writable: true,
            enumerable: false,
        });
        bootLog(`Pikacord: nativeModuleProxy shim installed (existing=${current != null}, turbo=${typeof g.__turboModuleProxy === "function"})`);
    } catch (err: any) {
        try {
            g.nativeModuleProxy = proxy;
        } catch {
            bootLog("Pikacord: nativeModuleProxy shim failed:", err?.message ?? String(err));
        }
    }
}
