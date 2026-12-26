import { findByPropsLazy } from "@metro/wrappers";
import { View } from "react-native";

const tokens = findByPropsLazy("unsafe_rawColors", "colors");

/**
 * Stand-in for Discord's `Card`. On 358.15 that component calls `new Animated.Value(undefined)`
 * when rendered from our custom pages/alerts, which throws
 * "AnimatedValue: Attempting to set value to undefined" and gray-screens the app.
 * A plain themed View is enough for every Pikacord screen.
 */
export default function Card({ children, style, border, ...rest }: any) {
    const colors: any = (tokens as any).colors ?? {};
    const bg = colors.CARD_BACKGROUND_DEFAULT ?? colors.BACKGROUND_SURFACE_HIGH ?? colors.BACKGROUND_SECONDARY_ALT ?? colors.BACKGROUND_SECONDARY ?? "#2e3036";
    const borderColor = colors.BORDER_SUBTLE ?? colors.BORDER_FAINT ?? colors.BACKGROUND_MODIFIER_ACCENT ?? "#3f4147";
    return (
        <View
            {...rest}
            style={[
                {
                    backgroundColor: bg,
                    borderRadius: 12,
                    padding: 12,
                    overflow: "hidden",
                    ...(border ? { borderWidth: 1, borderColor } : null),
                },
                style,
            ]}
        >
            {children}
        </View>
    );
}
