/**
 * Diagnostic control bundle (stage 3): NO loader hooks at all (no __r accessor,
 * no nativeFabricUIManager replacement, no nativeLoggingHook wrap, no console
 * patch at eval). Only passive logging: exception listener + delayed console
 * capture + state snapshots. Isolates whether the bare extra bundle load /
 * patched APK breaks Discord startup.
 */

import { bootLog } from "@lib/utils/bootLog";

bootLog("Pikacord: minimal3 starting");

function describe(e: any): string {
    if (e instanceof Error) return e.stack ?? `${e.name}: ${e.message}`;
    try {
        return JSON.stringify(e);
    } catch {
        return String(e);
    }
}

try {
    const register = (globalThis as any).RN$registerExceptionListener;
    if (typeof register === "function") {
        register((data: any) => {
            try {
                bootLog(
                    "Pikacord: EXCEPTION:",
                    `message=${String(data?.message)}`,
                    `name=${String(data?.name)}`,
                    `isFatal=${String(data?.isFatal)}`,
                    `componentStack=${String(data?.componentStack ?? "")}`
                );
            } catch { /* ignore */ }
        });
        bootLog("Pikacord: exception listener registered");
    } else {
        bootLog("Pikacord: RN$registerExceptionListener unavailable");
    }
} catch (e) {
    bootLog("Pikacord: exception listener failed:", describe(e));
}

function installPassiveConsole() {
    try {
        const g: any = globalThis;
        if (!g.console || typeof g.console.error !== "function") return;
        if (!g.console.error.__pikacordPassive) {
            const orig = g.console.error;
            const wrapped = (...args: any[]) => {
                try {
                    if (!String(args[0]).includes("Pikacord:")) bootLog("Pikacord: console.error:", ...args);
                } catch { /* ignore */ }
                return orig.apply(g.console, args);
            };
            (wrapped as any).__pikacordPassive = true;
            g.console.error = wrapped;
        }
        if (!g.console.warn.__pikacordPassive) {
            const orig = g.console.warn;
            const wrapped = (...args: any[]) => {
                try {
                    if (!String(args[0]).includes("Pikacord:")) bootLog("Pikacord: console.warn:", ...args);
                } catch { /* ignore */ }
                return orig.apply(g.console, args);
            };
            (wrapped as any).__pikacordPassive = true;
            g.console.warn = wrapped;
        }
        bootLog("Pikacord: passive console installed");
    } catch (e) {
        bootLog("Pikacord: passive console failed:", describe(e));
    }
}

try {
    setTimeout(installPassiveConsole, 0);
    setTimeout(installPassiveConsole, 1500);
} catch { /* ignore */ }

function snapshot(label: string) {
    try {
        const g: any = globalThis;
        const reg = g.RN$AppRegistry;
        bootLog(
            `Pikacord: ${label}`,
            `registry=${!!reg}`,
            `keys=${reg?.getAppKeys ? JSON.stringify(reg.getAppKeys()) : "n/a"}`,
            `nativeFabric=${!!g.nativeFabricUIManager}`,
            `fabricCreateNode=${typeof g.nativeFabricUIManager?.createNode}`,
            `console=${typeof g.console}`,
            `windowIsGlobal=${g.window === g}`,
            `bridgeless=${String(g.RN$Bridgeless)}`
        );
        try {
            const names = Object.getOwnPropertyNames(g.nativeFabricUIManager ?? {});
            bootLog("Pikacord: fabric own props", names.length, names.slice(0, 45).join(","));
        } catch (e) {
            bootLog("Pikacord: fabric names failed:", describe(e));
        }
    } catch (e) {
        bootLog("Pikacord: snapshot failed:", describe(e));
    }
}

try {
    setTimeout(() => snapshot("minimal3 +3s"), 3000);
    setTimeout(() => snapshot("minimal3 +10s"), 10000);
} catch { /* ignore */ }
