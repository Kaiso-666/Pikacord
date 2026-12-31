import { FluxDispatcher } from "@metro/common";
import { findByStoreNameLazy } from "@metro";
import type { TranslationResult } from "./api";

export interface InlineTranslation {
    channelId: string;
    original: string;
    shown: string;
    source: string;
    target: string;
}

const MessageStore = findByStoreNameLazy("MessageStore") as any;

const translations = new Map<string, InlineTranslation>();
const pendingRenders = new Set<string>();
const languages = new Map<string, string>();
const REDRAW_TIMEOUT_MS = 1500;

export function getTranslation(messageId: string) {
    return translations.get(messageId);
}

export function isShownInline(messageId: string) {
    return translations.has(messageId);
}

export function setTranslation(messageId: string, translation: InlineTranslation) {
    translations.set(messageId, translation);
}

export function forgetTranslation(messageId: string) {
    translations.delete(messageId);
}

export function drainTranslations() {
    const entries = Array.from(translations.entries());
    translations.clear();
    return entries;
}

export function languageKey(messageId: string, content: string) {
    return `${messageId}\u0000${content}`;
}

export function getCachedLanguage(messageId: string, content: string) {
    return languages.get(languageKey(messageId, content));
}

export function cacheLanguage(messageId: string, content: string, language: string) {
    if (!language) return;
    languages.set(languageKey(messageId, content), language);
    if (languages.size > 500) {
        const oldest = languages.keys().next().value;
        if (oldest !== undefined) languages.delete(oldest);
    }
}

/** True once per message id that had a pending redraw; ChatManager calls this for every update. */
export function handleRender(messageId: string) {
    if (!pendingRenders.delete(messageId)) return false;
    return true;
}

export function redrawMessage(channelId: string, messageId: string): boolean {
    try {
        const message = MessageStore?.getMessage?.(channelId, messageId);
        if (!message) return false;

        pendingRenders.add(messageId);
        setTimeout(() => pendingRenders.delete(messageId), REDRAW_TIMEOUT_MS);

        FluxDispatcher.dispatch({
            type: "MESSAGE_UPDATE",
            message: {
                id: messageId,
                channel_id: channelId,
                content: message.content,
                author: message.author,
            },
        } as any);
        return true;
    } catch {
        return false;
    }
}

export function escapeMarkdown(text: string) {
    return text.replace(/([\\`*_~|>])/g, "\\$1");
}

/** Original text with the translation as italic subtext, e.g. `Hello\n-# *Hallo* (en → de)`. */
export function formatTranslation(original: string, result: TranslationResult, showLanguages: boolean): string {
    const lines = result.text.split("\n").map(l => l.trim()).filter(Boolean);
    if (!lines.length) return original;

    const suffix = showLanguages && result.source && result.target ? ` (${result.source} → ${result.target})` : "";
    const body = lines
        .map((line, index) => `-# *${escapeMarkdown(line)}*${index === lines.length - 1 ? suffix : ""}`)
        .join("\n");

    return `${original}\n${body}`;
}
