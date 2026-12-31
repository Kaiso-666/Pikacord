import { after, instead } from "@lib/api/patcher";
import { bootLog } from "@lib/utils/bootLog";
import { findByFilePath } from "@metro";
import { forgetTranslation, getTranslation, handleRender } from "../inline";

const MESSAGE_ROW = 1;
const CHANGE_NOOP = 0;
const CHANGE_UPDATE = 2;

function withContent(message: any, content: string) {
    if (typeof message?.set === "function") return message.set("content", content);
    return Object.assign(Object.create(Object.getPrototypeOf(message)), message, { content });
}

/**
 * Discord 35x+ renders chat in a native list. Rows are JSON built by RowManager.generate,
 * so translated text is drawn by regenerating the message row with modified content.
 */
export function patchMessageRows(): () => void {
    const unpatches: Array<() => unknown> = [];

    try {
        // modules/messages/native/renderer/RowGenerator.tsx
        const RowManager = findByFilePath("modules/messages/native/renderer/RowGenerator.tsx", true);
        if (RowManager?.prototype?.generate) {
            let regenerating = false;

            unpatches.push(instead("generate", RowManager.prototype, function (this: any, args: any[], orig: Function) {
                const row = orig.apply(this, args);

                try {
                    const input = args[0];
                    const messageId: string | undefined = row?.message?.id;
                    const translation = messageId && row?.type === MESSAGE_ROW ? getTranslation(messageId) : undefined;
                    if (!translation || regenerating || !input?.message) return row;

                    if (input.message.content !== translation.original) {
                        // Message was edited since it was translated
                        forgetTranslation(messageId!);
                        return row;
                    }

                    const translatedMessage = withContent(input.message, translation.shown);
                    if (!translatedMessage) return row;

                    regenerating = true;
                    try {
                        const altRow = orig.call(this, { ...input, message: translatedMessage });
                        if (Array.isArray(altRow?.message?.content)) row.message.content = altRow.message.content;
                    } finally {
                        regenerating = false;
                    }
                } catch {
                    // Fall back to the untranslated row
                }

                return row;
            }));
        } else {
            bootLog("Pikacord: translate skipped RowManager (RowGenerator.tsx not found)");
        }
    } catch (e) {
        bootLog("Pikacord: translate RowManager patch failed:", e);
    }

    try {
        // modules/messages/native/renderer/ChatManager.tsx
        const ChatManager = findByFilePath("modules/messages/native/renderer/ChatManager.tsx", true);
        if (ChatManager?.prototype?.determineChangeType) {
            unpatches.push(after("determineChangeType", ChatManager.prototype, (args: any[], ret: any) => {
                const messageId: string | undefined = args[0]?.message?.id;
                if (messageId && ret === CHANGE_NOOP && handleRender(messageId)) return CHANGE_UPDATE;
                return ret;
            }));
        } else {
            bootLog("Pikacord: translate skipped ChatManager (ChatManager.tsx not found)");
        }
    } catch (e) {
        bootLog("Pikacord: translate ChatManager patch failed:", e);
    }

    return () => unpatches.forEach(u => u());
}
