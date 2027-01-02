import { isStackableItem } from "@chronicle/assets/decode-worker/decode-protocol";
import { ItemTooltipContext_T } from "@chronicle/nwindow/nc-inventory-wnd";
import NCShopWnd from "@chronicle/nwindow/nc-shop-wnd";
import type { default as NDomLayer, NDomButton_T, NDomCheckBox_T } from "./ndom";
import type { ShopItem_T, PrivateStoreSellList_T, PrivateStoreManageSell_T } from "../network/game-packets";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

function isUnusualPrice(item: ShopItem_T & { referencePrice?: number }) {
    return item.referencePrice > 0 && (item.price >= (item.referencePrice * 5 | 0) || item.price <= Math.trunc(item.referencePrice / 5));
}

export class NCPrivateShopWnd extends NCShopWnd {
    public onQuit: () => void = null;
    public onMessage: () => void = null;
    protected readonly quitButton: NDomButton_T;
    protected readonly messageButton: NDomButton_T;
    protected readonly packageCheckbox: NDomCheckBox_T;
    protected readonly counter: HTMLDivElement;
    protected maxCount = 0;
    protected isOwn = false;
    protected ownerId = 0;
    protected isPackage = false;

    public constructor(layer: NDomLayer) {
        super(layer);

        const { buttonY, buttonSize, quitX, messageX, startX } = this.getLayout();

        this.isStore = true;
        layer.renderText(this.caption, "", NWindowStyle.WINDOW_TITLE_COLOR);
        this.element.setAttribute("aria-label", "");
        this.element.tabIndex = -1;
        layer.place(this.okButton, startX, buttonY);
        this.cancelButton.hidden = true;
        this.quitButton = layer.button(this.element, quitX, buttonY, ...buttonSize, "L2UI_CH3.Button.Btn1_Normal", "L2UI_CH3.Button.Btn1_NormalOn", null, layer.getManager().getSysString(SysString_T.Abort), () => {
            if (this.onQuit) this.onQuit();
            this.setVisible(false);
            this.playCancelSound(); // C4 0x100e3450
        });
        this.messageButton = layer.button(
            this.element,
            messageX,
            buttonY,
            ...buttonSize,
            "L2UI_CH3.Button.Btn1_Normal",
            "L2UI_CH3.Button.Btn1_NormalOn",
            null,
            layer.getManager().getSysString(SysString_T.StoreMessage),
            () => { if (this.onMessage) this.onMessage(); }
        );
        this.packageCheckbox = layer.checkbox(this.element, 11, 350, 100, 23, layer.getManager().getSysString(SysString_T.PackageSale));
        this.counter = layer.text(this.element, "", NWindowStyle.VALUE_COLOR, undefined, 251, 198);
        this.quitButton.hidden = this.messageButton.hidden = this.packageCheckbox.hidden = this.counter.hidden = true;
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 302, Math.trunc(height * 0.5 - 252)); }
    public getOwnerId() { return this.ownerId; }
    public isPackageMode() { return !this.isOwn && this.isPackage; }
    public isOwnMode() { return this.isOwn; }
    public getPackageChecked() { return this.packageCheckbox.getChecked(); }
    public getOriginalCount(item: ShopItem_T) { return (item as ShopItem_T & { originalCount: number }).originalCount; }
    public setLimit(limit: number) { this.maxCount = limit; this.drawTotal(); }

    protected filterStoreItems<T extends { itemId: number }>(items: T[], isPackage = false) {
        const { itemInfos } = this.layer.getManager().strings;
        const available = items.filter(item => itemInfos[item.itemId]?.templateClass != null); // NWindow 0x1007c3d5

        // A package must always include every item in the quoted price.
        return isPackage && (available.length !== items.length || items.length > this.capacity) ? [] : available;
    }

    public async showManageStore(list: PrivateStoreManageSell_T) {
        this.setOwnMode(true);
        const pending = this.show(
            false,
            list.adena,
            this.filterStoreItems(list.items).map(item => ({ ...item, type1: item.type2, originalCount: item.count, referencePrice: item.price, price: 0 })),
            this.filterStoreItems(list.listed, list.isPackage).map(item => ({ ...item, type1: item.type2, originalCount: item.count }))
        );

        this.ownerId = list.playerId;
        this.packageCheckbox.setChecked(list.isPackage);
        this.layer.activate(this.element);
        this.element.focus();
        await pending;
    }
    public reset() {
        this.ownerId = 0;
        super.reset();
    }
    public async showStore(list: PrivateStoreSellList_T) {
        const items = this.filterStoreItems(list.items, list.isPackage);

        if (list.items.length && !items.length) { this.setVisible(false); return; }
        this.setOwnMode(false);
        const pending = this.show(false, list.adena, items.map(item => ({ ...item, type1: item.type2 })));
        const title = this.layer.getManager().getSysString(SysString_T.PrivateStore) + (list.isPackage ? ` - ${this.layer.getManager().getSysString(SysString_T.PackageSale)}` : "");

        this.ownerId = list.storePlayerId;
        this.isPackage = list.isPackage;
        this.layer.renderText(this.caption, title, NWindowStyle.WINDOW_TITLE_COLOR);
        this.element.setAttribute("aria-label", title);
        this.layer.activate(this.element);
        this.element.focus();
        await pending;
    }
    public needsPriceConfirmation(item: ShopItem_T = null) { return item ? isUnusualPrice(item) : this.items[1].some(isUnusualPrice); }
    public transfer(side: number, item: ShopItem_T, count: number) {
        if (this.isOwn) {
            if (!this.items[side].includes(item) || count <= 0) return;
            if (side === 0 && !this.canAdd(item, count)) {
                this.selected[side] = null;
                this.paintSelection(side);
                void this.paintItems();
                return;
            }
            const consumeType = this.layer.getManager().strings.itemInfos[item.itemId].consumeType;
            const existing = side === 0 && isStackableItem(consumeType) ? this.items[1].find(entry => entry.itemId === item.itemId) : null;

            if (existing) existing.price = item.price;
            super.transfer(side, item, count);
            return;
        }
        if (!this.isPackage) { super.transfer(side, item, count); return; }
        if (!this.items[side].includes(item)) return;

        this.items[1 - side] = this.items[side];
        this.items[side] = [];
        if (this.items[1 - side].includes(this.selected[side])) this.selected[1 - side] = this.selected[side];
        this.pressed[side] = -1;
        this.drawTotal();
        void this.paintItems(side);
    }
    protected setOwnMode(isOwn: boolean) {
        this.isOwn = isOwn;
        this.quitButton.hidden = this.messageButton.hidden = this.packageCheckbox.hidden = this.counter.hidden = !isOwn;
        this.okButton.setLabel(this.layer.getManager().getSysString(isOwn ? SysString_T.Start : SysString_T.OK));
    }
    protected canAdd(item: ShopItem_T, count: number, itemId = item.itemId) {
        const limit = 2e9, contribution = BigInt(count) * BigInt(item.price);

        if (contribution > limit || contribution < 0) return false;
        let existing = 0;

        for (const entry of this.items[1]) existing = existing + Math.imul(entry.count | 0, entry.itemId === itemId ? item.price : entry.price) | 0;
        const total = Number(contribution) + existing | 0;

        return total >= 0 && total <= limit;
    }
    protected getTransferCount(item: ShopItem_T, count: number) { return this.isOwn ? count : super.getTransferCount(item, count); }
    protected getLabelIds() { return this.isOwn ? [SysString_T.Inventory, SysString_T.ItemsOnSale, SysString_T.SellListPrice] : [SysString_T.ItemsOnSale, SysString_T.ItemsToBuy, SysString_T.BuyListPrice]; }
    protected getTooltipContext(side: number): ItemTooltipContext_T { return this.isOwn ? side ? ItemTooltipContext_T.Price : ItemTooltipContext_T.None : this.isPackage || side === 0 ? ItemTooltipContext_T.Price : ItemTooltipContext_T.None; }
    protected drawTotal() {
        super.drawTotal();
        if (!this.counter) return;

        const text = `(${this.items[1].length}/${this.maxCount})`;

        this.layer.renderText(this.counter, text, NWindowStyle.VALUE_COLOR);
        this.layer.place(this.counter, 251 - this.layer.measureText(text), 198);
    }
    protected drawAmount(element: HTMLDivElement, value: string, y: number) { super.drawAmount(element, this.wrapAmount(value), y); }
    protected wrapAmount(value: string) { return BigInt.asIntN(32, BigInt(value)).toString(); }
}

export default NCPrivateShopWnd;
