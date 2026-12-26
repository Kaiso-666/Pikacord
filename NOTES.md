# NOTES — Pikacord (fork of bunny-mod/Bunny)

GOAL: Pikacord — maintained Discord mobile mod forked from archived Bunny (BSD-3-Clause), non-root via manager APK from Releases, target latest Discord 358.15-ish.
NEXT: collect 3 NVIDIA subagent outputs (manager scaffold, loader design, bundle compat) → integrate, push PikacordManager, verify CI. Plan: docs/PLAN.md.

## Direction decision (2026-12-26)
- Latest Discord stable ~358.15 (Dec 2026); Bunny lineage only reached ~330 (Kettu), 351 (Revenge bundle, BSD-3, stopped Oct 2026); Valenced (GPL-3.0) is only 358.x-active mod → we do NOT copy it; we write original loader/patcher.
- "Manager pathway": manager APK in PikacordManager Releases (non-root); manager downloads official Discord APK, patches on-device (package rename, loader inject, sign), installs alongside official. We never host Discord APK. User's "every code original" = no copied GPL/OSL code; MIT/Apache/BSD libs + our BSD-3 lineage allowed.
- New repo created: Kaiso-666/PikacordManager (public, empty).
- Subagents launched (NVIDIA): A kimi-k3.1-pro → manager scaffold in ~/PikacordManager; B step-5-preview → docs/loader-design.md; C glm-5.3-flash → docs/bundle-compat.md.
- Subagent results (all done): A's scaffold was broken (invalid XML/Kotlin, wrong actions) → parent rewrote PikacordManager cleanly (commit 0da5ea3), CI builds debug APK (run 51892422929, artifact 4.4MB). B's loader doc was wrong on key points → parent rewrote docs/loader-design.md v2. C's docs/bundle-compat.md is usable; all 7 Revenge SHAs verified real via API (incl. 7dd7ddc "toast and settings crashes on Discord 351").
- Plugin-compat requirement (operator): Vendetta plugins must keep working (vd-plugins.github.io/proxy/plugins.json, window.vendetta API, proxy rewrite, bunny+vendetta manifests). Added to PLAN.md #6; C added a section to bundle-compat.

## E1/E2 Discord 358.15 facts (inspect workflows in PikacordManager)
- Tracker: https://tracker.vendetta.rocks (or proxy.vd.ushie.dev) `/tracker/download/<versionCode>/<part>`, GET only, 302 → play.googleapis.com by-token. versionCode = `<major><typeOrdinal: 0 stable/1 beta/2 alpha><minor 2 digits>` → 358.15 Stable = 358015. Parts: base, config.en, config.xxhdpi, config.{arm64_v8a,armeabi_v7a,x86,x86_64}.
- E1 run 51893061106 (facts artifact): base 71.7MB; arm64 157MB; armeabi_v7a 116MB; x86 61MB; x86_64 190MB; xxhdpi 6.5MB; en 45KB. compileSdk/targetSdk 36. app id com.discord. label Discord. application class `com.discord.MainApplication`; appComponentFactory `com.discord.phoenix_launch.FatClientComponentFactory`; `libdiscord_version 90.0.44-opensles_player`; extractNativeLibs=false; 4 dex (classes.dex 11MB, 2: 61KB, 3: 9MB, 4: 376KB). assets/index.android.bundle = HBC, 37.8MB, magic c61fbc03. Native libs include libNitroModules.so, libapp.so, libappmodules.so, libdiscord.so, libcrash-reporting.so, libc++_shared.so, libapng-drawable.so, libandroidx.graphics.path.so, libdiscord_markdown_jni.so (x86), libapp.so absent in x86? (list shows arm has libapp.so; x86 list had libapp.so? no → check).
- grep for com.facebook.react.bridge.CatalystInstanceImpl / JSBundleLoader / ReactInstanceManager / HermesExecutor in dex: NOT FOUND in 358.15 (E1). E2 run 51893818172 inspects full class list keywords/MainApplication/launcher → read artifact discord-deep-358015.

