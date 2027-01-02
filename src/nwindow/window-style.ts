import type { MainTab_T } from "./nc-main-wnd";
import NWindowStyle from "./nwindow-style";
import { SKIN_SLOTS } from "./skin-textures";

export type TileRect_T = [x: number, y: number, w: number, h: number, u: number, v: number, uw: number, vh: number];

export const SKILL_STYLE = { back: "L2UI_CH3.SkillWnd.Skill_Back", tab: "L2UI_CH3.SkillWnd.Skill_Tab2", tabSelected: "L2UI_CH3.SkillWnd.Skill_Tab1", tabOver: ["L2UI_CH3.SkillWnd.Skill_Tab2_over"] };
export const ACTION_STYLE = { back: "L2UI_CH3.ActionWnd.Action_Back", outline: "L2UI_CH3.InventoryWnd.Inventory_OutLine", pressed: "L2UI_CH3.InventoryWnd.Inventory_OutLine_down" };
export const MENU_STYLE = { back: ["L2UI_CH3.SmallWnd.Smallwindow_back1", "L2UI_CH3.SmallWnd.Smallwindow_back2", "L2UI_CH3.SmallWnd.Smallwindow_back3"], grip: ["L2UI_CH3.FrameCtrl.smallbar1", "L2UI_CH3.FrameCtrl.smallbar2", "L2UI_CH3.FrameCtrl.smallbar3"], buttons: [1, 2, 3, 4].map(index => `L2UI_CH3.MenuIcon.MenuButton${index}`), downSuffix: "_down", overSuffixes: ["_over"] };
export const PLUGIN_STYLE = { back: "L2UI_CH3.MacroWnd.macro2_back", backWidth: 256, backBottom: 376 };
export const RESTART_STYLE = { back: "L2UI_CH3.SystemMenuWnd.system2_back", button: SKIN_SLOTS.bigButton as string, buttonDown: SKIN_SLOTS.bigButtonDown as string, buttonOver: [`?${SKIN_SLOTS.bigButton}_over`] };
export const SUMMON_STYLE = {
    header: "L2UI_CH3.SummonWnd.summon_back1", headerCrop: [256, 67], strip: ["L2UI_CH3.SummonWnd.summon_back2"], panes: ["L2UI_CH3.SummonWnd.summon_back31", "L2UI_CH3.SummonWnd.summon_back32"], paneRect: [0, 0, 256, 91, 0, 0, 256, 91] as TileRect_T,
    tab: "L2UI_CH3.SummonWnd.summon_tab2", tabSelected: "L2UI_CH3.SummonWnd.summon_tab1", tabOver: ["L2UI_CH3.SummonWnd.summon_tab2_over"], tabCrop: [74, 23], folded: "L2UI_CH3.SummonWnd.SummonIcon", caption: "NWindow.Icon.chatback",
    outline: "L2UI_CH3.InventoryWnd.Inventory_OutLine", pressed: "L2UI_CH3.InventoryWnd.Inventory_OutLine_down", bars: ["ps_HPbar", "ps_MPbar"].map(name => `L2UI_CH3.PlayerStatusWnd.${name}`), barCropHeight: 12
};
export const PET_STYLE = {
    header: "L2UI_CH3.PetWnd.Petinterface_back1", headerCrop: [256, 95], strip: ["L2UI_CH3.PetWnd.Petinterface_back2"], panes: [1, 2, 3].map(index => `L2UI_CH3.PetWnd.Petinterface_back3${index}`), paneRect: [0, 0, 256, 91, 0, 0, 256, 91] as TileRect_T,
    tab: "L2UI_CH3.PetWnd.petinterface_tab2", tabSelected: "L2UI_CH3.PetWnd.petinterface_tab1", tabOver: ["L2UI_CH3.PetWnd.petinterface_tab2_over"], tabCrop: [74, 23], folded: "L2UI_CH3.PetWnd.PetIcon", caption: "NWindow.Icon.chatback",
    outline: "L2UI_CH3.InventoryWnd.Inventory_OutLine", pressed: "L2UI_CH3.InventoryWnd.Inventory_OutLine_down", equipped: "L2UI_CH3.PetWnd.petitem_click", narrowBar: 85, wideBar: 206, barCropHeight: 12,
    bars: ["ps_HPbar", "ps_MPbar", "ps_ExPbar", "ps_foodbar"].map(name => `L2UI_CH3.PlayerStatusWnd.${name}`), weights: [1, 2, 3, 4].map(index => `L2UI_CH3.PlayerStatusWnd.ps_weightbar${index}`)
};
export const EVENT_MATCH_STYLE = { back: "L2UI_CH3.Minimap.MapBack", backCrop: [256, 108] };
export const MAIN_STYLE = {
    back: "L2UI_CH3.TabButton.MainWndTabBack", selectedSuffix: "On",
    tabs: { status: "L2UI_CH3.TabButton.MainWndTabBtn1", skills: "L2UI_CH3.TabButton.MainWndTabBtn2", actions: "L2UI_CH3.TabButton.MainWndTabBtn3", clan: "L2UI_CH3.TabButton.MainWndTabBtn4", quest: "L2UI_CH3.TabButton.MainWndTabBtn5" } as Record<MainTab_T, string>,
    icons: { status: "L2UI_CH3.TabButton.MainWndTabIcon1", skills: "L2UI_CH3.TabButton.MainWndTabIcon2", actions: "L2UI_CH3.TabButton.MainWndTabIcon3", clan: "L2UI_CH3.TabButton.MainWndTabIcon4", quest: "L2UI_CH3.TabButton.MainWndTabIcon5" } as Record<MainTab_T, string>
};
export const OPTION_STYLE = { back: "L2UI_ch3.OptionWnd.option3_back", strip: ["L2UI_ch3.SSQWnd.ssq_back"], tab: "L2UI_ch3.TabButton.normal_tab_on", tabSelected: "L2UI_ch3.TabButton.normal_tab", tabCrop: [78, 23, 74], initialize: "L2UI_ch3.button.smallbutton2", initializeDown: "L2UI_ch3.button.smallbutton2_down", checkBoxes: ["L2UI.Control.CheckBox", "L2UI.ActionWnd.CheckBox_checked"] };
export const CALC_STYLE = {
    size: [256, 211], backY: 20, display: [34, 40, 188, 17], keyAt: [35, 66], keyGap: 4, rowPitch: 27, button: [91, 182, 76, 23],
    back: "l2ui_ch3.calculate.calculate2_back", backCrop: [256, 191], keyPrefix: "L2UI_CH3.Calculate.Calculate2_", keyCrop: [35, 73]
};
export const RECIPE_BOOK_STYLE = {
    size: [256, 401], backY: 20, label: [11, 32], counter: [246, 33], list: [9, 48, 239, 279], rowCount: 8, cellWidth: 37, slotOffset: 0, trashAt: [208, 347],
    back: "L2UI_CH3.RecipeWnd.Recipe2_Back", backCrop: [256, 381], trash: "L2UI_CH3.InventoryWnd.Inventory_trash", trashDrag: "L2UI_CH3.InventoryWnd.Inventory_trash_Drag"
};
export const RECIPE_TREE_STYLE = {
    size: [256, 401], backY: 20, icon: [16, 29], text: [58, 28], labelY: 44, labelPitch: 16, level: [214, 57], list: [7, 108, 242, 254], viewWidth: 226, button: [91, 372, 76, 23],
    back: "L2UI_CH3.RecipeWnd.Recipe5_Back", backCrop: [256, 381]
};
export const RECIPE_MAKE_STYLE = {
    size: [256, 401], backY: 20, header: [0, 20], icon: [16, 29], labelY: 44, labelPitch: 16, ingredientLabel: [11, 124], resultLabel: [11, 290], mpLabel: [18, 261], mpBar: [75, 261, 165, 12],
    count: [14, 313], countGap: 0, result: [14, 329, 226, 39], list: [10, 141, 238, 103], cellWidth: 37, tree: [206, 71], buttonX: [11, 91, 171], buttonY: 372, buttonSize: [76, 23],
    back: "L2UI_CH3.RecipeWnd.Recipe4_Back", backCrop: [256, 381], mp: "L2UI_CH3.PlayerStatusWnd.ps_mpbar", mpCrop: [8, 12], outline: ["L2UI_CH3.Etc.menu_outline", "L2UI_CH3.Etc.menu_outline_down"]
};
export const RECIPE_LIST_STYLE = {
    size: [256, 401], backY: 20, label: [11, 32], mpLabel: [18, 323], mpBar: [75, 323, 165, 12], adena: [157, 341], list: [9, 49, 238, 254],
    textX: 49, iconAt: [7, 11], textY: [7, 21, 35], selection: [0, 4, 216, 46],
    back: "L2UI_CH3.RecipeWnd.Recipe3_Back", backCrop: [256, 381], mp: "L2UI_CH3.PlayerStatusWnd.ps_mpbar", mpCrop: [8, 12], selected: "L2UI_CH3.etc.IconSelect2", selectedCropHeight: 40, hitTop: 4, hitPitch: 47, rowTop: 0, rowPitch: 50
};
export const RECIPE_SHOP_STYLE = {
    size: [256, 401], backY: 20, labels: [[11, 32], [11, 198]], lists: [[9, 48, 239, 139], [9, 215, 239, 139]], cellWidth: 37, slotOffset: 0, arrows: [112, 130, 194], buttonX: [171, 91, 11], buttonY: 372, buttonSize: [76, 23],
    back: "L2UI_CH3.RecipeWnd.Recipe1_Back", backCrop: [256, 381], up: "L2UI_CH3.ScrollBar.ScrollBarUpBtn", upPressed: "L2UI_CH3.ScrollBar.ScrollBarUpOnBtn", down: "L2UI_CH3.ScrollBar.ScrollBarDownBtn", downPressed: "L2UI_CH3.ScrollBar.ScrollBarDownOnBtn", arrowCrop: [15, 15] as [number, number]
};
export const PLEDGE_POWER_STYLE = {
    size: [256, 401], backY: 20, nameAt: [23, 54], nameColor: 0xffffff00, buttonX: [51, 131], buttonY: 372, buttonSize: [76, 23],
    places: [[21, 87], [32, 107], [142, 107], [32, 126], [32, 145], [32, 164], [21, 191], [32, 210], [32, 229], [32, 248], [21, 275], [32, 294], [32, 313], [32, 332]],
    back: "L2UI_CH3.BloodHoodWnd.empower_back", backCrop: [256, 381], checkedDisabled: "L2UI.ActionWnd.CheckBox_checked_unable"
};
type MiniLogo_T = { texture: string, width: number, height: number };
export const LOGIN_STYLE = { miniLogo: { texture: "L2Font-e.mini_logo-e", width: 232, height: 120 } as MiniLogo_T };
export const COMMUNITY_STYLE = { boardBack: null as string, caption: "NWindow.Icon.chatback", icon: "L2UI_CH3.BoardWnd.board_icon" };
export const INVENTORY_STYLE = {
    back: "L2UI_CH3.InventoryWnd.Inventory_Back", tab: "L2UI_CH3.InventoryWnd.Inventory_tab2", tabSelected: "L2UI_CH3.InventoryWnd.Inventory_tab1", henna: "L2UI_CH3.InventoryWnd.Inventory_Mark",
    folded: "L2UI_CH3.MenuIcon.Menuicon2", caption: "NWindow.Icon.chatback", trash: "L2UI_CH3.InventoryWnd.Inventory_trash", trashActive: "L2UI_CH3.InventoryWnd.Inventory_trash_drag",
    crystal: "L2UI_CH3.InventoryWnd.Inventory_recipe", crystalActive: "L2UI_CH3.InventoryWnd.Inventory_recipe_drag", weightBars: [1, 2, 3, 4, 5].map(index => `L2UI_CH3.PlayerStatusWnd.PS_weightbar${index}`), lightBarCropHeight: 12
};
export const SIEGE_STYLE = {
    back: "L2UI_ch3.SiegeWnd.Siege_Back1", backCrop: [256, 105], strip: ["L2UI_CH3.SiegeWnd.Siege_Back2"], dateBack: "L2UI_ch3.SiegeWnd.siege_back31", partBack: "L2UI_ch3.SiegeWnd.siege_back32", pageRect: [0, 0, 256, 253, 0, 0, 256, 253] as TileRect_T,
    tab: "L2UI_ch3.SiegeWnd.siege_Tab3", tabsSelected: ["L2UI_ch3.SiegeWnd.siege_Tab1", "L2UI_ch3.SiegeWnd.siege_Tab2", "L2UI_ch3.SiegeWnd.siege_Tab2"], tabCrop: [74, 23], button: "L2UI_ch3.button.btn1_normal", buttonDown: "L2UI_ch3.button.btn1_normalon",
    size: [256, 401], backY: 20, page: [148, 253], tabs: [12, 125, 75, 74, 23], castleY: 41, ownerY: [70, 86, 102], dateY: [30, 50],
    list: [7, 18, 242, 200], listColumns: [130, 112], buttonY: 224, buttonSize: [76, 23], cancelApplication: [130, 104]
};
export const CHAT_FILTER_STYLE = { back: "L2UI_CH3.ChatWnd.Chatting_Back5", button: SKIN_SLOTS.button as string, buttonDown: SKIN_SLOTS.buttonDown as string };
export const CHAT_STYLE = { tab: "L2UI_CH3.ChatWnd.Chatting_Tab2", tabSelected: "L2UI_CH3.ChatWnd.Chatting_Tab1", tabOver: "L2UI_CH3.ChatWnd.Chatting_Tab2_over", option: "L2UI_CH3.ChatWnd.Chatting_Option1", optionDown: "L2UI_CH3.ChatWnd.Chatting_Option2" };
export const SHORTCUT_STYLE = { outline: "L2UI_CH3.Etc.menu_outline", outlineDown: "L2UI_CH3.Etc.menu_outline_down", pageColor: NWindowStyle.DEFAULT_COLOR as number };
