/**
 * Startup logger that works before the host app (Discord) is initialized.
 *
 * Mirrors lines to console.log (logcat tag ReactNativeJS) and to a file in the
 * app's external media directory, which other apps with storage access can read:
 * /storage/emulated/0/Android/media/com.discord/pikacord.log (fallback:
 * Android/media/app.pikacord/pikacord.log from the earlier package name)
 *
 * NativeFileModule.writeFile only accepts a storageDir ("documents" = app files dir)
 * and joins the path with java.io.File without normalizing it, so the relative path
 * below walks out of the app files dir to the public Android/media directory.
 */

const FILE_MODULE_NAMES = ["NativeFileModule", "RTNFileManager", "DCDFileManager"];
const LOG_RELATIVE_PATHS = [
    "../../../../../storage/emulated/0/Android/media/com.discord/pikacord.log",
    "../../../../../storage/emulated/0/Android/media/app.pikacord/pikacord.log",
];
let activeLogPath = -1;
const MAX_LINES = 4000;

const lines: string[] = [];
let fileModule: any;
let fileModuleResolved = false;
let writeChain: Promise<unknown> = Promise.resolve();
let flushing = false;
let dirty = false;

function getFileModule(): any {
    if (fileModuleResolved) return fileModule;
    fileModuleResolved = true;

    try {
        for (const name of FILE_MODULE_NAMES) {
            if (typeof (globalThis as any).__turboModuleProxy === "function") {
                const mod = (globalThis as any).__turboModuleProxy(name);
                if (mod) {
                    fileModule = mod;
                    return fileModule;
                }
            }
            const nmp = (globalThis as any).nativeModuleProxy;
            if (nmp?.[name]) {
                fileModule = nmp[name];
                return fileModule;
            }
        }
    } catch { /* logging must never break startup */ }

    return fileModule;
}

function formatArg(arg: any): string {
    if (typeof arg === "string") return arg;
    if (arg instanceof Error) return arg.stack ?? `${arg.name}: ${arg.message}`;
    // Error-like objects from another realm fail `instanceof Error`.
    if (arg && typeof arg === "object" && typeof arg.stack === "string" && typeof arg.message === "string") {
        return arg.stack;
    }
    try {
        return JSON.stringify(arg);
    } catch {
        return String(arg);
    }
}

function stamp(): string {
    const now = new Date();
    return now.toTimeString().slice(0, 8) + "." + String(now.getMilliseconds()).padStart(3, "0");
}

function flushOnce(): Promise<unknown> {
    dirty = false;
    const mod = getFileModule();
    if (!mod || typeof mod.writeFile !== "function") return Promise.resolve();

    // Snapshots the buffer at flush time, so bursts of lines become one write.
    // The package is com.discord now, so try its own media dir first and remember
    // whichever path succeeds.
    const text = lines.join("\n") + "\n";
    const tryFrom = (idx: number): Promise<unknown> => {
        if (idx >= LOG_RELATIVE_PATHS.length) return Promise.resolve();
        return Promise.resolve()
            .then(() => mod.writeFile("documents", LOG_RELATIVE_PATHS[idx], text, "utf8"))
            .then(() => { activeLogPath = idx; })
            .catch(() => (idx === activeLogPath || activeLogPath === -1 ? tryFrom(idx + 1) : Promise.resolve()));
    };
    if (activeLogPath >= 0) {
        return Promise.resolve()
            .then(() => mod.writeFile("documents", LOG_RELATIVE_PATHS[activeLogPath], text, "utf8"))
            .catch(() => { activeLogPath = -1; return tryFrom(0); });
    }
    return tryFrom(0);
}

function writeFile() {
    dirty = true;
    if (flushing) return;
    flushing = true;

    const drain = (): Promise<unknown> => (dirty ? flushOnce().then(drain) : Promise.resolve());
    writeChain = writeChain
        .then(drain)
        .catch(() => { /* file logging is best-effort */ })
        .then(() => {
            flushing = false;
            if (dirty) writeFile();
        });
}

export function bootLog(...args: any[]) {
    const raw = `[${stamp()}] ${args.map(formatArg).join(" ")}`;
    // Keep one chatty console message from bloating every rewrite of the file.
    const line = raw.length > 1500 ? raw.slice(0, 1500) + `… (+${raw.length - 1500} chars)` : raw;

    try {
        if (typeof console !== "undefined" && console.log) console.log(line);
    } catch { /* ignore */ }

    lines.push(line);
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);

    // Every write rewrites the buffered log atomically (.tmp + rename in FileModule);
    // writes are chained so they never race each other.
    writeFile();
}
