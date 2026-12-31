export interface TranslateLanguage {
    code: string;
    name: string;
    flag: string;
}

export const LANGUAGES: TranslateLanguage[] = [
    { code: "en", name: "English", flag: "🇺🇸" },
    { code: "hi", name: "Hindi", flag: "🇮🇳" },
    { code: "es", name: "Spanish", flag: "🇪🇸" },
    { code: "fr", name: "French", flag: "🇫🇷" },
    { code: "de", name: "German", flag: "🇩🇪" },
    { code: "pt", name: "Portuguese", flag: "🇵🇹" },
    { code: "ru", name: "Russian", flag: "🇷🇺" },
    { code: "ja", name: "Japanese", flag: "🇯🇵" },
    { code: "ko", name: "Korean", flag: "🇰🇷" },
    { code: "zh-CN", name: "Chinese (Simplified)", flag: "🇨🇳" },
    { code: "zh-TW", name: "Chinese (Traditional)", flag: "🇹🇼" },
    { code: "ar", name: "Arabic", flag: "🇸🇦" },
    { code: "id", name: "Indonesian", flag: "🇮🇩" },
    { code: "tr", name: "Turkish", flag: "🇹🇷" },
    { code: "it", name: "Italian", flag: "🇮🇹" },
    { code: "nl", name: "Dutch", flag: "🇳🇱" },
    { code: "pl", name: "Polish", flag: "🇵🇱" },
    { code: "uk", name: "Ukrainian", flag: "🇺🇦" },
    { code: "vi", name: "Vietnamese", flag: "🇻🇳" },
    { code: "th", name: "Thai", flag: "🇹🇭" },
    { code: "bn", name: "Bengali", flag: "🇧🇩" },
    { code: "ur", name: "Urdu", flag: "🇵🇰" },
    { code: "fa", name: "Persian", flag: "🇮🇷" },
    { code: "ms", name: "Malay", flag: "🇲🇾" },
    { code: "fil", name: "Filipino", flag: "🇵🇭" },
    { code: "ta", name: "Tamil", flag: "🇮🇳" },
    { code: "te", name: "Telugu", flag: "🇮🇳" },
    { code: "mr", name: "Marathi", flag: "🇮🇳" },
    { code: "gu", name: "Gujarati", flag: "🇮🇳" },
    { code: "kn", name: "Kannada", flag: "🇮🇳" },
    { code: "ml", name: "Malayalam", flag: "🇮🇳" },
    { code: "pa", name: "Punjabi", flag: "🇮🇳" },
    { code: "sw", name: "Swahili", flag: "🇰🇪" },
    { code: "he", name: "Hebrew", flag: "🇮🇱" },
    { code: "el", name: "Greek", flag: "🇬🇷" },
    { code: "cs", name: "Czech", flag: "🇨🇿" },
    { code: "sv", name: "Swedish", flag: "🇸🇪" },
    { code: "da", name: "Danish", flag: "🇩🇰" },
    { code: "no", name: "Norwegian", flag: "🇳🇴" },
    { code: "fi", name: "Finnish", flag: "🇫🇮" },
    { code: "hu", name: "Hungarian", flag: "🇭🇺" },
    { code: "ro", name: "Romanian", flag: "🇷🇴" },
    { code: "bg", name: "Bulgarian", flag: "🇧🇬" },
    { code: "sr", name: "Serbian", flag: "🇷🇸" },
    { code: "hr", name: "Croatian", flag: "🇭🇷" },
    { code: "sk", name: "Slovak", flag: "🇸🇰" },
    { code: "ca", name: "Catalan", flag: "🏴" },
];

export function getLanguage(code: string | undefined) {
    if (!code) return undefined;
    const needle = code.toLowerCase();
    return LANGUAGES.find(l => l.code.toLowerCase() === needle);
}

export function languageLabel(code: string | undefined): string {
    if (!code) return "";
    const lang = getLanguage(code);
    return lang ? `${lang.flag} ${lang.name}` : code;
}

/** "zh-CN" vs "zh-cn" match; regional variants like en-US and en count as the same language. */
export function sameLanguage(a: string | undefined, b: string | undefined): boolean {
    if (!a || !b) return false;
    const norm = (code: string) => code.toLowerCase().replace("_", "-");
    const na = norm(a);
    const nb = norm(b);
    if (na === nb) return true;
    // Chinese scripts are not interchangeable even though they share the base tag
    if (na.startsWith("zh") || nb.startsWith("zh")) return false;
    return na.split("-")[0] === nb.split("-")[0];
}
