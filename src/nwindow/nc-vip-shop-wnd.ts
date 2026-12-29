import getCrystalGradeSymbol from "./item-symbol";
import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer, { NDOM_EDIT_TEXTURES, NDOM_SCROLL_TEXTURES, type NDomEdit_T, type NDomScrollPane_T } from "./ndom";
import { ItemTooltipContext_T, type InventoryEntry_T } from "@chronicle/nwindow/nc-inventory-wnd";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import { MultiSellMode_T, ItemType2_T, type MultiSellList_T, type MultiSellEntry_T, type MultiSellProduct_T, type MultiSellIngredient_T } from "@chronicle/network/game-packets";
import type { InventoryWndView_T } from "./skin";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { minChronicle } from "../chronicle-range";

const TEX_BACK = "L2UI_CH3.MultiSellWnd.multicell_back";
const TEX_PLUS = "L2UI_CH3.MultiSellWnd.Multisell_plusicon";
const TEX_ICONBOX = "L2ui_ch3.etc.iconbox";
const TEX_SELECTED = "L2UI.NWindow.item_click";

type MultiSellItem_T = MultiSellProduct_T | MultiSellIngredient_T;

export class NCVIPShopWnd {
    public static getTextures() { return [TEX_BACK, TEX_PLUS, TEX_SELECTED, TEX_ICONBOX, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES, ...NDOM_EDIT_TEXTURES]; }
    public readonly element: HTMLDivElement;
    public onConfirm: (listId: number, entryId: number, amount: number) => void = null;
    public onSelect: () => void = null;
    public onHide: () => void = null;
    protected readonly catalog: NDomScrollPane_T;
    protected readonly products: NDomScrollPane_T;
    protected readonly ingredients: NDomScrollPane_T;
    protected readonly quantity: NDomEdit_T;
    protected readonly quantityLabel: HTMLDivElement;
    protected entries: MultiSellEntry_T[] = [];
    protected catalogItems: InventoryEntry_T[] = [];
    protected listId = 0;
    protected selectedIndex = -1;
    protected hoveredIndex = -1;
    protected generation = 0;

