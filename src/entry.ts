import type { Metro } from "@metro/types";
import { bootLog } from "@lib/utils/bootLog";
import { version } from "bunny-build-info";
const { instead, after } = require("spitroast");

// @ts-ignore - window is defined later in the bundle, so we assign it early
globalThis.window = globalThis;

bootLog("Pikacord: bundle starting", `version=${version}`);

const reportMessages: string[] = [];

// React's Fabric renderer reads global.nativeFabricUIManager when its module is
// first evaluated (which can happen during the host bundle's eager requires),
// so this tap has to exist before the host bundle is evaluated.
const fabricStats = { createNode: 0, completeRoot: 0, cloneNode: 0, cloneNodeWithNewChildren: 0 };
let fabricTapInstalled = false;
let fabricTapRef: any = null;

function installFabricTap() {
    if (fabricTapInstalled) return;
    try {
        const nativeFabric: any = (globalThis as any).nativeFabricUIManager;
        if (!nativeFabric) {
            log("Pikacord: nativeFabricUIManager not available yet");
            return;
        }
        if (typeof Proxy !== "function") {
            log("Pikacord: Proxy unavailable, fabric tap skipped");
            return;
        }
        const tapped = new Proxy(nativeFabric, {
            get(target, prop) {
                const value = Reflect.get(target, prop, target);
                if (typeof value !== "function") return value;
                if (typeof prop === "string" && prop in fabricStats) {
                    return (...args: any[]) => {
                        (fabricStats as any)[prop]++;
                        const n = (fabricStats as any)[prop];
                        if (n <= 3) {
                            log(`Pikacord: fabric.${prop} #${n}`, prop === "createNode" ? `view=${String(args[1])} rootTag=${String(args[2])}` : `rootTag=${String(args[0])}`);
                        }
                        return value.apply(target, args);
                    };
                }
                return value.bind(target);
            }
        });
        (globalThis as any).nativeFabricUIManager = tapped;
        fabricTapInstalled = true;
        fabricTapRef = tapped;
        log("Pikacord: fabric tap installed (early)");
    } catch (e) {
        log("Pikacord: fabric tap failed:", formatFailure(e));
    }
}

function formatFailure(e: any): string {
    if (e instanceof Error) return e.stack ?? `${e.name}: ${e.message}`;
    return e?.toString?.() ?? String(e);
}

function log(...args: any[]) {
    // Mirrors to console (logcat) and to Android/media/app.pikacord/pikacord.log.
    bootLog(...args);
}

function formatArgAny(arg: any): string {
    if (typeof arg === "string") return arg;
    if (arg instanceof Error) return arg.stack ?? `${arg.name}: ${arg.message}`;
    try {
        return JSON.stringify(arg);
    } catch {
        return String(arg);
    }
}

installFabricTap();

// React's concurrent scheduler runs render work from microtask/timer callbacks.
// Wrapping them shows if that work ever runs and catches exceptions that would
// otherwise die inside the native task executor without reaching console.error.
const timerStats: Record<string, number> = {};
const timerErrors: Record<string, number> = {};
let timerTapInstalled = false;

function installTimerTap() {
    if (timerTapInstalled) return;
    timerTapInstalled = true;
    const g: any = globalThis;

    for (const name of ["queueMicrotask", "setTimeout", "setInterval", "setImmediate"] as const) {
        try {
            const current = g[name];
            if (typeof current !== "function" || (current as any).__pikacordTimerWrap) continue;

            const wrapped = function (this: any, callback: any, ...rest: any[]) {
                if (typeof callback !== "function") return current.call(g, callback, ...rest);

                const wrappedCallback = function (this: any, ...args: any[]) {
                    timerStats[name] = (timerStats[name] ?? 0) + 1;
                    try {
                        return callback.apply(this, args);
                    } catch (e) {
                        timerErrors[name] = (timerErrors[name] ?? 0) + 1;
                        if (timerErrors[name] <= 20) log(`Pikacord: ${name} callback threw:`, formatFailure(e));
                        throw e;
                    }
                };

                return current.call(g, wrappedCallback, ...rest);
            };
            (wrapped as any).__pikacordTimerWrap = true;
            g[name] = wrapped;
        } catch (e) {
            log(`Pikacord: timer tap ${name} failed:`, formatFailure(e));
        }
    }

    log("Pikacord: timer tap installed");
}

