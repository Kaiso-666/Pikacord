import { Observable } from "@gullerya/object-observer";
import { awaitStorage } from "@lib/api/storage";
import { bootLog } from "@lib/utils/bootLog";
import { drainTranslations, redrawMessage } from "./inline";
import { patchMessageRows } from "./patches/rows";
import { patchReplyTranslation } from "./patches/replies";
import { patchMessageSheet } from "./patches/sheet";
import { translatePref } from "./preferences";

export { translatePref } from "./preferences";
export { LANGUAGES, getLanguage, languageLabel, sameLanguage } from "./languages";

function clearInlineTranslations() {
    for (const [messageId, translation] of drainTranslations()) {
        try { redrawMessage(translation.channelId, messageId); } catch { /* ignore */ }
    }
}

export async function initTranslate() {
    try {
        await awaitStorage(translatePref);
    } catch {
        bootLog("Pikacord: translate preferences not ready");
    }

    const unpatches: Array<() => unknown> = [];
    try { unpatches.push(patchMessageRows()); } catch (e) { bootLog("Pikacord: translate rows init failed:", e); }
    try { unpatches.push(patchReplyTranslation()); } catch (e) { bootLog("Pikacord: translate replies init failed:", e); }
    try { unpatches.push(patchMessageSheet()); } catch (e) { bootLog("Pikacord: translate sheet init failed:", e); }

    let stopDisabledWatch = () => { /* noop */ };
    try {
        const observer = () => {
            if (!translatePref.enabled) clearInlineTranslations();
        };
        Observable.observe(translatePref as any, observer);
        stopDisabledWatch = () => Observable.unobserve(translatePref as any, observer);
    } catch { /* storage isn't observable; toggling off just stops new translations */ }

    return () => {
        try { stopDisabledWatch(); } catch { /* ignore */ }
        try { clearInlineTranslations(); } catch { /* ignore */ }
        unpatches.forEach(unpatch => { try { unpatch(); } catch { /* ignore */ } });
    };
}
