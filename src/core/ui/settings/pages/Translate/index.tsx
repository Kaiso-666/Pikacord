import { Strings } from "@core/i18n";
import { LANGUAGES, languageLabel } from "@lib/addons/translate/languages";
import { translatePref } from "@lib/addons/translate/preferences";
import { findAssetId } from "@lib/api/assets";
import { useObservable } from "@lib/api/storage";
import { hideSheet, showSheet } from "@lib/ui/sheets";
import { ActionSheet, BottomSheetTitleHeader, Stack, TableRow, TableRowGroup, TableSwitchRow } from "@metro/common/components";
import { ScrollView, View } from "react-native";

const LANGUAGE_SHEET_KEY = "PikacordTranslateLanguage";

function LanguageSheet() {
    useObservable([translatePref]);

    return <ActionSheet scrollable>
        <BottomSheetTitleHeader title={Strings.TRANSLATE_DEFAULT_LANGUAGE} />
        <View style={{ paddingBottom: 24 }}>
            <TableRowGroup title={Strings.TRANSLATE_LANGUAGE_GROUP}>
                {LANGUAGES.map(language => <TableRow
                    key={language.code}
                    label={`${language.flag} ${language.name}`}
                    trailing={translatePref.defaultLanguage === language.code
                        ? <TableRow.TrailingText text={Strings.TRANSLATE_SELECTED} />
                        : undefined}
                    onPress={() => {
                        translatePref.defaultLanguage = language.code;
                        hideSheet(LANGUAGE_SHEET_KEY);
                    }}
                />)}
            </TableRowGroup>
        </View>
    </ActionSheet>;
}

export default function TranslateSettings() {
    useObservable([translatePref]);

    const languageIcon = findAssetId("GlobeEarthIcon") ?? findAssetId("LanguageIcon") ?? findAssetId("ChatIcon");
    const chatIcon = findAssetId("ChatIcon");

    return (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 38 }}>
            <Stack style={{ paddingVertical: 24, paddingHorizontal: 12 }} spacing={24}>
                <TableRowGroup title={Strings.BUNNY_TRANSLATE}>
                    <TableSwitchRow
                        label={Strings.TRANSLATE_ENABLE}
                        subLabel={Strings.TRANSLATE_ENABLE_DESC}
                        icon={<TableRow.Icon source={languageIcon!} />}
                        value={!!translatePref.enabled}
                        onValueChange={(value: boolean) => {
                            translatePref.enabled = value;
                        }}
                    />
                </TableRowGroup>
                <TableRowGroup title={Strings.TRANSLATE_LANGUAGE_GROUP}>
                    <TableRow
                        arrow
                        label={Strings.TRANSLATE_DEFAULT_LANGUAGE}
                        subLabel={languageLabel(translatePref.defaultLanguage)}
                        icon={<TableRow.Icon source={languageIcon!} />}
                        onPress={() => showSheet(LANGUAGE_SHEET_KEY, LanguageSheet)}
                    />
                    <TableSwitchRow
                        label={Strings.TRANSLATE_AUTO_REPLY}
                        subLabel={Strings.TRANSLATE_AUTO_REPLY_DESC}
                        icon={<TableRow.Icon source={chatIcon!} />}
                        value={!!translatePref.autoTranslateReplies}
                        onValueChange={(value: boolean) => {
                            translatePref.autoTranslateReplies = value;
                        }}
                    />
                    <TableSwitchRow
                        label={Strings.TRANSLATE_SHOW_LANGUAGES}
                        subLabel={Strings.TRANSLATE_SHOW_LANGUAGES_DESC}
                        icon={<TableRow.Icon source={chatIcon!} />}
                        value={!!translatePref.showLanguages}
                        onValueChange={(value: boolean) => {
                            translatePref.showLanguages = value;
                        }}
                    />
                </TableRowGroup>
            </Stack>
        </ScrollView>
    );
}
