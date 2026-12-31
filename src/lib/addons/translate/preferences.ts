import { createStorage } from "@lib/api/storage";

export interface TranslatePreferences {
    enabled: boolean;
    defaultLanguage: string;
    autoTranslateReplies: boolean;
    showLanguages: boolean;
}

export const translatePref = createStorage<TranslatePreferences>(
    "translate/preferences.json",
    {
        dflt: {
            enabled: true,
            defaultLanguage: "en",
            autoTranslateReplies: true,
            showLanguages: true,
        }
    }
);

export const TranslateDefaults: TranslatePreferences = {
    enabled: true,
    defaultLanguage: "en",
    autoTranslateReplies: true,
    showLanguages: true,
};
