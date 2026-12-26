// Compiles dist/pikacord.js to dist/pikacord.hbc and checks it targets Discord 358.15's
// Hermes bytecode version (98 = 0x62). hermes-compiler ships linux64 binaries only.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JS = path.join(ROOT, "dist", "pikacord.js");
const HBC = path.join(ROOT, "dist", "pikacord.hbc");
const HERMESC = path.join(ROOT, "node_modules", "hermes-compiler", "hermesc", "linux64-bin", "hermesc");
const MAGIC = "c61fbc03c103191f";
const BYTECODE_VERSION = 98;

const die = (msg) => {
    console.error(`hermes.mjs: ${msg}`);
    process.exit(1);
};

if (!existsSync(JS)) die(`missing ${JS} (run the bundle build first)`);
if (!existsSync(HERMESC)) die(`hermesc not found at ${HERMESC} (is hermes-compiler@250829098.0.19 installed?)`);

const res = spawnSync(HERMESC, ["-emit-binary", "-w", "-out", HBC, JS], { stdio: "inherit" });
if (res.error) die(`failed to run hermesc: ${res.error.message}`);
if (res.status !== 0) die(`hermesc exited with ${res.status}`);

const buf = readFileSync(HBC);
if (buf.length < 12) die("hbc output too small");
const magic = buf.toString("hex", 0, 8);
const version = buf.readUInt32LE(8);
if (magic !== MAGIC) die(`unexpected HBC magic ${magic}`);
if (version !== BYTECODE_VERSION) die(`HBC bytecode version ${version} != expected ${BYTECODE_VERSION}`);
console.log(`pikacord.hbc: ${buf.length} bytes, bytecode v${version}, sha256 ${createHash("sha256").update(buf).digest("hex")}`);
