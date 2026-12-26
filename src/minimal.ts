/**
 * Diagnostic loader-only entry: proves whether Discord can start with just the
 * extra bundle loaded before it and a pass-through __r(0) hook. No Pikacord
 * init, no __d hook, no timers/fabric/console/error probes, no global patching.
 */

import { bootLog } from "@lib/utils/bootLog";

// @ts-ignore - window is defined later in the bundle, so we assign it early
globalThis.window = globalThis;

bootLog("Pikacord: minimal loader starting");

if (typeof (globalThis as any).__r === "undefined") {
    var _requireFunc: any;

    Object.defineProperties(globalThis, {
        __r: {
            configurable: true,
            get: () => _requireFunc,
            set(v) {
                _requireFunc = function patchedRequire(a: number) {
                    if (a === 0) {
                        bootLog("Pikacord: minimal intercept __r(0)");
                        // Restore the host require before running its entry module,
                        // so module 0 executes exactly like in stock Discord.
                        _requireFunc = v;
                        try {
                            const result = v(0);
                            bootLog("Pikacord: minimal host entry ran");
                            return result;
                        } catch (e) {
                            const detail = e instanceof Error ? e.stack ?? `${e.name}: ${e.message}` : String(e);
                            bootLog("Pikacord: minimal host entry threw:\n" + detail);
                            throw e;
                        }
                    }
                    return v(a);
                };
            }
        }
    });

    bootLog("Pikacord: minimal loader hooks installed");
} else {
    bootLog("Pikacord: minimal loader late (window.__r already defined)");
}