## State
- Repo: https://github.com/Kaiso-666/Pikacord (public fork of bunny-mod/Bunny; renamed from Kaiso-666/Bunny, old URLs redirect). Local: ~/Pikacord, origin = .../Pikacord.git, upstream = bunny-mod/Bunny.
- `gh repo set-default Kaiso-666/Pikacord`. Git identity repo-local: Kaiso-666 <105555575+Kaiso-666@users.noreply.github.com>.
- No local builds/node_modules (removed on request). All builds on GitHub Actions. pnpm not installed locally.
- Push-triggered runs now fire (fork gate resolved). Total 5 runs: dispatches + push runs (last push runs cancelled by concurrency, normal).

## CI — .github/workflows/build.yml
- Triggers: push to main (ignores **/*.md), PR to main (build only), workflow_dispatch. concurrency: `build-${{ github.ref }}`, cancel-in-progress (dispatch + push on main cancel each other).
- ubuntu-latest, pnpm 9, node 22; actions checkout@v7, pnpm/action-setup@v6, setup-node@v7, upload-artifact@v7.
- `pnpm build --release-branch=$BRANCH --build-minify` → `dist/pikacord.js` (~410 KB) + `dist/pikacord.min.js` (~158 KB).
- Artifact `build-<branch>-<sha>`; publish force-pushes dist/* to orphan branch `builds`.
- Loader URL: https://raw.githubusercontent.com/Kaiso-666/Pikacord/builds/pikacord.js (jsdelivr: https://cdn.jsdelivr.net/gh/Kaiso-666/Pikacord@builds/pikacord.js).
- Verified run 51889466429 (main @14f792d): success, builds branch = pikacord.js + pikacord.min.js, bundle has Pikacord strings only.

## Rebrand mapping (Bunny -> Pikacord), commit 14f792d
- Visible: settings section title, panel/tabs route titles, logger prefix, entry error/alert, /debug text, ErrorBoundaryScreen text, "Pikacord's Repository" label, "Load Pikacord without loading add-ons", i18n values (keys BUNNY*/BUNNY_URL unchanged), package.json name/author, README, issue templates, constants GITHUB = repo URL.
- Output: dist/pikacord.js, sourceURL=pikacord, serve label/URL.
- Icon: user-supplied assets/icon.png (512, yellow bg, white running rabbit + lightning-bolt tail) is the master; `python3 scripts/icons/pikacord.py` (PIL LANCZOS) derives 64px src/assets/icons/pikacord.png; old pyoncord.png deleted. pycache gitignored.
- Removed: .github/FUNDING.yml (upstream author), upstream Discord row in General settings + DISCORD_SERVER const, crowdin.yml, upstream build.yml.
- LICENSE: original 2 copyright lines kept, added `Copyright (c) 2026, Kaiso-666`.
- INTENTIONALLY KEPT internal (loader/plugin compat, not visible brand): `window.bunny` API + `bunny-build-info` const, `Symbol.for("bunny.*")`, plugin ids `bunny.quickinstall`/`bunny.badges`, alert key `BunnyErrorDetailsActionSheet`, TS names (BunnyPluginManifest, updateBunnyColor, …), storage paths `pyoncord/` (fs prefix, loader.json, current-theme.json), `__pyoncord_rdt`, filenames models/bunny.ts.

## Open follow-ups (upstream deps still hard-coded)
- badges plugin fetches https://raw.githubusercontent.com/pyoncord/badges/... (upstream org data).
- OFFICIAL_PLUGINS_REPO_URL = https://bn-plugins.github.io/dist/repo.json and BUNNY_PROXY_PREFIX = https://bn-plugins.github.io/vd-proxy (third-party community infra).
- quickinstall filters on VD_DISCORD_SERVER_ID/VD_PLUGIN(s)/THEMES channel ids.
- Loader field label "Bunny URL" lives in the loaders (BunnyXposed/BunnyManager/BunnyTweak), not this repo.
- README credits loaders (upstream tools) as compatibility only.

## License notes (BSD-3-Clause)
1. Keep copyright + license text in source (done, LICENSE intact).
2. Binary distribution → notice in docs/materials shipped (README has License section; bundle has none — acceptable if shipped with README).
3. No endorsement by original names: README disclaimer added (not affiliated with Pyoncord/Bunny team/Nintendo).

