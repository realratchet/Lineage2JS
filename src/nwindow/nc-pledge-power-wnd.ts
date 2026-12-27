import type NDomLayer from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { PLEDGE_POWER_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, backCrop, size: [WIDTH, HEIGHT], backY, nameAt, nameColor, buttonX, buttonY, buttonSize, places: arrPlaces } = PLEDGE_POWER_STYLE;
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const arrChecks = ["L2UI.Control.CheckBox", SKIN_SLOTS.checkBoxChecked, "L2UI.Control.CheckBox_unable", PLEDGE_POWER_STYLE.checkedDisabled];
const arrControls = [[SysString_T.ClanRelatedPrivileges, 200, -1], [SysString_T.JoinAClan, 100, 0], [SysString_T.ClanWar, 200, 10], [SysString_T.GiveATitle, 200, 1], [SysString_T.ViewWarehouseContents, 200, 2], [SysString_T.ClanCrestManagement, 200, 3], [SysString_T.ClanHallRelatedPrivileges, 200, -1], [SysString_T.EntrancePrivileges, 200, 4], [SysString_T.OtherRights, 200, 5], [SysString_T.DismissPrivilege, 200, 6], [SysString_T.CastleRights, 200, -1], [SysString_T.OpeningADoor, 200, 7], [SysString_T.OtherRights, 200, 8], [SysString_T.DismissPrivilege, 200, 9]];
const arrGroups = [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9], [10, 11, 12, 13]];

export enum PledgePowerMode_T { None = 0, ReadOnly = 1, Edit = 2 }

export class NCPledgePowerWnd {
    public static getTextures(): string[] { return [TEX_BACK, TEX_BUTTON, TEX_BUTTON_DOWN, ...arrChecks, ...NCFrameCtrl.getTextures()]; }
    public readonly element: HTMLDivElement;
    public onSave: (objectId: number, power: Uint8Array) => void = null;
    protected readonly name: HTMLDivElement;
    protected readonly controls: HTMLDivElement[] = [];
    protected readonly faces: HTMLDivElement[] = [];
    protected readonly labels: HTMLDivElement[] = [];
    protected readonly checked = arrControls.map(() => false);
    protected readonly power = new Uint8Array(32);
    protected objectId = 0;
    protected mode = PledgePowerMode_T.None;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, Math.trunc(layer.root.clientHeight * 0.5 - 252), WIDTH, HEIGHT);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        this.element.dataset.window = "pledge-power";
        NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.PrivilegeSettings), false, () => this.setVisible(false));
        layer.tile(this.element, 0, backY, WIDTH, HEIGHT - backY, 0, 0, backCrop[0], backCrop[1], TEX_BACK);
        this.name = layer.createWindow(0, 0, WIDTH, nameAt[1] + 24, this.element);
        this.name.style.pointerEvents = "none";
        arrControls.forEach(([label, width], index) => {
            const place = arrPlaces[index], control = layer.createWindow(place ? place[0] : 0, place ? place[1] : 0, width, 12, this.element);

            control.hidden = !place;

            control.setAttribute("role", "checkbox");
            control.setAttribute("aria-label", manager.getSysString(label));
            this.controls.push(control);
            this.faces.push(layer.tile(control, 0, 0, 12, 12, 0, 0, 12, 12, arrChecks[0]));
            this.labels.push(layer.text(control, manager.getSysString(label), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 16, 0));
            control.addEventListener("mousedown", event => {
                if (event.button !== 0 || event.detail === 2 || this.mode === PledgePowerMode_T.ReadOnly) return;

                event.preventDefault();
                this.checked[index] = !this.checked[index];
                const group = arrGroups.find(values => values[0] === index);

                if (group)
                    for (let child = 1; child < group.length; child++) this.checked[group[child]] = this.checked[index];
                this.paintChecks();
            });
        });
        layer.button(this.element, buttonX[0], buttonY, buttonSize[0], buttonSize[1], TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.OK), () => {
            if (this.objectId > 0 && this.mode === PledgePowerMode_T.Edit) {
                const power = new Uint8Array(32);

                arrControls.forEach((control, index) => {
                    const bit = arrPlaces[index] ? control[2] : -1;

                    if (bit >= 0 && this.checked[index]) power[bit >> 3] |= 1 << (bit & 7);
                });
                if (this.onSave) this.onSave(this.objectId, power);
            }
            this.setVisible(false);
        });
        layer.button(this.element, buttonX[1], buttonY, buttonSize[0], buttonSize[1], TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => this.setVisible(false));
        this.paintChecks();
    }

    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }

    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (!visible) {
            this.objectId = 0;
            this.mode = PledgePowerMode_T.None;
            this.power.fill(0);
            this.checked.fill(false);
            this.name.replaceChildren();
        }
        this.paintChecks();
    }

    public showFor(objectId: number, mode: PledgePowerMode_T, memberName: string) {
        this.setVisible(false);
        this.objectId = objectId | 0;
        this.mode = mode;
        if (memberName.length) {
            this.layer.text(this.name, memberName, nameColor, FontType_T.SMALL, nameAt[0], nameAt[1]);
            this.layer.text(this.name, this.layer.getManager().getSysString(SysString_T.PrivilegesForMember), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, nameAt[0] + this.layer.measureText(memberName), nameAt[1]);
        }
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
    }

    public setPower(power: Uint8Array) {
        if (power.length !== 32) throw new Error(`Invalid pledge privilege length: ${power.length}`);

        this.power.set(power);
        this.checked.fill(false);
        arrControls.forEach((control, index) => {
            const bit = arrPlaces[index] ? control[2] : -1;

            if (bit >= 0) this.checked[index] = !!(power[bit >> 3] & (1 << (bit & 7)));
        });
        arrGroups.forEach(group => { this.checked[group[0]] = group.slice(1).some(index => this.checked[index]); });
        this.paintChecks();
    }

    protected paintChecks() {
        const readonly = this.mode === PledgePowerMode_T.ReadOnly;

        this.controls.forEach((control, index) => {
            this.layer.setTile(this.faces[index], 12, 12, 0, 0, 12, 12, arrChecks[(readonly ? 2 : 0) + (this.checked[index] ? 1 : 0)]);
            this.layer.renderText(this.labels[index], this.layer.getManager().getSysString(arrControls[index][0]), readonly ? NWindowStyle.GRAY_COLOR : NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL);
            control.setAttribute("aria-checked", String(this.checked[index]));
            control.setAttribute("aria-readonly", String(readonly));
        });
    }
}

export default NCPledgePowerWnd;
