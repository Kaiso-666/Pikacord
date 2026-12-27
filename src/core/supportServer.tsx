import PikacordIcon from "@assets/icons/pikacord.png";
import { awaitStorage, createMMKVBackend, createStorage, wrapSync } from "@core/vendetta/storage";
import { dismissAlert, openAlert } from "@lib/ui/alerts";
import { safeFetch } from "@lib/utils";
import { bootLog } from "@lib/utils/bootLog";
import { SUPPORT_INVITE, SUPPORT_INVITE_CODE } from "@lib/utils/constants";
import { findByProps, findByPropsLazy, findByStoreName } from "@metro/wrappers";
import { Linking, Image, Text, TouchableOpacity, View } from "react-native";

// Every cold start: if the user is not in the support server yet, show a floating invite card
// (built on Discord's alert layer). A server-side invite lookup yields the guild id; membership
// is read from GuildStore.
const supportStore = wrapSync(createStorage<{ guildId?: string }>(createMMKVBackend("PIKACORD_SUPPORT")));
const ALERT_KEY = "pikacord-support-server";
const BRAND_YELLOW = "#FFD93B";
const BRAND_INK = "#14130E";

let prompted = false;
let timer: ReturnType<typeof setInterval> | undefined;
let attempts = 0;

async function resolveGuildId(): Promise<string | undefined> {
    if (supportStore.guildId) return supportStore.guildId;
    try {
        const res = await safeFetch(`https://discord.com/api/v10/invites/${SUPPORT_INVITE_CODE}?with_counts=false`, { cache: "no-store" });
        const data: any = await res.json();
        const id = data?.guild?.id;
        if (typeof id === "string" && /^\d+$/.test(id)) {
            supportStore.guildId = id;
            return id;
        }
    } catch { /* offline; try again next boot */ }
    return undefined;
}

/** true = joined, false = store loaded without the server, undefined = not ready. */
function membership(guildId: string): boolean | undefined {
    try {
        const store: any = findByStoreName("GuildStore");
        if (!store) return undefined;
        if (typeof store.getGuild === "function" && store.getGuild(guildId)) return true;
        if (typeof store.getGuilds === "function") {
            const guilds = store.getGuilds();
            const list: any[] = Array.isArray(guilds) ? guilds : Object.values(guilds ?? {});
            if (list.some((g: any) => g?.id === guildId)) return true;
            // Only trust a missing entry once the store actually holds the user's guilds.
            if (list.length > 0) return false;
        }
        if (typeof store.getGuildIds === "function") {
            const ids = store.getGuildIds();
            if (Array.isArray(ids) && ids.length > 0) return ids.includes(guildId);
        }
    } catch { /* store not ready */ }
    return undefined;
}

function alertsReady(): boolean {
    try {
        return !!findByProps("openAlert", "dismissAlert");
    } catch {
        return false;
    }
}

function SupportServerCard({ onClose }: { onClose(): void }) {
    const tokens: any = findByPropsLazy("unsafe_rawColors", "colors") as any;
    const colors: any = tokens?.colors ?? {};
    const cardBg = colors.MOBILE_ALERT_BACKGROUND ?? colors.CARD_BACKGROUND_DEFAULT ?? colors.BACKGROUND_SURFACE_HIGH ?? "#313338";
    const titleColor = colors.TEXT_STRONG ?? colors.TEXT_DEFAULT ?? "#F2F3F5";
    const bodyColor = colors.TEXT_SUBTLE ?? colors.TEXT_MUTED ?? colors.TEXT_DEFAULT ?? "#B5BAC1";

    const join = () => {
        onClose();
        Linking.openURL(SUPPORT_INVITE).catch((e: any) => bootLog("Pikacord: invite open failed:", e?.message ?? String(e)));
    };

    return (
        <View style={{ width: 312, maxWidth: "92%", borderRadius: 20, backgroundColor: cardBg, paddingHorizontal: 22, paddingTop: 26, paddingBottom: 20, alignItems: "center" }}>
            <TouchableOpacity
                onPress={onClose}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={{ position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.10)", alignItems: "center", justifyContent: "center", zIndex: 2 }}
            >
                <Text style={{ color: bodyColor, fontSize: 15, fontWeight: "700", lineHeight: 18, marginTop: -1 }}>{"\u2715"}</Text>
            </TouchableOpacity>

            <View style={{ width: 76, height: 76, borderRadius: 22, backgroundColor: BRAND_YELLOW, alignItems: "center", justifyContent: "center" }}>
                <Image source={{ uri: PikacordIcon }} style={{ width: 58, height: 58, tintColor: BRAND_INK }} resizeMode="contain" />
            </View>

            <Text style={{ color: titleColor, fontSize: 20, fontWeight: "800", textAlign: "center", marginTop: 18 }}>
                Join the Pikacord server
            </Text>

            <Text style={{ color: bodyColor, fontSize: 14, lineHeight: 20, textAlign: "center", marginTop: 10 }}>
                Install help, plugin tips, new build announcements and bug reports all happen in the official support server. One tap and you are in — the invite opens right in Discord.
            </Text>

            <TouchableOpacity
                onPress={join}
                activeOpacity={0.85}
                style={{ alignSelf: "stretch", height: 50, borderRadius: 14, backgroundColor: BRAND_YELLOW, alignItems: "center", justifyContent: "center", marginTop: 22 }}
            >
                <Text style={{ color: BRAND_INK, fontSize: 16, fontWeight: "800" }}>Join support server</Text>
            </TouchableOpacity>
        </View>
    );
}

function showPrompt() {
    prompted = true;
    try {
        openAlert(ALERT_KEY, <SupportServerCard onClose={() => dismissAlert(ALERT_KEY)} />);
        bootLog("Pikacord: support server prompt shown");
    } catch (e: any) {
        prompted = false;
        bootLog("Pikacord: support prompt failed:", e?.message ?? String(e));
    }
}

async function checkOnce() {
    attempts++;
    if (prompted) return;

    if (!alertsReady()) {
        if (attempts > 10) stop();
        return;
    }

    const guildId = await resolveGuildId();
    if (!guildId) {
        // Can't tell yet (offline first run); stop polling but don't prompt blindly.
        if (attempts > 10) stop();
        return;
    }

    const joined = membership(guildId);
    if (joined === true) {
        stop();
        return;
    }
    if (joined === false || attempts >= 8) {
        // 8 attempts x 2s: guild list had time to load; an empty account still gets the prompt.
        stop();
        showPrompt();
    }
}

function stop() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
}

export function scheduleSupportPrompt() {
    Promise.resolve(awaitStorage(supportStore)).catch(() => {}).then(() => {
        stop();
        attempts = 0;
        timer = setInterval(() => { void checkOnce().catch(() => {}); }, 2000);
        void checkOnce().catch(() => {});
    });
}
