import { colorsPref } from "@lib/addons/themes/colors/preferences";
import { getTranslucentOverlayColor } from "@lib/addons/themes/colors/translucent";
import { _colorRef } from "@lib/addons/themes/colors/updater";
import { after } from "@lib/api/patcher";
import { useObservable } from "@lib/api/storage";
import { findInReactTree } from "@lib/utils";
import { findByDisplayNameLazy, findByProps } from "@metro";
import chroma from "chroma-js";
import { ImageBackground, StyleSheet } from "react-native";
import { logger } from "@lib/utils/logger";

const MessagesModule = findByDisplayNameLazy("MessagesConnected", false);
const tokenReference = findByProps("SemanticColor");

// The chat node's own backgroundColor comes from a Discord surface token whose value is
// opaque after legacy mapping; resolve the real chat surface token through our resolver
// so translucent theme colors (e.g. ClearVision's CHAT_BACKGROUND #00000099) dim the image.
function resolveChatSurfaceColor(fallback: string): string {
    try {
        const token = tokenReference?.default?.colors?.BACKGROUND_BASE_LOWER;
        const resolver = tokenReference?.default?.meta ?? tokenReference?.default?.internal;
        if (token && typeof resolver?.resolveSemanticColor === "function") {
            const color = resolver.resolveSemanticColor(_colorRef.key, token);
            if (typeof color === "string") return color;
        }
    } catch { /* fall back to the node's own color */ }
    return fallback;
}

function ThemeBackground({ children }: { children: React.ReactNode; }) {
    useObservable([colorsPref]);

    // Translucent UI draws the blurred background globally via Discord's gradient pipeline.
    if (colorsPref.translucentUi
        || !_colorRef.current
        || colorsPref.customBackground === "hidden"
        || !_colorRef.current.background?.url
        || _colorRef.current.background?.blur && (typeof _colorRef.current.background?.blur !== "number")
    ) {
        return children;
    }

    return <ImageBackground
        style={{ flex: 1, height: "100%" }}
        source={{ uri: _colorRef.current.background?.url }}
        blurRadius={_colorRef.current.background?.blur}
    >
        {children}
    </ImageBackground>;
}

export default function patchChatBackground() {
    try {
        const patch = (_: any, ret: any) => {
            if (!_colorRef.current || !_colorRef.current.background?.url) return;

            const messagesComponent = findInReactTree(
                ret,
                x => x && "HACK_fixModalInteraction" in x.props && x?.props?.style
            );

            if (messagesComponent) {
                const flattened = StyleSheet.flatten(messagesComponent.props.style);
                const base = resolveChatSurfaceColor(flattened.backgroundColor || "black");
                const baseAlpha = chroma(base).alpha();
                const imageOpacity = _colorRef.current.background?.opacity ?? 1;
                // Themes like ClearVision tint the chat with a translucent token
                // (CHAT_BACKGROUND #00000099) so the image shows through dimmed. Keep that
                // alpha instead of forcing it to 0; opaque themes still use image opacity.
                const alpha = baseAlpha < 1
                    ? 1 - (1 - baseAlpha) * imageOpacity
                    : 1 - imageOpacity;
                // With Translucent UI the chat surface follows the translucency slider.
                const backgroundColor = getTranslucentOverlayColor() ?? chroma(base).alpha(alpha).hex();

                messagesComponent.props.style = StyleSheet.flatten([
                    messagesComponent.props.style,
                    { backgroundColor }
                ]);
            }

            return <ThemeBackground>{ret}</ThemeBackground>;
        }
        
        const patches = [
            typeof MessagesModule.default === "function"
                ? after("default", MessagesModule, patch)
                : after("render", MessagesModule.default, patch)
        ];

        return () => patches.forEach(x => x());
    } catch (e) {
        logger.error("Failed to patch chat background.", e);
        return () => { };
    }
}