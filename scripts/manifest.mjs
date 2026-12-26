// Builds dist/pikacord-manifest.json (schema 1) from discord/pinned.json + dist files.
// The manager app reads this on the `builds` branch.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const die = (msg) => {
    console.error(`manifest.mjs: ${msg}`);
    process.exit(1);
};

const pinnedPath = path.join(ROOT, "discord", "pinned.json");
const jsPath = path.join(ROOT, "dist", "pikacord.js");
const hbcPath = path.join(ROOT, "dist", "pikacord.hbc");
if (!existsSync(pinnedPath)) die("discord/pinned.json missing (run the Pin Discord workflow first)");
if (!existsSync(jsPath)) die("dist/pikacord.js missing");
if (!existsSync(hbcPath)) die("dist/pikacord.hbc missing");

const pinned = JSON.parse(readFileSync(pinnedPath, "utf8"));
const js = readFileSync(jsPath);
const hbc = readFileSync(hbcPath);
if (hbc.length < 12) die("dist/pikacord.hbc too small");
const bcVersion = hbc.readUInt32LE(8);
if (bcVersion !== pinned.hermesBytecodeVersion) {
    die(`pikacord.hbc bytecode v${bcVersion} != pinned v${pinned.hermesBytecodeVersion}`);
}

const buildsBase = "https://raw.githubusercontent.com/Kaiso-666/Pikacord/builds";
const manifest = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    discord: {
        version: pinned.version,
        versionCode: pinned.versionCode,
        tracker: pinned.tracker,
        path: pinned.path,
        parts: pinned.parts,
    },
    bundle: {
        js: { url: `${buildsBase}/pikacord.js`, size: js.length, sha256: sha256(js) },
        hbc: {
            url: `${buildsBase}/pikacord.hbc`,
            size: hbc.length,
            sha256: sha256(hbc),
            hermesBytecodeVersion: bcVersion,
        },
        assetUrl: "assets://pikacord.hbc",
    },
};

const outPath = path.join(ROOT, "dist", "pikacord-manifest.json");
writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`pikacord-manifest.json: Discord ${manifest.discord.version} (${manifest.discord.versionCode}), hbc v${bcVersion}, ${hbc.length} bytes`);
