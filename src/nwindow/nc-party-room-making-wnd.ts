import { MAX_PLAYER_LEVEL } from "../game/experience";
import NDomLayer, { NDOM_EDIT_TEXTURES, type NDomEdit_T } from "./ndom";
import NCComboBox from "@chronicle/nwindow/nc-combo-box";
import { FontType_T } from "./nwindow-canvas";
import { PartyLootType_T, type PartyMatchDetail_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "./skin-textures";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_CH3.PartyMatchWnd.PartyMatch3_Back";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;

export type PartyRoomSettings_T = { roomId: number, maxMembers: number, minLevel: number, maxLevel: number, lootType: PartyLootType_T, title: string };

export class NCPartyRoomMakingWnd {
    public static getTextures() { return [TEX_BACK, TEX_BUTTON, TEX_BUTTON_DOWN, ...NDOM_EDIT_TEXTURES, ...NCComboBox.getTextures()]; }
    public readonly element: HTMLDivElement;
    public readonly title: NDomEdit_T;
    public readonly minimum: NDomEdit_T;
    public readonly maximum: NDomEdit_T;
    public readonly members: NCComboBox;
    public onSubmit: (settings: PartyRoomSettings_T) => void = null;
    public getLootType: () => PartyLootType_T = null;
    protected focusedEdit: NDomEdit_T;
    protected roomId = 0;
    protected maxMembers = 10;
    protected lootType = PartyLootType_T.ITEM_LOOTER;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, 356, 141);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        layer.tile(this.element, 0, 0, 356, 141, 0, 0, 356, 141, TEX_BACK);
        this.title = layer.edit(this.element, 103, 17, 236, 17);
        this.minimum = layer.edit(this.element, 131, 57, 26, 17, false, 0, true);
        this.maximum = layer.edit(this.element, 201, 57, 26, 17, false, 0, true);
        this.focusedEdit = this.title;
        [this.title, this.minimum, this.maximum].forEach(edit => edit.addEventListener("focusin", () => { this.focusedEdit = edit; }));
        this.members = new NCComboBox(layer, this.element, 103, 37, 40, 17);
        this.members.setItems(Array.from({ length: 19 }, (_, index) => String(index + 2)));
        this.members.onChange = index => { this.maxMembers = index + 2; };
        [[SysString_T.RoomTitle, 94, 20], [SysString_T.MaxMembers, 94, 40], [SysString_T.LevelLimit, 94, 60], [SysString_T.Min, 127, 60], [SysString_T.Max, 197, 60]].forEach(([id, x, y]) => {
            const text = manager.getSysString(id);

            layer.text(this.element, text, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, x - layer.measureText(text), y);
        });
        layer.button(this.element, 101, 110, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.OK), () => this.submit());
        layer.button(this.element, 181, 110, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => this.setVisible(false));
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, Math.trunc(width * 0.5 - 178), Math.trunc(height * 0.5 - 70)); }
    public isVisible() { return !this.element.hidden; }

    public setVisible(isVisible: boolean) {
        this.members.setOpen(false);
        this.element.hidden = !isVisible;

        if (!isVisible && this.element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    }

    public showCreate(playerLevel: number, clientLootType: PartyLootType_T) {
        this.show({ roomId: 0, maxMembers: 10, minLevel: Math.max(1, playerLevel - 5), maxLevel: Math.min(MAX_PLAYER_LEVEL, playerLevel + 5), lootType: clientLootType, title: this.layer.getManager().getSystemMessage(SystemMessage_T.RecruitingPartyMembers) });
    }

    public showEdit(detail: PartyMatchDetail_T, clientLootType: PartyLootType_T) { this.show({ ...detail, lootType: clientLootType }); }

    protected show(settings: PartyRoomSettings_T) {
        this.roomId = settings.roomId;
        this.maxMembers = settings.maxMembers;
        this.lootType = settings.lootType;
        this.title.setValue(settings.title);
        this.minimum.setValue(String(settings.minLevel));
        this.maximum.setValue(String(settings.maxLevel));
        this.members.setSelected(settings.maxMembers - 2);
        this.setVisible(true);
        this.layer.activate(this.element);
        this.focusedEdit.focus(); // NCWnd::SetFocus C4 0x10035b10 forwards focus to the front edit box.
    }

    protected getLevels(): [number, number] {
        const limit = MAX_PLAYER_LEVEL;
        const minLevel = Math.max(1, Math.min(limit, parseInt(this.minimum.getValue().replace(/,/g, ""), 10) || 0));
        const maximum = this.maximum.getValue(); // C4 0x100b2f30 keeps the highest level for a blank field.
        const maxLevel = Math.max(minLevel, maximum ? Math.max(1, Math.min(limit, parseInt(maximum.replace(/,/g, ""), 10) || 0)) : limit);

        return [minLevel, maxLevel];
    }

    public submit() {
        const [minLevel, maxLevel] = this.getLevels();
        const value = this.title.getValue();
        const title = value ? this.layer.getManager().filterText(value) : this.layer.getManager().getSystemMessage(SystemMessage_T.RecruitingPartyMembers);

        if (this.onSubmit) this.onSubmit({ roomId: this.roomId, maxMembers: this.maxMembers, minLevel, maxLevel, lootType: this.getLootType ? this.getLootType() : this.lootType, title });

        this.setVisible(false);
    }
}

export default NCPartyRoomMakingWnd;
