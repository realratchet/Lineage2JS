import type NDomLayer from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCComboBox from "@chronicle/nwindow/nc-combo-box";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { PackageTarget_T } from "../network/game-packets";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_ch3.DeliverWnd.Warehouse_back";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;

export type SelectDeliverLayout_T = {
    width: number, height: number, backY: number, background: string, text: [x: number, y: number], combo: [x: number, y: number, width: number, height: number],
    buttonX: [ok: number, cancel: number], buttonY: number, buttonSize: [width: number, height: number]
};

const selectDeliverLayout: SelectDeliverLayout_T = { width: 256, height: 201, backY: 20, background: TEX_BACK, text: [11, 32], combo: [39, 61, 178, 17], buttonX: [51, 131], buttonY: 172, buttonSize: [76, 23] };

export class NCSelectDeliverWnd {
    public static getTextures() { return [...NCComboBox.getTextures(), TEX_BACK, TEX_BUTTON, TEX_BUTTON_DOWN]; }
    public readonly element: HTMLDivElement;
    public onConfirm: (objectId: number) => void = null;
    protected readonly combo: NCComboBox;
    protected targets: PackageTarget_T[] = [];
    protected selected = -1;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager(), { width, height, backY, background, text, combo, buttonX, buttonY, buttonSize } = this.getLayout();

        this.element = layer.createWindow(0, 0, width, height);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        layer.tile(this.element, 0, backY, width, height - backY, 0, 0, width, height - backY, background);
        NCFrameCtrl.createDOM(layer, this.element, width, manager.getSysString(SysString_T.To), false, () => this.setVisible(false));
        layer.text(this.element, manager.getSystemMessage(SystemMessage_T.SelectPackageRecipient), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, ...text);
        this.combo = new NCComboBox(layer, this.element, ...combo);
        this.combo.onChange = index => { this.selected = index; };
        layer.button(this.element, buttonX[0], buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.OK), () => this.confirm());
        layer.button(this.element, buttonX[1], buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => this.setVisible(false));
    }

    protected getLayout(): SelectDeliverLayout_T { return selectDeliverLayout; }
    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        this.targets = [];
        this.selected = -1;
        this.combo.setOpen(false);
        this.combo.setItems([]);
    }
    protected confirm() {
        if (this.selected < 0) return;

        if (this.onConfirm) this.onConfirm(this.targets[this.selected].objectId);
        this.setVisible(false);
    }
    public show(targets: PackageTarget_T[]) {
        this.setVisible(false);
        this.setVisible(true);
        this.targets = targets.slice(0, 8);
        this.combo.setItems(this.targets.map(target => target.name));
        this.layer.activate(this.element);
        this.element.focus();
    }
}

export default NCSelectDeliverWnd;
