import { getMetroCache, indexBlacklistFlag, indexExportsFlags } from "@metro/internals/caches";
import { Metro } from "@metro/types";

import { ModuleFlags, ModulesMapInternal } from "./enums";

const { before, instead } = require("spitroast");

import { bootLog } from "@lib/utils/bootLog";
import { makeNonce } from "@lib/utils/nonce";

export const metroModules: Metro.ModuleList = window.modules;
// Since modules registry is now a Map, the id is now strictly a number
// Making the codebase to adapt to this change would be more ideal, though
const metroRequire = (id: number | string) => window.__r(+id);

// eslint-disable-next-line func-call-spacing
const moduleSubscriptions = new Map<number, Set<() => void>>();
type ModuleHook = (moduleExports: any, id: number) => void;
const moduleHooks = new Set<ModuleHook>();
const blacklistedIds = new Set<number>();
const noopHandler = () => undefined;
const functionToString = Function.prototype.toString;

const patchedMessageSenders = new WeakSet<Function>();
let nonceInjectLogs = 0;

// Discord 2025+ silently drops messages sent from mods that don't carry a `nonce`
// in sendMessage's 4th argument. Old plugins and slash-command handlers call
// sendMessage(channelId, message) with 2/3 arguments, so fill the nonce in.
// Accept optional moduleId for diagnostics; may be undefined during early boot.
function patchMessageSender(target: any, moduleId?: number) {
    if (!target || typeof target.sendMessage !== "function") return;
    const original = target.sendMessage;
    if (patchedMessageSenders.has(original)) return;

    // Only touch Discord's message-sending module (has companion message actions),
    // not any unrelated module that happens to export a sendMessage function.
    // Truthy check matches findByProps (plugins find this module with findByProps("sendMessage","receiveMessage")).
    const looksLikeMessageSender = !!(target.receiveMessage
        || target.sendBotMessage
        || target.sendClydeError
        || target.sendMessageWithEmbeds
        || target.closeChannel);
    if (!looksLikeMessageSender) {
        try {
            const keys = Object.keys(target).slice(0, 20).join(", ");
            bootLog(`Pikacord: sendMessage wrapper skipped module id=${moduleId ?? "unknown"}: no companion props. keys: ${keys}`);
        } catch { }
        return;
    }

    const patched = function (this: any, ...args: any[]) {
        const extra = args[3];
        let injected = false;
        if (args.length < 4 || extra == null || typeof extra !== "object" || extra.nonce == null) {
            const existing = typeof extra === "object" && extra ? { ...extra } : {};
            args[3] = {
                ...existing,
                nonce: makeNonce(),
            };
            injected = true;
            // Plugin sends are rare; throttle so a nonce-less Discord path can't flood the log.
            if (++nonceInjectLogs <= 10 || nonceInjectLogs % 100 === 0) {
                try {
                    const content = typeof args[1]?.content === "string" ? args[1].content.slice(0, 40) : "";
                    bootLog(`Pikacord: nonce injected into sendMessage id=${moduleId ?? "unknown"}, channel=${args[0]}, argsLength=${args.length}, nonce=${args[3].nonce}, content="${content}"`);
                } catch { }
            }
        }
        try {
            const result = original.apply(this, args);
            if (result && typeof result.catch === "function") {
                result.catch(err => {
                    try {
                        bootLog(`Pikacord: sendMessage rejected id=${moduleId ?? "unknown"}:`, err?.message ?? String(err));
                    } catch { }
                });
                if (injected && typeof result.then === "function") {
                    result.then((v: any) => {
                        try {
                            bootLog(`Pikacord: sendMessage resolved id=${moduleId ?? "unknown"}, value=${v == null ? String(v) : typeof v === "object" ? JSON.stringify(v).slice(0, 200) : String(v)}`);
                        } catch { }
                    }, () => { });
                }
            }
            return result;
        } catch (err) {
            try {
                bootLog(`Pikacord: sendMessage threw id=${moduleId ?? "unknown"}:`, (err as any)?.message ?? String(err));
            } catch { }
            throw err;
        }
    };

    // Handle property descriptor: non-writable but configurable props need defineProperty.
    try {
        const desc = Object.getOwnPropertyDescriptor(target, "sendMessage");
        if (desc && !desc.writable && !desc.set) {
            if (!desc.configurable) {
                bootLog(`Pikacord: sendMessage not patchable (non-configurable) id=${moduleId ?? "unknown"}`);
                return;
            }
            Object.defineProperty(target, "sendMessage", {
                value: patched,
                writable: true,
                configurable: true,
                enumerable: desc.enumerable !== false,
            });
        } else {
            target.sendMessage = patched;
        }
        if (target.sendMessage === patched) {
            patchedMessageSenders.add(patched);
            bootLog(`Pikacord: wrapped sendMessage id=${moduleId ?? "unknown"}`);
        }
    } catch (err) {
        try {
            bootLog(`Pikacord: wrapping sendMessage failed id=${moduleId ?? "unknown"}:`, (err as any)?.message ?? String(err));
        } catch { }
    }
}

