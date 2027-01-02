import getCrystalGradeSymbol from "./item-symbol";
import NDomLayer, { NDOM_SCROLL_TEXTURES, type NDomButton_T, type NDomScrollPane_T } from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCPetWndBase, { PetTab_T } from "./nc-pet-wnd-base";
import { PET_STYLE } from "@chronicle/nwindow/window-style";
import { PET_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import type { InventoryEntry_T } from "@chronicle/nwindow/nc-inventory-wnd";
import { ActionCategory_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { PetStatusType_T, type PetStatus_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import type { InventoryWndView_T } from "./skin";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const { header: TEX_HEADER, strip: arrStrip, panes: arrPanes, tab: TEX_TAB, tabSelected: TEX_TAB_SELECTED, tabOver: arrTabOver, folded: TEX_FOLDED, caption: TEX_CAPTION, outline: TEX_ACTION_OUTLINE, pressed: TEX_PRESSED, equipped: TEX_EQUIPPED, narrowBar: NARROW_BAR_CROP, wideBar: WIDE_BAR_CROP, bars: arrBars, weights: arrWeight } = PET_STYLE;
const { cellWidth, items: itemRect } = PET_LAYOUT;
const TEX_SELECTED = "L2UI.NWindow.item_click";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
export type PetInventoryEntry_T = InventoryEntry_T & { isEquipped: boolean };
type PetDrag_T = { item: InventoryEntry_T, isDragging: boolean };

function formatPercent(value: number) {
    return `${Number.isNaN(value) ? "-1.#J" : Number.isFinite(value) ? value.toFixed(2) : value < 0 ? "-1.#J" : "1.#J"}%`;
}

export class NCPetWnd extends NCPetWndBase {
    public static getTextures(): string[] {
        return [TEX_HEADER, ...arrPanes, ...arrStrip, ...arrTabOver, TEX_TAB, TEX_TAB_SELECTED, TEX_FOLDED, TEX_CAPTION, TEX_ACTION_OUTLINE, TEX_PRESSED, TEX_SELECTED, TEX_EQUIPPED, TEX_BUTTON, TEX_BUTTON_DOWN, "L2UI.NWindow.Number", ...arrBars, ...arrWeight, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES, ...NCTooltip.getTextures()];
    }
    public readonly inventoryGrid: NDomScrollPane_T;
    public onUseItem: (objectId: number) => void = null;
    public onGetItem: (item: InventoryEntry_T) => void = null;
    public onRename: () => void = null;
    public onDropItem: (objectId: number, clientX: number, clientY: number, item: InventoryEntry_T) => boolean = null;
    public onHideBag: (owner: HTMLElement) => void = null;
    protected readonly rename: NDomButton_T;
    protected readonly frames: HTMLDivElement[] = [];
    protected items: PetInventoryEntry_T[] = [];
    protected order: number[] = [];
    protected selected = -1;
    protected highlighted = -1;
    protected canRename = true;
    protected drag: PetDrag_T = null;
    protected isDoubleClick = false;

    public constructor(layer: NDomLayer, inventory: InventoryWndView_T) {
        super(layer, inventory, { layout: PET_LAYOUT, style: { ...PET_STYLE, bars: [...arrBars, arrWeight[0]] }, title: SysString_T.PetInterface, caption: SysString_T.Pets, statusType: PetStatusType_T.Pet, category: ActionCategory_T.Pet });

        const manager = layer.getManager();

        this.rename = layer.button(this.element, PET_LAYOUT.rename[0], PET_LAYOUT.rename[1], PET_LAYOUT.rename[2], PET_LAYOUT.rename[3], TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.RenamePet), () => { if (this.onRename) this.onRename(); });
        this.rename.setAttribute("aria-label", manager.getSysString(SysString_T.RenamePet));

        arrPanes.forEach((_path, index) => this.createPane(index));
        this.panes.forEach((_pane, index) => this.createTab(index));
        this.inventoryGrid = layer.scrollPane(this.panes[PetTab_T.Inventory], itemRect[0], itemRect[1], itemRect[2], itemRect[3], 35);
        this.inventoryGrid.tabIndex = -1;
        this.selectTab(PetTab_T.Information);

        window.addEventListener("mousemove", event => {
            if (!this.drag) return;
            if (!(event.buttons & 1)) { this.endDrag(); return; }
            if (this.drag.isDragging) return;

            this.drag.isDragging = true;
            this.inventory.hideTooltip();
            this.layer.setDragIcon(this.drag.item.icon);
        }, true);
        window.addEventListener("mouseup", event => {
            if (!this.drag || event.button !== 0) return;

            const drag = this.drag;

            this.endDrag();
            if (drag.isDragging) this.dropItem(drag.item, event);
        }, true);
        layer.bindDragCancel(() => this.endDrag());
    }

    public getItemOwner() { return this.inventoryGrid; }
    public setRenameAvailable(available: boolean) {
        this.canRename = available;
        if (!available) this.rename.hidden = true;
    }

    public setVisible(visible: boolean) {
        if (visible) this.rename.hidden = !this.canRename;
        super.setVisible(visible);
    }

    protected onHide() {
        if (this.onHideBag) this.onHideBag(this.inventoryGrid);
        this.resetSelection();
    }

    protected resetSelection() {
        super.resetSelection();
        this.endDrag();
    }

    protected selectTab(index: PetTab_T) {
        if (this.tab === PetTab_T.Inventory && index !== PetTab_T.Inventory && this.onHideBag) this.onHideBag(this.inventoryGrid);
        super.selectTab(index);
    }

    protected paintBar(bar: HTMLDivElement, index: number, width: number, texture: string) {
        const maximum = index === 2 || index === 3 ? WIDE_BAR_CROP : NARROW_BAR_CROP, overflow = width > maximum;
        const w = index === 4 ? width : Math.min(width, maximum), h = overflow && (index === 1 || index === 3) ? 10 : 12;

        this.layer.place(bar, ...PET_LAYOUT.bars[index] as [number, number], w, h);
        this.layer.setTile(bar, w, h, 0, 0, index === 2 && !overflow ? width : index === 1 && overflow ? 84 : 8, h, texture);
    }

    protected getExperienceDelta(value: number) { return (value - this.info.minExp) | 0; } // C4 0x100dc8dd.

    protected getGauges() {
        const info = this.info, expDelta = this.getExperienceDelta(info.exp), expSpan = this.getExperienceDelta(info.nextExp);
        const weightWidth = info.maxWeight ? Math.trunc(Math.imul(info.weight, NARROW_BAR_CROP) / info.maxWeight) : 0;
        const weight = weightWidth > 0 ? info.weight / info.maxWeight * 100 : 0;
        const weightIndex = weight > 80 ? 3 : weight > 66.66 ? 2 : weight > 50 ? 1 : 0;
        const widths = [info.maxHp ? Math.trunc(Math.imul(info.curHp, NARROW_BAR_CROP) / info.maxHp) : 0, info.maxMp ? Math.trunc(Math.imul(info.curMp, NARROW_BAR_CROP) / info.maxMp) : 0, info.nextExp ? Math.trunc(expDelta * WIDE_BAR_CROP / expSpan) | 0 : 0, info.maxFood ? Math.trunc(Math.imul(info.curFood, WIDE_BAR_CROP) / info.maxFood) : 0, weightWidth];

        return { widths, weight, weightIndex, exp: expDelta * 100 / expSpan, food: info.curFood * 100 / info.maxFood };
    }

    protected paintStatus(info: PetStatus_T) {
        const panel = this.values;
        const { widths, weight, weightIndex, exp, food } = this.getGauges();

        widths.forEach((width, index) => {
            const bar = this.bars[index];

            bar.hidden = width <= 0 || !Number.isFinite(width);
            if (!bar.hidden) this.paintBar(bar, index, width, index === 4 ? arrWeight[weightIndex] : arrBars[index]);
        });
        const { exp: [expX, expY], food: [foodX, foodY], points: [pointsX, pointsY] } = PET_LAYOUT;

        this.drawHeader(info);
        this.drawText(panel, expX, expY, formatPercent(exp), NWindowStyle.LIGHT_GRAY_COLOR, "center", true);
        this.drawText(panel, foodX, foodY, formatPercent(food), NWindowStyle.LIGHT_GRAY_COLOR, "center", true);
        this.drawWeight(panel, weight);
        this.drawText(panel, pointsX, pointsY, String(info.field42), NWindowStyle.VALUE_COLOR, "center");
    }

    protected drawWeight(panel: HTMLElement, weight: number) { this.drawText(panel, PET_LAYOUT.weight[0], PET_LAYOUT.weight[1], `${weight.toFixed(2)}%`, NWindowStyle.DEFAULT_COLOR, "center", true); }

    public async setItems(items: PetInventoryEntry_T[], isFull = false) {
        if (isFull) { this.order.length = 0; this.selected = -1; this.highlighted = -1; }
        this.order = this.order.filter(id => items.some(item => item.objectId === id));

        const previous = this.items.find(item => item.objectId === this.highlighted), current = items.find(item => item.objectId === this.highlighted);
        if (previous && current && (previous.count !== current.count || previous.enchant !== current.enchant || previous.isEquipped !== current.isEquipped)) this.highlighted = -1; // 0x100dc2f0 copies a fresh item

        for (const item of items) if (!this.order.includes(item.objectId)) this.order.push(item.objectId);
        this.items = items;
        const symbols = this.layer.getManager().strings.symbols;

        await this.layer.loadTextures([...new Set(items.flatMap(item => item.info.crystalType > 0 ? [item.icon, symbols[getCrystalGradeSymbol(item.info.crystalType)]] : [item.icon]))]);
        if (this.items !== items) return;

        this.paintItems(!isFull);
    }

    protected drawItemIcon(button: HTMLElement, item: PetInventoryEntry_T) {
        this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_ACTION_OUTLINE);
        this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, item.icon);
        if (item.isEquipped) this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, TEX_EQUIPPED);
    }

    protected paintItems(preserveScroll = true) {
        this.inventoryGrid.content.replaceChildren();
        this.frames.length = 0;
        this.order.forEach((id, index) => {
            const item = this.items.find(entry => entry.objectId === id), button = document.createElement("button");

            button.type = "button";
            button.draggable = false;
            button.className = "ndom-inventory-item";
            button.dataset.objectId = String(id);
            button.setAttribute("aria-label", item.name);
            this.layer.place(button, index % 6 * cellWidth, Math.trunc(index / 6) * 35, 34, 34);
            this.frames.push(this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_SELECTED));
            this.frames[index].hidden = id !== this.highlighted;
            this.drawItemIcon(button, item);
            button.addEventListener("mousedown", event => {
                if (event.button === 2) {
                    this.selected = index;
                    if (this.onUseItem) this.onUseItem(item.objectId);
                    this.endDrag();
                    return;
                }
                if (event.button !== 0 || event.detail === 2) return;

                this.selectItem(index);
                if (this.isDoubleClick) this.isDoubleClick = false;
                else {
                    this.drag = { item, isDragging: false };
                    this.layer.getManager().playPickupSound();
                }
                this.inventory.showTooltip(item, button, true);
            });
            button.addEventListener("dblclick", event => {
                if (event.button !== 0) return;

                this.isDoubleClick = true;
                this.endDrag();
                if (this.onUseItem) this.onUseItem(item.objectId);
                this.selectItem(-1);
            });
            button.addEventListener("contextmenu", event => event.preventDefault());
            button.addEventListener("mouseenter", () => { if (!this.drag || !this.drag.isDragging) this.inventory.showTooltip(item, button, true); });
            button.addEventListener("mouseleave", () => this.inventory.hideTooltip());
            this.inventoryGrid.content.appendChild(button);
        });
        this.inventoryGrid.setContentHeight(Math.ceil(this.order.length / 6) * 35, preserveScroll);
    }

    protected selectItem(index: number) {
        this.selected = index;
        this.highlighted = index < 0 ? -1 : this.order[index];
        this.frames.forEach((frame, i) => frame.hidden = i !== index);
    }

    protected endDrag() {
        if (!this.drag) return;

        this.drag = null;
        this.layer.setDragIcon(null);
    }

    protected dropItem(item: InventoryEntry_T, event: MouseEvent) {
        const rect = this.inventoryGrid.getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top);

        if (x >= 0 && y >= 0 && x <= itemRect[2] && y <= itemRect[3]) {
            const source = this.order.indexOf(item.objectId);
            const index = x < 1 || y < 1 || x > cellWidth * 6 + 1 || y > 71 ? -1 : (Math.trunc(this.inventoryGrid.getScroll() / 35) + Math.min(1, Math.trunc((y - 1) / 35))) * 6 + Math.min(5, Math.trunc((x - 1) / cellWidth));

            if (source < 0 || source === index) return;
            const append = index < 0 || index >= this.order.length;

            this.order.splice(source, 1);
            if (append) { this.order.push(item.objectId); this.selected = this.order.length - 1; }
            else this.order.splice(index, 0, item.objectId);
            this.paintItems();
            return;
        }
        if (this.inventory.isItemDropTarget(event.target as Node)) {
            if (this.onGetItem) this.onGetItem(item);
            return;
        }
        if (this.onDropItem && this.onDropItem(item.objectId, event.clientX, event.clientY, item)) this.selectItem(-1);
    }
}

export default NCPetWnd;
