import type { default as NDomLayer, NDomButton_T } from "./ndom";

export enum JoypadSide_T { Center = 0, Left = 1, Right = 2 }
type JoypadFrame_T = { back: HTMLDivElement, grip: HTMLDivElement, arrBars: HTMLDivElement[], nextButton: NDomButton_T, prevButton: NDomButton_T };

const TEX_PATH = "L2UI_CH3.Joypad.";
const TEX_BACK = `${TEX_PATH}joypad_back`;
const arrShoulders = ["L", "R"].map(name => `${TEX_PATH}joypad_${name}`);
const arrSlots = [[39, 25], [76, 43], [113, 25], [76, 7]]; // C4 0x101061f0

export const TEX_JOYPAD = "L2UI_CH3.ShortcutWnd.shortcut_joypad";
export const JOYPAD_HEIGHT = 82;
export const JOYPAD_WIDTH = 172;
export const JOYPAD_TEXTURES = [TEX_BACK, ...arrShoulders, ...arrShoulders.map(texture => `${texture}_HOLD`)];

export function getJoypadSlot(slot: number, side: JoypadSide_T): [number, number] {
    const [x, y] = arrSlots[slot % 4], group = Math.trunc(slot / 4);

    return group === side ? [x, y] : null;
}

export function layoutJoypad(layer: NDomLayer, { back, grip, arrBars, nextButton, prevButton }: JoypadFrame_T) {
    const width = JOYPAD_WIDTH - 12;

    layer.place(grip, 0, 0, 12, JOYPAD_HEIGHT);
    layer.place(nextButton, 13, 19);
    layer.place(prevButton, 13, 49);
    [nextButton, prevButton].forEach((button, index) => {
        const texture = `L2UI_CH3.ShortcutWnd.shortcut_${index ? "prevv" : "nextv"}`;

        button.setTextures(texture, `${texture}_down`, layer.hasTexture(`${texture}_over`) ? `${texture}_over` : texture);
    });
    layer.placeTile(back, 12, 0, width, JOYPAD_HEIGHT, 0, 0, width, JOYPAD_HEIGHT, TEX_BACK);
    [[0, 8], [8, JOYPAD_HEIGHT - 16], [JOYPAD_HEIGHT - 8, 8]].forEach(([y, height], index) => layer.placeTile(arrBars[index], 0, y, 12, height, 0, 0, 12, 8, `L2UI_CH3.FrameCtrl.smallbar${index + 1}`));
}

export function paintJoypadSide(layer: NDomLayer, shoulders: HTMLDivElement[], side: JoypadSide_T) { // C4 0x10107400
    shoulders.forEach((element, index) => layer.placeTile(element, index ? 130 : 38, 6, 16, 14, 0, 0, 16, 14, `${arrShoulders[index]}${side === index + 1 ? "_HOLD" : ""}`));
}
