import NCStatusWnd from "@chronicle/nwindow/nc-status-wnd";
import type NDomLayer from "./ndom";
import { PartyLootType_T, type PartyMember_T, type AbnormalStatus_T } from "@chronicle/network/game-packets";
import { minChronicle } from "../chronicle-range";

const MAX_MEMBERS = 8;

export abstract class NCPartyStatusWndBase {
    public readonly element: HTMLDivElement;
    public member: PartyMember_T = null;
    public leaderId = 0;
    public lootType = PartyLootType_T.ITEM_LOOTER;
    public arrEffects: AbnormalStatus_T[] = [];
    protected width = 160;
    protected sizeCtrlWidth = 0;

    public onAction: (objectId: number, shift: boolean, ctrl: boolean) => void = null;
    public onAssist: (objectId: number) => void = null;

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement, height: number) {
        this.element = layer.createWindow(12, 0, this.width, height, parent);
        this.element.hidden = true;
        this.element.addEventListener("mousedown", event => this.onPress(event));
        this.element.addEventListener("mouseup", event => { if (event.button === 2 && this.member) this.assist(event); });
    }

    protected onPress(event: MouseEvent) {
        const layer = this.layer;

        if (event.button !== 0 || event.detail > 1 || !this.member) return;
        if (layer.toUI(event.clientX) - layer.toUI(this.element.getBoundingClientRect().left) >= this.width - this.sizeCtrlWidth) return;

        if (this.onAction) this.onAction(this.member.objectId, event.shiftKey, event.ctrlKey);
    }

    @minChronicle("C1")
    protected assist(_event: MouseEvent) { if (this.onAssist) this.onAssist(this.member.objectId); } // C4 0x1010db60

    public isEmpty() { return !this.member || !this.member.name; }

    public setMember(member: PartyMember_T, leaderId: number, lootType: PartyLootType_T) {
        this.member = member;
        this.leaderId = leaderId;
        this.lootType = lootType;
    }

    public reset() {
        this.member = null;
        this.arrEffects = [];
        this.element.hidden = true;
    }

    public setWidth(width: number, sizeCtrlWidth = 0) {
        this.width = width;
        this.sizeCtrlWidth = sizeCtrlWidth;
    }

    public abstract update(y: number, areEffectsVisible: boolean): void;
}

export abstract class NCPartyWndBase<T extends NCPartyStatusWndBase> extends NCStatusWnd {
    protected readonly arrMembers: T[];

    public onAction: (objectId: number, shift: boolean, ctrl: boolean) => void = null;
    public onAssist: (objectId: number) => void = null;

    public constructor(layer: NDomLayer, height: number, layout?: ConstructorParameters<typeof NCStatusWnd>[6], y = 152) {
        super(layer, "PartyWnd", 0, y, height, 18, layout);

        this.name.hidden = true;
        this.arrMembers = Array.from({ length: MAX_MEMBERS }, () => {
            const member = this.createMember();

            member.onAction = (objectId, shift, ctrl) => { if (this.onAction) this.onAction(objectId, shift, ctrl); };
            member.onAssist = objectId => { if (this.onAssist) this.onAssist(objectId); };

            return member;
        });
    }

    protected abstract createMember(): T;
    protected abstract loadIcons(slot: T): void | Promise<void>;

    @minChronicle("C4")
    protected createSizeCtrl() { super.createSizeCtrl(); } // C4 0x10117701

    public placeOnScreen() {
        if (this.sizeCtrl) this.restoreWidth();
        else this.update();
    }

    public getCount() { return this.arrMembers.filter(member => !member.isEmpty()).length; }

    protected findMember(objectId: number) { return this.arrMembers.find(entry => !entry.isEmpty() && entry.member.objectId === objectId); }

    public addMember(member: PartyMember_T, leaderId: number, lootType: PartyLootType_T) { // 0x10115630
        const existing = this.findMember(member.objectId);
        const slot = existing || this.arrMembers.find(entry => entry.isEmpty());

        this.setVisible(true);
        if (!slot) return;

        slot.setMember(member, leaderId, lootType);
        void this.loadIcons(slot);
        this.update();
    }

    public updateMember(member: PartyMember_T) { // 0x101107c0
        const slot = this.arrMembers.find(entry => !entry.isEmpty() && entry.member.objectId === member.objectId);

        if (slot) slot.setMember(member, slot.leaderId, slot.lootType);
        if (!this.getCount()) this.setVisible(false);
        this.update();
    }

    public deleteMember(name: string) { // 0x101156a0: later members shift up one slot, their effect lists move with them
        const index = this.arrMembers.findIndex(entry => !entry.isEmpty() && entry.member.name === name);

        if (index < 0) return;

        for (let i = index; i < MAX_MEMBERS - 1; i++) {
            const next = this.arrMembers[i + 1];

            if (next.isEmpty()) { this.arrMembers[i].reset(); continue; }

            this.arrMembers[i].setMember(next.member, next.leaderId, next.lootType);
            this.arrMembers[i].arrEffects = next.arrEffects;
            next.reset();
        }
        this.arrMembers[MAX_MEMBERS - 1].reset();

        if (!this.getCount()) this.setVisible(false);
        this.update();
    }

    public deleteAll() { // 0x101158c0
        for (const member of this.arrMembers) member.reset();

        this.update();
        this.setVisible(false);
    }

    public setEffects(objectId: number, effects: AbnormalStatus_T[]) { // 0x10115980 clears, 0x10115920 appends
        const slot = this.arrMembers.find(entry => !entry.isEmpty() && entry.member.objectId === objectId);

        if (!slot) return;

        slot.arrEffects = effects;
        void this.loadIcons(slot);
    }
}
