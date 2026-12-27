import { createStorage } from "@lib/api/storage";

interface BunnyColorPreferencesStorage {
    selected: string | null;
    type?: "dark" | "light" | null;
    customBackground: "hidden" | null;
    translucentUi?: boolean;
    translucency?: number;
    blurRadius?: number;
    per?: Record<string, { autoUpdate?: string; } | undefined>;
}

export const colorsPref = createStorage<BunnyColorPreferencesStorage>(
    "themes/colors/preferences.json",
    {
        dflt: {
            selected: null,
            customBackground: null,
            translucentUi: false,
            translucency: 0.35,
            blurRadius: 10
        }
    }
);

const listeners = new Set<() => void>();
let version = 0;
let liveTranslucency: number | undefined;
let liveBlurRadius: number | undefined;

export function notifyThemesLive() {
    version++;
    for (const listener of listeners) {
        try { listener(); } catch { /* listener must not break others */ }
    }
}

export function subscribeThemesLive(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function getThemesLiveVersion() {
    return version;
}

export function getTranslucencyAmount(): number {
    const value = liveTranslucency ?? colorsPref.translucency;
    return typeof value === "number" ? Math.min(1, Math.max(0, value)) : 0.35;
}

/** Passing commit persists the value; otherwise it only previews live. */
export function setTranslucencyAmount(value: number, commit = false) {
    const clamped = Math.min(1, Math.max(0, value));
    if (commit) {
        colorsPref.translucency = clamped;
        liveTranslucency = undefined;
    } else {
        liveTranslucency = clamped;
    }
    notifyThemesLive();
}

export function getTranslucencyBlur(): number {
    const value = liveBlurRadius ?? colorsPref.blurRadius;
    return typeof value === "number" ? Math.min(25, Math.max(0, value)) : 10;
}

export function setTranslucencyBlur(value: number, commit = false) {
    const clamped = Math.min(25, Math.max(0, value));
    if (commit) {
        colorsPref.blurRadius = clamped;
        liveBlurRadius = undefined;
    } else {
        liveBlurRadius = clamped;
    }
    notifyThemesLive();
}
