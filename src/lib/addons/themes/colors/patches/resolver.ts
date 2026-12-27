import { _colorRef } from "@lib/addons/themes/colors/updater";
import { NativeThemeModule } from "@lib/api/native/modules";
import { before, instead } from "@lib/api/patcher";
import { findByProps, findByStoreNameLazy } from "@metro";
import { addModuleHook, metroModules } from "@metro/internals/modules";
import chroma from "chroma-js";

const tokenReference = findByProps("SemanticColor");
const themeStore = findByStoreNameLazy("ThemeStore");

const SEMANTIC_FALLBACK_MAP: Record<string, string> = {
    "BG_BACKDROP": "BACKGROUND_FLOATING",
    "BG_BASE_PRIMARY": "BACKGROUND_PRIMARY",
    "BG_BASE_SECONDARY": "BACKGROUND_SECONDARY",
    "BG_BASE_TERTIARY": "BACKGROUND_SECONDARY_ALT",
    "BG_MOD_FAINT": "BACKGROUND_MODIFIER_ACCENT",
    "BG_MOD_STRONG": "BACKGROUND_MODIFIER_ACCENT",
    "BG_MOD_SUBTLE": "BACKGROUND_MODIFIER_ACCENT",
    "BG_SURFACE_OVERLAY": "BACKGROUND_FLOATING",
    "BG_SURFACE_OVERLAY_TMP": "BACKGROUND_FLOATING",
    "BG_SURFACE_RAISED": "BACKGROUND_MOBILE_PRIMARY"
};

export default function patchDefinitionAndResolver() {
    const callback = ([theme]: any[]) => theme === _colorRef.key ? [_colorRef.current!.reference] : void 0;

    Object.keys(tokenReference.RawColor).forEach(key => {
        Object.defineProperty(tokenReference.RawColor, key, {
            configurable: true,
            enumerable: true,
            get: () => {
                const ret = _colorRef.current?.raw[key];
                return ret || _colorRef.origRaw[key];
            }
        });
    });

    const unpatches: Array<() => unknown> = [
        before("updateTheme", NativeThemeModule, callback),
        instead("resolveSemanticColor", tokenReference.default.meta ?? tokenReference.default.internal, (args: any[], orig: any) => {
            if (!_colorRef.current) return orig(...args);
            if (args[0] !== _colorRef.key) return orig(...args);

            args[0] = _colorRef.current.reference;

            const [name, colorDef] = extractInfo(_colorRef.current!.reference, args[1]);

            let semanticDef = _colorRef.current.semantic[name];
            if (!semanticDef && _colorRef.current.spec === 2 && name in SEMANTIC_FALLBACK_MAP) {
                semanticDef = _colorRef.current.semantic[SEMANTIC_FALLBACK_MAP[name]];
            }

            if (semanticDef?.value) {
                if (semanticDef.opacity === 1) return semanticDef.value;
                return chroma(semanticDef.value).alpha(semanticDef.opacity).hex();
            }

            const rawValue = _colorRef.current.raw[colorDef.raw];
            if (rawValue) {
                // Set opacity if needed
                return colorDef.opacity === 1 ? rawValue : chroma(rawValue).alpha(colorDef.opacity).hex();
            }

            // Fallback to default
            return orig(...args);
        }),
        () => {
            // Not the actual module but.. yeah.
            Object.defineProperty(tokenReference, "RawColor", {
                configurable: true,
                writable: true,
                value: _colorRef.origRaw
            });
        }
    ];

    // Discord 350+ resolves the active theme from the SelectivelySyncedUserSettingsStore
    // and maps any value it doesn't know back to a default (preferences.unknown), so a
    // custom bn-theme-N key never reaches the UI. Expose our active key directly.
    try {
        const store: any = themeStore;
        const proto = store && Object.getPrototypeOf(store);
        const origGet = proto && Object.getOwnPropertyDescriptor(proto, "theme")?.get;
        if (store && origGet) {
            const ownDesc = Object.getOwnPropertyDescriptor(store, "theme");
            Object.defineProperty(store, "theme", {
                configurable: true,
                get() {
                    return _colorRef.current ? _colorRef.key : origGet.call(this);
                }
            });
            unpatches.push(() => {
                try {
                    if (ownDesc) Object.defineProperty(store, "theme", ownDesc);
                    else delete store.theme;
                } catch { /* store may be frozen */ }
            });
        }
    } catch { /* ThemeStore not present on older Discord */ }

    // isThemeDark/isThemeLight are compiled into several independent modules; patch every
    // copy (already loaded ones now, later ones via the module hook) so custom themes are
    // classified like their underlying Discord theme.
    const patchedHelperObjects = new WeakSet<object>();
    const patchThemeHelpers = (mod: any) => {
        if (!mod || (typeof mod !== "object" && typeof mod !== "function")) return;
        if (patchedHelperObjects.has(mod)) return;
        patchedHelperObjects.add(mod);

        for (const prop of ["isThemeDark", "isThemeLight"] as const) {
            let desc: PropertyDescriptor | undefined;
            try { desc = Object.getOwnPropertyDescriptor(mod, prop); } catch { continue; }
            if (!desc || desc.get || typeof desc.value !== "function") continue;
            try { unpatches.push(before(prop, mod, callback)); } catch { /* non-patchable export */ }
        }
    };
    const patchThemeHelpersInModule = (m: any) => {
        try {
            const ex = m?.publicModule?.exports;
            if (!ex) return;
            patchThemeHelpers(ex);
            if (ex.default && ex.default !== ex) patchThemeHelpers(ex.default);
        } catch { /* ignore exotic exports */ }
    };
    for (const id in metroModules) {
        const m: any = (metroModules as any)[id];
        if (m?.isInitialized) patchThemeHelpersInModule(m);
    }
    unpatches.push(addModuleHook((moduleExports) => {
        patchThemeHelpers(moduleExports);
        if (moduleExports?.default && moduleExports.default !== moduleExports) patchThemeHelpers(moduleExports.default);
    }));

    return () => unpatches.forEach(p => p());
}

function extractInfo(themeName: string, colorObj: any): [name: string, colorDef: any] {
    // @ts-ignore - assigning to extractInfo._sym
    const propName = colorObj[extractInfo._sym ??= Object.getOwnPropertySymbols(colorObj)[0]];
    const colorDef = tokenReference.SemanticColor[propName];

    return [propName, colorDef[themeName]];
}
