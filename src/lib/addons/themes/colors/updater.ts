import { settings } from "@lib/api/settings";
import { NativeThemeModule } from "@lib/api/native/modules";
import { findByProps, findByPropsLazy, findByStoreNameLazy } from "@metro";

import { parseColorManifest } from "./parser";
import { notifyThemesLive } from "./preferences";
import { ColorManifest, InternalColorDefinition } from "./types";

const tokenRef = findByProps("SemanticColor");
const origRawColor = { ...tokenRef.RawColor };
const AppearanceManager = findByPropsLazy("updateTheme");
const ThemeStore = findByStoreNameLazy("ThemeStore");
const ThemeActions = findByPropsLazy("updateThemePreferences", "setThemeOverride");
const FormDivider = findByPropsLazy("DIVIDER_COLORS");

let _inc = 1;

interface InternalColorRef {
    key: `bn-theme-${string}`;
    current: InternalColorDefinition | null;
    readonly origRaw: Record<string, string>;
    lastSetDiscordTheme: string;
}

/** @internal */
export const _colorRef: InternalColorRef = {
    current: null,
    key: `bn-theme-${_inc}`,
    origRaw: origRawColor,
    lastSetDiscordTheme: "darker"
};

export function updateBunnyColor(colorManifest: ColorManifest | null, { update = true }) {
    if (settings.safeMode?.enabled) return;

    const internalDef = colorManifest ? parseColorManifest(colorManifest) : null;
    const ref = Object.assign(_colorRef, {
        current: internalDef,
        key: `bn-theme-${++_inc}`,
        lastSetDiscordTheme: !ThemeStore.theme.startsWith("bn-theme-")
            ? ThemeStore.theme
            : _colorRef.lastSetDiscordTheme
    });

    if (internalDef != null) {
        tokenRef.Theme[ref.key.toUpperCase()] = ref.key;
        FormDivider.DIVIDER_COLORS[ref.key] = FormDivider.DIVIDER_COLORS[ref.current!.reference];

        Object.keys(tokenRef.Shadow).forEach(k => tokenRef.Shadow[k][ref.key] = tokenRef.Shadow[k][ref.current!.reference]);
        Object.keys(tokenRef.SemanticColor).forEach(k => {
            tokenRef.SemanticColor[k][ref.key] = {
                ...tokenRef.SemanticColor[k][ref.current!.reference]
            };
        });
    }

    if (update) {
        const themeName = internalDef != null ? ref.key : ref.lastSetDiscordTheme;
        // Optional-call: which module exposes these can shift between Discord versions.
        AppearanceManager.setShouldSyncAppearanceSettings?.(false);
        AppearanceManager.updateTheme?.(themeName);
        // Discord 350+ keeps ThemeStore.theme in a settings store that ignores unknown
        // keys; poke the theme subscribers so the patched getter/key is picked up.
        try { (ThemeActions as any)?.refreshTheme?.(); } catch { /* older Discord lacks it */ }
        // Native chrome (status/nav bar) needs the resolved Discord theme, not bn-theme-N;
        // the resolver patch maps our key to _colorRef.current.reference.
        try { (NativeThemeModule as any)?.updateTheme?.(themeName); } catch { /* missing native module */ }
    }

    notifyThemesLive();
}

