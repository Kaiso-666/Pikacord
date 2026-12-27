import { before, instead } from "@lib/api/patcher";
import { findByProps } from "@metro";
import chroma from "chroma-js";
import { createElement, useSyncExternalStore } from "react";
import { Image, StyleSheet, View, useWindowDimensions } from "react-native";

import {
    colorsPref,
    getThemesLiveVersion,
    getTranslucencyAmount,
    getTranslucencyBlur,
    subscribeThemesLive,
} from "./preferences";
import { _colorRef } from "./updater";

/** Opaque surface color used for translucent panels and gradient tinting. */
export const SURFACE_TOKEN = "BACKGROUND_BASE_LOW";
const SURFACE_FALLBACKS = [SURFACE_TOKEN, "BACKGROUND_BASE_LOWER"];

/** Surfaces drawn over backgrounds; get the surface color at the translucency alpha. */
export const DIMMED_SURFACES = new Set([
    "BACKGROUND_BASE_LOWER",
    "BACKGROUND_BASE_LOW",
    "BACKGROUND_BASE_LOWEST",
    "CHANNEL_BACKGROUND_DEFAULT",
    "MOBILE_FLOATINGBAR_BACKGROUND",
    "MOBILE_FLOATINGBAR_BACKGROUND_HIGHER",
]);

/** Surfaces drawn above a dimmed layer that should stay fully clear. */
export const CLEARED_SURFACES = new Set([
    "PANEL_BG",
]);

const ownGradientSettings = new WeakMap<object, number>();
const ownGradients = new WeakMap<object, number>();

/** Dimming of surfaces for a gradient produced by this feature, if active. */
export function getGradientDimming(gradient: unknown): number | undefined {
    if (!gradient || typeof gradient !== "object" || !colorsPref.translucentUi) return;
    return ownGradients.get(gradient as object);
}

export interface TranslucentBackground {
    uri: string;
    blur: number;
    dimming: number;
    opacity: number;
}

export function getActiveTranslucentBackground(): TranslucentBackground | undefined {
    if (!colorsPref.translucentUi || colorsPref.customBackground === "hidden") return;
    const url = _colorRef.current?.background?.url;
    if (!url) return;

    // 0% translucency keeps surfaces opaque, 100% makes them fully clear.
    return {
        uri: url,
        blur: getTranslucencyBlur(),
        dimming: 1 - getTranslucencyAmount(),
        opacity: 1,
    };
}

const tokenReference = findByProps("SemanticColor");

export function resolveTranslucentSurfaceColor(): string | undefined {
    try {
        const resolver = tokenReference?.default?.meta ?? tokenReference?.default?.internal;
        const tokens = tokenReference?.default?.colors;
        if (!resolver?.resolveSemanticColor || !tokens) return;
        for (const name of SURFACE_FALLBACKS) {
            const token = tokens[name];
            if (!token) continue;
            const color = resolver.resolveSemanticColor(_colorRef.key, token);
            if (typeof color === "string") return color;
        }
    } catch { /* fall back to Discord's surface color */ }
}

/** Surface color at the active translucency alpha, for surfaces painted manually. */
export function getTranslucentOverlayColor(): string | undefined {
    const background = getActiveTranslucentBackground();
    if (!background) return;
    const surface = resolveTranslucentSurfaceColor();
    if (!surface) return;
    return chroma(surface).alpha(background.dimming).hex();
}

function currentThemeReference(): "darker" | "light" {
    return _colorRef.current?.reference ?? "darker";
}

const BaseMix = 100;
// ClientThemesUtils: surfaces mix the gradient at 0.12 + 0.2 * baseMix over black (0.3 in light)
const GradientWeight = {
    dark: 0.12 + 0.2 * (BaseMix / 100),
    light: 0.3 + 0.2 * (BaseMix / 100),
};

function gradientColorFor(surface: string, light: boolean) {
    const weight = light ? GradientWeight.light : GradientWeight.dark;
    const overlay = light ? 255 : 0;
    let hex = "#";
    for (let i = 1; i < 7; i += 2) {
        const value = Number.parseInt(surface.slice(i, i + 2), 16);
        const channel = Math.round((value - (1 - weight) * overlay) / weight);
        hex += Math.min(255, Math.max(0, channel)).toString(16).padStart(2, "0");
    }
    return hex;
}

let cachedDisplay: { key: string; value: any } | undefined;

