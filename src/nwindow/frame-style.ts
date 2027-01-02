import { SKIN_SLOTS } from "./skin-textures";

export type FrameCrops_T = Record<"left" | "middle" | "right" | "close" | "minimize", number[]>;

export const FRAME_METRICS = { height: 20, left: 16, right: 16, captionX: 20, captionY: 6, close: [23, 3, 15, 15], minimize: [40, 3, 15, 15], soleMinimizeX: 23 };
export const FRAME_CROPS: FrameCrops_T = { left: null, middle: null, right: null, close: null, minimize: null }; // sizes of the stock frame textures that differ from the skin ones
export const FRAME_TEXTURES: Record<"frameLeft" | "frameMid" | "frameRight" | "frameClose" | "frameCloseDown" | "frameMinimize" | "frameMinimizeDown", string> = SKIN_SLOTS;
