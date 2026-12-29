import { ItemConsumeType_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { ItemTooltipContext_T } from "@chronicle/nwindow/nc-inventory-wnd";
import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer, { NDOM_SCROLL_TEXTURES, type NDomButton_T, type NDomScrollPane_T } from "./ndom";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { ShopItem_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NCItemSearch from "./nc-item-search";
import NWindowStyle from "./nwindow-style";
import { maxChronicle, minChronicle } from "../chronicle-range";

const TEX_BACK = "L2UI_CH3.StoreWnd.Store1_back";
const TEX_SELECTED = "L2UI.NWindow.item_click";
const TEX_UP = "L2UI_CH3.Button.UpButton";
const TEX_DOWN = "L2UI_CH3.Button.DownButton";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const TEX_DEFAULT_ICON = "NWindow.BlackTexture"; // NWindow 0x10103a3e: an item whose icon did not load gets this one

export type ShopLayout_T = {
    width: number, height: number, backY: number, background: string,
    lists: [x: number, y: number, width: number, height: number][], cellWidth: number, slotOffset: number,
    labelX: number, labelY: [source: number, target: number], captionRight: number, captionY: [total: number, money: number], amountRight: number, amountY: [total: number, money: number],
    arrows: [upX: number, downX: number, y: number, width: number, height: number], up: string, down: string, downPressed: string,
    buttonY: number, buttonSize: [width: number, height: number], okX: number, cancelX: number, quitX: number, messageX: number, startX: number
};

const shopLayout: ShopLayout_T = {
    width: 256, height: 401, backY: 20, background: TEX_BACK,
    lists: [[9, 48, 239, 139], [9, 215, 239, 104]], cellWidth: 37, slotOffset: 0,
    labelX: 11, labelY: [32, 198], captionRight: 156, captionY: [331, 350], amountRight: 247, amountY: [331, 350],
    arrows: [112, 130, 194, 15, 15], up: TEX_UP, down: TEX_DOWN, downPressed: TEX_DOWN,
    buttonY: 372, buttonSize: [76, 23], okX: 51, cancelX: 131, quitX: 10, messageX: 87, startX: 164
};

type ShopDrag_T = { side: number, item: ShopItem_T, isDragging: boolean };

export class NCShopWnd {
    public static getTextures() { return [TEX_BACK, TEX_SELECTED, TEX_UP, TEX_DOWN, TEX_BUTTON, TEX_BUTTON_DOWN, TEX_DEFAULT_ICON, ...NCFrameCtrl.getTextures(), ...NCItemSearch.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public readonly element: HTMLDivElement;
    public onMove: (side: number, item: ShopItem_T, isPointer: boolean, isDrag: boolean) => void = null;
    public onConfirm: (isSell: boolean, items: ShopItem_T[]) => void = null;
    public onSelect: (side: number) => void = null;
    public onFocusDialog: () => void = null;
    public onHide: () => void = null;
    public onClose: () => void = null;
    public onTooltip: (item: ShopItem_T, button: HTMLElement, isDetailed: boolean, context: ItemTooltipContext_T) => void = null;
    public onHideTooltip: () => void = null;
    protected readonly lists: NDomScrollPane_T[] = [];
    protected readonly selected: ShopItem_T[] = [null, null];
    protected readonly pressed = [-1, -1];
    protected readonly hoveredIndices = [-1, -1];
    protected readonly doubleClicked = [false, false];
    protected readonly ignoresClickAfterDouble: boolean = true;
    protected heldSide = -1;
    protected hoveredSide = -1;
    protected hoveredIndex = -1;
    protected readonly labels: HTMLDivElement[] = [];
    protected readonly total: HTMLDivElement;
    protected readonly money: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly arrowButtons: NDomButton_T[];
    protected readonly okButton: NDomButton_T;
    protected readonly cancelButton: NDomButton_T;
    protected capacity = 160;
    protected isStore = false;
    protected items: ShopItem_T[][] = [[], []];
    protected isSell = false;
    protected drag: ShopDrag_T = null;
    protected generation = 0;
    protected readonly search: NCItemSearch;

    public constructor(protected readonly layer: NDomLayer, protected readonly isPreview = false) {
        const layout = this.getLayout(), { width, height, backY, background, labelX, labelY, captionRight, captionY, amountRight, amountY } = layout;

        this.element = layer.createWindow(0, 0, width, height);
        this.element.hidden = true;
        layer.tile(this.element, 0, backY, width, height - backY, 0, 0, width, height - backY, background);
        this.caption = NCFrameCtrl.createDOM(layer, this.element, width, layer.getManager().getSysString(isPreview ? SysString_T.TryingOn : SysString_T.Store), false, () => this.setVisible(false), () => { if (this.onClose) this.onClose(); });
        this.labels.push(
            layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, labelX, labelY[0]),
            layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, labelX, labelY[1]),
            layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, captionY[0])
        );
        const adena = layer.getManager().getSysString(SysString_T.Adena);

        layer.text(this.element, adena, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, captionRight - layer.measureText(adena), captionY[1]);
        this.total = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, amountRight, amountY[0]);
        this.money = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, amountRight, amountY[1]);
        layout.lists.forEach((rect, side) => {
            const list = layer.scrollPane(this.element, ...rect, 35);

            list.tabIndex = -1;
            list.style.outline = "none";
            this.lists.push(list);
            list.addEventListener("wheel", event => {
                event.stopImmediatePropagation();
                const delta = typeof (event as any).wheelDelta === "number" ? Math.trunc((event as any).wheelDelta / 120) : -Math.sign(event.deltaY);

                list.setScroll(list.getScroll() - delta * 35);
            }, true);
            list.addEventListener("mousemove", event => {
                if (list.content.contains(event.target as Node) || event.target === list)
                    this.hoverItem(side, this.getItemIndex(side, event), event.buttons);
            });
            list.addEventListener("mousedown", event => {
                if (event.button !== 0 && event.button !== 2) return;
                if (event.target !== list && !list.content.contains(event.target as Node)) return;

                event.preventDefault();
                list.focus();
                if (event.button !== 0) return;
                const index = this.getItemIndex(side, event), item = this.items[side][index];

                this.pressed[side] = index;
                this.heldSide = side;
                if (event.detail > 0 && event.detail % 2 === 0) {
                    this.doubleClicked[side] = this.ignoresClickAfterDouble;
                    this.endDrag();
                    if (item && this.onMove) this.onMove(side, item, true, false);
                    return;
                }
                this.hoveredIndices[side] = index;
                this.hoveredSide = side;
                this.hoveredIndex = index;
                if (!item) {
                    if (this.onHideTooltip) this.onHideTooltip();
                    return;
                }
                this.selected[side] = item;
                this.paintSelection(side);
                if (this.doubleClicked[side]) this.doubleClicked[side] = false;
                else {
                    this.drag = { side, item, isDragging: false };
                    if (this.onSelect) this.onSelect(side);
                    layer.getManager().playPickupSound();
                }
                if (this.onTooltip) this.onTooltip(item, list.content.children[index] as HTMLElement, true, this.getTooltipContext(side));
                if (this.onFocusDialog) this.onFocusDialog();
            });
        });
        const { arrows: [upX, downX, arrowY, arrowWidth, arrowHeight], up, down, downPressed, buttonY, buttonSize, okX, cancelX } = layout;

        this.arrowButtons = [
            layer.button(this.element, upX, arrowY, arrowWidth, arrowHeight, up, up, null, null, () => this.moveSelected(1)),
            layer.button(this.element, downX, arrowY, arrowWidth, arrowHeight, down, downPressed, null, null, () => this.moveSelected(0))
        ];
        this.okButton = layer.button(this.element, okX, buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, layer.getManager().getSysString(SysString_T.OK), () => {
            if (this.onConfirm) this.onConfirm(this.isSell, this.items[1]);
        });
        this.cancelButton = layer.button(this.element, cancelX, buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, layer.getManager().getSysString(SysString_T.Cancel), () => this.setVisible(false)); // no close sound: C4 0x10102a40
        window.addEventListener("mousemove", event => {
            if (!(event.buttons & 1)) this.heldSide = -1;
            if (this.heldSide >= 0 && document.activeElement === this.lists[this.heldSide]) this.hoveredIndices[this.heldSide] = this.getItemIndex(this.heldSide, event);
            if (!this.drag) return;
            if (!(event.buttons & 1) || !this.isVisible()) { this.endDrag(); return; }
            if (document.activeElement !== this.lists[this.drag.side]) return;
            if (this.drag.isDragging) return;

            this.drag.isDragging = true;
            this.layer.getManager().setCursor(`url(${layer.getWrapUrl(this.getIcon(this.drag.item))}) 16 16, default`);
            document.documentElement.classList.add("ndom-item-drag");
        }, true);
        window.addEventListener("mouseup", event => {
            if (event.button === 0) this.heldSide = -1;
            if (event.button !== 0 || !this.drag) return;

            const drag = this.drag;

            this.endDrag();
            if (this.isVisible() && document.activeElement === this.lists[drag.side]) this.dropItem(drag.side, drag.item, event);
        }, true);
        window.addEventListener("blur", () => this.endDrag());
        window.addEventListener("pointercancel", () => this.endDrag());
        this.search = new NCItemSearch(layer, this.element, [this.lists[0]], () => {
            this.endDrag();
            this.pressed.fill(-1);
            this.hoveredIndices.fill(-1);
            this.heldSide = this.hoveredSide = this.hoveredIndex = -1;
            if (this.onHideTooltip) this.onHideTooltip();
        }, layout.cellWidth, layout.slotOffset);
    }

    protected getLayout(): ShopLayout_T { return shopLayout; }
    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public isSellMode() { return this.isSell; }
    public isPreviewMode() { return this.isPreview; }
    public isStoreMode() { return this.isStore; }
    public getGrid(side: number) { return this.lists[side]; }
    public getItems(side: number) { return this.items[side]; }
    public getPressedItem(side: number) { return this.items[side][this.pressed[side]]; }
    @maxChronicle("C5")
    protected playCancelSound() { this.layer.getManager().playCancelSound(); }

    public setVisible(visible: boolean) {
        const wasVisible = this.isVisible();

        if (!visible) this.reset();
        this.element.hidden = !visible;
        if (!visible && wasVisible && this.onHide) this.onHide();
    }
    public reset() {
        this.search.close(false);
        this.generation++;
        this.endDrag();
        this.items = [[], []];
        this.selected.fill(null);
        this.pressed.fill(-1);
        this.hoveredIndices.fill(-1);
        this.heldSide = this.hoveredSide = this.hoveredIndex = -1;
        this.lists.forEach(list => { list.content.replaceChildren(); list.setContentHeight(0); });
        this.drawAmount(this.money, "0", this.getLayout().amountY[1]);
        this.drawTotal();
        if (this.onHideTooltip) this.onHideTooltip();
    }

    public async show(isSell: boolean, money: number, items: ShopItem_T[], selectedItems: ShopItem_T[] = []) {
        if (this.isVisible()) { // C4 0x10066d10 keeps an open quantity box.
            this.reset();
            this.layer.activate(this.element);
        } else this.setVisible(true);
        this.isSell = isSell;
        this.items = [items.slice(0, this.capacity).map(item => ({ ...item })), selectedItems.slice(0, this.capacity).map(item => ({ ...item }))];
        const strings = this.layer.getManager();

        const labels = this.getLabelIds();

        labels.forEach((id, index) => this.layer.renderText(this.labels[index], strings.getSysString(id), NWindowStyle.DEFAULT_COLOR));
        this.placeTotalLabel(strings.getSysString(labels[2]));
        this.drawAmount(this.money, String(money), this.getLayout().amountY[1]);
        this.drawTotal();
        await this.paintItems();
    }

    public transfer(side: number, item: ShopItem_T, count: number) {
        const source = this.items[side], destination = this.getDestinationItems(side);

        if (!source.includes(item) || count <= 0) return;

        const consumeType = this.layer.getManager().strings.itemInfos[item.itemId].consumeType;
        const isStackable = consumeType >= ItemConsumeType_T.Charge && consumeType <= ItemConsumeType_T.Asset;
        count = this.getTransferCount(item, count);
        if (!isStackable) count = 1;
        if (!(side === 1 && !this.isSell && !this.isPreview && !this.isStore)) {
            const existing = isStackable ? this.findStack(destination, item) : null;

            if (existing) existing.count += count;
            else if (destination.length < this.capacity) destination.push({ ...item, count });
        }
        if (this.isSell || this.isPreview || this.isStore || side === 1) {
            if (isStackable && item.count > count) item.count -= count;
            else source.splice(source.indexOf(item), 1);
        }
        this.selected[side] = null;
        this.pressed[side] = -1;
        if (this.onHideTooltip) this.onHideTooltip();
        this.drawTotal();
        void this.paintItems();
    }

    protected placeTotalLabel(text: string) {
        const { captionRight, captionY } = this.getLayout();

        this.layer.place(this.labels[2], captionRight - this.layer.measureText(text), captionY[0]);
    }

    protected findStack(items: ShopItem_T[], item: ShopItem_T) { return items.find(entry => entry.itemId === item.itemId); }

    protected getTransferCount(item: ShopItem_T, count: number) { return this.isSell || this.isStore ? Math.min(count, item.count) : count; }
    protected getDestinationItems(side: number) { return this.items[1 - side]; }
    protected dropItem(side: number, item: ShopItem_T, event: MouseEvent) {
        const target = document.elementFromPoint(event.clientX, event.clientY), list = this.lists[1 - side];

        if (!target || !(list.content.contains(target) || target === list && (list.children[1] as HTMLElement).hidden)) return;
        if (this.onMove) this.onMove(side, item, true, true);
    }
    protected moveSelected(side: number) {
        const item = this.getPressedItem(side);
        if (item && this.onMove) this.onMove(side, item, false, false);
    }
    protected getLabelIds() { return this.isPreview ? [SysString_T.TryOnList, SysString_T.SelectionList, SysString_T.Cost] : [this.isSell ? SysString_T.Inventory : SysString_T.ItemsOnSale, this.isSell ? SysString_T.ItemsOnSale : SysString_T.ItemsToBuy, this.isSell ? SysString_T.SellListPrice : SysString_T.BuyListPrice]; }

    @minChronicle("C3")
    protected drawStock(button: HTMLElement, count: number) { this.layer.text(button, String(count), NWindowStyle.RED_COLOR, FontType_T.SMALL, 1, 1); }

    protected getTooltipContext(side: number): ItemTooltipContext_T { return this.isStore ? ItemTooltipContext_T.None : this.isSell ? ItemTooltipContext_T.UnitPrice : side ? ItemTooltipContext_T.Price : ItemTooltipContext_T.HideEnchant | ItemTooltipContext_T.HideCount | ItemTooltipContext_T.Price; }
    protected getIcon(item: ShopItem_T) {
        const icon = this.layer.getManager().strings.itemIcons[item.itemId];

        return icon && this.layer.hasTexture(icon) ? icon : TEX_DEFAULT_ICON;
    }
    protected hoverItem(side: number, index: number, buttons: number) {
        if ((buttons & 1) && (this.heldSide !== side || document.activeElement !== this.lists[side])) index = this.hoveredIndices[side];
        else this.hoveredIndices[side] = index;

        if (this.hoveredSide === side && this.hoveredIndex === index) return;

        this.hoveredSide = side;
        this.hoveredIndex = index;
        const item = this.items[side][index], button = this.lists[side].content.children[index] as HTMLElement;

        if (item && this.onTooltip) this.onTooltip(item, button, item === this.selected[side], this.getTooltipContext(side));
        else if (this.onHideTooltip) this.onHideTooltip();
    }
    protected endDrag() {
        if (!this.drag) return;

        this.drag = null;
        this.layer.getManager().setCursor("");
        document.documentElement.classList.remove("ndom-item-drag");
    }
    protected getItemIndex(side: number, event: MouseEvent) {
        const list = this.lists[side], rect = list.getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top);

        const rows = Math.ceil(parseFloat(list.style.height) / 35);

        const { cellWidth } = this.getLayout();

        if (x < 0 || x > cellWidth * 6 || y < 0 || y > rows * 35) return -1;

        const index = (list.getScroll() / 35 + Math.min(rows - 1, Math.trunc(y / 35))) * 6 + Math.min(5, Math.trunc(x / cellWidth));

        if (index >= list.content.children.length) return -1;

        return side === 0 ? this.search.getIndex(0, index) : index;
    }
    protected paintSelection(side: number) {
        this.lists[side].content.querySelectorAll<HTMLElement>("[data-selected]").forEach((frame, index) => frame.hidden = this.items[side][index] !== this.selected[side]);
    }
    public async paintItems(scrollSide = -1) {
        const generation = ++this.generation, strings = this.layer.getManager().strings, { cellWidth, slotOffset } = this.getLayout();

        await this.layer.loadTextures([...new Set(this.items.flat().map(item => strings.itemIcons[item.itemId]).filter(path => !!path).map(path => `?${path}`))]);
        if (generation !== this.generation) return;

        this.lists.forEach((list, side) => {
            list.content.replaceChildren();
            const rows = Math.ceil(parseFloat(list.style.height) / 35);
            const rowCount = Math.ceil(this.items[side].length / 6);
            const scroll = rowCount >= rows ? Math.min(list.getScroll(), (rowCount - rows) * 35) : list.getScroll();

            if (scrollSide < 0 || scrollSide === side) {
                list.setContentHeight(rows * 35 - 1 + Math.max(0, rowCount - rows) * 35);
                list.setScroll(scroll, false);
            }
            this.items[side].forEach((item, index) => {
                const button = document.createElement("button");

                button.type = "button";
                button.tabIndex = -1;
                button.draggable = false;
                button.className = "ndom-inventory-item";
                button.dataset.objectId = String(item.objectId);
                button.dataset.itemId = String(item.itemId);
                button.setAttribute("aria-label", strings.itemNames[item.itemId]);
                this.layer.place(button, slotOffset + index % 6 * cellWidth, slotOffset + Math.trunc(index / 6) * 35, index % 6 === 5 ? cellWidth + 1 : cellWidth, 35);
                const frame = this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_SELECTED);

                frame.dataset.selected = "";
                frame.hidden = item !== this.selected[side];
                this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, this.getIcon(item));
                if (!this.isSell && !this.isPreview && !this.isStore && side === 0 && item.count > 0) this.drawStock(button, item.count);
                button.addEventListener("mouseenter", event => this.hoverItem(side, index, event.buttons));
                button.addEventListener("mouseleave", () => {
                    if (this.hoveredSide !== side) return;

                    this.hoveredSide = this.hoveredIndex = -1;
                    if (this.onHideTooltip) this.onHideTooltip();
                });
                list.content.appendChild(button);
            });
            if (side === this.hoveredSide) {
                const item = this.items[side][this.hoveredIndex], button = list.content.children[this.hoveredIndex] as HTMLElement;

                if (item && this.onTooltip) this.onTooltip(item, button, item === this.selected[side], this.getTooltipContext(side));
            }
        });
        this.search.refresh();
    }
    protected drawTotal() {
        let total = 0n;

        for (const item of this.items[1]) total = BigInt.asIntN(64, total + BigInt(item.price) * BigInt(item.count));
        this.drawAmount(this.total, total.toString(), this.getLayout().amountY[0]);
    }
    protected drawAmount(element: HTMLDivElement, value: string, y: number) {
        const text = value.replace(/(.)(?=(.{3})+$)/g, "$1,");

        this.layer.renderText(element, text, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(element, this.getLayout().amountRight - this.layer.measureText(text), y);
    }
}

export default NCShopWnd;
