import { lazyDestructure } from "@lib/utils/lazy";
import { findByFilePath, findByFilePathLazy, findByProps, findByPropsLazy } from "@metro/wrappers";
import { Linking } from "react-native";
import { bootLog } from "@lib/utils/bootLog";

import type { Dispatcher } from "./types/flux";

export * as components from "./components";

// Discord
export const constants = findByPropsLazy("Fonts", "Permissions");
export const channels = findByPropsLazy("getVoiceChannelId");
export const i18n = findByPropsLazy("Messages");

// Discord's own link handlers navigate discord.com / discord:// links in-app.
// Resolved on first use (not at startup) and cached; falls back to RN Linking.openURL.
let discordLinkMods: any[] | null = null;

function resolveDiscordLinkMods(): any[] {
    if (discordLinkMods) return discordLinkMods;
    const mods: any[] = [];
    const add = (m: any) => { if (m && !mods.includes(m)) mods.push(m); };
    for (const [path, expDefault] of [
        ["modules/links/native/handleSupportedURL.tsx", true],
        ["modules/links/native/handleSupportedURL.tsx", false],
        ["lib/openURL.tsx", false],
        ["lib/openURL.tsx", true],
    ] as [string, boolean][]) {
        try { add(findByFilePath(path, expDefault)); } catch { }
    }
    if (mods.length) discordLinkMods = mods;
    return mods;
}

function isDiscordUrl(link: string): boolean {
    if (typeof link !== "string") return false;
    return /^discord:/i.test(link) || /^https?:\/\/([a-z0-9-]+\.)?(discord\.com|discordapp\.com|discord\.gg|discord\.app)(\/|$)/i.test(link);
}

// Try Discord's handler functions in order; returns true if one was called.
function callDiscordHandler(link: string, names: string[]): boolean {
    if (!isDiscordUrl(link)) return false;
    for (const mod of resolveDiscordLinkMods()) {
        for (const name of names) {
            for (const t of [mod, mod?.default]) {
                if (!t) continue;
                const fn = typeof t === "function"
                    ? (name === "handleSupportedURL" ? t : undefined)
                    : t[name];
                if (typeof fn !== "function") continue;
                try {
                    const res = fn.call(t, link);
                    if (res && typeof res.catch === "function") {
                        res.catch((e: any) => bootLog(`Pikacord: discord ${name} rejected:`, e?.message ?? String(e)));
                    }
                    bootLog(`Pikacord: discord link via ${name}`);
                    return true;
                } catch (e: any) {
                    bootLog(`Pikacord: discord ${name} failed:`, e?.message ?? String(e));
                }
            }
        }
    }
    return false;
}

function openExternally(link: string, label: string) {
    try {
        const res = Linking.openURL(link);
        if (res && typeof res.catch === "function") {
            res.catch((e: any) => bootLog(`Pikacord: ${label} failed:`, e?.message ?? String(e)));
        }
        return res;
    } catch (e: any) {
        bootLog(`Pikacord: ${label} failed:`, e?.message ?? String(e));
    }
}

// ── url helper ──────────────────────────────────────────────────────────────

export const url: any = {
    openURL: (link: string) => callDiscordHandler(link, ["openURL"]) || openExternally(link, "openURL"),
    openDeeplink: (link: string) => callDiscordHandler(link, ["handleSupportedURL", "openDeeplink", "openURL"]) || openExternally(link, "openDeeplink"),
    handleSupportedURL: (link: string) => callDiscordHandler(link, ["handleSupportedURL", "openURL"]) || openExternally(link, "handleSupportedURL"),

    isDiscordConnectOauth2Deeplink: () => false,

    showLongPressUrlActionSheet: () => {},

    handleMessageLinking: findByFilePathLazy("modules/links/native/handleContentLinking.tsx", true),
};
export const clipboard = findByPropsLazy("setString", "getString", "hasString");
export const assets = findByPropsLazy("registerAsset");
export const invites = findByPropsLazy("acceptInviteAndTransitionToInviteChannel");
export const commands = findByPropsLazy("getBuiltInCommands");
export const navigation = findByPropsLazy("pushLazy");
export const toasts = findByFilePathLazy("modules/toast/native/ToastActionCreators.tsx", true);
export const messageUtil = findByPropsLazy("sendBotMessage");
export const navigationStack = findByPropsLazy("createStackNavigator");
export const NavigationNative = findByPropsLazy("NavigationContainer");
export const semver = findByPropsLazy("parse", "clean");

export const tokens = findByPropsLazy("unsafe_rawColors", "colors");
export const { useToken } = lazyDestructure(() => findByProps("useToken"));

// Flux
export const Flux = findByPropsLazy("connectStores");
// TODO: Making this a proxy/lazy fuck things up for some reason
export const FluxDispatcher = findByProps("_interceptors") as Dispatcher;
export const FluxUtils = findByProps("useStateFromStores");

// React
export const React = window.React = findByPropsLazy("createElement") as typeof import("react");
export const ReactNative = window.ReactNative = findByPropsLazy("AppRegistry") as typeof import("react-native");
