import { VdPluginManager, VendettaPlugin } from "@core/vendetta/plugins";
import { useProxy } from "@core/vendetta/storage";
import { findAssetId } from "@lib/api/assets";
import { showToast } from "@lib/ui/toasts";
import { bootLog } from "@lib/utils/bootLog";

import { UnifiedPluginModel } from ".";

export default function unifyVdPlugin(vdPlugin: VendettaPlugin): UnifiedPluginModel {
    return {
        id: vdPlugin.id,
        name: vdPlugin.manifest.name,
        description: vdPlugin.manifest.description,
        authors: vdPlugin.manifest.authors,
        icon: vdPlugin.manifest.vendetta?.icon,

        getBadges() {
            return [];
        },
        isEnabled: () => vdPlugin.enabled,
        isInstalled: () => Boolean(vdPlugin && VdPluginManager.plugins[vdPlugin.id]),
        usePluginState() {
            useProxy(VdPluginManager.plugins[vdPlugin.id]);
        },
        async toggle(start: boolean) {
            bootLog(`Pikacord: toggling vendetta plugin ${vdPlugin.id} -> ${start ? "enable" : "disable"}`);
            try {
                if (start) {
                    await VdPluginManager.startPlugin(vdPlugin.id);
                } else {
                    VdPluginManager.stopPlugin(vdPlugin.id);
                }
            } catch (e: any) {
                bootLog(`Pikacord: toggling vendetta plugin ${vdPlugin.id} failed:`, e instanceof Error ? e.stack : String(e));
                showToast(`Failed to toggle plugin: ${e?.message ?? e}`, findAssetId("XSmallIcon"));
                throw e;
            }
        },
        resolveSheetComponent() {
            return import("../sheets/VdPluginInfoActionSheet");
        },
        getPluginSettingsComponent() {
            return VdPluginManager.getSettings(vdPlugin.id);
        },
    };
}
