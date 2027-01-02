import type NDomLayer from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCMinimizedWnd from "./nc-minimized-wnd";
import { FontType_T } from "./nwindow-canvas";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_CH3.SystemMenuWnd.systemmenu_back";
const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const WIDTH = 172;
const HEIGHT = 295;
const TEX_FOLDED = "L2UI_CH3.MenuIcon.Menuicon4";
const arrIcons = Array.from({ length: 7 }, (_, i) => `L2UI_CH3.SystemMenuWnd.systemicon${i + 1}`);
const arrLabels: [number, string][] = [[SysString_T.Community, "(Alt+B)"], [SysString_T.Macro, "(Alt+R)"], [SysString_T.Help, null], [SysString_T.Petition, null], [SysString_T.Options, null], [SysString_T.Restart, null], [SysString_T.ExitGame, null]]; // paint 0x100b6ca0: sysstring "%s %s" with the hotkey suffix.

export type SystemMenuItem_T = "community" | "macro" | "help" | "petition" | "options" | "restart" | "exit";

const arrItems: SystemMenuItem_T[] = ["community", "macro", "help", "petition", "options", "restart", "exit"];

export class NCSystemMenuWnd { // NCSystemMenuWnd (vtable 0x101bd030): NCConsole 0x10061869 SetWindowPos(W-172, H-295-46, 172, 295), style 0x3002; OnCreate 0x100b7860.
    public static getTextures() {
        return [TEX_BACK, ...arrIcons.flatMap(path => [path, `${path}_down`, `?${path}_over`]), ...NCFrameCtrl.getTextures(), ...NCMinimizedWnd.getTextures(TEX_FOLDED)];
    }
    public readonly element: HTMLDivElement;
    public onSelect: (item: SystemMenuItem_T) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly minimized: NCMinimizedWnd;
    protected readonly arrButtons: HTMLElement[] = [];
    protected readonly arrLabelElements: HTMLDivElement[] = [];

    public constructor(layer: NDomLayer) {
        const manager = layer.getManager(), { width, height, folded } = this.getLayout();

        this.layer = layer;
        this.element = layer.createWindow(0, 0, width, height);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        this.minimized = new NCMinimizedWnd(layer, this.element, () => this.setVisible(true), folded, SysString_T.SystemAltX, false);
        this.createBackground();
        NCFrameCtrl.createDOM(layer, this.element, width, manager.getSysString(SysString_T.SystemMenu), true, () => this.setVisible(false), null, () => this.minimized.minimize());

        this.createItems();
    }

    protected getLayout() { return { width: WIDTH, height: HEIGHT, folded: TEX_FOLDED }; }
    protected createBackground() { this.layer.tile(this.element, 0, 20, WIDTH, HEIGHT - 20, 0, 0, WIDTH, HEIGHT - 20, TEX_BACK); }

    protected createItems() {
        const layer = this.layer, manager = layer.getManager();

        arrIcons.forEach((path, index) => { // icon buttons 36x36 at (13, 29 + 37i), labels at (51, 43 + 37i).
            const [labelId, suffix] = arrLabels[index];
            const label = manager.formatWindowKeyText(suffix ? `${manager.getSysString(labelId)} ${suffix}` : manager.getSysString(labelId));
            const button = layer.button(this.element, 13, 29 + index * 37, 36, 36, path, `${path}_down`, null, null, () => { if (this.onSelect) this.onSelect(arrItems[index]); });

            button.setAttribute("role", "button");
            button.setAttribute("aria-label", label);
            this.arrButtons.push(button);
            this.arrLabelElements.push(layer.text(this.element, label, TEXT_COLOR, FontType_T.SMALL, 51, 43 + index * 37));
        });
        this.updateKeyBindings();
    }

    public placeOnScreen(width: number, height: number) { this.minimized.place(width - WIDTH, height - HEIGHT - 46); }
    public isVisible() { return !this.element.hidden; }
    public updateKeyBindings() {
        const manager = this.layer.getManager(), canvas = manager.canvas, lineHeight = canvas.getLineHeight();

        arrLabels.forEach(([id, suffix], index) => {
            const label = manager.formatWindowKeyText(suffix ? `${manager.getSysString(id)} ${suffix}` : manager.getSysString(id));
            const element = this.arrLabelElements[index], arrLines = canvas.wrapText(label, WIDTH - 57);

            this.arrButtons[index].setAttribute("aria-label", label);
            this.layer.renderText(element, arrLines.join("\n"), TEXT_COLOR);
            this.layer.place(element, 51, 43 + index * 37 - Math.trunc((arrLines.length - 1) * lineHeight / 2));
        });
    }
    public setVisible(visible: boolean) {
        if (visible && this.minimized.isVisible()) this.minimized.restore(true);
        this.element.hidden = !visible;
        this.minimized.hide();
    }
}

export default NCSystemMenuWnd;