installTimerTap();

// Capture JS errors raised after startup (e.g. while Discord renders its root
// component) so they end up in pikacord.log instead of only logcat.
if (typeof console !== "undefined" && typeof console.error === "function") {
    const nativeConsoleError = console.error.bind(console);
    const wrappedConsoleError = (...args: any[]) => {
        try {
            bootLog("Pikacord: console.error:", ...args);
        } catch { /* ignore */ }
        return nativeConsoleError(...args);
    };
    (wrappedConsoleError as any).__pikacordWrapped = true;
    console.error = wrappedConsoleError;
}

function showReport() {
    if (!reportMessages.length) return;

    const text = `Pikacord reported a problem:\n\n${reportMessages.join("\n\n")}`;
    log(text);

    // alert() only exists once React Native's InitializeCore has run (module 0).
    const tryAlert = (attempts: number) => {
        if (typeof alert === "function") {
            try {
                alert(text);
            } catch (e) {
                log("Pikacord: alert failed:", formatFailure(e));
            }
            return;
        }

        if (attempts >= 20 || typeof setTimeout !== "function") return;
        setTimeout(() => tryAlert(attempts + 1), 250);
    };

    tryAlert(0);
}

async function initializePikacord() {
    try {
        // Make 'freeze' and 'seal' do nothing
        Object.freeze = Object.seal = Object;

        log("Pikacord: initMetroCache starting");
        await require("@metro/internals/caches").initMetroCache();
        log("Pikacord: initMetroCache done");

        log("Pikacord: core init starting");
        await require(".").default();
        log("Pikacord: core init done");
    } catch (e) {
        const detail = formatFailure(e);
        log("Failed to load Pikacord:\n" + detail);

        let build = "unknown";
        try {
            const { NativeClientInfoModule } = require("@lib/api/native/modules");
            build = NativeClientInfoModule?.getConstants?.().Build ?? "unknown";
        } catch { /* the error below is the important one */ }

        reportMessages.push([
            "Failed to load Pikacord!\n",
            `Build Number: ${build}`,
            `Pikacord: ${version}`,
            detail,
        ].join("\n"));
        // Kept and shown after module 0 has run, when alert() is available.
    }
}

