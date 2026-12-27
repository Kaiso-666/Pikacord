import { awaitStorage, createMMKVBackend, createStorage, wrapSync } from "@core/vendetta/storage";
import { dismissAlert, openAlert } from "@lib/ui/alerts";
import { safeFetch } from "@lib/utils";
import { bootLog } from "@lib/utils/bootLog";
import { SUPPORT_INVITE, SUPPORT_INVITE_CODE } from "@lib/utils/constants";
import { url } from "@metro/common";
import { AlertActionButton, AlertActions, AlertModal } from "@metro/common/components";
import { findByProps, findByStoreName } from "@metro/wrappers";
import { Linking } from "react-native";

// Every cold start: if the user is not in the support server yet, show Discord's
// own alert dialog. A server-side invite lookup yields the guild id; membership is
// read from GuildStore.
const supportStore = wrapSync(createStorage<{ guildId?: string }>(createMMKVBackend("PIKACORD_SUPPORT")));
const ALERT_KEY = "pikacord-support-server";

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

function joinSupportServer() {
    try {
        dismissAlert(ALERT_KEY);
    } catch { /* already closed */ }

    // Discord's own link handler opens its native invite flow; falls back to the system.
    try {
        url.handleSupportedURL(SUPPORT_INVITE);
    } catch (e: any) {
        bootLog("Pikacord: invite open failed:", e?.message ?? String(e));
        Linking.openURL(SUPPORT_INVITE).catch(() => {});
    }
}

function SupportPrompt() {
    return (
        <AlertModal
            title="Join the Pikacord server"
            content="Install help, plugin tips, new builds and bug reports all live in the official support server."
            actions={
                <AlertActions>
                    <AlertActionButton text="Join server" variant="primary" onPress={joinSupportServer} />
                    <AlertActionButton text="Not now" variant="secondary" />
                </AlertActions>
            }
        />
    );
}

function showPrompt() {
    prompted = true;
    try {
        openAlert(ALERT_KEY, <SupportPrompt />);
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
