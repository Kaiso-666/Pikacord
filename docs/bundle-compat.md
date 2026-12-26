# Pikacord Discord Compatibility Audit & Update Plan

**Repository**: Pikacord (fork of bunny-mod/Bunny, last upstream May 2025, Discord ~290.x era)
**Target Discord versions**: Stable ~358.15 (Dec 2026), heavily R8-obfuscated since ~352.2
**Compatibility base**: Revenge-mod/revenge-bundle (BSD-3-Clause, same lineage, active until Oct 2026)

---

## Section 1: Inventory of Discord-Version-Sensitive Code Points

| Area | File:Line | What It Depends On | Risk on 351+ / 358.x |
|------|-----------|-------------------|----------------------|
| **Metro module map** | `src/metro/internals/modules.ts:8` | `window.modules` Map | Metro requires `window.modules` as Map; entry.ts line 70-71 converts Map→Object if needed. May break if Discord changes Map structure further. |
| **Module blacklisting/flags** | `src/metro/internals/modules.ts:24-32` | `ModuleFlags.BLACKLISTED`, `indexBlacklistFlag` | Discord may add new blacklisted module IDs or change flag bits. |
| **Module require hooking** | `src/metro/internals/modules.ts:34-65` | `spitroast instead/`factory hooks | Discords R8 obfuscation may change factory argument order or names. |
| **Native module loader** | `src/lib/api/native/loader.ts:26-223` | `isPyonLoader()`, `isVendettaLoader()`, `globalThis.__pyon_loader__`, `globalThis.__vendetta_loader__` | Loader identity detection may fail if Discord changes global property names or adds new loader types. |
| **Metro module filters** | `src/metro/filters.ts:1-39` | `byProps`, `byName`, `byDisplayName`, `byStoreName`, `byTypeName`, `byFilePath`, `byMutableProp` | All rely on `metroModules` from `window.modules`; any Discord change to moduleprops/export names breaks these. |
| **Settings panel patch** | `src/lib/ui/settings/patches/panel.tsx:33-76` | `findByNameLazy("getScreens", false)`, `findByNameLazy("UserSettingsOverviewWrapper", false)` | Discord may rename `getScreens` or `UserSettingsOverviewWrapper`. |
| **Settings tabs patch** | `src/lib/ui/settings/patches/tabs.tsx:1-87` | `findByPropsLazy("SETTING_RENDERER_CONFIG")`, `findByNameLazy("SettingsOverviewScreen", false)` | `SETTING_RENDERER_CONFIG` prop name may change; `SettingsOverviewScreen` may be renamed. |
| **Settings shared/wrapOnPress** | `src/lib/ui/settings/patches/shared.tsx:1-41` | `findByPropsLazy("getRootNavigationRef")` | Navigation ref may be restructured in newer Discord. |
| **Theme storage patches** | `src/lib/addons/themes/colors/patches/storage.ts:1-38` | `mmkvStorage` via `findByProps("impl")` / `findByProps("storage")`, color regex `/"theme":"bn-theme-\d+"/` | Discord may rename MMKV storage keys or change theme storage format. |
| **Theme resolver** | `src/lib/addons/themes/colors/patches/resolver.ts:1-89` | `findByProps("SemanticColor")`, `createLazyModule(byMutableProp("isThemeDark"))` | SemanticColor prop may be renamed; `isThemeDark` may not exist. |
| **Chat background patch** | `src/lib/addons/themes/colors/patches/background.tsx:1-60` | `findByFilePathLazy("components_native/chat/Messages.tsx", true)` | Messages file path may change in Discord 351+. |
| **Plugin proxy prefix** | `src/lib/utils/constants.ts:5-9` | `BUNNY_PROXY_PREFIX = "https://bn-plugins.github.io/vd-proxy"`, `VD_PROXY_PREFIX = "https://vd-plugins.github.io/proxy"` | Proxy prefix URLs may need updating if plugin repo locations change. |
| **Plugin manager API** | `src/core/vendetta/plugins.ts:1-185` | `VdPluginManager.fetchPlugin`, `pluginFetch`, `VD_PROXY_PREFIX` rewriting | Plugin fetch logic depends on proxy prefix matching; Discord changes may affect plugin discovery. |
| **Plugin models** | `src/core/ui/settings/pages/Plugins/models/bunny.ts:1-43` / `vendetta.ts:1-34` | `isPluginEnabled`, `isPluginInstalled`, `pluginSettings`, `VdPluginManager.plugins` | Model unification depends on storage keys and plugin state shapes. |
| **Quick install URL handling** | `src/core/plugins/quickinstall/url.tsx:1-84` | `VD_PROXY_PREFIX`, `typeFromUrl`, `getChannel`, `getChannelId` | URL type detection and channel matching may break with Discord UI changes. |
| **Forum post plugin detection** | `src/core/plugins/quickinstall/forumPost.tsx:1-136` | `VD_PROXY_PREFIX`, `VD_DISCORD_SERVER_ID`, `VD_PLUGINS_CHANNEL_ID`, `VD_THEMES_CHANNEL_ID`, `HTTP_REGEX_MULTI` | Forum post URL filtering depends on hardcoded Discord server/channel IDs. |
| **Asset ID lookups** | `src/lib/api/assets/index.ts:76-77` / `findAssetId("...")` across src | Metro asset registry; assets may be removed/renamed in 351+. |
| **Toast system** | `src/lib/ui/toasts.ts:1-20` | `findAssetId`, `uuid4`, `toasts.open` with `key`/`source`/`icon` | Discord 351+ changed toast API to use `key` instead of `source`; see Revenge commit `7dd7ddc`. |
| **Version display** | `src/core/ui/settings/pages/General/About.tsx:1-92` / `Version.tsx:1-25` | `debugInfo.discord.version`, `debugInfo.discord.build` | Discord may change its version string format. |
| **Commands system** | `src/lib/api/commands/index.ts:11-30` | `getBuiltInCommands`, `registerCommand`, `__bunny.shouldHide` | Built-in command list may change; new command types may appear. |
| **Discord version in debug** | `src/core/commands/debug.ts:21` | `info.discord.version`, `info.discord.build` | Used for diagnostic only. |
| **i18n timestamps** | `src/core/fixes.ts:1-27` | `moment.locale(locale.toLowerCase())` | "Hindi timestamps" fix; Discord may change locale format. |
| **Error boundary** | `src/core/debug/patches/patchErrorBoundary.tsx:1-21` | `findByNameLazy("ErrorBoundary")` | ErrorBoundary may be renamed or restructured. |
| **Font system** | `src/lib/addons/fonts/index.ts:1-116` | Font download/fetch from external URLs | Hardcoded URLs may need updating. |
| **Settings section registration** | `src/core/ui/settings/index.ts:1-59` | `registerSection`, `PikacordIcon`, `findAssetId("ActivitiesIcon")`, `findAssetId("PaintPaletteIcon")`, `findAssetId("ic_add_text")`, `findAssetId("WrenchIcon")` | Asset IDs may be removed; `PikacordIcon` local asset should be stable. |

