import { CLEARED_SURFACES, DIMMED_SURFACES, getGradientDimming, SURFACE_TOKEN } from "@lib/addons/themes/colors/translucent";
import { _colorRef } from "@lib/addons/themes/colors/updater";
import { NativeThemeModule } from "@lib/api/native/modules";
import { before, instead } from "@lib/api/patcher";
import { findByProps, findByStoreNameLazy } from "@metro";
import { addModuleHook, metroModules } from "@metro/internals/modules";
import chroma from "chroma-js";

const tokenReference = findByProps("SemanticColor");
const themeStore = findByStoreNameLazy("ThemeStore");

// Discord 350+ renamed most semantic tokens (and 358 renamed them again, e.g. the chat
// surface is now BACKGROUND_BASE_LOWER). Spec 2 (Vendetta/Bunny) themes like ClearVision
// only define the old names, so map each modern token to the legacy ones in priority order.
const SEMANTIC_FALLBACK_MAP: Record<string, string[]> = {
    // 350-357 tokens kept for older clients
    "BG_BACKDROP": ["BACKGROUND_FLOATING"],
    "BG_BASE_PRIMARY": ["BACKGROUND_PRIMARY", "BACKGROUND_MOBILE_PRIMARY"],
    "BG_BASE_SECONDARY": ["BACKGROUND_SECONDARY", "BACKGROUND_MOBILE_SECONDARY"],
    "BG_BASE_TERTIARY": ["BACKGROUND_SECONDARY_ALT", "BACKGROUND_TERTIARY"],
    "BG_MOD_FAINT": ["BACKGROUND_MODIFIER_ACCENT"],
    "BG_MOD_STRONG": ["BACKGROUND_MODIFIER_ACCENT"],
    "BG_MOD_SUBTLE": ["BACKGROUND_MODIFIER_ACCENT"],
    "BG_SURFACE_OVERLAY": ["BACKGROUND_FLOATING"],
    "BG_SURFACE_OVERLAY_TMP": ["BACKGROUND_FLOATING"],
    "BG_SURFACE_RAISED": ["BACKGROUND_FLOATING", "BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_SECONDARY"],

    // surfaces
    "BACKGROUND_BASE_LOWER": ["CHAT_BACKGROUND", "BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_PRIMARY"],
    "BACKGROUND_BASE_LOW": ["BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_PRIMARY", "BACKGROUND_SECONDARY"],
    "BACKGROUND_BASE_LOWEST": ["BACKGROUND_MOBILE_SECONDARY", "BACKGROUND_SECONDARY_ALT", "BACKGROUND_SECONDARY", "BACKGROUND_PRIMARY"],
    "BACKGROUND_SURFACE_HIGH": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "BACKGROUND_SURFACE_HIGHEST": ["BACKGROUND_FLOATING", "BACKGROUND_NESTED_FLOATING", "BACKGROUND_SECONDARY"],
    "CHANNEL_BACKGROUND_DEFAULT": ["BACKGROUND_MOBILE_SECONDARY", "BACKGROUND_SECONDARY", "BACKGROUND_PRIMARY"],
    "PANEL_BG": ["BACKGROUND_MOBILE_SECONDARY", "BACKGROUND_SECONDARY", "BACKGROUND_PRIMARY"],
    "BACKGROUND_MOD_MUTED": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACCENT", "BACKGROUND_MODIFIER_ACTIVE"],
    "BACKGROUND_MOD_SUBTLE": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACCENT"],
    "BACKGROUND_MOD_NORMAL": ["BACKGROUND_MODIFIER_ACTIVE", "BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACCENT"],
    "BACKGROUND_MOD_STRONG": ["BACKGROUND_MODIFIER_SELECTED", "BACKGROUND_MODIFIER_ACTIVE", "BACKGROUND_MODIFIER_ACCENT"],
    "BACKGROUND_APP_LAUNCHER_CARD_DEFAULT": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACTIVE"],
    "BACKGROUND_APP_LAUNCHER_ROW_DEFAULT": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACTIVE"],

    // cards, modals, sheets and other floating panels
    "CARD_BACKGROUND_DEFAULT": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "EMBED_BACKGROUND": ["BACKGROUND_SECONDARY", "BACKGROUND_FLOATING", "BACKGROUND_PRIMARY"],
    "EMBED_BACKGROUND_ALTERNATE": ["BACKGROUND_SECONDARY", "BACKGROUND_FLOATING", "BACKGROUND_PRIMARY"],
    "CHAT_BANNER_BG": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MODAL_BACKGROUND": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_ACTIONSHEET_BACKGROUND": ["BACKGROUND_FLOATING", "BACKGROUND_NESTED_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_ACTIONSHEET_GRADIENT_BACKGROUND_DEFAULT": ["BACKGROUND_FLOATING", "BACKGROUND_NESTED_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_ALERT_BACKGROUND_DEFAULT": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_EXPRESSION_PICKER_BACKGROUND_DEFAULT": ["BACKGROUND_FLOATING", "BACKGROUND_NESTED_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_FLOATINGBAR_BACKGROUND": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_FLOATINGBAR_BACKGROUND_HIGHER": ["BACKGROUND_FLOATING", "BACKGROUND_NESTED_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_FLOATINGBAR_BACKGROUND_NAMEPLATE": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_FLOATINGBAR_BACKGROUND_SCRIM": ["BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_SECONDARY"],
    "MOBILE_FLOATING_ACCESSORY_BACKGROUND": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_COMMAND_BAR_BACKGROUND": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_COMMAND_CATEGORIES_BACKGROUND": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_COACHMARK_BACKGROUND_DEFAULT": ["BACKGROUND_FLOATING", "BACKGROUND_NESTED_FLOATING"],
    "MOBILE_TOAST_BACKGROUND_DEFAULT": ["BACKGROUND_FLOATING", "BACKGROUND_NESTED_FLOATING"],
    "MOBILE_EMBED_BACKGROUND_DEFAULT": ["BACKGROUND_SECONDARY", "BACKGROUND_FLOATING"],
    "MOBILE_THREAD_EMBED_BACKGROUND": ["BACKGROUND_SECONDARY", "BACKGROUND_FLOATING"],
    "MOBILE_KEYBOARD_GAP_BACKGROUND": ["BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_PRIMARY"],
    "MOBILE_KEYBOARD_PANEL_BACKGROUND": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY", "BACKGROUND_MOBILE_SECONDARY"],
    "MOBILE_TYPING_INDICATOR_BACKGROUND_DEFAULT": ["BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_PRIMARY"],
    "MOBILE_SEARCHBAR_GRADIENT_BACKGROUND": ["BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_PRIMARY"],
    "MOBILE_VOICE_PANEL_BACKGROUND": ["BACKGROUND_SECONDARY", "BACKGROUND_MOBILE_SECONDARY", "BACKGROUND_PRIMARY"],
    "MOBILE_VOICE_MESSAGE_RECORDING_LOCK_BACKGROUND_DEFAULT": ["BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_GUILDBAR_ICON_BACKGROUND_DEFAULT": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACCENT"],
    "USER_PROFILE_CONTAINER_BACKGROUND": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_SECONDARY"],
    "GUILD_FOLDER_BACKGROUND": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACCENT"],

    // chat input
    "MOBILE_CHATINPUT_BACKGROUND_DEFAULT": ["INPUT_BACKGROUND", "BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "MOBILE_CHATINPUT_BACKGROUND_ACTIVE": ["INPUT_BACKGROUND", "BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "INPUT_BACKGROUND_DEFAULT": ["INPUT_BACKGROUND", "BACKGROUND_FLOATING", "BACKGROUND_SECONDARY"],
    "CHAT_INPUT_BACKGROUND": ["INPUT_BACKGROUND", "CHANNELTEXTAREA_BACKGROUND", "BACKGROUND_FLOATING"],

    // interactive / modifiers
    "INTERACTIVE_BACKGROUND_DEFAULT": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACCENT"],
    "INTERACTIVE_BACKGROUND_HOVER": ["BACKGROUND_MODIFIER_HOVER", "BACKGROUND_MODIFIER_ACCENT"],
    "INTERACTIVE_BACKGROUND_ACTIVE": ["BACKGROUND_MODIFIER_ACTIVE", "BACKGROUND_MODIFIER_HOVER"],
    "INTERACTIVE_BACKGROUND_SELECTED": ["BACKGROUND_MODIFIER_SELECTED", "BACKGROUND_MODIFIER_ACTIVE"],
    "INTERACTIVE_ACCENT_BACKGROUND_DEFAULT": ["BACKGROUND_MODIFIER_ACCENT", "BACKGROUND_MODIFIER_HOVER"],
    "INTERACTIVE_ACCENT_BACKGROUND_ACTIVE": ["INTERACTIVE_ACTIVE", "INTERACTIVE_NORMAL"],
    "INTERACTIVE_ACCENT_BACKGROUND_SELECTED": ["INTERACTIVE_ACTIVE", "BACKGROUND_MODIFIER_SELECTED"],
    "MOBILE_CHANNEL_ITEM_BACKGROUND_SELECTED": ["BACKGROUND_MODIFIER_SELECTED", "BACKGROUND_MODIFIER_ACTIVE"],
    "MESSAGE_BACKGROUND_HOVER": ["BACKGROUND_MESSAGE_HOVER", "BACKGROUND_MENTIONED_HOVER"],
    "MESSAGE_MENTIONED_BACKGROUND_DEFAULT": ["BACKGROUND_MENTIONED", "BACKGROUND_MESSAGE_HOVER"],
    "MESSAGE_MENTIONED_BACKGROUND_HOVER": ["BACKGROUND_MENTIONED_HOVER", "BACKGROUND_MENTIONED"],
    "MESSAGE_HIGHLIGHT_BACKGROUND_DEFAULT": ["BACKGROUND_MENTIONED", "BACKGROUND_MESSAGE_HOVER"],
    "MESSAGE_HIGHLIGHT_BACKGROUND_HOVER": ["BACKGROUND_MENTIONED_HOVER", "BACKGROUND_MESSAGE_HOVER"],
    "MESSAGE_AUTOMOD_BACKGROUND_DEFAULT": ["INFO_DANGER_BACKGROUND", "BACKGROUND_SECONDARY"],
    "MESSAGE_AUTOMOD_BACKGROUND_HOVER": ["INFO_DANGER_BACKGROUND", "BACKGROUND_SECONDARY"],
    "MENTION_BACKGROUND": ["BACKGROUND_MENTIONED", "BACKGROUND_MODIFIER_SELECTED"],

    // brand / controls
    "BACKGROUND_BRAND": ["INTERACTIVE_ACTIVE", "TEXT_LINK"],
    "CONTROL_BRAND_FOREGROUND": ["INTERACTIVE_ACTIVE", "TEXT_LINK"],
    "CONTROL_BRAND_FOREGROUND_NEW": ["INTERACTIVE_ACTIVE", "TEXT_LINK"],
    "CONTROL_PRIMARY_BACKGROUND_DEFAULT": ["INTERACTIVE_ACTIVE", "INTERACTIVE_NORMAL"],
    "CONTROL_PRIMARY_BACKGROUND_ACTIVE": ["INTERACTIVE_ACTIVE", "INTERACTIVE_HOVER"],
    "CHAT_INPUT_SEND_BUTTON_ACTIVE_BACKGROUND": ["INTERACTIVE_ACTIVE", "TEXT_LINK"],
    "CONTROL_CONNECTED_BACKGROUND_DEFAULT": ["STATUS_POSITIVE_BACKGROUND"],
    "CONTROL_CONNECTED_BACKGROUND_ACTIVE": ["STATUS_POSITIVE_BACKGROUND"],
    "CONTROL_CRITICAL_PRIMARY_BACKGROUND_DEFAULT": ["STATUS_DANGER_BACKGROUND", "INFO_DANGER_BACKGROUND"],
    "CONTROL_CRITICAL_PRIMARY_BACKGROUND_ACTIVE": ["STATUS_DANGER_BACKGROUND", "INFO_DANGER_BACKGROUND"],
    "CONTROL_CRITICAL_SECONDARY_TEXT_DEFAULT": ["TEXT_DANGER"],

    // feedback panels
    "BACKGROUND_FEEDBACK_CRITICAL": ["INFO_DANGER_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_MOD_CRITICAL": ["INFO_DANGER_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_POSITIVE": ["INFO_POSITIVE_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_MOD_POSITIVE": ["INFO_POSITIVE_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_WARNING": ["INFO_WARNING_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_MOD_WARNING": ["INFO_WARNING_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_INFO": ["INFO_HELP_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_MOD_INFO": ["INFO_HELP_BACKGROUND", "BACKGROUND_SECONDARY"],
    "BACKGROUND_FEEDBACK_NOTIFICATION": ["STATUS_DANGER_BACKGROUND"],

    // text
    "TEXT_DEFAULT": ["TEXT_NORMAL"],
    "TEXT_STRONG": ["HEADER_PRIMARY", "TEXT_NORMAL"],
    "TEXT_SUBTLE": ["TEXT_MUTED", "CHANNELS_DEFAULT"],
    "TEXT_BRAND": ["TEXT_LINK"],
    "TEXT_CODE": ["TEXT_NORMAL"],
    "TEXT_FEEDBACK_CRITICAL": ["TEXT_DANGER"],
    "TEXT_FEEDBACK_WARNING": ["TEXT_WARNING"],
    "TEXT_FEEDBACK_POSITIVE": ["TEXT_POSITIVE"],
    "TEXT_FEEDBACK_INFO": ["TEXT_NORMAL"],
    "MOBILE_TEXT_HEADING_PRIMARY": ["HEADER_PRIMARY", "TEXT_NORMAL"],
    "MESSAGES_ITEM_CHANNEL_TEXT_DEFAULT": ["CHANNELS_DEFAULT"],
    "INPUT_TEXT_DEFAULT": ["TEXT_NORMAL"],
    "INPUT_PLACEHOLDER_TEXT_DEFAULT": ["CHANNEL_TEXT_AREA_PLACEHOLDER", "TEXT_MUTED"],
    "INPUT_TEXT_ERROR_DEFAULT": ["TEXT_DANGER", "TEXT_NORMAL"],
    "USER_PROFILE_ABOUT_ME_HEADING_TEXT": ["HEADER_PRIMARY", "TEXT_NORMAL"],
    "MOBILE_UNREADBAR_TEXT_DEFAULT": ["HEADER_SECONDARY", "TEXT_MUTED"],
    "MOBILE_CHAT_NEW_MESSAGE_TEXT": ["TEXT_DANGER", "HEADER_SECONDARY"],

    // icons / interactive foreground
    "ICON_DEFAULT": ["INTERACTIVE_NORMAL", "TEXT_NORMAL"],
    "ICON_STRONG": ["HEADER_PRIMARY", "TEXT_NORMAL"],
    "ICON_SUBTLE": ["INTERACTIVE_MUTED", "CHANNELS_DEFAULT"],
    "ICON_MUTED": ["INTERACTIVE_MUTED", "CHANNELS_DEFAULT"],
    "ICON_BRAND": ["INTERACTIVE_ACTIVE", "TEXT_LINK"],
    "ICON_FEEDBACK_CRITICAL": ["TEXT_DANGER"],
    "ICON_FEEDBACK_WARNING": ["TEXT_WARNING"],
    "ICON_FEEDBACK_POSITIVE": ["TEXT_POSITIVE"],
    "ICON_FEEDBACK_INFO": ["TEXT_LINK"],
    "ICON_FEEDBACK_NOTIFICATION": ["TEXT_DANGER"],
    "INTERACTIVE_TEXT_DEFAULT": ["INTERACTIVE_NORMAL"],
    "INTERACTIVE_TEXT_ACTIVE": ["INTERACTIVE_ACTIVE", "HEADER_PRIMARY"],
    "INTERACTIVE_TEXT_HOVER": ["INTERACTIVE_ACTIVE", "HEADER_PRIMARY"],
    "INTERACTIVE_ICON_DEFAULT": ["INTERACTIVE_NORMAL"],
    "INTERACTIVE_ICON_ACTIVE": ["INTERACTIVE_ACTIVE"],
    "INTERACTIVE_ICON_HOVER": ["INTERACTIVE_ACTIVE"],
    "INPUT_ICON_DEFAULT": ["INTERACTIVE_NORMAL", "CHANNELS_DEFAULT"],
    "CHAT_INPUT_ICON_DEFAULT_TINT": ["INTERACTIVE_NORMAL"],
    "CHAT_INPUT_ACTION_BUTTON_ICON_DEFAULT_TINT": ["INTERACTIVE_NORMAL"],
    "CHAT_INPUT_ACTION_ICON_ACTIVE_TINT": ["INTERACTIVE_ACTIVE", "HEADER_PRIMARY"],
    "MOBILE_HEADER_ICON_DEFAULT": ["HEADER_PRIMARY", "INTERACTIVE_ACTIVE"],
    "MOBILE_GUILDBAR_ICON_DEFAULT": ["INTERACTIVE_NORMAL"]
};

// Discord's own theme validator rejects our synthetic keys (console.error "Invalid
// theme: bn-theme-N"). Components can re-render with the previous key while a theme
// change is in flight, so treat every key from this engine as ours.
const isBunnyTheme = (theme: unknown): theme is string =>
    typeof theme === "string" && theme.startsWith("bn-theme-");

function semanticDefinitionOf(name: string) {
    const current = _colorRef.current;
    if (!current) return;
    let def = current.semantic[name];
    if (!def && current.spec === 2) {
        // First legacy alias that the theme actually defines.
        for (const legacyName of SEMANTIC_FALLBACK_MAP[name] ?? []) {
            const legacy = current.semantic[legacyName];
            if (legacy?.value) {
                def = legacy;
                break;
            }
        }
    }
    return def;
}

function semanticColorOf(name: string): string | undefined {
    const def = semanticDefinitionOf(name);
    if (!def?.value) return;
    return def.opacity === 1 ? def.value : chroma(def.value).alpha(def.opacity).hex();
}

function semanticNameOf(colorObj: any): string | undefined {
    try {
        const internal = tokenReference.default?.meta ?? tokenReference.default?.internal;
        if (typeof internal?.getSemanticColorName === "function") return internal.getSemanticColorName(colorObj);
    } catch { /* fall through to the symbol */ }
    try {
        const symbols = Object.getOwnPropertySymbols(colorObj);
        return symbols[0] ? colorObj[symbols[0]] : undefined;
    } catch { return; }
}

export default function patchDefinitionAndResolver() {
    const callback = ([theme]: any[]) => isBunnyTheme(theme) && _colorRef.current ? [_colorRef.current.reference] : void 0;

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
            // Translucent UI: Discord passes our gradient metadata in the context for surfaces
            // drawn over the background. Return the surface color at the translucency alpha.
            const dimming = getGradientDimming(args[2]?.gradient);
            if (dimming !== undefined) {
                const surfaceName = semanticNameOf(args[1]);
                if (surfaceName && (DIMMED_SURFACES.has(surfaceName) || CLEARED_SURFACES.has(surfaceName))) {
                    const surface = semanticColorOf(SURFACE_TOKEN) ?? semanticColorOf("BACKGROUND_BASE_LOWER");
                    if (surface) {
                        const alpha = CLEARED_SURFACES.has(surfaceName) ? 0 : dimming;
                        return chroma(surface).alpha(alpha).hex();
                    }
                }
            }

            if (!_colorRef.current) {
                if (isBunnyTheme(args[0])) args[0] = _colorRef.lastSetDiscordTheme;
                return orig(...args);
            }
            // Inside our gradient context Discord passes the base theme name instead of our key.
            if (!isBunnyTheme(args[0]) && dimming === undefined) return orig(...args);

            args[0] = _colorRef.current.reference;

            const [name, colorDef] = extractInfo(_colorRef.current!.reference, args[1]);

            const semanticDef = semanticDefinitionOf(name);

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
