import NCQuestWnd from "@chronicle/nwindow/nc-quest-wnd";
import { PAGE_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCFrameCtrl from "./nc-frame-ctrl";
import type NDomLayer from "./ndom";
import { GMCommand_T, ItemType2_T, type InventoryItem_T, type GMViewQuestList_T } from "@chronicle/network/game-packets";

export class NCGMQuestPage extends NCQuestWnd {
    public constructor(layer: NDomLayer, parent: HTMLElement) {
        super(layer, parent);

        this.element.dataset.window = "gm-quest";
        layer.place(this.element, 0, PAGE_LAYOUT.gmY, PAGE_LAYOUT.width, PAGE_LAYOUT.height);
    }

    protected createQuestControls() {}

    public clear() {
        this.inventory = [];
        super.clear();
    }
    public isVisible() { return !this.element.hidden; }
    protected updateLocation() {}
}

export class NCGMQuestWnd {
    public static getTextures() { return [...NCFrameCtrl.getTextures(), ...NCQuestWnd.getTextures()]; }
    public readonly element: HTMLDivElement;
    public readonly questWnd: NCGMQuestPage;
    public onRequest: (targetName: string, kind: GMCommand_T) => void = null;
    public onShowQuestList: () => void = null;

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement = layer.root) {
        this.element = layer.createWindow(0, 100, PAGE_LAYOUT.width, PAGE_LAYOUT.gmHeight, parent);
        this.element.hidden = true;
        NCFrameCtrl.createDOM(layer, this.element, PAGE_LAYOUT.width, "", false, () => this.setVisible(false));
        this.questWnd = this.createPage();
        this.questWnd.onShow = () => { if (this.onShowQuestList) this.onShowQuestList(); };
    }

    protected createPage() { return new NCGMQuestPage(this.layer, this.element); }

    public placeOnScreen(width: number, _height: number) { this.layer.place(this.element, width - 209, 100); }
    public isVisible() { return !this.element.hidden; }
    public getQuestWnd() { return this.questWnd; }
    public setVisible(visible: boolean) {
        if (!visible) this.element.hidden = true;
        this.questWnd.setVisible(visible);
        if (visible) this.element.hidden = false;
    }
    public toggle(targetName: string) {
        if (this.isVisible()) { this.setVisible(false); return; }

        if (this.onRequest) this.onRequest(targetName, GMCommand_T.Quest);
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
    }
    public async setQuestList(info: GMViewQuestList_T) {
        this.questWnd.clear();
        this.questWnd.setInventory(info.items.map(item => ({ itemId: item.itemId, count: item.count, isEquipped: false, type2: ItemType2_T.TYPE2_QUEST })) as InventoryItem_T[]);
        await this.questWnd.setStates(info.quests);
    }
}

export default NCGMQuestWnd;
