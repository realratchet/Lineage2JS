import NCInventoryWnd, { type InventoryEntry_T } from "@chronicle/nwindow/nc-inventory-wnd";
import { INVENTORY_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCFrameCtrl from "./nc-frame-ctrl";
import type NDomLayer from "./ndom";
import { GMCommand_T, type GMViewItemList_T, type HennaStatus_T } from "@chronicle/network/game-packets";
import NWindowStyle from "./nwindow-style";

export class NCGMInventoryWnd extends NCInventoryWnd {
    public onRequest: (targetName: string, kind: GMCommand_T) => void = null;
    protected charName = "";

    public constructor(layer: NDomLayer) {
        super(layer);

        this.element.children[1].remove();
        NCFrameCtrl.createDOM(layer, this.element, INVENTORY_LAYOUT.width, "", false, () => this.setVisible(false));
        this.folded.remove();
        this.crystal.hidden = this.trash.hidden = true;
        this.weightBar.parentElement.hidden = true;
        [this.equipment, ...this.arrBags.map(bag => bag.content)].forEach(grid => {
            grid.addEventListener("mousedown", event => {
                if (event.button !== 2 && !(event.button === 0 && event.detail === 2)) return;

                this.endDrag();
                event.preventDefault();
                event.stopImmediatePropagation();
            }, true);
            grid.addEventListener("dblclick", event => { event.preventDefault(); event.stopImmediatePropagation(); }, true);
            grid.addEventListener("keydown", event => {
                if (event.key !== "Enter" && event.key !== " ") return;

                event.preventDefault();
                event.stopImmediatePropagation();
            }, true);
        });
    }

    public placeOnScreen(width: number, _height: number) { this.layer.place(this.element, width - 201, 100); }
    public getItems() { return this.items; }
    public getGrid(isQuest: boolean) { return this.arrBags[Number(isQuest)]; }
    public getEquipment() { return this.equipment; }
    public toggle(targetName: string) {
        if (this.isVisible()) { this.setVisible(false); return; }

        if (this.onRequest) this.onRequest(targetName, GMCommand_T.Inventory);
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
    }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        this.folded.hidden = this.caption.hidden = true;
        this.crystal.hidden = this.trash.hidden = true;
        if (visible) {
            this.hideBags();
            this.getBag().hidden = false;
        } else {
            this.setGMTarget("");
            this.tooltip.hidden = true;
            this.endDrag();
        }
    }
    protected setGMTarget(name: string) {
        if (this.charName === name) return;

        this.charName = name;
        this.hennaSlots = 0;
        if (this.hennaStatus) void this.setHenna(null);
    }
    protected filterHenna(status: HennaStatus_T) { // NWindow 0x10098867 ignores missing henna records.
        if (!status) return null;
        const { hennas } = this.layer.getManager().strings;

        return { ...status, symbols: status.symbols.filter(symbol => hennas[symbol.symbolId]) };
    }
    public setGMHenna(name: string, henna: HennaStatus_T) {
        if (!this.isVisible() || this.charName !== name) return;

        this.hennaSlots = 3; // NWindow C4 0x1008a423
        void this.setHenna(henna);
    }
    public async setInventoryInfo(info: GMViewItemList_T, entries: InventoryEntry_T[]) {
        const counts = [0, 0, 0], equipped = new Set(info.items.filter(item => item.isEquipped).map(item => item.objectId));
        const items = entries.map(item => ({ ...item, isMoney: false, slot: equipped.has(item.objectId) && item.slot < 0 ? INVENTORY_LAYOUT.slots.length : item.slot })).filter(item => counts[item.slot >= 0 ? 2 : Number(item.isQuest)]++ < (item.slot >= 0 ? INVENTORY_LAYOUT.slots.length : 160));

        this.setGMTarget(info.charName);
        this.endDrag();
        this.items = [];
        this.arrBagOrder.forEach(order => order.length = 0);
        this.selection.clear();
        this.paintItems();
        if (info.showWindow) {
            this.limit = info.inventoryLimit;
            this.setVisible(true);
            this.layer.activate(this.element);
            this.element.focus();
        }
        await this.setItems(items, true);
    }
    protected paintItems(preserveScroll: boolean = false, preserveTooltip: boolean = false) {
        super.paintItems(preserveScroll, preserveTooltip);
        this.paintMoney();
    }
    protected paintMoney() {
        let money = 0;

        for (const item of this.items)
            if (item.slot < 0 && !item.isQuest && item.itemId === 57) money = money + item.count | 0;
        const text = money.toLocaleString("en-US");

        this.layer.renderText(this.adena, text, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(this.adena, INVENTORY_LAYOUT.adena[0] - this.layer.measureText(text), INVENTORY_LAYOUT.adena[1]);
    }
    protected addItem(parent: HTMLElement, x: number, y: number, item: InventoryEntry_T, icon = item.icon, isSecondary = false) {
        if (item.slot >= INVENTORY_LAYOUT.slots.length) return;

        super.addItem(parent, x, y, item, icon, isSecondary);
    }
    protected updateDragTargets(_event: MouseEvent = null) {}
    protected dropItem(_item: InventoryEntry_T, _event: MouseEvent) {}
    protected minimize() {}
}

export default NCGMInventoryWnd;
