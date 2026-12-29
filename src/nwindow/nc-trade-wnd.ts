import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer, { NDOM_SCROLL_TEXTURES, type NDomScrollPane_T } from "./ndom";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { TradeItem_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const CELL_WIDTH = 37;
const TEX_BACK = "L2UI_ch3.TradeWnd.Trade_Back";
const TEX_OUTLINE = "L2ui_ch3.etc.iconbox";
const TEX_SELECTED = "L2UI.NWindow.item_click";
const TEX_ARROW = "l2ui_ch3.button.downbutton";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;

export enum TradePane_T { None = -1, Available = 0, OwnOffer = 1, OtherOffer = 2 }

type TradeDrag_T = { item: TradeItem_T, icon: string, isDragging: boolean };

export class NCTradeWnd {
    public static getTextures() { return [TEX_BACK, TEX_OUTLINE, TEX_SELECTED, TEX_ARROW, TEX_BUTTON, TEX_BUTTON_DOWN, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public readonly element: HTMLDivElement;
    public onConfirm: (isConfirmed: boolean) => void = null;
    public onOffer: (item: TradeItem_T, isDrop: boolean) => void = null;
    public onSelect: () => void = null;
    public onFocusDialog: () => void = null;
    public onTooltip: (item: TradeItem_T, button: HTMLElement, isDetailed: boolean) => void = null;
    public onHideTooltip: () => void = null;
    public onHide: () => void = null;
    protected readonly layer: NDomLayer;
    protected readonly lists: NDomScrollPane_T[] = [];
    protected readonly names: HTMLDivElement[] = [];
    protected readonly items: TradeItem_T[][] = [[], [], []];
    protected readonly rowCounts = [0, 0, 0];
    protected readonly selectedItems: TradeItem_T[] = [null, null, null];
    protected getSelectedItem() { return this.selectedItems[TradePane_T.Available]; }
    protected pressedIndex = -1;
    protected hoveredMode = TradePane_T.None;
    protected hoveredIndex = -1;
    protected readonly hoveredIndices = [-1, -1, -1];
    protected heldMode = TradePane_T.None;
    protected drag: TradeDrag_T = null;

    public constructor(layer: NDomLayer) {

        this.layer = layer;
        this.element = layer.createWindow(0, 0, 256, 401);
        this.element.hidden = true;
        this.element.addEventListener("keydown", event => {
            if (event.key !== "Tab" && event.key !== "Enter" && event.key !== " ") return;

            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);
        layer.tile(this.element, 0, 20, 256, 381, 0, 0, 256, 381, TEX_BACK);
        NCFrameCtrl.createDOM(layer, this.element, 256, layer.getManager().getSysString(SysString_T.Exchange), false, () => {
            if (this.onConfirm) this.onConfirm(false);
            this.setVisible(false);
        });
        [35, 200, 295].forEach((y, mode) => {
            const rows = this.getRows(mode);
            const list = layer.scrollPane(this.element, 9, y, 239, this.getListHeight(mode), 35);
            const setScroll = list.setScroll;

            list.setScroll = position => {
                if (this.rowCounts[mode] <= rows) return;

                setScroll(position);
            };
            list.addEventListener("wheel", event => {
                event.stopImmediatePropagation();
                // ponytail: deltaY fallback moves one row; verify native wheel units before extending it.
                const delta = typeof (event as any).wheelDelta === "number" ? Math.trunc((event as any).wheelDelta / 120) : -Math.sign(event.deltaY);
                const count = this.rowCounts[mode], page = list.getScroll() / 35;
                const next = delta > 0 ? Math.max(0, page - delta) : count >= rows ? Math.min(page - delta, count - rows) : 0;

                setScroll(next * 35, false);
            }, true);

            list.setContentHeight(this.getListHeight(mode));
            list.tabIndex = -1;
            list.style.outline = "none";
            this.lists.push(list);
            list.addEventListener("mousemove", event => {
                if (list.content.contains(event.target as Node) || event.target === list)
                    this.hoverItem(mode, this.getItemIndex(mode, event), event.buttons);
            });
            list.addEventListener("mousedown", event => {
                if (event.button !== 0 && event.button !== 2) return;
                if (event.target !== list && !list.content.contains(event.target as Node)) return;

                event.preventDefault();
                list.focus();
                if (event.button !== 0) return;
                this.heldMode = mode;
                const index = this.getItemIndex(mode, event);

                if (mode === TradePane_T.Available) this.pressedIndex = index;
                if (event.detail === 2) { // NCTradeItemWnd::OnLButtonDblClk 0x1011a250 replaces the second button-down.
                    this.endDrag();
                    if (mode === TradePane_T.Available && index >= 0 && index < this.items[mode].length && this.onOffer) this.onOffer(this.items[mode][index], true);
                    return;
                }
                this.hoveredIndices[mode] = index;
                this.hoveredMode = mode;
                this.hoveredIndex = index;
                if (index < 0 || index >= this.items[mode].length) {
                    if (this.onHideTooltip) this.onHideTooltip();
                    return;
                }

                const item = this.items[mode][index];
                this.selectedItems[mode] = item;

                if (mode === TradePane_T.Available) this.paintSelection();
                if (mode === TradePane_T.Available) this.drag = { item, icon: layer.getManager().strings.itemIcons[item.itemId], isDragging: false };
                if (this.onSelect) this.onSelect();
                layer.getManager().playPickupSound();
                const button = list.content.children[index] as HTMLElement;

                if (this.onTooltip) this.onTooltip(item, button, true);
                if (this.onFocusDialog) this.onFocusDialog();
            });
        });
        this.names.push(layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 184), layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 278));
        layer.button(this.element, 140, 181, 15, 15, TEX_ARROW, TEX_ARROW, TEX_ARROW, null, () => {
            const item = this.items[TradePane_T.Available][this.pressedIndex];

            if (item && this.onOffer) this.onOffer(item, false);
        }).setAttribute("aria-label", "Offer selected item");
        [true, false].forEach((isConfirmed, index) => {
            const button = layer.button(this.element, 51 + index * 80, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, layer.getManager().getSysString(SysString_T.OK + index), () => {
                if (this.onConfirm) this.onConfirm(isConfirmed);
            });

            button.setAttribute("aria-label", layer.getManager().getSysString(SysString_T.OK + index));
        });
        window.addEventListener("mousemove", event => {
            if (!(event.buttons & 1)) this.heldMode = TradePane_T.None;
            if (this.heldMode >= 0 && document.activeElement === this.lists[this.heldMode]) this.hoveredIndices[this.heldMode] = this.getItemIndex(this.heldMode, event);
            if (!this.drag) return;
            if (!(event.buttons & 1) || !this.isVisible()) { this.endDrag(); return; }
            if (document.activeElement !== this.lists[TradePane_T.Available]) return;

            const item = this.items[TradePane_T.Available][this.pressedIndex];

            if (!item) return;

            const icon = layer.getManager().strings.itemIcons[item.itemId];

            this.drag.item = item;
            if (this.drag.isDragging && this.drag.icon === icon) return;

            this.drag.icon = icon;
            this.drag.isDragging = true;
            this.layer.getManager().setCursor(`url(${layer.getWrapUrl(this.drag.icon)}) 16 16, default`);
            document.documentElement.classList.add("ndom-item-drag");
        }, true);
        window.addEventListener("mouseup", event => {
            if (event.button !== 0) return;

            this.heldMode = TradePane_T.None;
            if (!this.drag) return;

            const item = this.items[TradePane_T.Available][this.pressedIndex], focused = document.activeElement === this.lists[TradePane_T.Available];

            this.endDrag();
            const list = this.lists[TradePane_T.OwnOffer], target = document.elementFromPoint(event.clientX, event.clientY);

            if (!focused || !item || !this.isVisible() || !target || !(list.content.contains(target) || target === list && (list.children[1] as HTMLElement).hidden)) return;

            if (this.onOffer) this.onOffer(item, true);
        }, true);
        window.addEventListener("blur", () => { this.heldMode = TradePane_T.None; this.endDrag(); });
        window.addEventListener("pointercancel", () => { this.heldMode = TradePane_T.None; this.endDrag(); });
    }

    protected getRows(mode: TradePane_T): number { return mode === TradePane_T.Available ? 4 : 2; }
    protected getListHeight(mode: TradePane_T) { return this.getRows(mode) * 35 - 1; }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 302, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(isVisible: boolean) {
        this.element.hidden = !isVisible;

        if (isVisible)
            this.lists.forEach((_list, mode) => this.recalculateRows(mode, this.items[mode].length));

        if (!isVisible) {
            this.heldMode = TradePane_T.None;
            this.endDrag();
            this.hoveredMode = TradePane_T.None;
            this.hoveredIndex = -1;
            if (this.onHideTooltip) this.onHideTooltip();
            if (this.onHide) this.onHide();
        }
    }

    public reset() {
        this.endDrag();
        this.clearSelection();
        this.hoveredMode = TradePane_T.None;
        this.hoveredIndex = -1;
        if (this.onHideTooltip) this.onHideTooltip();
        this.names.forEach(name => this.layer.renderText(name, "", NWindowStyle.DEFAULT_COLOR));
        this.lists.forEach((list, mode) => {
            this.selectedItems[mode] = null;
            this.items[mode] = [];
            list.content.replaceChildren();
        });
    }

    public setNames(own: string, other: string) { [own, other].forEach((name, index) => this.layer.renderText(this.names[index], name, NWindowStyle.DEFAULT_COLOR)); }
    public getPressedItem() { return this.items[TradePane_T.Available][this.pressedIndex]; }
    public clearSelection() {
        this.selectedItems[TradePane_T.Available] = null;
        this.pressedIndex = -1;
        this.paintSelection();
    }

    public recalculateRows(mode: TradePane_T, itemCount: number) {
        const rows = this.getRows(mode);
        const count = this.rowCounts[mode] = Math.ceil(itemCount / 6);

        this.lists[mode].setContentHeight(this.getListHeight(mode) + Math.max(0, count - rows) * 35, count < rows);
    }

    public async setItems(mode: TradePane_T, items: TradeItem_T[], recalculatedItemCount = items.length) {
        this.items[mode] = items;
        if (recalculatedItemCount !== null) this.recalculateRows(mode, recalculatedItemCount);
        if (!items.includes(this.selectedItems[mode])) this.selectedItems[mode] = null;
        if (mode === this.hoveredMode && this.onHideTooltip) this.onHideTooltip();
        const strings = this.layer.getManager().strings, icons = new Set<string>();

        for (const { itemId } of items)
            if (strings.itemInfos[itemId] && strings.itemIcons[itemId]) icons.add(strings.itemIcons[itemId]);
        await this.layer.loadTextures([...icons]);
        if (this.items[mode] !== items) return;

        const list = this.lists[mode];

        list.content.replaceChildren();
        items.forEach((item, index) => {
            const button = document.createElement("button");

            button.type = "button";
            button.tabIndex = -1;
            button.draggable = false;
            button.className = "ndom-inventory-item";
            button.dataset.objectId = String(item.objectId);
            this.layer.place(button, index % 6 * CELL_WIDTH, Math.trunc(index / 6) * 35, index % 6 === 5 ? CELL_WIDTH + 1 : CELL_WIDTH, 35);
            this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_OUTLINE);
            if (strings.itemInfos[item.itemId]) {
                button.setAttribute("aria-label", strings.itemNames[item.itemId]);
                if (strings.itemIcons[item.itemId]) this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, strings.itemIcons[item.itemId]);
            } else {
                const id = `#${item.itemId}`, count = `x${item.count}`;

                button.setAttribute("aria-label", `${id} ${count}`);
                this.layer.fitText(this.layer.text(button, id, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 1, 1), 32);
                this.layer.fitText(this.layer.text(button, count, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 1, 17), 32);
            }
            if (mode === TradePane_T.Available) {
                const frame = this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_SELECTED);

                frame.hidden = item !== this.getSelectedItem();
            }

            list.content.appendChild(button);
            button.addEventListener("mouseenter", event => this.hoverItem(mode, index, event.buttons));
            button.addEventListener("mouseleave", () => {
                if (this.hoveredMode !== mode) return;

                this.hoveredMode = TradePane_T.None;
                this.hoveredIndex = -1;
                if (this.onHideTooltip) this.onHideTooltip();
            });
        });

        if (mode === this.hoveredMode) {
            const item = items[this.hoveredIndex], button = list.content.children[this.hoveredIndex] as HTMLElement;

            if (item && this.onTooltip) this.onTooltip(item, button, item === this.selectedItems[mode]);
        }
    }

    protected getItemIndex(mode: TradePane_T, event: MouseEvent) {
        const list = this.lists[mode], rect = list.getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top), rows = this.getRows(mode);

        if (x < 0 || x > CELL_WIDTH * 6 || y < 0 || y > rows * 35) return -1;

        return (list.getScroll() / 35 + Math.min(rows - 1, Math.trunc(y / 35))) * 6 + Math.min(5, Math.trunc(x / CELL_WIDTH));
    }

    protected hoverItem(mode: TradePane_T, index: number, buttons: number) {
        if ((buttons & 1) && (this.heldMode !== mode || document.activeElement !== this.lists[mode])) index = this.hoveredIndices[mode];
        else this.hoveredIndices[mode] = index;

        if (this.hoveredMode === mode && this.hoveredIndex === index) return;

        this.hoveredMode = mode;
        this.hoveredIndex = index;
        const item = this.items[mode][index], button = this.lists[mode].content.children[index] as HTMLElement;

        if (item && this.onTooltip) this.onTooltip(item, button, item === this.selectedItems[mode]);
        else if (this.onHideTooltip) this.onHideTooltip();
    }

    protected paintSelection() {
        const buttons = this.lists[TradePane_T.Available].content.children;

        for (let index = 0; index < buttons.length; index++)
            (buttons[index].lastElementChild as HTMLElement).hidden = this.items[TradePane_T.Available][index] !== this.getSelectedItem();
    }

    protected endDrag() {
        if (!this.drag) return;

        this.drag = null;
        this.layer.getManager().setCursor("");
        document.documentElement.classList.remove("ndom-item-drag");
    }
}

export default NCTradeWnd;
