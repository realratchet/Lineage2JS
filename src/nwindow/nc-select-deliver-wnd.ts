import type NDomLayer from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCComboBox from "@chronicle/nwindow/nc-combo-box";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { PackageTarget_T } from "../network/game-packets";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_ch3.DeliverWnd.Warehouse_back";

export class NCSelectDeliverWnd {
    public static getTextures() { return [...NCComboBox.getTextures(), TEX_BACK]; }
    public readonly element: HTMLDivElement;
    public onConfirm: (objectId: number) => void = null;
    protected readonly combo: NCComboBox;
    protected targets: PackageTarget_T[] = [];
    protected selected = -1;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, 256, 201);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        layer.tile(this.element, 0, 20, 256, 181, 0, 0, 256, 181, TEX_BACK);
        NCFrameCtrl.createDOM(layer, this.element, 256, manager.getSysString(SysString_T.To), false, () => this.setVisible(false));
        layer.text(this.element, manager.getSystemMessage(SystemMessage_T.SelectPackageRecipient), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 32);
        this.combo = new NCComboBox(layer, this.element, 39, 61, 178, 17);
        this.combo.onChange = index => { this.selected = index; };
        layer.button(this.element, 51, 172, 76, 23, "L2UI_CH3.Button.Btn1_Normal", "L2UI_CH3.Button.Btn1_NormalOn", null, manager.getSysString(SysString_T.OK), () => {
            if (this.selected < 0) return;

            if (this.onConfirm) this.onConfirm(this.targets[this.selected].objectId);
            this.setVisible(false);
        });
        layer.button(this.element, 131, 172, 76, 23, "L2UI_CH3.Button.Btn1_Normal", "L2UI_CH3.Button.Btn1_NormalOn", null, manager.getSysString(SysString_T.Cancel), () => this.setVisible(false));
    }

    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        this.targets = [];
        this.selected = -1;
        this.combo.setOpen(false);
        this.combo.setItems([]);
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