if (typeof window.__r === "undefined") {
    // Used for storing the current require function for the global.__r getter defined below
    var _requireFunc: any;
    let _modulesCaptured = false;

    // Calls from the native side are deferred until index.ts(x) is loaded: Pikacord's
    // initialization is asynchronous, so the host index module is started afterwards.
    interface DeferredQueue {
        object: any;
        method: string;
        resume?: (queue: DeferredQueue) => void;
        args: any[];
    }

    const deferredCalls: Array<DeferredQueue> = [];
    const unpatches: Array<() => void> = [];

    const deferMethodExecution = (
        object: any,
        method: string,
        condition?: (...args: any[]) => boolean,
        resume?: (queue: DeferredQueue) => void,
        returnWith?: (queue: DeferredQueue) => any
    ) => {
        const restore = instead(method, object, function (this: any, args: any[], original: any) {
            if (!condition || condition(...args)) {
                log(`Pikacord: deferred native call ${method}`);
                const queue: DeferredQueue = { object, method, args, resume };
                deferredCalls.push(queue);
                return returnWith ? returnWith(queue) : undefined;
            }

            // If the condition is not met, we execute the original method immediately
            return original.apply(this, args);
        });

        unpatches.push(restore);
    };

    const resumeDeferred = () => {
        const count = deferredCalls.length;

        for (const queue of deferredCalls) {
            const { object, method, args, resume } = queue;

            if (resume) {
                resume(queue);
                continue;
            }

            const callLog = `Pikacord: resuming ${method}(${String(args[0])})`;
            log(callLog + " initialProps=" + (() => {
                try { return JSON.stringify(args[1]); } catch { return "?"; }
            })() + ` displayMode=${args[2]}`);
            const startedAt = Date.now();
            try {
                const ret = object[method](...args);
                log(`Pikacord: ${method} returned after ${Date.now() - startedAt}ms`);
                if (ret && typeof ret.then === "function") {
                    ret.then(
                        () => log(`Pikacord: ${method} resolved after ${Date.now() - startedAt}ms`),
                        (e: any) => log(`Pikacord: ${method} rejected:`, formatFailure(e))
                    );
                }
            } catch (e) {
                log(`Pikacord: ${method} threw:`, formatFailure(e));
                throw e;
            }
        }

        deferredCalls.length = 0;
        return count;
    };

    // Post-start heartbeat + global error handler: tells a stuck JS thread
    // apart from a JS exception or native crash.
    const installPostStartProbes = () => {
        // The console polyfill is replaced by InitializeCore while module 0 runs,
        // so capture error/warn again here instead of trusting the early wrapper.
        try {
            for (const method of ["error", "warn"] as const) {
                const current = (console as any)[method];
                if (typeof current !== "function" || current.__pikacordWrapped) continue;
                const wrapped = (...args: any[]) => {
                    try {
                        if (!String(args[0]).startsWith("Pikacord:")) {
                            bootLog(`Pikacord: console.${method}:`, ...args);
                        }
                    } catch { /* ignore */ }
                    return current.apply(console, args);
                };
                wrapped.__pikacordWrapped = true;
                (console as any)[method] = wrapped;
            }
        } catch (e) {
            log("Pikacord: console capture failed:", formatFailure(e));
        }

        try {
            const errorUtils = (globalThis as any).ErrorUtils;
            if (errorUtils?.setGlobalHandler && typeof errorUtils.getGlobalHandler === "function") {
                const previousHandler = errorUtils.getGlobalHandler();
                errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
                    try {
                        log(`Pikacord: uncaught JS error (fatal=${!!isFatal}):`, formatFailure(error));
                    } catch { /* ignore */ }
                    if (typeof previousHandler === "function") previousHandler(error, isFatal);
                });
                log("Pikacord: global error handler installed");
            }
        } catch (e) {
            log("Pikacord: installing error handler failed:", formatFailure(e));
        }

        // Environment probes: React's scheduler relies on the bridgeless
        // microtask/immediate globals and on TurboModules resolving.
        installFabricTap();
        // InitializeCore's polyfills may have replaced the timer globals after
        // the bundle-time wrap; wrap whatever is current now.
        if ((globalThis as any).queueMicrotask?.__pikacordTimerWrap !== true
            || (globalThis as any).setTimeout?.__pikacordTimerWrap !== true) {
            timerTapInstalled = false;
            installTimerTap();
        }
        try {
            const g: any = globalThis;
            const hasTurbo = (name: string) => {
                try {
                    return typeof g.__turboModuleProxy === "function" && !!g.__turboModuleProxy(name);
                } catch {
                    return false;
                }
            };
            log(
                "Pikacord: env",
                `fabricTap=${fabricTapInstalled}`,
                `fabricTapActive=${fabricTapRef != null && (globalThis as any).nativeFabricUIManager === fabricTapRef}`,
                `queueMicrotask=${typeof g.queueMicrotask}`,
                `setImmediate=${typeof g.setImmediate}`,
                `microtasksInReact=${String(g.RN$enableMicrotasksInReact)}`,
                `NativeMicrotasksCxx=${hasTurbo("NativeMicrotasksCxx")}`,
                `NativeMicrotasks=${hasTurbo("NativeMicrotasks")}`,
                `Timing=${hasTurbo("Timing")}`,
                `nativeFabric=${!!g.nativeFabricUIManager}`
            );
            if (typeof g.queueMicrotask === "function") {
                g.queueMicrotask(() => log("Pikacord: queueMicrotask probe fired"));
            }
            if (typeof g.setImmediate === "function") {
                g.setImmediate(() => log("Pikacord: setImmediate probe fired"));
            }
        } catch (e) {
            log("Pikacord: env probe failed:", formatFailure(e));
        }

        // Discord's own JS logs.
        let jsLogBudget = 200;
        let inLogTap = false;
        try {
            if (typeof (globalThis as any).nativeLoggingHook === "function") {
                after("nativeLoggingHook", globalThis, (args: any[]) => {
                    if (inLogTap) return;
                    try {
                        if (jsLogBudget <= 0) return;
                        const message = typeof args[0] === "string" ? args[0] : formatArgAny(args[0]);
                        if (message.includes("Pikacord:") || message.includes("[Pikacord]")) return;
                        jsLogBudget--;
                        inLogTap = true;
                        try {
                            log(`Pikacord: discord-log[${String(args[1])}]: ${message}`);
                        } finally {
                            inLogTap = false;
                        }
                    } catch { /* ignore */ }
                });
                log("Pikacord: nativeLoggingHook tap installed");
            } else {
                log("Pikacord: nativeLoggingHook missing");
            }
        } catch (e) {
            log("Pikacord: nativeLoggingHook tap failed:", formatFailure(e));
        }

        try {
            const registry = window.RN$AppRegistry;
            log(
                "Pikacord: registry after host entry",
                `keys=${registry && typeof registry.getAppKeys === "function" ? JSON.stringify(registry.getAppKeys()) : "n/a"}`,
                `surfaceRegistry=${!!window.RN$SurfaceRegistry}`
            );
        } catch (e) {
            log("Pikacord: reading registry failed:", formatFailure(e));
        }

        for (const delay of [1000, 3000, 6000]) {
            try {
                setTimeout(() => log(`Pikacord: heartbeat +${delay}ms (js thread alive) fabric=${JSON.stringify(fabricStats)} timers=${JSON.stringify(timerStats)} timerErrors=${JSON.stringify(timerErrors)}`), delay);
            } catch { /* ignore */ }
        }
    };

    const onceIndexRequired = (originalRequire: Metro.RequireFn) => {
        log(
            "Pikacord: intercepting host entry module",
            `bridgeless=${window.RN$Bridgeless === true}`,
            `bridge=${!!window.__fbBatchedBridge}`,
            `registry=${!!window.RN$AppRegistry}`
        );

        // Old architecture: hold native calls from the legacy bridge
        if (window.__fbBatchedBridge) {
            const batchedBridge = window.__fbBatchedBridge;
            deferMethodExecution(
                batchedBridge,
                "callFunctionReturnFlushedQueue",
                // AppRegistry is not registered yet (started later), and neither are other
                // unregistered modules, so only pass through calls for registered ones.
                (...args) => args[0] === "AppRegistry" || !batchedBridge.getCallableModule(args[0]),
                ({ args }) => {
                    if (batchedBridge.getCallableModule(args[0])) {
                        batchedBridge.__callFunction(...args);
                    }
                },
                () => batchedBridge.flushedQueue()
            );
        }

        // New Architecture (bridgeless): native AppRegistryBinding::startSurface reads
        // global.RN$AppRegistry and throws "Global was not installed" otherwise.
        // AppRegistry.js installs that global only while the host entry module (module 0)
        // runs, and module 0 is delayed until Pikacord is initialized, so serve the native
        // calls from a stand-in and replay them once AppRegistry.js has replaced it.
        if (window.RN$Bridgeless === true || window.RN$AppRegistry) {
            let appRegistryStandIn: any = null;
            if (!window.RN$AppRegistry) {
                appRegistryStandIn = {
                    runApplication() {},
                    setSurfaceProps() {},
                };
                window.RN$AppRegistry = appRegistryStandIn;
            }

            if (appRegistryStandIn) {
                const replayWhenReady = (method: string, args: any[], attempt = 0) => {
                    const registry = window.RN$AppRegistry;
                    if (registry && registry !== appRegistryStandIn && typeof registry[method] === "function") {
                        log(`Pikacord: replaying AppRegistry.${method}`, ...args.slice(0, 1));
                        try {
                            registry[method](...args);
                        } catch (e) {
                            const detail = formatFailure(e);
                            log(`Pikacord: AppRegistry.${method} failed:`, detail);
                            reportMessages.push(`Failed to start Discord's surface (AppRegistry.${method}):\n${detail}`);
                            showReport();
                        }
                        return;
                    }

                    // Host entry may import AppRegistry lazily; keep the call queued for a while.
                    if (attempt < 600 && typeof setTimeout === "function") {
                        setTimeout(() => replayWhenReady(method, args, attempt + 1), 16);
                    } else {
                        log(`Pikacord: dropped deferred AppRegistry.${method} call`);
                        reportMessages.push(`Could not find React Native's AppRegistry to run ${method}.`);
                        showReport();
                    }
                };

                deferMethodExecution(appRegistryStandIn, "runApplication", undefined, ({ args }) => {
                    replayWhenReady("runApplication", args);
                });
                deferMethodExecution(appRegistryStandIn, "setSurfaceProps", undefined, ({ args }) => {
                    replayWhenReady("setSurfaceProps", args);
                });
            } else {
                deferMethodExecution(window.RN$AppRegistry, "runApplication");
            }
        }

        let hostStarted = false;

        const finishStartup = (reason: string) => {
            if (hostStarted) return;
            hostStarted = true;
            log(`Pikacord: starting host (${reason})`);

            for (const unpatch of unpatches) {
                try {
                    unpatch();
                } catch (e) {
                    log("Pikacord: unpatch failed:", formatFailure(e));
                }
            }
            unpatches.length = 0;

            try {
                originalRequire(0);
                log("Pikacord: host entry module ran");
            } catch (e) {
                const detail = formatFailure(e);
                log("Pikacord: host entry module failed:", detail);
                reportMessages.push(`Failed to run Discord's entry module:\n${detail}`);
            }

            installPostStartProbes();

            try {
                const replayed = resumeDeferred();
                log(`Pikacord: replayed ${replayed} deferred call(s)`);
            } catch (e) {
                const detail = formatFailure(e);
                log("Pikacord: replaying deferred calls failed:", detail);
                reportMessages.push(`Failed to start Discord's surface:\n${detail}`);
            }

            if (reportMessages.length) showReport();
        };

        // Diagnostic bisect: run Discord with the loader deferral but without
        // any Pikacord init patches.
        const SKIP_CORE_INIT = true;

        const startDiscord = async () => {
            log(`Pikacord: initializing (skipCoreInit=${SKIP_CORE_INIT})`);
            if (!SKIP_CORE_INIT) {
                try {
                    await initializePikacord();
                    log("Pikacord: init finished");
                } catch (e) {
                    log("Pikacord: init escaped its error handler:", formatFailure(e));
                }
            }

            finishStartup(SKIP_CORE_INIT ? "core init skipped" : "init finished");
        };

        if (typeof setTimeout === "function") {
            setTimeout(() => {
                if (hostStarted) return;

                log("Pikacord: init still pending after 20s; starting host anyway");
                reportMessages.push("Pikacord initialization did not finish within 20 seconds; Discord was started without waiting for it.");
                finishStartup("init timeout");
            }, 20000);
        }

        startDiscord();
    };

    Object.defineProperties(globalThis, {
        __r: {
            configurable: true,
            get: () => _requireFunc,
            set(v) {
                // _requireFunc is required here, because using 'this' here errors for some unknown reason
                _requireFunc = function patchedRequire(a: number) {
                    // Initializing index.ts(x)
                    if (a === 0) {
                        // https://github.com/facebook/metro/commit/1361405ffe6f1bdef54295addfef0f30523aaab2
                        if (window.modules instanceof Map) {
                            window.modules = Object.fromEntries([...window.modules]);
                        }

                        onceIndexRequired(v);
                        _requireFunc = v;
                    } else return v(a);
                };
            }
        },
        __d: {
            configurable: true,
            get() {
                // @ts-ignore - I got an error where 'Object' is undefined *sometimes*, which is literally never supposed to happen
                if (window.Object && !window.modules && !_modulesCaptured) {
                    // Captured once: in current Metro, __c is "clear()", which resets the
                    // module registry and returns the new map. Calling it on every __d access
                    // would wipe every module defined before the last one.
                    _modulesCaptured = true;
                    window.modules = window.__c?.();
                    if (!window.modules) log("Pikacord: window.__c() returned no module registry");
                }
                return this.value;
            },
            set(v) { this.value = v; }
        }
    });

    log("Pikacord: pre-bundle hooks installed");
} else {
    // Too late to hook __r (late injection): host modules are already registered
    initializePikacord().finally(() => showReport());
}