## E2 facts (run 51893818172, artifact discord-deep-358015)
- 20,394 classes; 4 dex. `com.discord.MainApplication` PUBLIC FINAL extends android.app.Application (can't subclass → wrapper/delegate or dex patch). Public ctor ()V. appComponentFactory `com.discord.phoenix_launch.FatClientComponentFactory`. Launcher alias `com.discord.main.MainDefault` → target `com.discord.main.MainActivity`. assets/build_stamp.json commit 0b2c0562.
- RN new-arch bridgeless classes present: ReactHostImpl, ReactInstance, JSRuntimeFactory, hermes.HermesInstance, BindingsInstaller, bridge.JSBundleLoader (+Delegate), CatalystInstance (iface), DefaultReactHostDelegate, HermesExecutor. Absent: CatalystInstanceImpl, ReactInstanceManager. Nitro modules (com.margelo.nitro), leyline (wasm runtime) present. No libhermes.so (static).
- docs/loader-design.md rewritten v2 with these facts; docs/bundle-compat.md from subagent (Revenge SHAs verified). docs/PLAN.md updated.

## M2 progress (2026-12-26)
- :axml module (PikacordManager) DONE + verified: AxmlEditor patches Discord 358.15 AndroidManifest.xml in CI (axml-test.yml, run 51895966091): package=app.pikacord, application=app.pikacord.LoaderApplication, label=Pikacord, authority app.pikacord.fat_client_host, 33 com.discord.main.MainActivity refs intact; aapt2 validates. Known warn: one bare "com.discord" string still in manifest (likely a metadata/attr value not renamed; check later).
- Subagents (NVIDIA) launched in parallel: S1 kimi-k3.1-pro → :apkio module in ~/PikacordManager (zip rebuild+16KB align+apksig v2/v3 signing+CI test on real base+config.en); S2 step-5-preview → docs/loader-hook-research.md (python DEX parser dumps of ReactInstance/JSBundleLoader/HermesExecutor/MainApplication + hook design); S3 glm-5.3-flash → cherry-pick Revenge 0076200/7dd7ddc/d321571/f383f05 in clone ~/PikacordCompatWork branch compat/revenge-351 + docs/compat-port-log.md.
- S3 DONE + merged to main (fast-forward to 908dd51): 7 Revenge commits cherry-picked (-x) — bba3562/0076200 (settings 306.4+ createList hook), 9a75189/7dd7ddc (toast key API + SettingHookHarness), b5e1852/d321571 (useTitle), 4d8e275/f383f05 (themes 307+, MessagesConnected), 9c83bd4/809214d (asset ids), e29b273/aabec1b (chat bg 350+), 9e95321/e4b82cb (plugin rerender). Bundle CI run 51897993406 success; builds branch = "Build 908dd51 (main)". Port log docs/compat-port-log.md. Clone ~/PikacordCompatWork left behind (can delete).
- Still running: S1 apkio, S2 loader-hook-research.

## 2026-12-26 later — M2/M3 build-out (CI-verified)
- :axml: manifest rename verified incl. uses-permission/meta-data; semantic test (old strings remain in pool as dead data).
- :apkio verified on real base+config.en (runs 51902848761 etc.): manifest rename, streaming ZipRebuilder (RandomAccessFile, 64KiB copy; memory flat for the 157MB ABI split), apksig v2+v3 (v1 off), zipalign -P 16 OK, apksigner OK, aapt2 badging package=app.pikacord label=Pikacord split=config.en.
- Loader hook (verified via dexdump in CI): LoaderPatch replaces ReactInstance static accessor a(ReactInstance, AssetManager, String)V (classes3.dex) body with const-string "assets://pikacord.hbc" + invoke-direct loadJSBundleFromAssets(v1,v2,v0) + invoke-direct loadJSBundleFromAssets(v1,v2,v3) + return-void. Finds accessor by descriptor; guards that body invoke-directs loadJSBundleFromAssets. HBC asset added as assets/pikacord.hbc to base only. dexlib2 org.smali:dexlib2:2.5.2.
- HBC: Pikacord CI compiles dist/pikacord.js with hermes-compiler@250829098.0.19 -> dist/pikacord.hbc (481668 B, bytecode v98 == Discord 358.15's bundle version 0x62). Needs --no-frozen-lockfile in CI because lockfile not regenerated locally.
- Manifest: builds branch now has pikacord.js, pikacord.min.js, pikacord.hbc, pikacord-manifest.json (schema 1: discord parts with sha256/size from discord/pinned.json (pin-discord.yml), bundle.hbc url/size/sha256, assetUrl). discord/pinned.json committed (run 51901540590); base 71743477 B, config.arm64_v8a 157056921 B, config.en 45465, config.xxhdpi 6551226.
- Manager app :app rewritten (build run 51903297086 OK): real ApkPatcher (4 parts + hbc, sha256 checks, PKCS12 identity in filesDir), ApkInstaller (PackageInstaller session MODE_FULL_INSTALL, FLAG_MUTABLE PendingIntent, InstallResultReceiver), MainActivity. app deps :apkio/:axml; packaging excludes BC2048KE.SF/.DSA + module-info.
- Subagent outputs were low quality again (S4 broken ESM scripts/YAML; S5 hallucinated dexlib2 API; S6 wrong imports/URLs) — all rewritten by parent; only keep facts.
- Deleted clone dirs: PikacordHbcWork, PM-ApkioWork, PM-AppWork later.
- Docs: docs/loader-hook-research.md (S2) is WORTHLESS (strings-based guesses, wrong descriptors) — replaced by verified notes; see loader-design v3.
- Open risks for device test: (1) Hermes loadJSBundleFromAssets second call before Discord bundle (Valenced does same via loadScriptFromAssets), (2) native HBC version match (98 verified), (3) Play Integrity/login, (4) only config.en+xxhdpi installed, (5) manager downloads ~235 MB on arm64 (memory is streamed), (6) R8 rename of accessor — located by descriptor so OK for 358.15; guard throws if shape changes.

## 2026-12-26 M5 — manager releases
- Release signing identity generated (pure-Python RSA-2048 keygen + self-signed X.509 v3, CN=Pikacord, valid 2026-12-26..2056-12-25, cert sha256 4d283586f200ee59f797feff9f33a3dac7752b9fedd9a8ae372f9a73ed7bf530); verified with OpenSSL load_cert_chain + raw RSASSA-PKCS1-v1_5 check. Note: X.509 signature hashes full TBS TLV (not content).
- Backup: ~/.config/pikacord/release-signing/{key.pk8,cert.pem,README.txt} (chmod 600). GitHub secrets on PikacordManager: RELEASE_KEY_PKCS8_B64, RELEASE_CERT_PEM_B64.
- .github/workflows/release.yml: tag v* or workflow_dispatch(version) -> :app:assembleRelease (-PpikacordVersionName/-PpikacordVersionCode=run_number) -> zipalign -p 4 -> apksigner sign (--key/--cert, v2+v3 flags; on minSdk 28 output verifies as v3) -> verify + cert pin check + zipalign -P 16 -> gh release create/upload asset name pikacord-manager.apk. Release APK ~19.8 MB (unminified: BouncyCastle + apksig + dexlib2).
- v0.1.0 published (run 51905120494): https://github.com/Kaiso-666/PikacordManager/releases/latest/download/pikacord-manager.apk resolves 200. Pikacord README leads with that link.
- E2E patch test green (run 51904452862): all 4 parts + hbc, same cert, zipalign -P 16 BAD 0, hbc asset, dexdump hook, overall fail=0.
- Deleted stale clones PikacordHbcWork, PM-ApkioWork, PM-AppWork.
- Remaining: user device test; optional R8 minify of manager (size), other locales/densities.

## 2026-12-26 — manager background fix + UI (v0.1.1)
- Bug: pipeline ran in MainActivity.lifecycleScope; backgrounding froze the cached process/cancelled work → downloads stopped. Fix: InstallService foreground service (type dataSync, FOREGROUND_SERVICE/FOREGROUND_SERVICE_DATA_SYNC/POST_NOTIFICATIONS/WAKE_LOCK perms), partial wakelock (1h timeout), progress notification, confirm prompt reused as notification (tap → confirm intent PendingIntent), final success/fail notification; Pipeline StateFlow shared with activity (repeatOnLifecycle); POST_NOTIFICATIONS requested once on 33+.
- UI redesigned (Material3 Dark, tokens in colors.xml): hero ShapeableImageView tile + Pikacord title/tagline, status card (dot + LinearProgressIndicator), 58dp yellow MaterialButton, hint, 3-step "What happens" card, footer. Contrast checked AA (muted 7.06 on surface, ink/yellow 13.5). Shape.Hero overlay 28dp, bg_dot/bg_step shapes.
- Build run 51906732174 green; release v0.1.1 (run 51906944437) published, asset 19,808,584 B, signer cert ok; latest URL works.
- Device test still pending (user).

## 2026-12-26 — launch crash fix (RN New Architecture / Discord 358.15)
- Root cause: Discord 358.15 is RN 0.80 bridgeless. `global.__fbBatchedBridge` does not exist (`registerCallableModule` returns early, `setUpBatchedBridge` skips BatchedBridge). Old entry called `instead("callFunctionReturnFlushedQueue", undefined, …)` at `__r(0)` → uncaught TypeError during evaluateJavaScript → crash on launch.
- Ported Revenge b92d273 + ec2809f (BSD-3): entry guards legacy bridge, defers new-arch calls, failure report no longer throws; native modules resolve via `global.__turboModuleProxy` then `nativeModuleProxy`; `getConstants().Build/.Version`; esbuild define `window -> globalThis`; `__turboModuleProxy` in global.d.ts.
- Extra Pikacord fix (verified against RN 0.80 sources, sparse clone rn080repo): `UIManager::startSurface` → `AppRegistryBinding::startSurface` reads `global.RN$AppRegistry.runApplication` and throws "Global was not installed" if absent. AppRegistry.js installs it only while module 0 runs (InitializeCore → AppRegistry), and Pikacord delays module 0 until async init finishes, so native startSurface (unbuffered RuntimeScheduler task, queued right after bundle eval) would race and crash. Entry now installs a stand-in `RN$AppRegistry` at `__r(0)` when `RN$Bridgeless===true` and RN$AppRegistry is absent, queues `runApplication`/`setSurfaceProps`, and replays them on the real global once AppRegistry.js has replaced it (bounded 16ms retry up to ~10s if lazily imported). Gated so old arch is untouched.
- Verified in node vm harness on the CI-built dist bundle (3 scenarios: sync install, lazy install 60ms, preinstalled RN$AppRegistry): native call never throws during init, args replayed exactly once in order after module 0. Sandbox Pikacord init TypeError is expected (no Discord modules).
- Builds branch artifacts: pikacord.hbc bytecode v98, manifest sha matches (generatedAt 06:52:48Z). raw.githubusercontent.com CDN can serve stale builds for a few minutes — fetch via GitHub contents API to verify fresh builds.
- Manager v0.1.1 already fetches the builds-branch manifest on every install, so no manager release needed for this fix; user re-runs Install and tests launch.
- Device test still pending (user).

## 2026-12-26 — second device test: stuck on splash (diagnostics + resilience)
- User report after crash fix: stuck on Discord logo ("opening") — no crash. No device logs available yet, so could not reproduce locally.
- Possible causes narrowed by source reading (RN 0.80 sparse clone): (1) Pikacord init throwing/rejecting silently before module 0 (alert() only exists after InitializeCore, so old catch was invisible), (2) originalRequire(0) throwing → resumeDeferred skipped (unhandled rejection), (3) init waiting on network (updatePlugins → safeFetch 10s timeouts) before replaying native runApplication, (4) Metro __c returning undefined → __d getter calling clear() on every module definition, wiping the registry (module 0 then missing).
- Changed src/entry.ts (build b335e24, run 51914853847): console.log milestones with "Pikacord:" prefix; reportMessages shown via alert() once available (250ms retry up to 20x); try/catch around unpatch, originalRequire(0), resumeDeferred and AppRegistry replay; 20s init watchdog starts host anyway; __d getter captures __c() once; init catch no longer drops its message.
- VM harness on CI bundle (fresh_pikacord.js) 7 scenarios: sync/lazy/preinstalled registry replay args exact; old-arch bridge defer; init-hang watchdog starts host + rewards; module 0 throw still replays droppable and reports; __c undefined → clear called once. Sandbox init fails expectedly (no host modules) and now surfaces via alert.
- Next: user reinstalls + launches; if still stuck, alert text or logcat (`adb logcat -s ReactNativeJS` filter "Pikacord:") pinpoints the stage.

## 2026-12-26 — log file for device debugging (Termux logcat only shows own UID logs)
- Discovery: Termux `logcat -d` works but Android 13+ filters it to Termux's own UID (only pid 6890 + old crash buffer visible); other apps' logs are NOT readable. Hence "stuck on splash" diagnostics need an app-written file.
- Added src/lib/utils/bootLog.ts (build 107fb5b, run 51921385425): every Pikacord startup/init log mirrors to console (logcat) and is written by serialized NativeFileModule.writeFile calls to storageDir "documents" with relative path `../../../../../storage/emulated/0/Android/media/app.pikacord/pikacord.log` (5x .. from /data/user/0/app.pikacord/files -> /, then public Android/media dir; Termux can read /sdcard/Android/media). FileModule.writeFile disasm (com.discord.file_manager.FileModule + ne/o): joins storageDirs.get("documents") (getFilesDir) with path via new File(base,path) (no normalization), mkdirs parent, writes .tmp then rename; storageDir must be "cache"/"documents"; no traversal check.
- entry.ts logs "bundle starting" at eval, hooks installed, intercept (bridgeless/bridge/registry flags), initMetroCache start/done, core init start, step timings, deferred native call, replay, host entry ran/failed, watchdog; failures shown in alert after module 0.
- VM harness on CI bundle verified bootLog writes to exact path with full content (init failure stack, steps, replay).
- Next: user reinstalls (latest builds manifest generatedAt 08:24:23Z, HBC 492361 B v98), launches; read /sdcard/Android/media/app.pikacord/pikacord.log from Termux.

## 2026-12-26 — device log from 107fb5b: init fine, splash still stuck after runApplication replay
- Read `/sdcard/Android/media/app.pikacord/pikacord.log` (13:57 run): all 13 init steps succeeded (plugins slowest 529ms, core init 765ms), `host entry module ran`, `replayed 1 deferred call(s)` at 13:57:36.267. intercept log showed `bridgeless=true bridge=false registry=true` → on device `RN$AppRegistry` already exists, so the stand-in branch was NOT used; real `AppRegistry.runApplication` was patched by `instead`, called by native `AppRegistryBinding::startSurface`, deferred, and resumed.
- App process was gone when checked at 13:59 (user closed or died) — unclear yet. No Pikacord error dialog was reported.
- Next diagnostic build fe38fbe (see entry.ts): mirrors `console.error` to bootLog, wraps `ErrorUtils` global handler after host entry (chains previous), logs `resuming <method>(appKey) initialProps=… displayMode=…`, return/thrown timing, registry keys after host entry, heartbeats at +1s/+3s/+6s; bootLog coalesces writes and formats cross-realm Error objects.
- VM harness (registry pre-existing path) PASS: real runApplication called with exact args after 1 deferred replay, resuming/returned/heartbeats/registry keys/error handler logged, console.error mirrored + forwarded.
- Awaiting user reinstall of fe38fbe (manifest generatedAt 08:32:27Z, HBC 495926 B v98) + launch; then read pikacord.log to see whether JS throws (console.error / uncaught), whether heartbeats stop (JS thread hang/crash), or nothing (Discord renders but stays on splash for another reason).

## 2026-12-26 — second device run (fe38fbe): 30s+ still splash, init clean, JS alive
- Log 14:11 run: init 1038ms (plug 831ms), host entry ran at +1.8s, `resuming runApplication(Discord)` (displayMode=1 VISIBLE), returned 32ms, replayed 1 call, heartbeats +1/+3/+6s OK, zero console.error/warn/uncaught. So after Run1's 10.4s plugin fetch timeout (cause of 14.5s host delay), startup is ~1s; splash hang is NOT the network block. Fixed that anyway: updatePlugins() now registers local plugins from storage and runs updateAllRepository() in background (pluginRefreshInFlight), starting newly found plugins on completion (commit 09f6fd4-era, build run 51923325108).
- Blind spots: React render errors in prod go through ExceptionsManager.handleException → console.error(data.message) (would be caught) but native LogBox paths / native commits invisible; Discord's own JS logs go via nativeLoggingHook (level 0 debug..3 error, reactAndroidLoggingHook → logcat ReactNativeJS only, unreadable).
- Added (commit 09f6fd4, build run 51923676509, manifest 08:46:00Z, HBC 501107 B v98): Proxy around global.nativeFabricUIManager counting createNode/cloneNode*/completeRoot (logs first 3 + counts in heartbeats); after-hook nativeLoggingHook mirroring Discord console lines to pikacord.log (budget 200, reentrancy guard, skip Pikacord lines).
- VM harness PASS: fabric createNode/completeRoot logged + counts in heartbeats, discord-log[1]/[2] captured + forwarded, no recursion.
- Next: user reinstalls 09f6fd4, launches, waits 15s; read pikacord.log: fabric.completeRoot=0 → React never committed (render/scheduler issue after deferred runApplication); completeRoot>0 → Discord rendered and its own logs show what it's waiting on.

## 2026-12-26 — third device run (09f6fd4): connected Discord, no Fabric commit seen, Timing warn
- Log 14:18: init 251ms, host entry ran at +1.16s, nativeFabricUIManager=true, taps installed, `resuming runApplication(Discord)` returned 14ms, `discord-log[1]: Running "Discord"`. fabric counts stayed 0 through +6s. console.warn `Timing native module is not available, can't set timers.` (+1.5s) and InteractionManager deprecation warn (+1.7s), heartbeats alive +6s. No console.error/uncaught.
- Concern: ReactFabric-prod captures `nativeFabricUIManager` at module evaluation; host bundle eager requires / module 0 could load it before the post-start Proxy tap, making counts 0 even if React commits. Also unsure if React's scheduler actually ran (env probe needed).
- Build 7fc5d9a (run 51924321668, manifest 08:52:13Z, HBC 502460 B v98): fabric Proxy installed at Pikacord bundle eval (before host bundle); env line logs fabricTap/queueMicrotask/setImmediate/RN$enableMicrotasksInReact/NativeMicrotasksCxx/NativeMicrotasks/Timing/nativeFabric; fires queueMicrotask+setImmediate probes post-start.
- VM harness PASS (early install before hooks, env line, probes fire, fabric counts in heartbeat).
- Next device log: fabric.completeRoot>0 → Discord committed, check discord-log for what it waits on; completeRoot=0 → React never scheduled/committed, inspect env line (microtasks/timers/Timing).

## 2026-12-26 — fourth device run (7fc5d9a): React never calls Fabric; env details
- Log 14:24: early fabric tap active from bundle start, but createNode/completeRoot still 0 through +6s. env line: fabricTap=true queueMicrotask=function setImmediate=function microtasksInReact=true NativeMicrotasksCxx=false NativeMicrotasks=false Timing=false nativeFabric=true. queueMicrotask and setImmediate probes fired. runApplication('Discord') returned 15ms; no console warnings this run; heartbeats +1/+3/+6s alive.
- So runApplication completes without throwing, JS microtasks/timers work, but React's concurrent work never reaches nativeFabricUIManager (or throws where nothing logs).
- Build b0872ab (run 51924785512, manifest 08:56:56Z, HBC 503822 B v98): wraps queueMicrotask/setTimeout/setInterval/setImmediate at bundle eval and again after module 0 (InitializeCore polyfills) counting callback runs and logging+rethrowing exceptions caught inside callbacks; heartbeats report timers + timerErrors maps.
- VM harness PASS: throwing setTimeout/queueMicrotask callbacks logged as "callback threw: <stack>" and counted in heartbeat timerErrors.
- Next device log: callback-throw stack → React render error root cause; timers counts but no fabric calls → scheduler callback never ran / ran without work; no timer callbacks at all → scheduler primitive missing (Timing/Scheduler).

## 2026-12-26 — fifth device run (b0872ab): scheduler callbacks run, still no Fabric calls
- Log 14:29: timer tap installed at eval + re-installed post-module-0; env: fabricTap=true, NativeMicrotasksCxx=false NativeMicrotasks=false Timing=false, queueMicrotask/setImmediate present. replay runApplication returned 16ms. Heartbeats: timers={"queueMicrotask":3,"setImmediate":2,"setTimeout":3..12,"setInterval":2..6}, timerErrors={}, fabric all 0. So JS microtasks/timeouts/immediates execute with no exceptions, React's scheduler probably ran, yet no node ever completed (Fabric createNode/completeRoot are called from completeWork; 0 means render never completed, e.g. root suspended or work never executed).
- Build 57d7531 (run 51925400016, manifest 09:02:32Z, HBC 504051 B v98): DIAGNOSTIC bisect — SKIP_CORE_INIT=true skips initializePikacord entirely (loader deferral + taps only, no patches); also logs fabricTapActive identity check.
- VM harness: skip path logs skipCoreInit=true, no init steps, host entry runs, fabric tap active and counts createNode/completeRoot from fake runApplication (harness's "hostRan" false is a harness ordering artifact: with sync finishStartup, post-__r(0) call is no longer deferred).
- Next device run answers: Discord UI appears → a Pikacord init patch breaks Discord startup (bisect initSteps); still splash → loader/deferral approach issue.

## 2026-12-26 — sixth device run (57d7531, skipCoreInit): still splash, replayed 0!
- Log 14:34: skipCoreInit; finishStartup ran synchronously inside __r(0) so deferral was unpatched before native startSurface → `replayed 0 deferred call(s)`; native called real RN$AppRegistry.runApplication('Discord') at 35.076 (discord-log Running "Discord") directly inside its JS task; still fabric createNode/completeRoot 0 through +6s; heartbeats timers queueMicrotask 3/setImmediate 2; no errors. So NOT a Pikacord init patch — happens even when Discord's entry runs unmodified and runApplication is invoked natively like stock.
- Remaining differences from stock: our entry hook code/probes (fabric Proxy, timer wraps, console/ErrorUtils/nativeLoggingHook hooks, __d/window.modules capture) and the double-bundle load itself.
- Build 341a520 (run 51926103234, manifest 09:08:59Z, HBC 4775 B v98): script entryPoints switched to src/minimal.ts — only installs __r accessor + pass-through __r(0) (calls host require synchronously after restoring _requireFunc = v) and bootLog; NO __d hook, NO init, NO probes/wraps.
- VM harness PASS (host __r(0) returns host-entry, passthrough __r(1), log written, js has no fabric/timer/nativeLoggingHook/__d code).
- Next: if Discord still hangs with minimal loader → double-bundle load / patched smali hook is the issue; if it opens → bisect which hook/probe or init breaks it. NOTE: scripts/build.mjs still points at src/minimal.ts — restore src/entry.ts after experiment!

## 2026-12-26 — runs 7..8: minimal loader still logo; minimal2 shows no JS exception
- 341a520 (minimal pass-through __r hook only, no probes): log showed minimal loader starting/hooks installed/intercept __r(0)/host entry ran (no throw). User: still static Discord logo; stock com.discord opens fine on device. Network to discord.com OK from Termux (200).
- edf51e0 (minimal2: pass-through __r + RN$registerExceptionListener + console.error/warn wrap attempt + nativeLoggingHook after-tap + ErrorUtils chain + +5s snapshot): log at 14:59: console didn't exist at bundle eval (capture failed, ReferenceError), exception listener registered, nativeLoggingHook tapped, intercept + host entry ran, ErrorUtils handler installed, `discord-log[1]: Running "Discord"`, +5s registry=true keys LogBox/Discord/Share. ZERO exception-listener events, no uncaught errors -> no JS error in minimal2 path (RN$registerExceptionListener only fires on C++-pipeline handleError; ErrorUtils default handler catches JS pipeline).
- Suspects narrowed to the two remaining hooks in minimal2 (__r accessor, nativeLoggingHook after-tap) or the bare extra bundle load / patched APK. Built 9b86957 (run 51928726170, manifest 09:33:24Z, HBC 7574 B v98): minimal3 = NO hooks at all (no __r accessor, no nativeLoggingHook wrap, no fabric replacement, no window assign); only passive exception listener + delayed (0/1500ms) console.error/warn capture + snapshot at 3s/10s (registry keys, nativeFabric presence, createNode type, console, windowIsGlobal, bridgeless, fabric own props).
- Awaiting install/launch: if Discord opens -> one of minimal2's hooks breaks it (bisect __r vs nativeLoggingHook); if still static logo -> extra bundle load itself / patched APK.
