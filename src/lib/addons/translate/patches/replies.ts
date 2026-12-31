import { instead } from "@lib/api/patcher";
import { bootLog } from "@lib/utils/bootLog";
import { findByProps, findByStoreNameLazy } from "@metro";
import { sameLanguage } from "../languages";
import { cacheLanguage, getCachedLanguage, getTranslation } from "../inline";
import { translateText } from "../api";
import { translatePref } from "../preferences";

const MessageStore = findByStoreNameLazy("MessageStore") as any;

async function translateReply(channelId: string, message: any, reference: any, args: any[]) {
    const refChannelId: string = reference.channel_id ?? channelId;
    const refMessageId: string = reference.message_id;
    const referenced = MessageStore?.getMessage?.(refChannelId, refMessageId);
    const referencedContent = typeof referenced?.content === "string" ? referenced.content as string : "";
    if (!referencedContent.trim()) return args;

    const defaultLanguage = translatePref.defaultLanguage || "en";
    let theirLanguage = getCachedLanguage(refMessageId, referencedContent) ?? getTranslation(refMessageId)?.source;

    if (!theirLanguage) {
        const probe = await translateText(referencedContent, defaultLanguage, "auto");
        theirLanguage = probe.source;
        cacheLanguage(refMessageId, referencedContent, theirLanguage);
    }

    if (!theirLanguage || theirLanguage === "auto" || sameLanguage(theirLanguage, defaultLanguage)) return args;

    const content = message.content as string;
    const result = await translateText(content, theirLanguage, defaultLanguage);
    const translated = result.text.trim();
    if (!translated || translated === content.trim()) return args;

    const nextArgs = args.slice();
    nextArgs[1] = { ...message, content: translated };
    return nextArgs;
}

/**
 * When the user replies, translates the outgoing message from their Default Language
 * into the language of the message being replied to. Any failure sends the original text.
 */
export function patchReplyTranslation(): () => void {
    let MessageActions: any;
    try {
        MessageActions = findByProps("sendMessage", "editMessage", "receiveMessage")
            ?? findByProps("sendMessage", "editMessage")
            ?? findByProps("sendMessage", "receiveMessage");
    } catch {
        MessageActions = undefined;
    }

    if (!MessageActions || typeof MessageActions.sendMessage !== "function") {
        bootLog("Pikacord: translate skipped outgoing replies (message actions not found)");
        return () => { };
    }

    try {
        return instead("sendMessage", MessageActions, function (this: any, args: any[], orig: Function) {
            const self = this;
            try {
                if (!translatePref.enabled || !translatePref.autoTranslateReplies) return orig.apply(self, args);

                const channelId: string = args[0];
                const message = args[1];
                const options = args[3];
                const reference = options?.messageReference ?? message?.messageReference;
                const content = typeof message?.content === "string" ? message.content as string : "";

                if (!reference?.message_id || !content.trim() || content.trim().startsWith("/")) {
                    return orig.apply(self, args);
                }

                return translateReply(channelId, message, reference, args).then(
                    nextArgs => orig.apply(self, nextArgs),
                    () => orig.apply(self, args)
                );
            } catch {
                return orig.apply(self, args);
            }
        });
    } catch (e) {
        bootLog("Pikacord: translate sendMessage patch failed:", e);
        return () => { };
    }
}
