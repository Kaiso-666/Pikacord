import patchErrorBoundary from "@core/debug/patches/patchErrorBoundary";
import initFixes from "@core/fixes";
import { initFetchI18nStrings } from "@core/i18n";
import { initManagerBridge } from "@core/manager/bridge";
import { scheduleSupportPrompt } from "@core/supportServer";
import initSettings from "@core/ui/settings";
import { initVendettaObject } from "@core/vendetta/api";
import { VdPluginManager } from "@core/vendetta/plugins";
import { updateFonts } from "@lib/addons/fonts";
import { initPlugins, updatePlugins } from "@lib/addons/plugins";
import { initThemes } from "@lib/addons/themes";
import { initTranslate } from "@lib/addons/translate";
import { patchCommands } from "@lib/api/commands";
import { patchLogHook } from "@lib/api/debug";
import { injectFluxInterceptor } from "@lib/api/flux";
import { patchJsx } from "@lib/api/react/jsx";
import { patchToasts } from "@lib/ui/toasts";
import { bootLog } from "@lib/utils/bootLog";
import { logger } from "@lib/utils/logger";
import { patchSettings } from "@ui/settings";

import * as lib from "./lib";

const initSteps: Array<[string, () => unknown]> = [
    ["themes", initThemes],
    ["translate", initTranslate],
    ["flux", injectFluxInterceptor],
    ["settings patches", patchSettings],
    ["log hook", patchLogHook],
    ["commands", patchCommands],
    ["jsx", patchJsx],
    ["vendetta api", initVendettaObject],
    ["i18n", initFetchI18nStrings],
    ["settings ui", initSettings],
    ["fixes", initFixes],
    ["error boundary", patchErrorBoundary],
    ["toasts", patchToasts],
    ["plugins", updatePlugins]
];

export default async () => {
    const initStart = Date.now();
    bootLog("Pikacord: core init starting");

    // Load everything in parallel
    await Promise.all(initSteps.map(async ([name, fn]) => {
        const stepStart = Date.now();
        try {
            const result = await fn();
            bootLog(`Pikacord: init "${name}" done in ${Date.now() - stepStart}ms`);
            return result;
        } catch (e) {
            bootLog(`Pikacord: init "${name}" FAILED after ${Date.now() - stepStart}ms:`, e instanceof Error ? e.stack : e);
            throw e;
        }
    })).then(
        // Push them all to unloader
        u => u.forEach(f => f && lib.unload.push(f))
    );

    bootLog(`Pikacord: core init done in ${Date.now() - initStart}ms`);

    // Assign window object
    window.bunny = lib;

    // Once done, load Vendetta plugins
    const vendettaReady = VdPluginManager.initPlugins()
        .then(u => lib.unload.push(u))
        .catch(() => alert("Failed to initialize Vendetta plugins"));

    // And then, load Pikacord plugins
    const bunnyReady = initPlugins();

    // PikacordManager bridge: applies queued plugin/settings changes, then keeps state in sync.
    Promise.allSettled([vendettaReady, bunnyReady])
        .then(() => initManagerBridge())
        .then(u => u && lib.unload.push(u))
        .catch(e => bootLog("Pikacord: manager bridge failed:", e instanceof Error ? e.stack : e));

    // Ask to join the support server on every cold start until the user is in it.
    scheduleSupportPrompt();

    // Update the fonts
    updateFonts();

    // We good :)
    logger.log("Pikacord is ready!");
};
