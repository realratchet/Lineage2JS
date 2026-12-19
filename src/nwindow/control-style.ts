import NWindowStyle from "./nwindow-style";

export const SCROLLBAR_METRICS = { width: 15, thumbX: 0, thumbWidth: 15, thumbCapHeight: 8, thumbCenterSourceHeight: 8, minThumbHeight: 15, isThumbHidden: true };
export const BUTTON_CAPTION_STYLE = { disabledColor: NWindowStyle.DISABLED_LABEL_COLOR, isFitted: true };
export const CONTROL_SOUNDS = { silentMenuButton: "characterStatus", selectedTab: true, tabClick: false }; // C4 0x100b7de0
export const BUTTON_STOCK_SOURCES = new Map<string, string>(); // skin textures whose stock source is a 67x19 crop
export const LINK_LINE_STYLE = { line: "underline", offset: "", skipInk: "" };
export const COMBO_METRICS = { face: 17, row: 17, rowPitch: 17, captionOffset: 0 };
export const MULTI_EDIT_BACK_TEXTURE: string = null;
