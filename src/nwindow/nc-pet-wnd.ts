import getCrystalGradeSymbol from "./item-symbol";
import NDomLayer, { NDOM_SCROLL_TEXTURES, NDomButton_T, NDomScrollPane_T } from "./ndom";
import NCFrameCtrl, { getFrameCrop } from "./nc-frame-ctrl";
import { FRAME_CROPS, FRAME_METRICS, FRAME_TEXTURES } from "@chronicle/nwindow/frame-style";
import { PET_STYLE } from "@chronicle/nwindow/window-style";
import { PET_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { InventoryEntry_T } from "@chronicle/nwindow/nc-inventory-wnd";
import { ActionCategory_T, type GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { PetStatusType_T, type PetStatus_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import type { InventoryWndView_T } from "./skin";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const { header: TEX_HEADER, headerCrop, strip: arrStrip, panes: arrPanes, paneRect, tab: TEX_TAB, tabSelected: TEX_TAB_SELECTED, tabOver: arrTabOver, tabCrop, folded: TEX_FOLDED, caption: TEX_CAPTION, outline: TEX_ACTION_OUTLINE, pressed: TEX_PRESSED, equipped: TEX_EQUIPPED, narrowBar: NARROW_BAR_CROP, wideBar: WIDE_BAR_CROP, barCropHeight, bars: arrBars, weights: arrWeight } = PET_STYLE;
const { position: [positionX, positionY], width: WIDTH, height: HEIGHT, headerY, headerHeight, paneY, paneHeight, tabX, tabY, tabPitch, tabSize: [tabWidth, tabHeight], cellWidth, actions: actionRect, items: itemRect, stats: statsLayout } = PET_LAYOUT;
const TEX_SELECTED = "L2UI.NWindow.item_click";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const arrLabels = [SysString_T.PhysicalAttack, SysString_T.PhysicalDefense, SysString_T.Accuracy, SysString_T.Critical, SysString_T.AttackSpeed, SysString_T.SoulshotUsed, SysString_T.MagicAttack, SysString_T.MagicDefense, SysString_T.Evasion, SysString_T.Speed, SysString_T.CastingSpeed, SysString_T.SpiritshotUsed];
export type PetInventoryEntry_T = InventoryEntry_T & { isEquipped: boolean };
type PetDrag_T = { item: InventoryEntry_T, isDragging: boolean };

function formatPercent(value: number) {
    return `${Number.isNaN(value) ? "-1.#J" : Number.isFinite(value) ? value.toFixed(2) : value < 0 ? "-1.#J" : "1.#J"}%`;
}

enum PetTab_T { Information = 0, Actions = 1, Inventory = 2 }

export class NCPetWnd {
    public static getTextures(): string[] {
        return [TEX_HEADER, ...arrPanes, ...arrStrip, ...arrTabOver, TEX_TAB, TEX_TAB_SELECTED, TEX_FOLDED, TEX_CAPTION, TEX_ACTION_OUTLINE, TEX_PRESSED, TEX_SELECTED, TEX_EQUIPPED, TEX_BUTTON, TEX_BUTTON_DOWN, "L2UI.NWindow.Number", ...arrBars, ...arrWeight, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES, ...NCTooltip.getTextures()];
    }
    public readonly element: HTMLDivElement;
    public readonly inventoryGrid: NDomScrollPane_T;
    public onUseItem: (objectId: number) => void = null;
    public onGetItem: (item: InventoryEntry_T) => void = null;
    public onRename: () => void = null;
    public onAction: (id: number, ctrl: boolean, shift: boolean) => void = null;
    public onDropItem: (objectId: number, clientX: number, clientY: number, item: InventoryEntry_T) => boolean = null;
    public onHideBag: (owner: HTMLElement) => void = null;
    protected readonly folded: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly rename: NDomButton_T;
    protected readonly panes: HTMLDivElement[] = [];
    protected readonly tabs: NDomButton_T[] = [];
    protected readonly actionGrid: HTMLDivElement;
    protected readonly values: HTMLDivElement;
    protected readonly stats: HTMLDivElement;
    protected readonly bars: HTMLDivElement[];
    protected readonly frames: HTMLDivElement[] = [];
    protected info: PetStatus_T = null;
    protected items: PetInventoryEntry_T[] = [];
    protected order: number[] = [];
    protected tab = PetTab_T.Information;
    protected selected = -1;
    protected highlighted = -1;
    protected canRename = true;
    protected actionsReady = false;
    protected pressedAction: HTMLDivElement = null;
    protected drag: PetDrag_T = null;
    protected isDoubleClick = false;

    public constructor(protected readonly layer: NDomLayer, protected readonly inventory: InventoryWndView_T) {
        const manager = layer.getManager();

        this.element = layer.createWindow(positionX, positionY, WIDTH, HEIGHT);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        const title = NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.PetInterface), false, () => this.setVisible(false));
        const frame = title.parentElement;
        const minimizeCrop = FRAME_CROPS.minimize ? (path: string) => getFrameCrop(layer, path, 15, 15, FRAME_CROPS.minimize) : null, [minimizeX, minimizeY, minimizeWidth, minimizeHeight] = FRAME_METRICS.minimize;
        const minimize = layer.button(frame, WIDTH - minimizeX, minimizeY, minimizeWidth, minimizeHeight, FRAME_TEXTURES.frameMinimize, FRAME_TEXTURES.frameMinimizeDown, null, null, () => this.minimize(), null, 15, minimizeCrop);

        minimize.setAttribute("aria-label", "Minimize");
        minimize.addEventListener("mousedown", event => event.stopPropagation());
        this.element.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;

            event.stopImmediatePropagation();
            this.setVisible(false);
        }, true);
        layer.tile(this.element, 0, headerY, WIDTH, headerHeight, 0, 0, headerCrop[0], headerCrop[1], TEX_HEADER);
        for (const texture of arrStrip) layer.tile(this.element, 0, tabY, 256, 23, 0, 0, 256, 23, texture);
        this.bars = PET_LAYOUT.bars.map(([x, y], index) => layer.tile(this.element, x, y, 0, 12, 0, 0, 8, barCropHeight, index === 4 ? arrWeight[0] : arrBars[index]));
        this.values = this.createValues(this.element, WIDTH, paneY);
        this.rename = layer.button(this.element, PET_LAYOUT.rename[0], PET_LAYOUT.rename[1], PET_LAYOUT.rename[2], PET_LAYOUT.rename[3], TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.RenamePet), () => { if (this.onRename) this.onRename(); });
        this.rename.setAttribute("aria-label", manager.getSysString(SysString_T.RenamePet));

        arrPanes.forEach(path => {
            const pane = layer.createWindow(0, paneY, WIDTH, paneHeight, this.element);

            layer.tile(pane, ...paneRect, path);
            this.panes.push(pane);
        });
        this.panes.forEach((_pane, index) => {
            const x = tabX + index * tabPitch, y = tabY;
            const tab = layer.tab(this.element, x, y, tabCrop[0], tabCrop[1], TEX_TAB, TEX_TAB_SELECTED, manager.getSysString(SysString_T.Information + index), null, () => this.selectTab(index as PetTab_T));

            layer.place(tab, x, y, tabWidth, tabHeight);
            this.tabs.push(tab);
        });
        this.stats = this.createValues(this.panes[PetTab_T.Information], WIDTH, paneHeight);
        this.actionGrid = layer.createWindow(actionRect[0], actionRect[1], actionRect[2], actionRect[3], this.panes[PetTab_T.Actions]);
        this.actionGrid.style.overflow = "hidden";
        this.inventoryGrid = layer.scrollPane(this.panes[PetTab_T.Inventory], itemRect[0], itemRect[1], itemRect[2], itemRect[3], 35);
        this.inventoryGrid.tabIndex = -1;
        this.selectTab(PetTab_T.Information);

        this.folded = layer.createWindow(positionX, positionY, 32, 32);
        this.folded.hidden = true;
        this.folded.tabIndex = -1;
        layer.setMinimized(this.folded, this.element);
        this.folded.setAttribute("aria-label", manager.getSysString(SysString_T.Pets));
        layer.tile(this.folded, 0, 0, 32, 32, 0, 0, 32, 32, TEX_FOLDED);
        const captionText = manager.getSysString(SysString_T.Pets);
        const width = layer.measureText(captionText);
        const height = manager.canvas.getLineHeight();
        const texture = manager.canvas.getTexture(TEX_CAPTION);

        this.caption = layer.createWindow(0, 32, width, height, this.folded);
        this.caption.hidden = true;
        this.caption.style.pointerEvents = "none";
        layer.tile(this.caption, 0, 0, width, height, 0, 0, texture.width, texture.height, TEX_CAPTION);
        layer.text(this.caption, captionText, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0);
        this.folded.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            this.folded.focus();
            const x = layer.toUI(event.clientX) - this.folded.offsetLeft, y = layer.toUI(event.clientY) - this.folded.offsetTop;
            let moved = false;

            layer.beginDrag(move => {
                moved = true;
                layer.place(this.folded, layer.toUI(move.clientX) - x, layer.toUI(move.clientY) - y);
                this.placeCaption();
            }, up => {
                if (moved) { this.element.focus(); this.folded.blur(); return; }
                if (up.type !== "mouseup" && up.type !== "pointerup" || (up as MouseEvent).button !== 0) return;

                manager.playRestoreSound();
                this.setVisible(true);
                this.element.focus();
            });
        });
        window.addEventListener("mousemove", event => {
            if (!this.folded.hidden && !(event.buttons & 1)) {
                const rect = this.folded.getBoundingClientRect();

                this.caption.hidden = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
                this.placeCaption();
            }
            if (!this.drag) return;
            if (!(event.buttons & 1)) { this.endDrag(); return; }
            if (this.drag.isDragging) return;

            this.drag.isDragging = true;
            this.inventory.hideTooltip();
            this.layer.getManager().setCursor(`url(${layer.getWrapUrl(this.drag.item.icon)}) 16 16, default`);
            document.documentElement.classList.add("ndom-item-drag");
        }, true);
        window.addEventListener("mouseup", event => {
            if (!this.drag || event.button !== 0) return;

            const drag = this.drag;

            this.endDrag();
            if (drag.isDragging) this.dropItem(drag.item, event);
        }, true);
    }

    protected createValues(parent: HTMLElement, width: number, height: number): HTMLDivElement {
        const values = this.layer.createWindow(0, 0, width, height, parent);

        values.style.pointerEvents = "none";
        return values;
    }

    public isVisible() { return !this.element.hidden; }
    public getItemOwner() { return this.inventoryGrid; }
    public setRenameAvailable(available: boolean) {
        this.canRename = available;
        if (!available) this.rename.hidden = true;
    }

    public setVisible(visible: boolean) {
        if (visible && !this.folded.hidden) this.layer.place(this.element, parseFloat(this.folded.style.left), parseFloat(this.folded.style.top));
        this.folded.hidden = true;
        this.caption.hidden = true;
        this.element.hidden = !visible;
        if (visible) {
            this.rename.hidden = !this.canRename;
            this.selectTab(this.tab);
            this.paintActions();
        } else {
            if (this.onHideBag) this.onHideBag(this.inventoryGrid);
            this.inventory.hideTooltip();
            this.endDrag();
            this.clearAction();
        }
    }

    protected minimize() {
        this.layer.getManager().playMinimizeSound();
        this.layer.place(this.folded, Math.max(0, this.element.offsetLeft), this.element.offsetTop);
        this.setVisible(false);
        this.folded.hidden = false;
        this.folded.focus();
        this.placeCaption();
    }

    protected placeCaption() {
        this.layer.place(this.caption, Math.min(0, this.layer.getManager().canvas.width - parseFloat(this.caption.style.width) - this.folded.offsetLeft), 32);
    }

    protected selectTab(index: PetTab_T) {
        if (this.tab === PetTab_T.Inventory && index !== PetTab_T.Inventory && this.onHideBag) this.onHideBag(this.inventoryGrid);
        this.tab = index;
        this.inventory.hideTooltip();
        this.endDrag();
        this.clearAction();
        this.panes.forEach((pane, i) => pane.hidden = i !== index);
        this.tabs.forEach((tab, i) => {
            tab.setTextures(i === index ? TEX_TAB_SELECTED : TEX_TAB, TEX_TAB_SELECTED);
            tab.setAttribute("aria-pressed", String(i === index));
        });
    }

    public setInfo(info: PetStatus_T) {
        this.info = info;
        this.paint();
    }

    protected drawText(parent: HTMLElement, x: number, y: number, text: string, color: number, align: CanvasTextAlign = "left", digits = false) {
        const width = this.layer.measureText(text);

        if (align === "right") x -= width;
        else if (align === "center") x -= Math.trunc(width / 2);
        if (digits) this.layer.digits(parent, text, color, undefined, x, y);
        else this.layer.text(parent, text, color, FontType_T.SMALL, Math.trunc(x), Math.trunc(y));
    }

    protected drawGauge(panel: HTMLElement, y: number, current: number, maximum: number, x: number) {
        this.drawText(panel, x - 10, y, String(current), NWindowStyle.DEFAULT_COLOR, "right", true);
        this.drawText(panel, x, y, "/", NWindowStyle.DEFAULT_COLOR, "center", true);
        this.drawText(panel, x + 6, y, String(maximum), NWindowStyle.DEFAULT_COLOR, "left", true);
    }

    protected paintBar(bar: HTMLDivElement, index: number, width: number, texture: string) {
        const maximum = index === 2 || index === 3 ? WIDE_BAR_CROP : NARROW_BAR_CROP, overflow = width > maximum;
        const w = index === 4 ? width : Math.min(width, maximum), h = overflow && (index === 1 || index === 3) ? 10 : 12;

        this.layer.place(bar, index === 4 ? 156 : 35, [51, 65, 79, 93, 51][index], w, h);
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

    protected paint() {
        const panel = this.values, stats = this.stats, info = this.info;

        panel.replaceChildren();
        stats.replaceChildren();

        this.bars.forEach(bar => bar.hidden = true);
        if (!info) return;

        const { widths, weight, weightIndex, exp, food } = this.getGauges();

        widths.forEach((width, index) => {
            const bar = this.bars[index];

            bar.hidden = width <= 0 || !Number.isFinite(width);
            if (!bar.hidden) this.paintBar(bar, index, width, index === 4 ? arrWeight[weightIndex] : arrBars[index]);
        });
        const { level: [labelX, nameX, levelY], gauges, exp: [expX, expY], food: [foodX, foodY], points: [pointsX, pointsY] } = PET_LAYOUT;

        this.drawText(panel, labelX, levelY, this.layer.getManager().getSysString(SysString_T.Level), NWindowStyle.MUTED_LABEL_COLOR);
        this.drawText(panel, nameX, levelY, `${info.level} ${info.name || "(null)"}`, NWindowStyle.VALUE_COLOR);
        [[info.curHp, info.maxHp], [info.curMp, info.maxMp]].forEach(([current, maximum], index) => this.drawGauge(panel, gauges[index][1], current, maximum, gauges[index][0]));
        this.drawText(panel, expX, expY, formatPercent(exp), NWindowStyle.LIGHT_GRAY_COLOR, "center", true);
        this.drawText(panel, foodX, foodY, formatPercent(food), NWindowStyle.LIGHT_GRAY_COLOR, "center", true);
        this.drawWeight(panel, weight);
        this.drawText(panel, pointsX, pointsY, String(info.field42), NWindowStyle.VALUE_COLOR, "center");
        const values = [info.pAtk, info.pDef, info.accuracy, info.critical, info.attackSpeed, info.soulshotsUsed, info.mAtk, info.mDef, info.evasion, info.speed, info.castSpeed, info.spiritshotsUsed];

        this.drawStats(stats, values, arrLabels, 3);
    }

    protected drawWeight(panel: HTMLElement, weight: number) { this.drawText(panel, PET_LAYOUT.weight[0], PET_LAYOUT.weight[1], `${weight.toFixed(2)}%`, NWindowStyle.DEFAULT_COLOR, "center", true); }

    protected drawStats(stats: HTMLDivElement, values: number[], labels: SysString_T[], top: number) {
        const rows = values.length / 2;

        values.forEach((value, index) => {
            const y = top + index % rows * statsLayout.pitch;

            this.drawText(stats, statsLayout.labelX[Number(index >= rows)], y, this.layer.getManager().getSysString(labels[index]), NWindowStyle.MUTED_LABEL_COLOR);
            this.drawText(stats, statsLayout.valueX[Number(index >= rows)], y, String(value), NWindowStyle.VALUE_COLOR, "center");
        });
    }

    public async setActions(strings: GameStrings_T) {
        this.actionsReady = false;
        await this.layer.loadTextures([...new Set(Object.values(strings.actions).filter(action => action.category === ActionCategory_T.Pet).map(action => action.icon))]);
        this.actionsReady = true;
        if (this.isVisible()) this.paintActions();
    }

    protected clearAction() {
        if (this.pressedAction) this.pressedAction.hidden = true;
        this.pressedAction = null;
    }

    protected paintActions() {
        this.clearAction();
        this.actionGrid.replaceChildren();
        this.panes[PetTab_T.Actions].querySelectorAll(".ndom-tooltip").forEach(tooltip => tooltip.remove());
        if (!this.actionsReady || !this.info || this.info.objectId === -1 || this.info.statusType !== PetStatusType_T.Pet) return;

        let index = 0;
        const strings = this.layer.getManager().strings;

        for (const [id, action] of Object.entries(strings.actions)) {
            if (action.category !== ActionCategory_T.Pet || action.allowedNpcIds[0] !== -2 && !action.allowedNpcIds.includes(this.info.npcId)) continue;

            const button = document.createElement("button");

            button.type = "button";
            button.draggable = false;
            button.className = "ndom-inventory-item";
            button.dataset.actionId = id;
            button.dataset.icon = action.icon;
            button.setAttribute("aria-label", action.command);
            this.layer.place(button, index % 6 * cellWidth, Math.trunc(index / 6) * 35, cellWidth, 35);
            this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, action.icon);
            this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_ACTION_OUTLINE);
            const pressed = this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_PRESSED);

            pressed.hidden = true;
            this.layer.tooltip(this.panes[PetTab_T.Actions], button, NCTooltip.action(strings, Number(id)));
            button.addEventListener("mousedown", event => {
                if (event.button !== 0 || event.detail === 2) return;

                this.clearAction();
                this.pressedAction = pressed;
                pressed.hidden = false;
                this.layer.getManager().playPickupSound();
                const release = (up: MouseEvent) => {
                    if (up.button !== 0) return;

                    window.removeEventListener("mouseup", release, true);
                    const active = this.pressedAction === pressed;

                    this.clearAction();
                    if (active && button.contains(up.target as Node) && this.onAction) this.onAction(Number(id), up.ctrlKey, up.shiftKey);
                };
                window.addEventListener("mouseup", release, true);
            });
            button.addEventListener("contextmenu", event => event.preventDefault());
            this.actionGrid.appendChild(button);
            index++;
        }
    }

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
        this.layer.getManager().setCursor("");
        document.documentElement.classList.remove("ndom-item-drag");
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