---

## Section 2: Revenge Commits Worth Porting

| SHA | Title | Our Files Touched | Conflict Notes (Rebrand: PikacordIcon, Pikacord strings, package.json name) | Size |
|-----|-------|-------------------|---------------------------------------------------------------|------|
| `0076200` | fix(settings): add support for discord 306.4+ (#208) | `src/lib/ui/settings/patches/tabs.tsx` | Adds `createList` hook after `SETTING_RENDERER_CONFIG`; our tabs.tsx already has similar structure but different hook order. **Portable** as BSD-3 → BSD-3 with attribution. | S |
| `f383f05` | fix: themes on 307+ (#217) | `src/core/ui/settings/pages/Themes/index.tsx`, `src/lib/addons/themes/colors/patches/background.tsx`, `src/metro/common/types/components.ts` | Background patch heavily modified; our version exists but may need rebase. Theme index changes may conflict with our rebrand. **Portable** with careful rebase. | M |
| `961340c` | fix: update colors for 309.5 | `src/core/ui/components/AddonCard.tsx`, `src/core/ui/components/AddonPage.tsx`, `src/core/ui/settings/pages/Developer/AssetBrowser.tsx`, `src/core/ui/settings/pages/Developer/AssetDisplay.tsx`, `src/core/ui/settings/pages/Fonts/FontCard.tsx`, `src/core/ui/settings/pages/Fonts/FontEditor.tsx`, `src/core/ui/settings/pages/Plugins/sheets/PluginInfoActionSheet.tsx`, `src/lib/ui/components/Codeblock.tsx` | Many UI component changes; our versions may differ significantly. **Partially portable** — cherry-pick hunks that don't conflict with rebrand. | M |
| `e2a7e7a` | fix(plugins): await plugin toggling and prevent button spam | `src/core/ui/settings/pages/Plugins/components/PluginCard.tsx`, `src/core/ui/settings/pages/Plugins/models/bunny.ts`, `src/core/ui/settings/pages/Plugins/models/index.ts`, `src/core/ui/settings/pages/Plugins/models/vendetta.ts`, `src/core/vendetta/plugins.ts`, `src/lib/addons/plugins/index.ts` | Plugin toggle debouncing and async handling. Our code has similar toggle logic but different implementation. **Portable** with conflict resolution on rebrand strings. | L |
| `e4b82cb` | fix(plugins): rerender list after installation | `src/core/ui/settings/pages/Plugins/index.tsx` | Minor list rerender fix. Our code may already have partial implementation. **Easy to port**. | S |
| `d321571` | fix: settings crash after discord's settings refactor (#233) | Need to examine | Examined: fixes settings crash after Discord refactor. Likely involves `UserSettingsOverviewWrapper` or `getScreens` hook changes. **May be portable** but needs investigation. | M |
| `7dd7ddc` | fix: toast and settings crashes on Discord 351 (#264) | `src/index.ts`, `src/lib/api/react/jsx.ts`, `src/lib/ui/settings/patches/tabs.tsx`, `src/lib/ui/toasts.ts` | **Most critical** — Discord 351 toast API overhaul (key instead of source). Our `toasts.ts` still uses old `source` pattern. **Must port**. | L |

### Commits NOT Portable (Kettu/Revenge-specific)

| SHA | Title | Reason |
|-----|-------|--------|
| Any commit modifying `repo.json`, `repositories.json`, `pluginRepositories` URLs or plugin format | Changes plugin repo URLs (`https://bn-plugins.github.io/...`) or drops support for Bunny-format manifests — our code still relies on Bunny manifest format and `OFFICIAL_PLUGINS_REPO_URL`. |
| Any UI redesign commits (colors, layouts, new sections) | Revenge/Kettu had a full UI redesign; our Pikacord rebrand keeps original Bunny UI structure with Pikacord strings. |
| Commits dropping `BUNNY_PROXY_PREFIX` or changing proxy logic | Our code explicitly keeps both `BUNNY_PROXY_PREFIX` and `VD_PROXY_PREFIX` for dual plugin support. |
| Commits referencing `revenge-` or `kettu-` specific repos/plugins | Not applicable to Pikacord. |

---

## Section 3: Prioritized Roadmap

### P0 — Cannot Boot/Function Without

| # | Action | Files | Fix Source (sha) | Effort |
|---|--------|-------|------------------|--------|
| P0.1 | Port Revenge `7dd7ddc` — fix Discord 351 toast/API crashes | `src/lib/ui/toasts.ts`, `src/lib/ui/settings/patches/tabs.tsx`, `src/index.ts`, `src/lib/api/react/jsx.ts` | `7dd7ddc` (revenge-bundle) | L |
| P0.2 | Add `createList` hook after `SETTING_RENDERER_CONFIG` (like `0076200`) | `src/lib/ui/settings/patches/tabs.tsx` | `0076200` (revenge-bundle) | S |
| P0.3 | Ensure `window.modules` Map→Object conversion (entry.ts line 70-71) handles Discord 358.x Map structure | `src/entry.ts:68-72` | Original — may need enhancement | M |
| P0.4 | Patch `UserSettingsOverviewWrapper` / `getScreens` if renames occur (like `d321571`) | `src/lib/ui/settings/patches/panel.tsx` | `d321571` (revenge-bundle) | M |

### P1 — Feature Breakage

| # | Action | Files | Fix Source (sha) | Effort |
|---|--------|-------|------------------|--------|
| P1.1 | Port `f383f05` — themes on 307+ (background, theme index, components) | `src/lib/addons/themes/colors/patches/background.tsx`, `src/core/ui/settings/pages/Themes/index.tsx`, `src/metro/common/types/components.ts` | `f383f05` (revenge-bundle) | M |
| P1.2 | Port `961340c` — colors for 309.5 (AddonCard, AddonPage, AssetBrowser, AssetDisplay, FontCard, FontEditor, PluginInfoActionSheet, Codeblock) | Multiple UI component files | `961340c` (revenge-bundle) | M |
| P1.3 | Port `e2a7e7a` — plugin toggle debouncing & spam prevention | `src/core/ui/settings/pages/Plugins/components/PluginCard.tsx`, models, `src/core/vendetta/plugins.ts` | `e2a7e7a` (revenge-bundle) | M |
| P1.4 | Port `e4b82cb` — rerender list after plugin installation | `src/core/ui/settings/pages/Plugins/index.tsx` | `e4b82cb` (revenge-bundle) | S |
| P1.5 | Update plugin proxy prefix handling if Discord changes channel IDs | `src/core/vendetta/plugins.ts`, `src/core/plugins/quickinstall/url.tsx`, `src/core/plugins/quickinstall/forumPost.tsx`, `src/core/ui/settings/pages/Plugins/index.tsx` | Original reimplementation needed (note Valenced fixes per public commits) | L |
| P1.6 | Update asset IDs that Discord may have removed/renamed (findAssetId calls) | Throughout src — see inventory table | Original — inspect Discord 358.15 APK | M |

### P2 — Needs Original Work for 358.x; Note What Valenced Solved

| # | Action | Files | Valenced Reference | Effort |
|---|--------|-------|-------------------|--------|
| P2.1 | Any fix solely in Valenced/valenced (GPL-3.0, 358.x-active) | N/A — note only | Per Valenced public commit/issues: e.g. their toast/color fixes for 358.x — **do not copy code**, only note what they solved | — |
| P2.2 | Reimplement plugin proxy/registry for 358.x if Revenge-era logic breaks | `src/core/vendetta/plugins.ts`, `src/lib/utils/constants.ts`, `src/core/ui/settings/pages/Plugins/` | Valenced may have addressed plugin loading on 358.x — note as "needs original reimplementation" | L |
| P2.3 | Update `findAssetId` call targets if Discord removed icons | Throughout src (30+ calls) | Original — need Discord 358.15 APK inspection | L |
| P2.4 | Fix `isThemeSupported()` / `isFontSupported()` loader checks for 358.x loaders | `src/lib/api/native/loader.ts`, `src/lib/addons/fonts/index.ts`, `src/lib/addons/themes/colors/patches/` | Original — loader API may have changed | M |
| P2.5 | Update `BUNNY_PROXY_PREFIX` / `VD_PROXY_PREFIX` URLs if plugin repos move | `src/lib/utils/constants.ts`, `src/core/vendetta/plugins.ts`, `src/core/plugins/quickinstall/url.tsx`, `src/core/ui/settings/pages/Plugins/index.tsx` | Original — proxy sites may have changed | S |

---

## Section 4: Open Unknowns

| Unknown | What Would Decide It |
|---------|----------------------|
| Discord 358.15 APK actual module structure | `window.modules` Map shape, module prop names, asset IDs — needs reverse-engineering from a real 358.15 device or APK inspection |
| Whether `findByProps("SemanticColor")` still works on 358.x | May have been renamed to `RawColor` or another prop name |
| Exact toast API changeover point (351 vs 352 vs 358) | `7dd7ddc` fixed 351; later breaks may exist |
| Whether `createList` module exists in 358.x `SettingsOverviewWrapper` | Key for `0076200` style patch |
| Plugin repo (`https://bn-plugins.github.io/`) availability and format | Proxy may redirect or may have been taken down since Revenge's Oct 2026 archival |
| Valenced/valenced public commits that solve 358.x issues | Only for reference/notes, not code copying |
| `isThemeDark` / `isThemeLight` API persistence | Used in `resolver.ts` — may not exist in newer Discord |

---

## Optional Quick Wins — Cherry-Pick Commands

Revenge commits that can be applied with `git cherry-pick -x`:

```bash
# Toast/351 fix (P0)
git fetch revenge 7dd7ddc && git cherry-pick -x 7dd7ddc

# Themes 307+ (P1)
git fetch revenge f383f05 && git cherry-pick -x f383f05

# Colors 309.5 (P1)
git fetch revenge 961340c && git cherry-pick -x 961340c

# Plugin rerender (P1)
git fetch revenge e4b82cb && git cherry-pick -x e4b82cb

# Plugin toggle debouncing (P1)
git fetch revenge e2a7e7a && git cherry-pick -x e2a7e7a

# Settings 306.4+ (P0)
git fetch revenge 0076200 && git cherry-pick -x 0076200
```

**Expected conflicts**: 
- `tabs.tsx` will conflict with our existing patch structure — need to manual merge the `createList` hook.
- `toasts.ts` will conflict — our version uses `source` icon; Revenge's uses `key`. May need to keep both or choose one.
- UI component changes (`AddonCard`, `AddonPage`, etc.) may conflict with our Pikacord rebrand (icon names, string references).

---

**Confirmation**: Nothing under `~/Pikacord` was modified except the creation of `docs/bundle-compat.md`.
---

## Plugin compatibility (must not vanish) — operator requirement

Pikacord keeps full **Vendetta plugin support** (like Bunny). Nothing in the compat roadmap may
drop a plugin-facing surface; any change that would break loading/installing/using a Vendetta plugin
is **P0**.

Code points (verified in `src/`):
- `window.vendetta` + `src/core/vendetta/api.tsx` (`PROXY_PREFIX = "https://vd-plugins.github.io/proxy"`),
  `src/core/vendetta/plugins.ts` (VdPluginManager, fetch/start/stop, settings), `storage.ts`, `Emitter.ts`, `alerts.ts`.
- Registry: `https://vd-plugins.github.io/web/` → plugin base-URL list at
  `https://vd-plugins.github.io/proxy/plugins.json` (JSON array of base URLs, live: HTTP 200).
- Proxy rewrite: `src/core/vendetta/plugins.ts:41-44` maps `VD_PROXY_PREFIX` → `BUNNY_PROXY_PREFIX`
  (`https://bn-plugins.github.io/vd-proxy`, `src/lib/utils/constants.ts:5`). Proxied plugins are
  filtered by those prefixes in `src/core/ui/settings/pages/Plugins/index.tsx:69,125`.
- Unified plugin models: `src/core/ui/settings/pages/Plugins/models/vendetta.ts` (Vendetta)
  and `.../models/bunny.ts` (Bunny manifest, `src/lib/addons/types.ts`), sheets under `.../sheets/`.
- Repos / PluginBrowser: `plugins/repositories.json` storage (`src/lib/addons/plugins/index.ts:25`),
  `OFFICIAL_PLUGINS_REPO_URL = https://bn-plugins.github.io/dist/repo.json`, custom `repo.json` add UI
  (`src/core/ui/settings/pages/PluginBrowser/index.tsx`).
- Quick install: `src/core/plugins/quickinstall/url.tsx` + `forumPost.tsx` (filter on `VD_PROXY_PREFIX`,
  server/channel ids `VD_DISCORD_SERVER_ID`, `VD_PLUGINS_CHANNEL_ID`, `VD_THEMES_CHANNEL_ID`).
- Runtime dependencies of plugins: settings UI patches (`src/lib/ui/settings/patches/*`, tab/section
  lookups), `window.modules` Map→Object handling (`src/entry.ts`), command registration
  (`src/lib/api/commands/*`), patcher/JSX/flux hooks — the P0 items in Section 3.

Rules:
- Do **not** port Revenge commits that change/remove registry URLs, drop the Vendetta or Bunny manifest
  format, rename `window.vendetta`/`window.bunny`, or change proxy prefix semantics.
- Keep both `VD_PROXY_PREFIX` and `BUNNY_PROXY_PREFIX` (dual Vendetta + Bunny plugin support).
- If a Discord update breaks `SettingsOverviewScreen`/panel patches (P0.2/P0.4), fix them with a BSD-3
  port or original code — plugin settings pages render through that path.

Regression checklist (device, per release):
1. Install a plugin straight from the Vendetta registry (`vd-plugins.github.io`), enable it, confirm its
   feature works after reload and its settings page opens.
2. Install a Bunny-format plugin from a `repo.json` repository, enable, confirm settings + storage persist.
3. Quick-install from a `vd-plugins.github.io/proxy/...` URL; confirm the unproxied warning flow in dev-disabled mode.
4. Plugin list shows both proxied and unproxied plugins; toggling is debounced and list re-renders.
