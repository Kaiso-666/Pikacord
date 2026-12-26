# Pikacord — master plan (as of 2026-12-26)

## Product goal
Pikacord = Discord Android client mod, BSD-3-Clause, with the lowest-friction install possible:
user downloads one APK from GitHub Releases (non-root, no manual patching), taps Install,
opens the patched app alongside official Discord, and gets Pikacord (bundle `pikacord.js`)
running on the current Discord stable (~358.15).

## Non-negotiables
1. **Original code.** No copying from GPL/OSL mods (Valenced, Kettu/KettuManager, revenge-xposed,
   Aliucord, BunnyManager, …). Our own implementation + permissive libraries only (MIT/Apache-2.0/BSD)
   + BSD-3 lineage code we already inherit (Bunny/Revenge bundle) with notices kept.
2. **License.** Pikacord stays BSD-3-Clause: original notices (Team Vendetta 2023, pylixonly 2024)
   + ours (Kaiso-666 2026). No upstream names used to promote it; no Nintendo assets.
3. **Never host Discord's APK.** The manager downloads the official Discord APK at runtime from a
   public mirror and patches it on-device. We ship manager + loader + bundle + manifest only.
4. **Universal.** One APK per artifact, all ABIs (arm64-v8a, armeabi-v7a, x86, x86_64); no ABI splits.
5. **Non-root.** No Xposed/LSPosed dependency, no Shizuku requirement for the happy path.
6. **Plugin compatibility must not vanish.** Pikacord keeps full Vendetta plugin support (like Bunny):
   - `window.vendetta` API + `vendetta.*` (`src/core/vendetta/*`), plugin storage, settings components, commands.
   - Vendetta plugin registry `https://vd-plugins.github.io/proxy/plugins.json` (list of plugin base URLs),
     and the proxy rewrite `vd-plugins.github.io/proxy/...` → `bn-plugins.github.io/vd-proxy/...`
     (`src/core/vendetta/plugins.ts`, `VD_PROXY_PREFIX` / `BUNNY_PROXY_PREFIX` in constants.ts).
   - Plugin repos / PluginBrowser (`plugins/repositories.json`, `repo.json` format), quickinstall URL +
     forum-post handlers, `bunny.*` plugin API + manifest format (`src/lib/addons/plugins/*`).
   - Any compat change that would break loading/installing/using a Vendetta plugin is P0.
   - Regression check: install + enable + run at least one plugin from the vd-plugins registry, one
     bunny-format plugin, and confirm plugin settings page opens.

## Repos
| repo | role | license |
|---|---|---|
| Kaiso-666/Pikacord | TS bundle (src/, CI → builds branch: pikacord.js, pikacord.min.js, pikacord-manifest.json) | BSD-3-Clause |
| Kaiso-666/PikacordManager | Kotlin Android app: download, patch, sign, install; Releases = manager APK | BSD-3-Clause |
| (later) loader dex / native pieces live in PikacordManager build or a `loader/` module | original runtime injector | BSD-3-Clause |

## Architecture (manager pathway)
```
official Discord APK (universal, pinned version)
   │  downloaded by manager (sha256-checked against manifest)
   ▼
ApkPatcher (on-device, original Kotlin):
   1. binary AXML edit: package id → app.pikacord, label → Pikacord, icon → ours
   2. add loader: classesN.dex (+ per-ABI .so if native hooks needed)
   3. strip old signatures, zipalign, sign (v2/v3, own keystore)
   ▼
patched APK → PackageInstaller session → installs alongside official Discord
   ▼
at runtime: loader evaluates pikacord.js inside Discord's Hermes/RN JS runtime
   (contract from src/entry.ts: capture globalThis.__r before Discord's index runs)
```

Pinned-version manifest (served from Pikacord `builds` branch, schema v1):
```json
{"version":1,
 "discord":{"version":"358.15","url":"<public mirror>","sha256":"<hash>","size":0},
 "bundle":{"url":"https://raw.githubusercontent.com/Kaiso-666/Pikacord/builds/pikacord.js","sha256":"<hash>"}}
```
The bundle is coupled to the Discord version (same as ecosystem norm): a new manifest release
= new pinned Discord version, tested together.

## Milestones
- **M0 — done**: fork, rebrand, Pikacord icon, Actions CI (builds branch + artifacts).
- **M1 — manager scaffold** (subagent A, repo PikacordManager): Kotlin app, manifest fetch, APK
  download + sha256, installer, stub patcher, CI `gradle assembleDebug` artifact.
- **M2 — repack proof**: patch pipeline renames id/label/icon, strips + re-signs, installs as a
  second app on Discord 358.15 with NO mod. Success = patched app opens and logs in.
- **M3 — original loader hello-world**: execute our own JS inside Discord's Hermes runtime on 358.15
  (design doc: docs/loader-design.md). Riskiest step (R8 obfuscation, HBC bytecode).
- **M4 — load pikacord.js** + bundle compatibility to 358.x (docs/bundle-compat.md; port BSD-3
  Revenge 351 fixes with attribution, original work beyond).
- **M5 — releases automation**: manager APK (universal, signed) + manifest + bundle published to
  Releases on tag; update check in manager.
- **M6 — upkeep**: pin Discord versions, regression checklist, testers.

## Release artifacts
- GitHub Releases (Kaiso-666/PikacordManager): `PikacordManager-vX.Y.Z.apk` (universal).
- GitHub Releases (Kaiso-666/Pikacord): `pikacord.js`, `pikacord.min.js`, `pikacord-manifest.json`
  (also served from `builds` branch raw URLs).
- Signing: manager release keystore generated once, stored as Actions secrets
  (KEYSTORE_BASE64, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD); never committed.

## Risks / unknowns
- Discord 358.x is R8-obfuscated; anchor classes for JS injection may differ from older mods.
- Running the bundle (Bunny-era ~290) on 358.x will need real compat work, not just cherry-picks.
- We cannot test on a real device from here → everything on-device needs the operator/testers.
- Mirror availability for the official Discord APK (no official APK endpoint on discord.com).
- Discord ToS: modded clients are at user risk — README disclaimer.
