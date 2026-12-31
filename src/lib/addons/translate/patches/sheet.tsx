import { Strings } from "@core/i18n";
import { findAssetId } from "@lib/api/assets";
import { before } from "@lib/api/patcher";
import { bootLog } from "@lib/utils/bootLog";
import { findInReactTree } from "@lib/utils";
import { showToast } from "@lib/ui/toasts";
import { findByPropsLazy } from "@metro";
import { ActionSheetRow } from "@metro/common/components";
import { translateText } from "../api";
import { formatTranslation, forgetTranslation, getTranslation, redrawMessage, setTranslation } from "../inline";
import { translatePref } from "../preferences";

const actionSheet = findByPropsLazy("openLazy", "hideActionSheet");
const SHEET_KEY = "MessageLongPressActionSheet";
const ROW_KEY = "pikacord-translate";

function isRow(node: any) {
    const props = node?.props;
    return !!props && typeof props.label === "string" && typeof props.onPress === "function";
}

function makeRow(message: any, channelId: string | undefined) {
    const messageId: string | undefined = message?.id;
    const content = typeof message?.content === "string" ? message.content as string : "";
    const shown = !!messageId && !!getTranslation(messageId);
    const icon = findAssetId("GlobeEarthIcon") ?? findAssetId("LanguageIcon") ?? findAssetId("ChatIcon");

    const onPress = () => {
        try { actionSheet.hideActionSheet(SHEET_KEY); } catch { }
        if (!messageId || !channelId) return;

        if (shown) {
            forgetTranslation(messageId);
            redrawMessage(channelId, messageId);
            return;
        }

        if (!content.trim()) return;

        const target = translatePref.defaultLanguage || "en";
        showToast(Strings.TRANSLATE_TRANSLATING);

        translateText(content, target, "auto").then(result => {
            const shownText = formatTranslation(content, result, translatePref.showLanguages);
            setTranslation(messageId, {
                channelId,
                original: content,
                shown: shownText,
                source: result.source,
                target: result.target,
            });

            if (!redrawMessage(channelId, messageId)) {
                forgetTranslation(messageId);
                showToast(Strings.TRANSLATE_FAILED);
            }
        }).catch(() => showToast(Strings.TRANSLATE_FAILED));
    };

    return <ActionSheetRow
        key={ROW_KEY}
        label={shown ? Strings.TRANSLATE_SHOW_ORIGINAL : Strings.TRANSLATE}
        icon={icon != null ? <ActionSheetRow.Icon source={icon} /> : undefined}
        onPress={onPress}
    />;
}

function augmentSheet(ret: any, props: any) {
    if (!ret || !translatePref.enabled) return ret;

    const message = props?.message;
    if (!message?.id || typeof message?.content !== "string" || !message.content.trim()) return ret;

    const channelId: string | undefined = message.channel_id ?? props?.channel?.id;

    const group = findInReactTree(ret, (node: any) => {
        if (!node || Array.isArray(node)) return false;
        const groupProps = node.props;
        if (!groupProps || Array.isArray(groupProps)) return false;

        const typeName = node.type?.displayName ?? node.type?.name ?? node.type?.render?.name;
        if (typeName === "ActionSheetRowGroup") return true;

        return typeof groupProps.hasIcons === "boolean"
            && Array.isArray(groupProps.children)
            && groupProps.children.some(isRow);
    });

    const rows = group?.props?.children;
    if (!Array.isArray(rows)) return ret;
    if (rows.some((row: any) => row?.key === ROW_KEY)) return ret;

    rows.splice(Math.min(1, rows.length), 0, makeRow(message, channelId));
    return ret;
}

function wrapComponent(Original: any) {
    if (typeof Original !== "function" || Original.prototype?.isReactComponent || Original.__pikacordTranslate) {
        return Original;
    }

    function PikacordTranslateSheet(props: any) {
        const ret = Original(props);
        try {
            return augmentSheet(ret, props);
        } catch {
            return ret;
        }
    }

    (PikacordTranslateSheet as any).__pikacordTranslate = true;
    return PikacordTranslateSheet;
}

/** Adds a Translate / Show original row to the message long-press action sheet. */
export function patchMessageSheet(): () => void {
    try {
        const unpatch = before("openLazy", actionSheet, (args: any[]) => {
            try {
                const [sheet, key] = args;
                if (key !== SHEET_KEY) return;

                if (typeof sheet?.then === "function") {
                    args[0] = Promise.resolve(sheet).then((mod: any) => {
                        const Original = mod?.default;
                        const Wrapped = wrapComponent(Original);
                        return Wrapped === Original ? mod : { ...mod, default: Wrapped };
                    });
                } else if (typeof sheet === "function") {
                    const original = sheet;
                    args[0] = () => {
                        const res = original();
                        const upgrade = (mod: any) => {
                            if (!mod) return mod;
                            const Original = mod?.default;
                            const Wrapped = wrapComponent(Original);
                            return Wrapped === Original ? mod : { ...mod, default: Wrapped };
                        };
                        if (res && typeof res.then === "function") return res.then(upgrade);
                        if (typeof res === "function") return wrapComponent(res);
                        return upgrade(res);
                    };
                }
            } catch (e) {
                bootLog("Pikacord: translate sheet wrap failed:", e);
            }
        });

        return () => { try { unpatch(); } catch { } };
    } catch (e) {
        bootLog("Pikacord: translate sheet patch failed:", e);
        return () => { };
    }
}
