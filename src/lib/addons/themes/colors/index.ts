
import patchChatBackground from "./patches/background";
import patchDefinitionAndResolver from "./patches/resolver";
import patchStorage from "./patches/storage";
import patchTranslucentUi from "./translucent";
import { ColorManifest } from "./types";
import { updateBunnyColor } from "./updater";

/** @internal */
export default function initColors(manifest: ColorManifest | null) {
    const patches = [
        patchStorage(),
        patchDefinitionAndResolver(),
        patchChatBackground(),
        patchTranslucentUi()
    ];

    // No native loader applies the saved theme here, so apply it right away (works offline too).
    if (manifest) updateBunnyColor(manifest, { update: true });

    return () => patches.forEach(p => p());
}
