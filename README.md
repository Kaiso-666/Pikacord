<img src="assets/icon.png" width="120" alt="Pikacord icon">

# Pikacord

A community fork of [Bunny](https://github.com/bunny-mod/Bunny), a mod for Discord's mobile apps. Bunny's upstream repository is archived; Pikacord continues it independently, in the electric-yellow spirit of its own mascot.

> Pikacord is **not** affiliated with or endorsed by Pyoncord, the Bunny team, or Nintendo / The Pokémon Company. "Pikachu" belongs to Nintendo; the Pikacord icon is an original rabbit-with-a-bolt mascot.

Support server: [discord.gg/JbJjgkMjEF](https://discord.gg/JbJjgkMjEF) · Site: [kaiso-666.github.io/Pikacord](https://kaiso-666.github.io/Pikacord/)

## Installing

### Android — standalone app, no root (recommended)

Download [**Pikacord Manager**](https://github.com/Kaiso-666/PikacordManager/releases/latest/download/pikacord-manager.apk)
(the manager is a separate app, [Kaiso-666/PikacordManager](https://github.com/Kaiso-666/PikacordManager)).
Allow "Install unknown apps" for it, tap **Install Pikacord** and confirm the system prompt.
The manager downloads the pinned official Discord 358.15 APKs, patches them on-device
(package `app.pikacord`, Pikacord loader + Hermes bundle), signs them and installs Pikacord
next to the untouched Discord app. It never redistributes Discord's APK; every part is
verified against SHA-256 hashes pinned in the manifest.

### Inside a Bunny-compatible loader (custom URL)

Pikacord also runs inside any Bunny-compatible loader with custom URL support (separate upstream projects, listed for compatibility only):

- **Android, root** with Xposed — [BunnyXposed](https://github.com/pyoncord/BunnyXposed/releases/latest)
- **Android, non-root** — [BunnyManager](https://github.com/pyoncord/BunnyManager/releases/latest)
- **iOS** — [BunnyTweak](https://github.com/pyoncord/BunnyTweak)

Point the loader's custom bundle URL at the latest build:

```
https://raw.githubusercontent.com/Kaiso-666/Pikacord/builds/pikacord.js
```

(or `https://cdn.jsdelivr.net/gh/Kaiso-666/Pikacord@builds/pikacord.js` if raw.githubusercontent is slow).

Setup, once:

1. In Discord, go to Settings → General and enable Developer Settings.
2. In the loader config, enable `Load from custom url` and paste the URL above into the loader's URL field (the Bunny loaders label it `Bunny URL`).
3. Restart Discord. The loader downloads `pikacord.js` from the `builds` branch instead of the old upstream URL.

## Building

Builds run on GitHub Actions — nothing needs to be compiled locally.

- Every push to `main` builds the bundle (minified and unminified) and force-pushes it to the `builds` branch, which is what the URL above serves.
- Pull requests build and upload an artifact (`build-<branch>-<sha>`) without publishing.
- You can also trigger a build by hand from the Actions tab (`workflow_dispatch`).
- The Hermes bytecode compiler `hermes-compiler@250829098.0.19` is used to compile `dist/pikacord.js` → `dist/pikacord.hbc` (target bytecode version 98 for Discord 358.15). The HBC file is published to the `builds` branch alongside `pikacord.js`.
- The manifest is generated at `dist/pikacord-manifest.json` and published to `builds/pikacord-manifest.json`.

If you prefer to build locally: `pnpm i && pnpm build`, output lands in `dist/pikacord.js` (and `dist/pikacord.min.js` with `--build-minify`). `pnpm serve` serves it on port 4040 for on-device testing.

The 64 px app icon is derived from `assets/icon.png` by `python3 scripts/icons/pikacord.py`.

## License

BSD-3-Clause, see [LICENSE](LICENSE). Pikacord keeps the original copyright notices of Team Vendetta (2023) and pylixonly (2024) and adds its own (2026).

Per the license: source redistributions must keep the copyright notice and license text, binary distributions must reproduce them in their documentation, and the names of the original copyright holders and contributors must not be used to endorse or promote Pikacord.

Code, ideas and compatibility surface are inherited from Bunny / [Pyoncord](https://github.com/pyoncord) / Vendetta; thanks to everyone who built them.