    public constructor(protected readonly layer: NDomLayer, protected readonly inventory: InventoryWndView_T) {
        this.element = layer.createWindow(0, 0, 512, 401);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        this.drawBack();
        NCFrameCtrl.createDOM(layer, this.element, 512, layer.getManager().getSysString(SysString_T.Store), false, () => this.setVisible(false));
        [[SysString_T.ItemList, 11, 32], [SysString_T.ItemInformation, 267, 32], [SysString_T.ItemsRequired, 267, 203]].forEach(([id, x, y]) => layer.text(this.element, layer.getManager().getSysString(id), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, x, y));
        const quantityLabel = layer.getManager().getSysString(SysString_T.QuantityPurchased);

        this.quantityLabel = layer.text(this.element, quantityLabel, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 164 - layer.measureText(quantityLabel), 378);
        this.catalog = layer.scrollPane(this.element, 9, 48, 240, 314, 35);
        [this.products, this.ingredients] = this.createPanes();
        this.products.addEventListener("scroll", () => this.updateProductVisibility());
        this.quantity = layer.edit(this.element, 165, 374, 63, 17, false, 0, true);
        layer.button(this.element, 307, 372, 76, 23, "L2UI_CH3.Button.Btn1_Normal", "L2UI_CH3.Button.Btn1_NormalOn", null, layer.getManager().getSysString(SysString_T.OK), () => this.confirm());
        layer.button(this.element, 387, 372, 76, 23, "L2UI_CH3.Button.Btn1_Normal", "L2UI_CH3.Button.Btn1_NormalOn", null, layer.getManager().getSysString(SysString_T.Cancel), () => this.cancel());
        [this.catalog, this.products, this.ingredients].forEach((pane, index) => {
            pane.addEventListener("wheel", event => {
                event.stopImmediatePropagation();
                const delta = typeof (event as any).wheelDelta === "number" ? Math.trunc((event as any).wheelDelta / 120) : -Math.sign(event.deltaY);

                pane.setScroll(pane.getScroll() - delta * (index ? 45 : 35));
                this.inventory.hideTooltip();
            }, true);
            pane.addEventListener("mouseleave", () => this.inventory.hideTooltip());
        });
        this.catalog.addEventListener("mousemove", event => {
            if (this.catalog.content.contains(event.target as Node) || event.target === this.catalog)
                this.hoverCatalog(event);
        });
        this.catalog.content.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            const index = this.getCatalogIndex(event);

            if (this.onSelect) this.onSelect();
            this.hoveredIndex = index;
            layer.beginDrag(moveEvent => this.hoveredIndex = this.getCatalogIndex(moveEvent));

            if (index < 0 || index >= this.catalogItems.length) return;

            this.selectedIndex = index;
            this.catalog.content.querySelectorAll<HTMLElement>("[data-selected]").forEach((frame, i) => frame.hidden = i !== this.selectedIndex);
            const entry = this.entries[this.selectedIndex];

            if (!entry) return;
            if (entry.mode === MultiSellMode_T.Single || entry.mode === MultiSellMode_T.Multiple) {
                this.quantity.setValue("1");
                this.quantity.setEnabled(entry.mode === MultiSellMode_T.Multiple);
            }
            this.paintDetails(entry);
            const button = this.catalog.content.children[this.selectedIndex] as HTMLElement;

            this.inventory.showTooltip(this.catalogItems[this.selectedIndex], button, true);
        });
    }

    protected createPanes(): [NDomScrollPane_T, NDomScrollPane_T] {
        return [this.layer.scrollPane(this.element, 262, 45, 244, 150, 15, true), this.layer.scrollPane(this.element, 262, 217, 244, 150, 15, true)];
    }

    @minChronicle("C3")
    protected drawBack() { this.layer.tile(this.element, 0, 20, 512, 381, 0, 0, 512, 381, TEX_BACK); }
    @minChronicle("C3")
    protected drawIconBox(parent: HTMLElement, x: number, y: number) { this.layer.tile(parent, x, y, 34, 34, 0, 0, 34, 34, TEX_ICONBOX); }

    protected confirm() {
        const entry = this.entries[this.selectedIndex];

        if (entry && this.onConfirm) this.onConfirm(this.listId, entry.entryId, parseInt(this.quantity.getValue().replace(/,/g, ""), 10) | 0);
    }

    protected cancel() { this.setVisible(false); }

    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (visible) return;

        this.clear(0);
        if (this.onHide) this.onHide();
    }
    public clear(listId: number) {
        this.generation++;
        this.entries = [];
        this.catalogItems = [];
        this.listId = listId;
        this.selectedIndex = -1;
        this.hoveredIndex = -1;
        this.catalog.content.replaceChildren();
        this.catalog.setContentHeight(0);
        this.products.content.replaceChildren();
        this.ingredients.content.replaceChildren();
        this.inventory.hideTooltip();
    }
    protected getKnownEntries({ entries }: MultiSellList_T) { // C4 0x1007d0bd crashes on an item missing from local data.
        const { itemInfos } = this.layer.getManager().strings;
        const known = (item: MultiSellItem_T) => !!itemInfos[item.itemId];

        return entries.filter(entry => entry.products.length && entry.products.every(known) && entry.ingredients.every(known));
    }
    public async show(list: MultiSellList_T) {
        this.entries = this.getKnownEntries(list);
        this.listId = list.listId;
        this.selectedIndex = -1;
        const generation = ++this.generation, strings = this.layer.getManager().strings;

        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
        await this.layer.loadTextures([...new Set(this.entries.flatMap(entry => [...entry.products, ...entry.ingredients].filter(Boolean).map(item => strings.itemIcons[item.itemId])))]);
        if (generation !== this.generation) return;

        this.catalog.content.replaceChildren();
        this.hoveredIndex = -1;
        this.catalogItems = [];
        this.products.content.replaceChildren();
        this.ingredients.content.replaceChildren();
        this.catalog.setContentHeight(314 + Math.max(0, Math.ceil(this.entries.length / 6) - 9) * 35);
        this.catalog.setScroll(0);
        this.entries.forEach((entry, index) => {
            if (!entry.products[0]) throw new Error(`Missing MultiSell product for entry ${entry.entryId}.`);

            const item = this.getItem(entry.products[0]);

            this.catalogItems.push(item);
            const button = this.layer.createWindow(index % 6 * 37, Math.trunc(index / 6) * 35, 37, 35, this.catalog.content);
            const frame = this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_SELECTED);

            button.dataset.entryId = String(entry.entryId);
            frame.dataset.selected = "";
            frame.hidden = true;
            this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, strings.itemIcons[entry.products[0].itemId]);
            if (entry.products.length > 1) this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, TEX_PLUS);
            button.addEventListener("mouseenter", event => this.hoverCatalog(event));
            button.addEventListener("mouseleave", () => this.inventory.hideTooltip());
        });
    }
    protected getCatalogIndex(event: MouseEvent) {
        const rect = this.catalog.getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left);
        const y = this.layer.toUI(event.clientY - rect.top);

        return x >= 0 && x <= 222 && y >= 0 && y <= 315 ? (this.catalog.getScroll() / 35 + Math.min(8, Math.trunc(y / 35))) * 6 + Math.min(5, Math.trunc(x / 37)) : -1;
    }
    protected hoverCatalog(event: MouseEvent) {
        if (!(event.buttons & 1)) this.hoveredIndex = this.getCatalogIndex(event);

        const item = this.catalogItems[this.hoveredIndex], button = this.catalog.content.children[this.hoveredIndex] as HTMLElement;

        if (item) this.inventory.showTooltip(item, button, this.hoveredIndex === this.selectedIndex);
        else this.inventory.hideTooltip();
    }
    protected getItem(item: MultiSellItem_T, count = item.count): InventoryEntry_T {
        const strings = this.layer.getManager().strings;

        return { objectId: 0, itemId: item.itemId, name: strings.itemNames[item.itemId], icon: strings.itemIcons[item.itemId], count, enchant: item.enchantLevel, itemClass: item.type2, bodyPart: "bodyPart" in item ? item.bodyPart : strings.itemInfos[item.itemId].bodyPart, slot: -1, isQuest: item.type2 === ItemType2_T.TYPE2_QUEST, isMoney: item.type2 === ItemType2_T.TYPE2_MONEY, info: strings.itemInfos[item.itemId] };
    }
    protected paintDetails(entry: MultiSellEntry_T) {
        this.products.content.replaceChildren();
        this.ingredients.content.replaceChildren();
        const products = entry.products.slice(0, 50);

        for (let index = 0; index < products.length; index++) {
            if (!products[index]) {
                this.drawIconBox(this.products.content, 10, 5 + 36 * index);
                continue;
            }

            const item = this.getItem(products[index]);

            if (products.length === 1) this.products.setContentHeight(this.paintItemInfo(item), true);
            else this.paintIcon(this.products.content, item, 10, 5 + 36 * index);
            this.paintName(this.products, item, index, 180);
        }
        if (products.length > 1) this.products.setContentHeight(5 + 36 * products.length, true);
        entry.ingredients.forEach((ingredient, index) => {
            const item = this.getItem(ingredient, 0);

            this.paintIcon(this.ingredients.content, item, 10, 5 + 36 * index);
            this.layer.text(this.ingredients.content, `x ${ingredient.count}`, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 46, 25 + 36 * index);
            this.paintName(this.ingredients, item, index, 170);
        });
        if (entry.ingredients.length) this.ingredients.setContentHeight(5 + 36 * entry.ingredients.length, true);
    }
    protected paintIcon(parent: HTMLElement, item: InventoryEntry_T, x: number, y: number) {
        this.drawIconBox(parent, x, y);
        this.layer.tile(parent, x + 1, y + 1, 32, 32, 0, 0, 32, 32, item.icon);
    }
    protected updateProductVisibility() {
        const scroll = this.products.getScroll(), height = parseFloat(this.products.style.height);

        this.products.content.querySelectorAll<HTMLElement>("[data-item-name]").forEach(name => {
            const top = parseFloat(name.style.top) - scroll;

            name.hidden = top > height || top + parseFloat(name.style.height) < 0; // NCVIPShopItemInfoWnd 0x100a1e00 includes both pane boundaries.
        });
    }
    protected paintName(pane: NDomScrollPane_T, item: InventoryEntry_T, index: number, width: number) {
        const name = this.layer.createWindow(46, 10 + 36 * index + pane.getScroll(), width, 14, pane.content);

        name.style.overflow = "hidden";
        name.dataset.itemName = String(item.itemId);
        const baseName = (item.enchant > 0 && item.itemClass < 4 ? `+${item.enchant} ` : "") + item.name;
        const extra = item.info.addName, count = item.count > 0 ? `x${item.count}` : "";
        const grade = item.info.crystalType > 0 && item.info.crystalType < 5 ? getCrystalGradeSymbol(item.info.crystalType) : "";
        const baseWidth = this.layer.measureText(baseName);
        const extraWidth = baseWidth + (extra ? this.layer.measureText(extra) + 2 : 0);
        const gradeWidth = extraWidth + (grade ? 14 : 0);
        const overflow = gradeWidth + (count ? this.layer.measureText(count) + 2 : 0) - width;
        let reduction = 0, text = baseName;

        if (overflow > 0) {
            const dots = this.layer.measureText("..");
            let length = baseName.length - 1;
            let prefixWidth = item.count;

            while (length >= 0) {
                prefixWidth = this.layer.measureText(baseName.slice(0, length));
                if (baseWidth - prefixWidth - dots > overflow) break;
                length--;
            }
            reduction = baseWidth - prefixWidth - dots;
            text = length < 0 ? "." : `${baseName.slice(0, length)}..`; // NCItemTooltip::Paint 0x1002ca1e: exhausted index -1 leaves one visible dot.
        }
        this.layer.text(name, text, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0);
        if (extra) this.layer.text(name, extra, NWindowStyle.ITEM_ADD_NAME_COLOR, FontType_T.SMALL, baseWidth - reduction + 2, 0);
        if (grade) this.layer.tile(name, extraWidth - reduction + 2, 0, 12, 12, 0, 0, 12, 12, this.layer.getManager().strings.symbols[grade]);
        if (count) this.layer.text(name, count, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, gradeWidth - reduction + 2, 0);
        name.addEventListener("mouseenter", () => this.inventory.showTooltip(item, name, false));
        name.addEventListener("mouseleave", () => this.inventory.hideTooltip());
    }
    protected paintItemInfo(item: InventoryEntry_T) {
        const canvas = this.layer.getManager().canvas, height = canvas.getLineHeight(), parent = this.products.content;
        const lines = this.inventory.getItemLines(item, ItemTooltipContext_T.None, 0, true);
        let x = 46, y = 4 + height + 8;

        this.paintIcon(parent, item, 9, 3);
        if (item.itemClass < 3 && lines[0] && lines[0].label !== null) { y += 20; x = 10; }
        lines.forEach((line, index) => {
            if (line.label === null) {
                this.layer.text(parent, line.value, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, x, y);
                if (index < lines.length - 1) y += 20;
                x = 10;
                return;
            }
            const label = `${line.label} : `;

            this.layer.text(parent, label, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, x, y);
            this.layer.text(
                parent,
                line.value,
                [SysString_T.AttackSpeed, SysString_T.SoulshotUsed, SysString_T.SpiritshotUsed].some(id => this.layer.getManager().getSysString(id) === line.label) ? NWindowStyle.VALUE_COLOR : NWindowStyle.DEFAULT_COLOR,
                FontType_T.SMALL,
                x + this.layer.measureText(label),
                y
            );
            if (index < lines.length - 1) y += height + 4;
            x = 10;
        });
        const description = item.info.description;

        if (description) {
            y += height + 4;
            const text = description.replace(/\\n/g, "\n").replace(/[\x00-\x09\x0b-\x1f]/g, "");

            canvas.layoutWrappedText(10, y, text, 200, 0, FontType_T.SMALL, (x, lineY, part) => { // C4 0x100a1585
                this.layer.text(parent, part, NWindowStyle.DESCRIPTION_COLOR, FontType_T.SMALL, Math.trunc(x), Math.trunc(lineY));
                y = lineY + height;
            });
        }
        return y;
    }
}

export default NCVIPShopWnd;