function backgroundDisplaySettings() {
    const background = getActiveTranslucentBackground();
    if (!background) return;

    const baseTheme = currentThemeReference();
    const rawSurface = resolveTranslucentSurfaceColor() ?? (baseTheme === "light" ? "#ffffff" : "#061428");
    const surface = rawSurface.slice(0, 7);
    if (!/^#[0-9a-f]{6}$/i.test(surface)) return;

    const light = baseTheme === "light";
    const key = `${background.uri}|${background.blur}|${background.dimming}|${baseTheme}|${surface}`;
    if (cachedDisplay?.key === key) return cachedDisplay.value;

    const customTheme = {
        colors: [gradientColorFor(surface, light)],
        gradientColorStops: [],
        gradientAngle: 0,
        baseMix: BaseMix,
    };
    ownGradientSettings.set(customTheme, background.dimming);

    const value = { baseTheme, customTheme };
    cachedDisplay = { key, value };
    return value;
}

const NO_EXPERIMENTS: string[] = [];
const KeyPrefix = "pikacord-translucent:";
const versionedExperiments = new WeakMap<string[], { version: number; value: string[] }>();

// Same array for same input so the theme context only changes when the version bumps.
function experimentsWithVersion(experiments: string[], version: number) {
    const cached = versionedExperiments.get(experiments);
    if (cached?.version === version) return cached.value;

    const value = [
        ...experiments.filter(name => !String(name).startsWith(KeyPrefix)),
        `${KeyPrefix}${version}`,
    ];
    versionedExperiments.set(experiments, { version, value });
    return value;
}

/**
 * Adds the "Translucent UI" option: renders the theme background through Discord's
 * custom gradient theme pipeline (which also blurs it) and dims the surface tokens.
 * Every patch is gated on colorsPref.translucentUi so disabling it restores the
 * previous behaviour without changing hook counts.
 */
export default function patchTranslucentUi() {
    const unpatches: Array<() => unknown> = [];

    // Force themed components to re-render when the sliders/toggle change.
    try {
        const root = findByProps("RootThemeContextProvider", "DisableCustomTheme");
        if (root && typeof root.RootThemeContextProvider === "function") {
            unpatches.push(before("RootThemeContextProvider", root, (args: any[]) => {
                const version = useSyncExternalStore(subscribeThemesLive, getThemesLiveVersion);
                const props = args[0];
                if (props && typeof props === "object") {
                    const experiments = Array.isArray(props.enabledExperiments) ? props.enabledExperiments : NO_EXPERIMENTS;
                    props.enabledExperiments = experimentsWithVersion(experiments, version);
                }
                return args;
            }));
        }
    } catch { /* module missing on older clients */ }

    // Remember which gradient metadata belongs to our injected custom theme.
    try {
        const gradMeta = findByProps("getGradientThemeMetadata");
        if (gradMeta && typeof gradMeta.getGradientThemeMetadata === "function") {
            unpatches.push(instead("getGradientThemeMetadata", gradMeta, (args: any[], orig: any) => {
                const result = orig(...args);
                const settings = args[1]?.customThemeSettings;
                const dimming = settings && typeof settings === "object" ? ownGradientSettings.get(settings) : undefined;
                if (result && typeof result === "object" && dimming !== undefined) ownGradients.set(result, dimming);
                return result;
            }));
        }
    } catch { /* module missing on older clients */ }

    // Pretend a custom (gradient) client theme is active while Translucent UI is on.
    try {
        const display = findByProps("useCustomThemeDisplaySettings");
        if (display && typeof display.useCustomThemeDisplaySettings === "function") {
            unpatches.push(instead("useCustomThemeDisplaySettings", display, (args: any[], orig: any) => {
                useSyncExternalStore(subscribeThemesLive, getThemesLiveVersion);
                const value = orig(...args);
                return value ?? backgroundDisplaySettings();
            }));
        }
    } catch { /* module missing on older clients */ }

    // Replace Discord's gradient layer with the theme's background image.
    try {
        const themedGradient = findByProps("CustomThemedGradient", "validateColors");
        if (themedGradient && typeof themedGradient.default === "function") {
            unpatches.push(instead("default", themedGradient, (args: any[], Original: any) => {
                useSyncExternalStore(subscribeThemesLive, getThemesLiveVersion);
                const { width, height } = useWindowDimensions();
                const props = args[0] ?? {};
                const background = getActiveTranslucentBackground();

                if (!background || props.gradientOverride != null) {
                    return createElement(Original, props);
                }

                const light = currentThemeReference() === "light";
                // Mixed layers look like the image under a dimmed surface.
                const weight = props.mix ? 1 - background.dimming : 1;
                const backgroundColor = resolveTranslucentSurfaceColor() ?? (light ? "#ffffff" : "#000000");

                return createElement(View, {
                    pointerEvents: "none",
                    style: [
                        props.absolute ? StyleSheet.absoluteFill : props.style,
                        props.wide && { width },
                        props.tall && { height },
                        { backgroundColor, overflow: "hidden" },
                    ],
                }, createElement(Image, {
                    source: { uri: background.uri },
                    blurRadius: background.blur,
                    resizeMode: "cover",
                    style: {
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width,
                        height,
                        opacity: weight * background.opacity,
                    },
                }));
            }));
        }
    } catch { /* module missing on older clients */ }

    // Make Discord treat the client as running a custom theme so gradient layers render.
    try {
        const activeTheme = findByProps("useIsClientThemeOrCustomThemeActive", "useActiveThemeType");
        if (activeTheme && typeof activeTheme.useIsClientThemeOrCustomThemeActive === "function") {
            unpatches.push(instead("useIsClientThemeOrCustomThemeActive", activeTheme, (args: any[], orig: any) => {
                useSyncExternalStore(subscribeThemesLive, getThemesLiveVersion);
                const active = orig(...args);
                return active || getActiveTranslucentBackground() !== undefined;
            }));
        }
    } catch { /* module missing on older clients */ }

    return () => unpatches.forEach(p => p());
}
