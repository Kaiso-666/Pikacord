# Pikacord loader hook — verified (Discord 358.15 Stable, versionCode 358015)

Date: 2026-12-26. Evidence produced by our own Python DEX parser + `dexdump -d` in CI
(`PikacordManager` runs 51902848761). An earlier draft based on `strings` guesses was discarded.

## 1. Bundle runtime contract (unchanged)

`src/entry.ts` is bundled to an IIFE (`dist/pikacord.js`) and compiled to Hermes bytecode
(`dist/pikacord.hbc`). If `globalThis.__r` is undefined when the script runs, it installs
`__r`/`__d` accessors that wrap `require(0)`, hold native calls until Pikacord is initialised
and then start Discord. So the script must execute in Discord's Hermes runtime **before**
`assets/index.android.bundle` is evaluated.

## 2. How Discord loads its bundle (classes3.dex)

| Class / method | Fact (from full DEX method dump) |
|---|---|
| `Lcom/facebook/react/runtime/ReactInstance;` | `private final native void loadJSBundleFromAssets(AssetManager, String)`; `private final native void loadJSBundleFromFile(String, String)`; `public final native void callFunctionOnModule(String, String, NativeArray)` |
| `ReactInstance` static accessor | `static synthetic void a(ReactInstance, AssetManager, String)` → body: `invoke-direct {v0, v1, v2}, loadJSBundleFromAssets` + `return-void` (registerCount 3, ins 3). Name `a` is R8-chosen; the descriptor is what we match. |
| `ReactInstance` static accessor | `static synthetic void b(ReactInstance, String, String)` → `loadJSBundleFromFile` |
| `Lsn/m;` | R8-merged class implementing `Lcom/facebook/react/bridge/JSBundleLoaderDelegate;`: `loadScriptFromAssets(AssetManager, String, boolean)` sets the source-URL `AtomicReference` then calls `ReactInstance.a(instance, assetManager, assetURL)`; `loadScriptFromFile`/`loadSplitBundleFromFile` call `ReactInstance.b`. |
| `Ldq/d;` | obfuscated interface whose Kotlin default `loadScriptFromAssets` throws `UnsupportedOperationException` — not the runtime delegate. |
| `JSBundleLoader` | abstract; `createAssetLoader(Context, String, boolean)` returns a loader whose `loadScript(delegate)` calls `delegate.loadScriptFromAssets(...)` with `assets://index.android.bundle`. |

`evaluateJavaScript` does **not** exist as a Java method in 358.15 (no class declares it).

## 3. Chosen hook (implemented in `PikacordManager:apkio`, `LoaderPatch`)

Replace the body of the `ReactInstance` static accessor `(ReactInstance, AssetManager, String)V`
with 4 instructions (registerCount 4, ins 3 → v1 = ReactInstance, v2 = AssetManager, v3 = String):

```
const-string v0, "assets://pikacord.hbc"
invoke-direct {v1, v2, v0}, LReactInstance;->loadJSBundleFromAssets(AssetManager, String)V
invoke-direct {v1, v2, v3}, LReactInstance;->loadJSBundleFromAssets(AssetManager, String)V
return-void
```

- Guard while patching: the original body must `invoke-direct ReactInstance->loadJSBundleFromAssets`.
  The accessor is found by descriptor in `classes3.dex`; nothing depends on the obfuscated name.
- `assets/pikacord.hbc` is added to the patched base APK (`assets://` strips to the asset name).
- The recursive call bypasses the accessor (calls the native directly), so no recursion guard is
  needed; Discord's own call then runs with its original `assets://index.android.bundle`.
- Equivalent runtime behaviour to the Valenced Xposed loader's approach (it calls
  `delegate.loadScriptFromAssets(assets, "assets://<name>", true)` before the host bundle), but
  without Xposed: a static 4-instruction DEX patch + one APK asset.

## 4. Hermes bytecode version

Discord 358.15 `assets/index.android.bundle`: magic `c6 1f bc 03 c1 03 19 1f`, bytecode version
u32 LE at offset 8 = **0x62 (98)**. Pikacord CI compiles `dist/pikacord.js` with
`hermes-compiler@250829098.0.19` and asserts magic + version 98; the current artifact is
481,668 bytes (`builds/pikacord.hbc`, sha256 in `builds/pikacord-manifest.json`).

## 5. CI evidence

`PikacordManager` workflow `apkio-test.yml` on the real APKs: `dexdump -d classes3.dex` shows

```
0000: const-string v0, "assets://pikacord.hbc"
0002: invoke-direct {v1, v2, v0}, Lcom/facebook/react/runtime/ReactInstance;.loadJSBundleFromAssets:(Landroid/content/res/AssetManager;Ljava/lang/String;)V
0005: invoke-direct {v1, v2, v3}, Lcom/facebook/react/runtime/ReactInstance;.loadJSBundleFromAssets:(Landroid/content/res/AssetManager;Ljava/lang/String;)V
0008: return-void
```

and `apksigner verify`, `aapt2 dump badging` (package `app.pikacord`, label `Pikacord`) and
`zipalign -c -P 16` all pass.

## 6. Still open (needs a device)

1. Does Discord's Hermes runtime evaluate our second `loadJSBundleFromAssets` call before the
   main bundle (expect yes; same call as Valenced uses)?
2. Play Integrity / login / push behaviour of the re-signed `app.pikacord` package.
3. Future Discord versions: does R8 keep the `(ReactInstance, AssetManager, String)V` static
   accessor shape? `LoaderPatch` throws a clear error if it disappears.