function patchMessageSenderExports(moduleExports: any, id: number) {
    if (!moduleExports || (typeof moduleExports !== "object" && typeof moduleExports !== "function")) return;
    patchMessageSender(moduleExports, id);
    if (moduleExports.default && moduleExports.default !== moduleExports) patchMessageSender(moduleExports.default, id);
}

let patchedInspectSource = false;
let patchedImportTracker = false;
let patchedNativeComponentRegistry = false;
let _importingModuleId: number = -1;

for (const key in metroModules) {
    const id = Number(key);
    const metroModule = metroModules[id];

    const cache = getMetroCache().flagsIndex[id];
    if (cache & ModuleFlags.BLACKLISTED) {
        blacklistModule(id);
        continue;
    }

    if (metroModule!.factory) {
        instead("factory", metroModule, ((args: Parameters<Metro.FactoryFn>, origFunc: Metro.FactoryFn) => {
            const originalImportingId = _importingModuleId;
            _importingModuleId = id;

            const { 1: metroRequire, 4: moduleObject } = args;

            args[2 /* metroImportDefault */] = id => {
                const exps = metroRequire(id);
                return exps && exps.__esModule ? exps.default : exps;
            };

            args[3 /* metroImportAll */] = id => {
                const exps = metroRequire(id);
                if (exps && exps.__esModule) return exps;

                const importAll: Record<string, any> = {};
                if (exps) Object.assign(importAll, exps);
                importAll.default = exps;
                return importAll;
            };

            origFunc(...args);
            if (!isBadExports(moduleObject.exports)) {
                onModuleRequire(moduleObject.exports, id);
            } else {
                blacklistModule(id);
            }

            _importingModuleId = originalImportingId;
        }) as any); // If only spitroast had better types
    }
}

/** Makes the module associated with the specified ID non-enumberable. */
function blacklistModule(id: number) {
    Object.defineProperty(metroModules, id, { enumerable: false });
    blacklistedIds.add(id);
    indexBlacklistFlag(Number(id));
}

function isBadExports(exports: any) {
    return !exports
        || exports === window
        || exports["<!@ pylix was here :fuyusquish: !@>"] === null
        || (exports.__proto__ === Object.prototype && Reflect.ownKeys(exports).length === 0)
        || (exports.default?.[Symbol.toStringTag] === "IntlMessagesProxy");
}

