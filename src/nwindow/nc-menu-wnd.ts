import type NDomLayer from "./ndom";
import { CONTROL_SOUNDS } from "@chronicle/nwindow/control-style";
import { MENU_LAYOUT } from "@chronicle/nwindow/window-layout";
import SysString_T from "./sys-string";
import { MENU_STYLE } from "@chronicle/nwindow/window-style";

const { back: arrBack, grip: arrGrip, buttons: arrTextures, downSuffix, overSuffixes } = MENU_STYLE;
export type MenuButton_T = "characterStatus" | "inventory" | "map" | "community" | "system";
export type MenuEntry_T = [button: MenuButton_T, label: SysString_T];
const arrEntries: MenuEntry_T[] = [["characterStatus", SysString_T.CharacterStatusAltI], ["inventory", SysString_T.InventoryAltV], ["map", SysString_T.MapAltM], ["system", SysString_T.SystemAltX]];

export class NCMenuWnd {
    public static getTextures() { return [...arrBack, ...arrGrip, ...arrTextures.flatMap(path => [path, `${path}${downSuffix}`, ...overSuffixes.map(suffix => `?${path}${suffix}`)])]; }
    public readonly element: HTMLDivElement;
    public onSelect: (button: MenuButton_T) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly arrButtonElements: HTMLElement[] = [];

    public constructor(layer: NDomLayer) {
        const { width, height, buttonX, buttonY, buttonPitch, buttonSize } = MENU_LAYOUT;

        this.layer = layer;
        this.element = layer.createWindow(0, 0, width, height);
        this.element.classList.add("ndom-opaque"); // NCConsole 0x100617f6 creates NCMenuWnd with style 0x85002; bit 0x80000 skips TransparencyMode.
        this.element.hidden = true;
        this.element.setAttribute("role", "toolbar");
        this.element.setAttribute("aria-label", "Game menu");

        this.drawBack();

        const entries = this.getEntries();

        arrTextures.forEach((path, index) => {
            const [name, labelId] = entries[index], label = layer.getManager().getSysString(labelId), isSilent = name === CONTROL_SOUNDS.silentMenuButton;
            const select = () => { if (this.onSelect) this.onSelect(name); };
            const button = layer.button(this.element, buttonX + index * buttonPitch, buttonY, buttonSize, buttonSize, path, `${path}${downSuffix}`, null, null, select, isSilent ? () => { } : null, buttonSize);

            layer.tooltip(this.element, button, () => layer.getManager().getSysString(labelId));
            button.tabIndex = 0;
            button.setAttribute("role", "button");
            button.setAttribute("aria-label", label);
            this.arrButtonElements.push(button);
            button.addEventListener("keydown", event => {
                if (event.repeat || event.key !== "Enter" && event.key !== " ") return;

                event.preventDefault();
                if (!isSilent) layer.getManager().playButtonSound(true);
                select();
            });
        });
    }

    protected getEntries() { return arrEntries; }

    protected drawBack() {
        this.layer.tile(this.element, 12, 0, 16, 46, 0, 0, 16, 46, arrBack[0]);
        this.layer.tile(this.element, 28, 0, 129, 46, 0, 0, 16, 46, arrBack[1]);
        this.layer.tile(this.element, 157, 0, 16, 46, 0, 0, 16, 46, arrBack[2]);

        const grip = this.createGrip();

        this.layer.tile(grip, 0, 0, 12, 8, 0, 0, 12, 8, arrGrip[0]);
        this.layer.tile(grip, 0, 8, 12, 30, 0, 0, 12, 8, arrGrip[1]);
        this.layer.tile(grip, 0, 38, 12, 8, 0, 0, 12, 8, arrGrip[2]);
    }

    protected createGrip() {
        const grip = this.layer.createWindow(0, 0, MENU_LAYOUT.gripWidth, MENU_LAYOUT.height, this.element);

        grip.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            this.layer.dragWindow(this.element, event);
        });

        return grip;
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - MENU_LAYOUT.right, height - MENU_LAYOUT.height); }
    public updateKeyBindings() { this.arrButtonElements.forEach((button, index) => button.setAttribute("aria-label", this.layer.getManager().getSysString(this.getEntries()[index][1]))); }
    public setVisible(visible: boolean) { this.element.hidden = !visible; }
}

export default NCMenuWnd;
