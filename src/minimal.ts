/**
 * Diagnostic minimal loader (stage 2): pass-through __r(0) hook only, plus
 * passive error/log capture (RN$registerExceptionListener, console.error/warn,
 * ErrorUtils, nativeLoggingHook). No init, no global proxies/timer wraps.
 */

import { bootLog } from "@lib/utils/bootLog";
const { after } = require("spitroast");

// @ts-ignore - window is defined later in the bundle, so we assign it early
globalThis.window = globalThis;

bootLog("Pikacord: minimal2 starting");

function describe(e: any): string {
    if (e instanceof Error) return e.stack ?? `${e.name}: ${e.message}`;
    try {
        return JSON.stringify(e);
    } catch {
        return String(e);
    }
}

// Passive console capture (never changes console behavior).
try {
    for (const method of ["error", "warn"] as const) {
        const original = (console as any)[method];
        if (typeof original !== "function") continue;
        const wrapped = (...args: any[]) => {
            try {
                if (!String(args[0]).includes("Pikacord:")) bootLog(`Pikacord: console.${method}:`, ...args);
            } catch { /* ignore */ }
            return original.apply(console, args);
        };
        (wrapped as any).__pikacordWrapped = true;
        (console as any)[method] = wrapped;
    }
    bootLog("Pikacord: console capture installed");
} catch (e) {
    bootLog("Pikacord: console capture failed:", describe(e));
}

// Native JS error pipeline listener: catches exceptions handled in C++ too.
try {
    const register = (globalThis as any).RN$registerExceptionListener;
    if (typeof register === "function") {
        register((data: any) => {
            try {
                const frames = Array.isArray(data?.stack)
                    ? data.stack.slice(0, 15).map((f: any) => `    at ${f.methodName} (${f.file}:${f.lineNumber}:${f.column})`).join("\n")
                    : "";
                bootLog(
                    "Pikacord: EXCEPTION:",
                    `message=${String(data?.message)}`,
                    `name=${String(data?.name)}`,
                    `isFatal=${String(data?.isFatal)}`,
                    `componentStack=${String(data?.componentStack ?? "")}`,
                    "\n" + frames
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

// Discord's own JS logs (budgeted).
let jsLogBudget = 300;
let inLogTap = false;
try {
    if (typeof (globalThis as any).nativeLoggingHook === "function") {
        after("nativeLoggingHook", globalThis, (args: any[]) => {
            if (inLogTap || jsLogBudget <= 0) return;
            try {
                const message = typeof args[0] === "string" ? args[0] : describe(args[0]);
                if (message.includes("Pikacord:") || message.includes("[Pikacord]")) return;
                jsLogBudget--;
                inLogTap = true;
                try {
                    bootLog(`Pikacord: discord-log[${String(args[1])}]: ${message}`);
                } finally {
                    inLogTap = false;
                }
            } catch { /* ignore */ }
        });
        bootLog("Pikacord: nativeLoggingHook tap installed");
    } else {
        bootLog("Pikacord: nativeLoggingHook missing");
    }
} catch (e) {
    bootLog("Pikacord: nativeLoggingHook tap failed:", describe(e));
}

if (typeof (globalThis as any).__r === "undefined") {
    var _requireFunc: any;

    Object.defineProperties(globalThis, {
        __r: {
            configurable: true,
            get: () => _requireFunc,
            set(v) {
                _requireFunc = function patchedRequire(a: number) {
                    if (a === 0) {
                        bootLog("Pikacord: minimal2 intercept __r(0)");
                        _requireFunc = v;
                        try {
                            const result = v(0);
                            bootLog("Pikacord: minimal2 host entry ran");

                            try {
                                const errorUtils = (globalThis as any).ErrorUtils;
                                if (errorUtils?.setGlobalHandler && typeof errorUtils.getGlobalHandler === "function") {
                                    const previous = errorUtils.getGlobalHandler();
                                    errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
                                        try {
                                            bootLog(`Pikacord: uncaught JS error (fatal=${!!isFatal}):`, describe(error));
                                        } catch { /* ignore */ }
                                        if (typeof previous === "function") previous(error, isFatal);
                                    });
                                    bootLog("Pikacord: ErrorUtils handler installed");
                                }
                            } catch (e) {
                                bootLog("Pikacord: ErrorUtils hook failed:", describe(e));
                            }

                            try {
                                setTimeout(() => {
                                    try {
                                        const reg = (globalThis as any).RN$AppRegistry;
                                        bootLog(
                                            "Pikacord: +5s state",
                                            `registry=${!!reg}`,
                                            `keys=${reg?.getAppKeys ? JSON.stringify(reg.getAppKeys()) : "n/a"}`,
                                            `modules=${(globalThis as any).modules ? (typeof (globalThis as any).modules.size === "number" ? (globalThis as any).modules.size : Object.keys((globalThis as any).modules).length) : "n/a"}`
                                        );
                                    } catch (e) {
                                        bootLog("Pikacord: +5s state failed:", describe(e));
                                    }
                                }, 5000);
                            } catch { /* ignore */ }

                            return result;
                        } catch (e) {
                            bootLog("Pikacord: minimal2 host entry threw:\n" + describe(e));
                            throw e;
                        }
                    }
                    return v(a);
                };
            }
        }
    });

    bootLog("Pikacord: minimal2 hooks installed");
} else {
    bootLog("Pikacord: minimal2 late (window.__r already defined)");
}
