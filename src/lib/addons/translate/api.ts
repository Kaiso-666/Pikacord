const ENDPOINT = "https://translate.googleapis.com/translate_a/single";
const MAX_GET_LENGTH = 1400;

export interface TranslationResult {
    text: string;
    source: string;
    target: string;
}

// Keep mentions, custom emoji, timestamps, links and code out of the translator.
const TOKEN_RE = /(<a?:[A-Za-z0-9_]+:\d+>|<[@#][!&]?\d+>|<t:\d+(?::[tTdDfFR])?>|https?:\/\/[^\s<>]+|```[\s\S]*?```|`[^`\n]+`)/g;

async function requestSegment(text: string, source: string, target: string): Promise<TranslationResult> {
    const params = `client=gtx&dt=t&sl=${encodeURIComponent(source)}&tl=${encodeURIComponent(target)}`;
    let res: Response;

    if (text.length <= MAX_GET_LENGTH) {
        res = await fetch(`${ENDPOINT}?${params}&q=${encodeURIComponent(text)}`);
    } else {
        res = await fetch(`${ENDPOINT}?${params}`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
            body: `q=${encodeURIComponent(text)}`,
        });
    }

    if (!res.ok) throw new Error(`Translate request failed (${res.status})`);

    const data: any = await res.json();
    const segments: any[] = Array.isArray(data?.[0]) ? data[0] : [];
    const translated = segments
        .map(seg => typeof seg?.[0] === "string" ? seg[0] as string : "")
        .join("");

    if (!translated && text.trim()) throw new Error("Empty translation");

    const detected = typeof data?.[2] === "string" && data[2] ? data[2] as string : source;
    return { text: translated, source: detected, target };
}

const cache = new Map<string, Promise<TranslationResult>>();

/**
 * Translates text while leaving mentions, emoji, links and code intact.
 * "auto" detects the source language from the first translatable chunk.
 */
export function translateText(text: string, target: string, source = "auto"): Promise<TranslationResult> {
    if (!text.trim()) return Promise.resolve({ text, source, target });

    const cacheKey = `${source}\u0000${target}\u0000${text}`;
    const cached = cache.get(cacheKey);
    if (cached) return cached;

    const promise = (async (): Promise<TranslationResult> => {
        const parts: { token: boolean; value: string; }[] = [];
        const re = new RegExp(TOKEN_RE.source, "g");
        let last = 0;
        let match: RegExpExecArray | null;

        while ((match = re.exec(text))) {
            if (match.index > last) parts.push({ token: false, value: text.slice(last, match.index) });
            parts.push({ token: true, value: match[0] });
            last = match.index + match[0].length;
        }
        if (last < text.length) parts.push({ token: false, value: text.slice(last) });

        let currentSource = source;
        let detected = source;
        const out: string[] = [];

        for (const part of parts) {
            if (part.token || !part.value.trim()) {
                out.push(part.value);
                continue;
            }

            const lead = part.value.match(/^\s*/)?.[0] ?? "";
            const trail = part.value.match(/\s*$/)?.[0] ?? "";
            const core = part.value.trim();
            if (!core) {
                out.push(part.value);
                continue;
            }

            const result = await requestSegment(core, currentSource, target);
            if (currentSource === "auto" && result.source && result.source !== "auto") {
                currentSource = result.source;
                detected = result.source;
            }
            out.push(lead + result.text.trim() + trail);
        }

        return { text: out.join(""), source: detected, target };
    })();

    cache.set(cacheKey, promise);
    if (cache.size > 200) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
    }
    // Do not keep failed requests cached
    promise.catch(() => cache.delete(cacheKey));

    return promise;
}
