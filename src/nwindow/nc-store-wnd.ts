import NCShopWnd from "@chronicle/nwindow/nc-shop-wnd";
import type NDomLayer from "./ndom";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import { WarehouseType_T, type ShopItem_T, type WarehouseList_T } from "@chronicle/network/game-packets";
import type { StoreWndView_T, GMStoreWndView_T } from "./skin";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

export class NCStoreWnd extends NCShopWnd {
    public onDrop: (side: number, target: Element) => boolean = null;
    public onTransfer: () => void = null;
    protected readonly counter: HTMLDivElement;
    protected readonly arrDestinations: [StoreWndView_T | GMStoreWndView_T, number][];
    protected type = WarehouseType_T.Private;
    protected maxCount = 0;

    public constructor(layer: NDomLayer) {
        super(layer);

        this.isStore = true;
        this.capacity = 200;
        this.arrDestinations = [[this, 1], [this, 0]];
        this.counter = layer.text(this.element, "", NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 0, 198);
    }

    public placeOnScreen(_width: number, _height: number) { this.layer.place(this.element, 80, 156); }
    public setLimit(limit: number) { this.maxCount = limit; this.drawTotal(); }
    public setDestination(side: number, wnd: StoreWndView_T | GMStoreWndView_T, targetSide: number) { this.arrDestinations[this.getLogicalSide(side)] = [wnd, wnd.getLogicalSide(targetSide)]; }
    public updateFee() { this.drawTotal(); }
    public transfer(side: number, item: ShopItem_T, count: number) {
        if (!this.items[side].includes(item) || count <= 0) return;

        const [wnd] = this.arrDestinations[this.getLogicalSide(side)];

        super.transfer(side, item, count);
        if (wnd !== this) void wnd.paintItems();
        if (this.onTransfer) this.onTransfer();
    }
    public async show(isSell: boolean, money: number, items: ShopItem_T[], selectedItems: ShopItem_T[] = []) {
        if (isSell !== this.isSell) this.doubleClicked.reverse();

        await super.show(isSell, money, items, selectedItems);
    }
    public async showWarehouse(isWithdraw: boolean, list: WarehouseList_T) {
        this.type = list.type;
        const id = [0, SysString_T.PrivateWarehouse, SysString_T.ClanWarehouse, SysString_T.CastleWarehouse, SysString_T.Warehouse][list.type];
        const manager = this.layer.getManager(), title = manager.getSysString(id);
        const items = list.items.filter(item => !!manager.strings.itemInfos[item.itemId]);

        this.layer.renderText(this.caption, title, NWindowStyle.WINDOW_TITLE_COLOR);
        this.element.setAttribute("aria-label", title);
        await this.show(isWithdraw, list.adena, items.map(item => ({ ...item, price: 0 })));
    }

    protected getLabelIds() { return this.isSell ? [SysString_T.StoredItems, SysString_T.ItemsToRetrieve, SysString_T.WarehouseFee] : [SysString_T.Inventory, SysString_T.StoredItems, SysString_T.WarehouseFee]; }
    public getLogicalSide(side: number) { return this.isSell ? 1 - side : side; }
    protected getDestinationItems(side: number) {
        const [wnd, targetSide] = this.arrDestinations[this.getLogicalSide(side)];

        return wnd.getItems(wnd.getLogicalSide(targetSide));
    }
    protected dropItem(side: number, _item: ShopItem_T, event: MouseEvent) {
        const item = this.getPressedItem(side), list = this.lists[side], rect = list.getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top);

        const [, , width, height] = this.getLayout().lists[side];

        if (!item || x >= 0 && x <= width && y >= 0 && y <= height) return;
        const target = document.elementFromPoint(event.clientX, event.clientY);

        if (target && this.onDrop && this.onDrop(side, target) && this.onMove) this.onMove(side, item, true, true);
    }
    protected drawTotal() {
        this.drawAmount(this.total, String(this.isSell ? 0 : this.items[1].length * 30), this.getLayout().amountY[0]);
        this.counter.hidden = this.type === WarehouseType_T.Freight;
        const text = `(${this.items[this.isSell ? 0 : 1].length}/${this.type === WarehouseType_T.Private ? this.maxCount : 200})`;

        this.layer.renderText(this.counter, text, NWindowStyle.VALUE_COLOR);
        this.layer.place(this.counter, 246 - this.layer.measureText(text), this.isSell ? 32 : 198);
    }
}

export default NCStoreWnd;
