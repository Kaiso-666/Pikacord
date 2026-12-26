# Pikacord loader & on-device patcher — design (v2)

Status: 2026-12-26. Corrects the v1 draft (removed wrong ideas: Java can't capture JS `__r`, `spitroast`
is a JS hook lib not a dex patcher, OSL-3.0 is copyleft not permissive, manager can't run `gh`/apktool,
CI doesn't produce Hermes bytecode). Facts marked [verified] were checked on 2026-12-26.

## 0. Goal
`PikacordManager` (Kotlin app, no root) downloads the pinned official Discord APK splits, patches them
on-device into a second app (`app.pikacord`, own label/icon), signs and installs it. The patched app
evaluates `pikacord.js` inside Discord's Hermes JS VM so the bundle can hook Discord's Metro modules.
We never host Discord binaries; we bundle no GPL/OSL mod code.

## 1. Bundle runtime contract (read from `src/entry.ts`, `src/index.ts`)
- `pikacord.js` is a self-contained IIFE (esbuild; TS path aliases resolved at build time; only Metro
  modules are fetched at runtime through `window.__fbBatchedBridge`/`__r` lookups in `src/metro/*`).
- It must run **inside the same Hermes JS context as Discord's React Native app**.
- Two paths in `entry.ts`:
  - `globalThis.__r !== undefined` (Discord's Metro runtime already initialised): call
    `initializePikacord()` right away → `initMetroCache()` then `require(".")` (our own bundled
    `src/index.ts`) → patches settings/commands/JSX/flux, creates `window.vendetta`, `window.bunny`,
    loads themes/fonts/plugins (Vendetta + Bunny formats), logs "Pikacord is ready!".
  - `__r` undefined (we run **before** Discord's JS bundle): define getters/setters for
    `globalThis.__r`/`__d`; queue `window.__fbBatchedBridge.callFunctionReturnFlushedQueue` calls until
    Metro assigns `__r`; when Discord requires module `0` (its index entry), run `initializePikacord()`
    first, then let Discord's real entry run, then replay queued bridge calls.
- Therefore the loader needs: (A) execute our script text/HBC in Discord's Hermes runtime, and
  (B) do it either before Discord's bundle starts or after RN is up (both are supported by entry.ts;
  the "before" path is the proven one in Xposed loaders).
- Hermes notes: Discord ships `assets/index.android.bundle` as Hermes bytecode (HBC). Our bundle is
  plain JS text, not HBC. Evaluating JS **text** requires Hermes built with the compiler enabled
  (RN's Hermes normally can `HermesRuntime.evaluateJavaScript`); HBC can be produced with `hermesc`
  matching Discord's Hermes version, but two HBC files can't be concatenated (function tables).
  → Verify in E1: exact HBC version + whether JS text eval is available in Discord's Hermes.

## 2. Injection options without Xposed/LSPatch

| # | Approach | What it needs | Pros | Cons / risks |
|---|---|---|---|---|
| A | **Application wrapper + extra dex** (`android:name` → our Application class in new `classesN.dex`) | Our `Application` class does its own init, then creates & delegates to Discord's `com.discord.MainApplication` via reflection (it is `PUBLIC FINAL` in 358.15 [E2] → cannot be subclassed; delegate: `Class.forName("com.discord.MainApplication").getConstructor().newInstance()`, then call `attachBaseContext(...)`/`onCreate()` reflectively on it). | No dex patching of Discord code; survives R8 renames; lets us run code before Discord's real init. | Class name is stable today (`com.discord.MainApplication`, public final [E2]) but could change; second Application instance needs correct `mBase`/`getApplicationContext()` identity — must be tested on device. |
| B | **Static dex patch of RN bootstrap** — verified anchors [E2]: `com.facebook.react.runtime.ReactHostImpl`, `ReactInstance`, `hermes.HermesInstance`, `com.facebook.react.bridge.JSBundleLoader`, `JSBundleLoaderDelegate`, `DefaultReactHostDelegate` (bridgeless new-arch; `CatalystInstanceImpl` does NOT exist in 358.15). Hook where the bundle is loaded (e.g. `ReactInstance.loadJSBundle`/`JSBundleLoader`) to add a call to `LoaderHook.onBeforeBundle(...)` that evaluates `pikacord.js` first, then continues Discord's HBC bundle. Needs a dex editing tool: `dexlib2` (smali project, BSD-3) or `smali/baksmali`, run on-device or as a build-time patch script in CI. | Runs our JS at the exact point (before HBC eval), ABI independent, no native code. | Anchors exist in 358.15 [E2] but are R8-kept names, not a guarantee for future versions; re-check anchors every Discord update; writing dex patch code is the main effort. |
| C | **Native hook** (ShadowHook MIT / Dobby Apache-2.0 / ByteHook MIT) on Hermes eval or RN bridge natives | Per-ABI `.so` (arm64-v8a, armeabi-v7a, x86, x86_64) injected into the APK, hooked from Application delegate. | Works regardless of dex obfuscation. | Native symbols in Hermes may be stripped/local; 4 ABIs to keep universal; crash risk; most complex. |
| D | **Replace/append the JS bundle asset** | Recompile with `hermesc` / decompile HBC | Minimal Java. | HBC not concatenable; Hermes version must match exactly; fragile per Discord update. Not recommended. |
| E | **Post-start eval**: Application delegate watches for RN to come up and calls `evaluateJavaScript("pikacord.js")` via reflection on CatalystInstance/JS module | Only reflection; no dex patch. | Simplest to build. | Needs Hermes text eval; runs after Discord started (entry.ts path 1) — patch timing may miss early hooks (settings/commands patches applied late); verify. |

**Recommendation**: start with **A + E** in M3 (no dex patching yet: Application delegate evaluates a
"hello from pikacord loader" script inside Discord's JS runtime once RN is up). If E is too late or
text eval fails, move the eval to **B** (dex patch hooking `JSBundleLoader`/`CatalystInstanceImpl`) with
**C** as last resort. This staging keeps M2 (repack/rename/resign/install) independent of the loader.

## 3. Repack mechanics on-device (M2)
- **Source**: Play split APKs, fetched at runtime through public community trackers that hand out
  Play `download-by-token` URLs [verified]:
  - `https://tracker.vendetta.rocks/tracker/download/<versionCode>/<part>`
  - `https://proxy.vd.ushie.dev/tracker/download/<versionCode>/<part>`
  - `versionCode` = `<major><typeOrdinal><minor 2-digit>`: Stable=0, Beta=1, Alpha=2 → `358.15 Stable` = `358015`.
  - `<part>`: `base`, `config.en`, `config.xxhdpi`, `config.arm64_v8a`, `config.armeabi_v7a`, `config.x86`, `config.x86_64`.
    Response is a 302 to `https://play.googleapis.com/download/by-token/download?token=…`; follow redirects.
    (HEAD is rejected 400/405 — use GET. `tar`/`curl -L` with a normal UA works.)
  - Installing `base + config.en + config.xxhdpi + all four ABI splits` gives an app that works on
    every ABI → effectively universal. A single merged universal `.apk` for export needs our own
    split merger (manifest/resource/dex merge) — optional later milestone; avoid APKEditor (GPL).
- **Manifest edits (binary AXML)**: package `com.discord` → `app.pikacord`, application `android:name`
  → our delegate, label/icon → Pikacord (our icon), provider authorities `*.files` → `app.pikacord.*`,
  keep permissions; no `sharedUserId`. Implement AXML read/write in Kotlin (string-pool edit for
  package name + attribute rewrite); unit-test against a real 358.15 manifest in CI.
- **Signatures**: remove `META-INF/*.SF|RSA|DSA|EC` and the APK Signing Block before editing; re-sign
  all splits with the same Pikacord key using `apksig` (`com.android.tools.build:apksig`, Apache-2.0,
  JVM lib usable in-app). v2/v3 scheme; keep zip alignment (16 KB page alignment for uncompressed
  `.so` on Android 15+ — check apksig alignment support, else align zip entries ourselves).
- **Install**: `PackageInstaller` session with the whole split set (multi-APK session), user confirms
  the system prompt; or hand each split via FileProvider. Package id differs from `com.discord`, so it
  installs alongside the official app. Side effect: separate app data / login (users log in again).

## 4. Licensing table (for the manager + loader we write)
| Thing | License | Use? |
|---|---|---|
| com.android.tools.build:apksig | Apache-2.0 | ✅ signing |
| smali / dexlib2 (baksmali) | BSD-3-Clause (verify in repo LICENSE) | ✅ dex patch tool (B) |
| Apache Commons Compress / Kotlin stdlib / AndroidX / Material | Apache-2.0 | ✅ |
| ShadowHook (ByteDance) | MIT | ✅ native hook (C) |
| Dobby | Apache-2.0 | ✅ native hook (C) |
| ByteHook | MIT (verify) | ✅ native hook (C) |
| Valenced/valenced, revenge-xposed, LSPatch | GPL-3.0 | ❌ copyleft — no code reuse |
| Valenced patches (if AGPL) | AGPL-3.0 | ❌ |
| Valenced-manager, KettuManager, Aliucord | OSL-3.0 | ❌ copyleft (derivatives must be OSL) — ideas only |
| Revenge bundle / Bunny bundle | BSD-3-Clause | ✅ our own lineage (bundle side) |
| JDK / OpenJDK | GPL+Classpath exception | ✅ toolchain |

## 5. Milestones & CI experiments
- **E1/E2 (done 2026-12-26, results in §6)**: `PikacordManager` workflows `inspect-discord.yml`
  (splits, badging, ABIs, HBC header) and `inspect-discord-deep.yml` (20k class descriptors,
  MainApplication shape, launcher, build stamp).
- **M2**: Kotlin patcher: AXML rename/label/icon + strip signatures + apksig re-sign + split session
  install of unmodified-logic Discord under `app.pikacord`. Success: patched Discord launches, logs in.
- **M3**: Application delegate dex (A) + post-start JS eval (E): log "hello from Pikacord loader".
  If E fails → dex patch hook (B) with dexlib2 in CI-built patcher.
- **M4**: load real `pikacord.js` (bundle bundled into patched APK or fetched from `builds`), then
  bundle compatibility to Discord 358.x (see `docs/bundle-compat.md`; port BSD-3 Revenge fixes).
- **M5**: release workflow: manager APK signed with Pikacord keystore (secrets), universal;
  `pikacord-manifest.json` published by Pikacord CI with pinned discord version/url/sha256 + bundle.

## 6. E1/E2 results (Discord 358.15 Stable = 358015, inspected 2026-12-26 in CI)
- Splits (tracker, HTTP 200): `base` 71.7 MB, `config.en` 45 KB, `config.xxhdpi` 6.5 MB,
  `config.arm64_v8a` 157 MB, `config.armeabi_v7a` 116 MB, `config.x86` 61 MB, `config.x86_64` 190 MB.
- Manifest: `package com.discord`, versionCode 358015, versionName `358.15 - Stable`, compileSdk/targetSdk 36,
  `extractNativeLibs=false`, application `com.discord.MainApplication` (**PUBLIC FINAL**, extends
  `android.app.Application`), `appComponentFactory com.discord.phoenix_launch.FatClientComponentFactory`,
  launcher alias `com.discord.main.MainDefault` → `com.discord.main.MainActivity`, meta-data
  `libdiscord_version 90.0.44-opensles_player`.
- APK: 4 dex files (classes.dex 11 MB, classes2 61 KB, classes3 9 MB, classes4 376 KB), 20,394 classes total.
  `assets/index.android.bundle` = Hermes bytecode, 37.8 MB (magic `c61fbc03`), `assets/build_stamp.json` commit `0b2c0562`.
- Native: per-ABI splits carry `libapp.so`, `libappmodules.so`, `libdiscord.so`, `libNitroModules.so`
  (Margelo Nitro), `libcrash-reporting.so`, `libc++_shared.so`, `libapng-drawable.so`,
  `libandroidx.graphics.path.so` (+ `libdiscord_markdown_jni.so` on x86). No `libhermes.so` → Hermes is
  statically linked (likely inside `libapp.so`/`libappmodules.so`).
- Present RN classes (new arch, bridgeless): `com.facebook.react.runtime.ReactHostImpl`,
  `ReactInstance`, `JSRuntimeFactory`, `hermes.HermesInstance`, `BindingsInstaller`,
  `com.facebook.react.bridge.JSBundleLoader`, `JSBundleLoaderDelegate`, `CatalystInstance` (interface),
  `com.facebook.react.defaults.DefaultReactHostDelegate`, `com.facebook.hermes.reactexecutor.HermesExecutor`.
  Absent: `CatalystInstanceImpl`, `ReactInstanceManager`, `com.facebook.react.JSBundleLoader` (it lives under
  `com.facebook.react.bridge.JSBundleLoader` now).
- Also present: `com.discord.nativeapp.leyline.*` (incl. `bridge.WasmRuntime`) and Nitro modules — Discord's
  2026 client adds its own runtime layer; treat any hook point under `leyline` as unstable.

## 7. Open questions (need device / deeper experiments)
1. HBC bytecode version inside `index.android.bundle` (header bytes after magic) and whether Discord's
   statically-linked Hermes accepts plain JS text via `evaluateJavaScript` (needed for options E/B).
2. Does a wrapper Application + reflection delegate to final `MainApplication` work on device (option A),
   or do we go straight to dex patch (B)?
3. Which exact method in `ReactHostImpl`/`ReactInstance` to patch so our JS runs before Discord's HBC
   bundle (bridgeless path: `ReactInstance.loadJSBundle` is the first candidate to inspect with baksmali).
4. Play Integrity / login behavior of a re-signed second app (`app.pikacord`).
5. Tracker availability at install time; whether to cache the manifest URL list (tracker + proxy mirrors).
6. Signing/alignment: apksig v2/v3 + 16 KB page alignment for uncompressed `.so` on Android 15+.

## 8. Resolved (v3, 2026-12-26) — hook implemented & CI-verified

- The loader hook is a 4-instruction DEX patch of the `ReactInstance` static accessor
  `(ReactInstance, AssetManager, String)V` (358.15: `a` in `classes3.dex`) that first calls
  `loadJSBundleFromAssets(assetManager, "assets://pikacord.hbc")` and then forwards the original
  call. See `docs/loader-hook-research.md` for the DEX evidence (`dexdump -d` output included).
- `assets/pikacord.hbc` (Hermes bytecode v98, compiled in Pikacord CI with
  `hermes-compiler@250829098.0.19`) is added to the base APK by `:apkio` `DiscordPatchStep`
  (`hbcAsset` parameter); `LoaderPatch` applies the DEX patch. No LoaderApplication wrapper is
  needed: `android:name` stays `com.discord.MainApplication`.
- Manager app pipeline (download -> verify -> patch -> align -> sign -> PackageInstaller session)
  is wired in `PikacordManager/app`; CI builds the debug APK. Device verification is the next step.
