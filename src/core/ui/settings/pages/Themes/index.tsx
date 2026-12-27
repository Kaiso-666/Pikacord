import { formatString, Strings } from "@core/i18n";
import AddonPage from "@core/ui/components/AddonPage";
import ThemeCard from "@core/ui/settings/pages/Themes/ThemeCard";
import { useProxy } from "@core/vendetta/storage";
import { getCurrentTheme, installTheme, themes, VdThemeInfo } from "@lib/addons/themes";
import {
    colorsPref,
    getTranslucencyAmount,
    getTranslucencyBlur,
    notifyThemesLive,
    setTranslucencyAmount,
    setTranslucencyBlur,
} from "@lib/addons/themes/colors/preferences";
import { updateBunnyColor } from "@lib/addons/themes/colors/updater";
import { Author } from "@lib/addons/types";
import { findAssetId } from "@lib/api/assets";
import { settings } from "@lib/api/settings";
import { useObservable } from "@lib/api/storage";
import { ActionSheet, BottomSheetTitleHeader, Button, Slider, TableRowGroup, TableRowIcon, TableSwitchRow, TableRow, TableRadioGroup, TableRadioRow } from "@metro/common/components";
import { useEffect, useState } from "react";
import { ScrollView } from "react-native";

function SliderRow({ label, value, min, max, step, format, onChange, onChangeEnd }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    format: (value: number) => string;
    onChange: (value: number) => void;
    onChangeEnd: (value: number) => void;
}) {
    const [current, setCurrent] = useState(value);
    useEffect(() => setCurrent(value), [value]);

    return <TableRow
        label={label}
        trailing={<TableRow.TrailingText text={format(current)} />}
        subLabel={
            <Slider
                value={current}
                minValue={min}
                maxValue={max}
                step={step}
                onChange={(next: number) => {
                    setCurrent(next);
                    onChange(next);
                }}
                onChangeEnd={(next: number) => {
                    setCurrent(next);
                    onChangeEnd(next);
                }}
            />
        }
    />;
}

export default function Themes() {
    useProxy(settings);
    useProxy(themes);

    return (
        <AddonPage<VdThemeInfo>
            title={Strings.THEMES}
            searchKeywords={[
                "data.name",
                "data.description",
                p => p.data.authors?.map((a: Author) => a.name).join(", ") ?? ""
            ]}
            sortOptions={{
                "Name (A-Z)": (a, b) => a.data.name.localeCompare(b.data.name),
                "Name (Z-A)": (a, b) => b.data.name.localeCompare(a.data.name)
            }}
            installAction={{
                label: "Install a theme",
                fetchFn: installTheme
            }}
            items={Object.values(themes)}
            safeModeHint={{
                message: formatString("SAFE_MODE_NOTICE_THEMES", { enabled: Boolean(settings.safeMode?.currentThemeId) }),
                footer: settings.safeMode?.currentThemeId && <Button
                    size="small"
                    text={Strings.DISABLE_THEME}
                    onPress={() => delete settings.safeMode?.currentThemeId}
                    style={{ marginTop: 8 }}
                />
            }}
            CardComponent={ThemeCard}
            OptionsActionSheetComponent={() => {
                useObservable([colorsPref]);

                return <ActionSheet>
                    <BottomSheetTitleHeader title="Options" />
                    <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingVertical: 20, gap: 12 }}>
                        <TableRadioGroup
                            title="Override Theme Type"
                            defaultValue={colorsPref.type ?? "auto"}
                            hasIcons={true}
                            onChange={type => {
                                colorsPref.type = type !== "auto" ? type as "dark" | "light" : undefined;
                                getCurrentTheme()?.data && updateBunnyColor(getCurrentTheme()!.data!, { update: true });
                            }}
                        >
                            <TableRadioRow icon={<TableRowIcon source={findAssetId("RobotIcon")} />} label="Auto" value="auto" />
                            <TableRadioRow icon={<TableRowIcon source={findAssetId("ThemeDarkIcon")} />} label="Dark" value="dark" />
                            <TableRadioRow icon={<TableRowIcon source={findAssetId("ThemeLightIcon")} />} label="Light" value="light" />
                        </TableRadioGroup>

                        <TableRowGroup title="Settings">
                            <TableSwitchRow
                                label="Show Chat Background"
                                subLabel="Shows or hides the theme's background image in chat"
                                icon={<TableRow.Icon source={findAssetId("ImageIcon")} />}
                                value={colorsPref.customBackground !== "hidden"}
                                onValueChange={(value) => {
                                    colorsPref.customBackground = value ? null : "hidden";
                                    notifyThemesLive();
                                }}
                            />
                        </TableRowGroup>

                        <TableRowGroup title="Translucent UI">
                            <TableSwitchRow
                                label="Translucent UI"
                                subLabel="Floats the theme background behind blurred, see-through panels"
                                icon={<TableRow.Icon source={findAssetId("ImageIcon")} />}
                                value={!!colorsPref.translucentUi}
                                onValueChange={(value) => {
                                    colorsPref.translucentUi = value;
                                    notifyThemesLive();
                                }}
                            />
                            {colorsPref.translucentUi && <>
                                <SliderRow
                                    label="Translucency"
                                    value={getTranslucencyAmount()}
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    format={value => `${Math.round(value * 100)}%`}
                                    onChange={value => setTranslucencyAmount(value)}
                                    onChangeEnd={value => setTranslucencyAmount(value, true)}
                                />
                                <SliderRow
                                    label="Blur Radius"
                                    value={getTranslucencyBlur()}
                                    min={0}
                                    max={25}
                                    step={1}
                                    format={value => `${Math.round(value)}`}
                                    onChange={value => setTranslucencyBlur(value)}
                                    onChangeEnd={value => setTranslucencyBlur(value, true)}
                                />
                            </>}
                        </TableRowGroup>
                    </ScrollView>
                </ActionSheet>;
            }}
        />
    );
}