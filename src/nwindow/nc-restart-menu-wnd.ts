import type NDomLayer from "./ndom";
import type { NDomButton_T } from "./ndom";
import { RESTART_STYLE } from "@chronicle/nwindow/window-style";
import { RestartPointType_T } from "@chronicle/network/game-packets";
import SysString_T from "./sys-string";

const { back: TEX_BACK, button: TEX_BUTTON, buttonDown: TEX_BUTTON_DOWN, buttonOver: arrButtonOver } = RESTART_STYLE;

const BUTTON_LABELS = [SysString_T.ToVillage, SysString_T.ToHideaway, SysString_T.ToCastle, SysString_T.ToSiegeHQ, SysString_T.Fixed]; // village, hideaway, castle, siege HQ, fixed (0x100b7518..0x100b77f4); index is the restart type sent.
const BUTTON_Y = [6, 30, 54, 78, 102];

export class NCRestartMenuWnd { // NCRestartMenuWnd: NCConsole 0x10064824 SetWindowPos(W/2 - 64, H/2 - 64, 128, 128); paint 0x100b6aa0.
    public static getTextures(): string[] { return [TEX_BACK, TEX_BUTTON, TEX_BUTTON_DOWN, ...arrButtonOver]; }

    public readonly element: HTMLDivElement;
    protected readonly buttons: NDomButton_T[] = [];
    protected isActive = false;

    public onRestart: (type: RestartPointType_T) => void = null;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, 128, 128);
        this.element.hidden = true;
        this.element.style.overflow = "hidden";
        layer.tile(this.element, 0, 0, 141, 131, 0, 0, 141, 131, TEX_BACK); // 0x100b6b15 draws a 141x131 rect; only the part inside the window is decoded.

        const [x, width, height] = this.getButtonRect();

        for (let i = 0; i < BUTTON_LABELS.length; i++)
            this.buttons.push(layer.button(this.element, x, BUTTON_Y[i], width, height, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(BUTTON_LABELS[i]), () => this.restart(i as RestartPointType_T)));
    }

    protected getButtonRect(): [x: number, width: number, height: number] { return [16, 96, 23]; }

    public isVisible() { return !this.element.hidden; }
    public getIsActive() { return this.isActive; }
    public setVisible(isVisible: boolean) { this.element.hidden = !isVisible; }

    public placeOnScreen(screenWidth: number, screenHeight: number) { this.layer.place(this.element, Math.trunc(screenWidth * 0.5 - 64), Math.trunc(screenHeight * 0.5 - 64)); }

    public setOptions(available: boolean[]) { // 0x100b6280 / 0x100b6200: unavailable buttons are hidden, the rest keep their slots.
        for (let i = 0; i < this.buttons.length; i++)
            this.buttons[i].hidden = !available[i];
        this.isActive = true;
    }

    protected restart(type: RestartPointType_T) { // 0x100b62c0..0x100b6500: send the type, then hide.
        if (this.onRestart) this.onRestart(type);

        this.deactivate();
    }

    public deactivate() {
        this.setVisible(false);
        this.isActive = false;
    }
}

export default NCRestartMenuWnd;
