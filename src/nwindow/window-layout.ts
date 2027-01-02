export const MAIN_LAYOUT = { width: 256, height: 401, backY: 20, backHeight: 46, tabX: 12, tabY: 25, tabPitch: 45, tabWidth: 44, tabHeight: 41 };
export const PAGE_LAYOUT = { width: 256, height: 335, gmY: 20, gmHeight: 355, cellPitch: 37 };
export const SKILL_LAYOUT = { y: 66, height: 335, tabX: 12, tabY: 8, tabPitch: 95, tabWidth: 94, tabHeight: 23, listX: 9, listY: 40, listWidth: 239, listHeight: 280 };
export const ACTION_LAYOUT = { y: 66, height: 335, backY: 0, backHeight: 335, labelX: 22, labels: [11, 141, 201], listX: 18, lists: [[25, 104], [155, 34], [215, 104]], listWidth: 219 };
export const CLAN_LAYOUT = {
    y: 66, height: 335, backY: 0, backHeight: 335, headerY: 62, headerHeight: 19, listX: 8, listY: 81, listWidth: 240, listHeight: 118, rowTop: 0, rowHeight: 17, visibleRows: 7, cellY: 2, cellTextX: 10,
    buttonX: 11, buttonPitch: 80, buttonY: [202, 227, 252, 281, 306], buttonWidth: 76, buttonHeight: 23
};
export const INVENTORY_LAYOUT = {
    width: 256, height: 401, backY: 20, backHeight: 381, equipment: [8, 31, 240, 122], henna: [223, 39, 26, 80], bag: [9, 189, 236, 139], tabX: 12, tabY: 159, tabPitch: 95, tabWidth: 94, tabHeight: 23,
    adenaIcon: [98, 355], adena: [199, 356], countY: 162, weightIcon: [98, 372], weight: [117, 372, 85, 12], weightText: [42.5, 2], crystal: [14, 351], trash: [208, 351], targetSize: 34,
    slots: [6, 44, 82].flatMap(y => [6, 45, 84, 129, 168].map(x => [x, y]))
};
export const CHAT_LAYOUT = {
    width: 348, bottom: 0, minHeight: 187, maxHeight: 502, resizeStep: 15, heightKey: "height", resizeFrame: [-3, 13], list: [0, 0], listInset: 46, scroll: [5, 10], scrollInset: 10, text: [23, 14], rowInset: 10, rowHeight: 15,
    tabX: 23, tabY: 46, tabPitch: 64, tabWidth: 64, tabHeight: 23, edit: [39, 303], option: [5, 20, 15], filterY: -191
};
export const CHAT_FILTER_LAYOUT = { width: 256, height: 191, buttonX: [51, 131], buttonY: 160, buttonWidth: 76, buttonHeight: 23 };
export const MENU_LAYOUT = { width: 173, height: 46, right: 173, gripWidth: 12, buttonX: 19, buttonY: 6, buttonPitch: 37, buttonSize: 34 };
export const TOOLTIP_LAYOUT = { padding: 5, pitch: 19 };
export const HTML_LAYOUT = { lineSpacing: 6, boardScrollBarReserve: 16 };
export const PET_STATUS_LAYOUT = { position: [0, 76], height: 46 };
export const CLASS_TOOLTIP_LAYOUT = { textX: 5, textY: 11 };
export const SHORTCUT_LAYOUT = { width: 46, height: 504, iconAcross: 7, hitAcross: 6, page: [[22, 16, 17], [19, 18, 14]] };
export const PET_LAYOUT = {
    position: [172, 76], width: 256, height: 229, headerY: 20, headerHeight: 95, paneY: 138, paneHeight: 91, tabX: 12, tabY: 115, tabPitch: 75, tabSize: [74, 23], cellWidth: 37, actions: [18, 9, 219, 69], items: [18, 9, 235, 69],
    rename: [167, 28, 76, 23], bars: [[35, 51], [35, 65], [35, 79], [35, 93], [156, 51]], level: [15, 33, 35], gauges: [[77, 53], [77, 67]], exp: [138, 81], food: [138, 95], weight: [198, 53], points: [198, 66],
    stats: { labelX: [17, 132], valueX: [89, 214], pitch: 14 } // C4 0x100dba3f
};
export const SUMMON_LAYOUT = {
    position: [172, 76], width: 256, height: 201, headerY: 20, headerHeight: 67, paneY: 110, paneHeight: 91, tabX: 12, tabY: 87, tabPitch: 75, tabSize: [74, 23], cellWidth: 37, actions: [18, 9, 219, 69],
    bars: [[35, 51], [35, 65]], level: [15, 33, 35], gauges: [[77, 53], [77, 67]], stats: { labelX: [17, 132], valueX: [89, 214], pitch: 14 }
};
