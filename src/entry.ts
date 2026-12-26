import type { Metro } from "@metro/types";
import { version } from "bunny-build-info";
const { instead } = require("spitroast");

// @ts-ignore - window is defined later in the bundle, so we assign it early
globalThis.window = globalThis;

async function initializePikacord() {
    try {
        // Make 'freeze' and 'seal' do nothing
        Object.freeze = Object.seal = Object;

        await require("@metro/internals/caches").initMetroCache();
        await require(".").default();
    } catch (e) {
        const stack = e instanceof Error ? e.stack : undefined;
        const detail = stack ?? e?.toString?.() ?? String(e);

        console.log(detail);
        // Reporting must never throw: this runs before the host app is fully initialized.
        try {
            const { NativeClientInfoModule } = require("@lib/api/native/modules");
            const build = NativeClientInfoModule?.getConstants?.().Build ?? "unknown";
            const text = [
                "Failed to load Pikacord!\n",
                `Build Number: ${build}`,
                `Pikacord: ${version}`,
                detail,
            ].join("\n");
            if (typeof alert === "function") alert(text);
        } catch (reportError) {
            console.log("Pikacord: could not report the failure:", reportError);
        }
    }
}

if (typeof window.__r === "undefined") {
    // Used for storing the current require function for the global.__r getter defined below
    var _requireFunc: any;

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
        for (const queue of deferredCalls) {
            const { object, method, args, resume } = queue;

            if (resume) {
                resume(queue);
            } else {
                object[method](...args);
            }
        }

        deferredCalls.length = 0;
    };

    const onceIndexRequired = (originalRequire: Metro.RequireFn) => {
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
                        registry[method](...args);
                        return;
                    }

                    // Host entry may import AppRegistry lazily; keep the call queued for a while.
                    if (attempt < 600 && typeof setTimeout === "function") {
                        setTimeout(() => replayWhenReady(method, args, attempt + 1), 16);
                    } else {
                        console.log(`Pikacord: dropped deferred AppRegistry.${method} call`);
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

        const startDiscord = async () => {
            await initializePikacord();

            for (const unpatch of unpatches) unpatch();
            unpatches.length = 0;

            originalRequire(0);
            resumeDeferred();
        };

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
                if (window.Object && !window.modules) {
                    window.modules = window.__c?.();
                }
                return this.value;
            },
            set(v) { this.value = v; }
        }
    });
} else {
    // Too late to hook __r (late injection): host modules are already registered
    initializePikacord();
}