function onModuleRequire(moduleExports: any, id: Metro.ModuleID) {
    indexExportsFlags(id, moduleExports);
    patchMessageSenderExports(moduleExports, id);

    // Temporary
    moduleExports.initSentry &&= () => undefined;
    if (moduleExports.default?.track && moduleExports.default.trackMaker)
        moduleExports.default.track = () => Promise.resolve();

    if (moduleExports.registerAsset) {
        require("@lib/api/assets/patches").patchAssets(moduleExports);
    }

    // There are modules registering the same native component
    if (!patchedNativeComponentRegistry && ["customBubblingEventTypes", "customDirectEventTypes", "register", "get"].every(x => moduleExports[x])) {
        instead("register", moduleExports, ([name, cb]: any, origFunc: any) => {
            try {
                return origFunc(name, cb);
            } catch {
                return name;
            }
        });

        patchedNativeComponentRegistry = true;
    }


    // Hook DeveloperExperimentStore
    if (moduleExports?.default?.constructor?.displayName === "DeveloperExperimentStore") {
        moduleExports.default = new Proxy(moduleExports.default, {
            get(target, property, receiver) {
                if (property === "isDeveloper") {
                    // Hopefully won't explode accessing it here :3
                    const { settings } = require("@lib/api/settings");
                    return settings.enableDiscordDeveloperSettings ?? false;
                }

                return Reflect.get(target, property, receiver);
            }
        });
    }

    if (!patchedImportTracker && moduleExports.fileFinishedImporting) {
        before("fileFinishedImporting", moduleExports, ([filePath]: [string]) => {
            if (_importingModuleId === -1 || !filePath) return;
            metroModules[_importingModuleId]!.__filePath = filePath;
        });
        patchedImportTracker = true;
    }

    // Funny infinity recursion caused by a race condition
    if (!patchedInspectSource && window["__core-js_shared__"]) {
        const inspect = (f: unknown) => typeof f === "function" && functionToString.apply(f, []);
        window["__core-js_shared__"].inspectSource = inspect;
        patchedInspectSource = true;
    }

    //
    if (moduleExports.findHostInstance_DEPRECATED) {
        const prevExports = metroModules[id - 1]?.publicModule.exports;
        const inc = prevExports.default?.reactProfilingEnabled ? 1 : -1;
        if (!metroModules[id + inc]?.isInitialized) {
            blacklistModule(id + inc);
        }
    }

    // Hindi timestamps moment
    if (moduleExports.isMoment) {
        instead("defineLocale", moduleExports, (args: [string], orig: (lcl: string) => string) => {
            const origLocale = moduleExports.locale();
            orig(...args);
            moduleExports.locale(origLocale);
        });
    }

    if (moduleHooks.size) {
        for (const hook of moduleHooks) {
            try { hook(moduleExports, Number(id)); } catch { /* hook must not break module init */ }
        }
    }

    const subs = moduleSubscriptions.get(Number(id));
    if (subs) {
        subs.forEach(s => s());
        moduleSubscriptions.delete(Number(id));
    }
}

export function getImportingModuleId() {
    return _importingModuleId;
}

export function addModuleHook(hook: ModuleHook): () => void {
    moduleHooks.add(hook);
    return () => moduleHooks.delete(hook);
}

export function subscribeModule(id: number, cb: () => void): () => void {
    const subs = moduleSubscriptions.get(id) ?? new Set();

    subs.add(cb);
    moduleSubscriptions.set(id, subs);

    return () => subs.delete(cb);
}

export function requireModule(id: Metro.ModuleID) {
    if (!metroModules[0]?.isInitialized) metroRequire(0);
    if (blacklistedIds.has(id)) return undefined;

    if (Number(id) === -1) return require("@metro/polyfills/redesign");

    if (metroModules[id]?.isInitialized && !metroModules[id]?.hasError) {
        return metroRequire(id);
    }

    // Disable Internal RN error reporting logic
    const originalHandler = ErrorUtils.getGlobalHandler();
    ErrorUtils.setGlobalHandler(noopHandler);

    let moduleExports;
    try {
        moduleExports = metroRequire(id);
    } catch {
        blacklistModule(id);
        moduleExports = undefined;
    }

    // Done initializing! Now, revert our hacks
    ErrorUtils.setGlobalHandler(originalHandler);

    return moduleExports;
}

export function* getModules(uniq: string, all = false) {
    yield [-1, require("@metro/polyfills/redesign")];

    let cache = getMetroCache().findIndex[uniq];
    if (all && !cache?.[`_${ModulesMapInternal.FULL_LOOKUP}`]) cache = undefined;
    if (cache?.[`_${ModulesMapInternal.NOT_FOUND}`]) return;

    for (const id in cache) {
        if (id[0] === "_") continue;
        const exports = requireModule(Number(id));
        if (isBadExports(exports)) continue;
        yield [id, exports];
    }

    for (const id in metroModules) {
        const exports = requireModule(Number(id));
        if (isBadExports(exports)) continue;
        yield [id, exports];
    }
}

export function* getCachedPolyfillModules(name: string) {
    const cache = getMetroCache().polyfillIndex[name]!;

    for (const id in cache) {
        const exports = requireModule(Number(id));
        if (isBadExports(exports)) continue;
        yield [id, exports];
    }

    if (!cache[`_${ModulesMapInternal.FULL_LOOKUP}`]) {
        for (const id in metroModules) {
            const exports = requireModule(Number(id));
            if (isBadExports(exports)) continue;
            yield [id, exports];
        }
    }
}
