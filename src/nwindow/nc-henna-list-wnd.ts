import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer, { NDOM_SCROLL_TEXTURES } from "./ndom";
import { SCROLLBAR_METRICS } from "@chronicle/nwindow/control-style";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { HennaEquipEntry_T, HennaEquipList_T } from "../network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_CH3.HennaWnd.henna1_back";
const TEX_EMPTY = "NWindow.BlackTexture";

type HennaListLayout_T = {
    width: number, height: number, backY: number, background: string, heading: [x: number, y: number], adenaRight: number, adenaY: number,
    list: [x: number, y: number, width: number, height: number], rows: number, rowsY: number, iconX: number, nameX: number, nameWidth: number, descriptionY: number, feeY: number
};

const hennaListLayout: HennaListLayout_T = {
    width: 256, height: 401, backY: 20, background: TEX_BACK, heading: [15, 28], adenaRight: 230, adenaY: 374,
    list: [7, 46, 241, 309], rows: 6, rowsY: 9, iconX: 5, nameX: 47, nameWidth: 181, descriptionY: 23, feeY: 36
};

type HennaListRow_T = HennaEquipEntry_T & { name: string, description: string, icon: string };

export class NCHennaListWnd {
    public static getTextures() { return [TEX_BACK, TEX_EMPTY, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public readonly element: HTMLDivElement;
    public readonly list: HTMLDivElement;
    public onOpen: (symbolId: number, isRemove: boolean) => void = null;
    protected readonly content: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly heading: HTMLDivElement;
    protected readonly adena: HTMLDivElement;
    protected readonly thumb: HTMLDivElement;
    protected readonly thumbCenter: HTMLDivElement;
    protected readonly thumbBottom: HTMLDivElement;
    protected items: HennaListRow_T[] = [];
    protected isRemove = false;
    protected scroll = 0;
    protected selected = -1;
    protected thumbLength = 0;
    protected generation = 0;

    public constructor(protected readonly layer: NDomLayer) {
        const { width, thumbX, thumbWidth, thumbCapHeight, thumbCenterSourceHeight } = SCROLLBAR_METRICS;

        const layout = hennaListLayout, [listX, listY, listWidth, listHeight] = layout.list, columnX = listWidth - width;

        this.element = layer.createWindow(0, 0, layout.width, layout.height);
        this.element.hidden = true;
        layer.tile(this.element, 0, layout.backY, layout.width, layout.height - layout.backY, 0, 0, layout.width, layout.height - layout.backY, layout.background);
        this.caption = NCFrameCtrl.createDOM(layer, this.element, layout.width, "", false, () => this.setVisible(false));
        this.heading = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, ...layout.heading);
        this.adena = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, layout.adenaRight, layout.adenaY);
        this.list = layer.createWindow(listX, listY, listWidth, listHeight, this.element);
        this.list.style.overflow = "hidden";
        this.content = layer.createWindow(0, 0, columnX, listHeight, this.list);
        this.content.style.overflow = "hidden";
        this.thumb = layer.createWindow(columnX, width, width, 0, this.list);
        layer.tile(this.thumb, thumbX, 0, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCapHeight, SKIN_SLOTS.scrollThumbTop);
        this.thumbCenter = layer.tile(this.thumb, thumbX, thumbCapHeight, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCenterSourceHeight, SKIN_SLOTS.scrollThumbCenter);
        this.thumbBottom = layer.tile(this.thumb, thumbX, thumbCapHeight, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCapHeight, SKIN_SLOTS.scrollThumbBottom);
        [-1, 1].forEach(direction => {
            const up = direction < 0;
            const button = layer.button(this.list, columnX, up ? 0 : listHeight - width, width, width, up ? SKIN_SLOTS.scrollUp : SKIN_SLOTS.scrollDown, up ? SKIN_SLOTS.scrollUpDown : SKIN_SLOTS.scrollDownDown);

            button.addEventListener("mousedown", event => {
                if (event.button === 0) this.setScroll(this.scroll + direction);
            });
        });
        this.thumb.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            const startY = layer.toUI(event.clientY), startPosition = this.thumb.offsetTop - width;

            layer.beginDrag(moveEvent => {
                const travel = listHeight - 2 * width - this.thumbLength;

                if (travel <= 0) return;
                const position = Math.max(0, Math.min(travel, Math.trunc(startPosition + layer.toUI(moveEvent.clientY) - startY)));

                if (position === this.thumb.offsetTop - width) return;
                this.setScroll(Math.trunc(position * Math.max(0, this.items.length - layout.rows) / travel));
                layer.place(this.thumb, columnX, width + position);
            });
        });
        this.list.addEventListener("wheel", event => {
            event.preventDefault();
            const delta = typeof (event as any).wheelDelta === "number" ? Math.trunc((event as any).wheelDelta / 120) : -Math.sign(event.deltaY);

            this.setScroll(this.scroll - delta);
        });
        this.list.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2 || this.thumb.contains(event.target as Node) || (event.target as HTMLElement).closest(".ndom-button")) return;

            event.preventDefault();
            this.selectRow(event);
            const row = this.items[this.selected];

            if (row && this.onOpen) this.onOpen(row.symbolId, this.isRemove);
        });
        this.updateScroll();
    }

    protected selectRow(event: MouseEvent) {
        const rect = this.list.getBoundingClientRect(), x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top);

        const { list: [, , width, height], rows, rowsY } = hennaListLayout;

        if (x < 0 || x > width || y < 0 || y > height) this.selected = -1;
        else if (x < width && y >= rowsY) {
            const index = Math.trunc((y - rowsY) / 48);

            if (index < rows && this.scroll + index < this.items.length) this.selected = this.scroll + index;
        }
    }

    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public getItems() { return this.items; }
    public getScroll() { return this.scroll; }
    public getSelectedIndex() { return this.selected; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (!visible) this.generation++;
    }
    public clear() {
        this.generation++;
        this.items = [];
        this.scroll = 0;
        this.selected = -1;
        this.content.replaceChildren();
        this.updateScroll();
    }
    public setScroll(position: number) {
        this.scroll = Math.max(0, Math.min(Math.trunc(position), this.items.length - hennaListLayout.rows));
        this.updateScroll();
        this.paintRows();
    }
    public async show(list: HennaEquipList_T, isRemove = false) {
        const manager = this.layer.getManager(), strings = manager.strings, generation = ++this.generation;

        this.items = [];
        this.isRemove = isRemove;
        list.hennas.forEach(item => {
            if (this.items.length >= 100) return;

            if (isRemove) {
                const henna = strings.hennas[item.symbolId];

                if (henna) this.items.push({ ...item, name: henna.name, description: henna.description, icon: henna.icon });
            } else {
                const info = strings.itemInfos[item.dyeItemId];

                if (info) this.items.push({ ...item, name: strings.itemNames[item.dyeItemId], description: info.addName, icon: strings.itemIcons[item.dyeItemId] });
            }
        });
        this.scroll = 0;
        this.selected = -1;
        const title = manager.getSysString(isRemove ? SysString_T.DeletingASymbol : SysString_T.SymbolDrawing), adena = String(list.adena);

        this.element.setAttribute("aria-label", title);
        this.layer.renderText(this.caption, title, NWindowStyle.WINDOW_TITLE_COLOR);
        this.layer.renderText(this.heading, manager.getSysString(isRemove ? SysString_T.ListOfSymbols : SysString_T.DyeList), NWindowStyle.DEFAULT_COLOR);
        this.layer.renderText(this.adena, adena, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(this.adena, hennaListLayout.adenaRight - this.layer.measureText(adena), hennaListLayout.adenaY);
        this.content.replaceChildren();
        this.updateScroll();
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
        await this.layer.loadTextures([...new Set(this.items.map(row => row.icon).filter(path => !!path))]);
        if (generation !== this.generation) return;

        this.paintRows();
    }
    protected updateScroll() {
        const { width, thumbX, thumbWidth, thumbCapHeight, thumbCenterSourceHeight } = SCROLLBAR_METRICS, { list: [, , listWidth, listHeight], rows } = hennaListLayout;
        const track = listHeight - 2 * width;

        this.thumb.hidden = this.items.length <= rows;
        if (this.thumb.hidden) return;

        this.thumbLength = Math.max(SCROLLBAR_METRICS.minThumbHeight, Math.trunc(rows * track / this.items.length));
        this.layer.place(this.thumb, listWidth - width, width + Math.trunc((track - this.thumbLength) * this.scroll / (this.items.length - rows)), width, this.thumbLength);
        const centerLength = Math.max(0, this.thumbLength - 2 * thumbCapHeight);

        this.layer.place(this.thumbCenter, thumbX, thumbCapHeight, thumbWidth, centerLength);
        this.layer.setTile(this.thumbCenter, thumbWidth, centerLength, 0, 0, thumbWidth, thumbCenterSourceHeight, SKIN_SLOTS.scrollThumbCenter);
        this.layer.place(this.thumbBottom, thumbX, this.thumbLength - thumbCapHeight);
    }
    protected paintRows() {
        const layer = this.layer, manager = layer.getManager(), { rows, iconX, nameX, nameWidth, descriptionY, feeY } = hennaListLayout;

        this.content.replaceChildren();
        this.items.slice(this.scroll, this.scroll + rows).forEach((row, index) => {
            const element = layer.createWindow(0, index * 48, parseFloat(this.content.style.width), 48, this.content);

            element.dataset.symbolId = String(row.symbolId);
            layer.tile(element, iconX, 13, 32, 32, 0, 0, 32, 32, row.icon && layer.hasTexture(row.icon) ? row.icon : TEX_EMPTY);
            const lines = row.description ? [row.name] : manager.canvas.wrapText(row.name, nameWidth);

            lines.forEach((line, index) => layer.text(element, line, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, nameX, 11 + index * manager.canvas.getLineHeight(FontType_T.SMALL)));
            layer.text(element, row.description, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, nameX, descriptionY);
            layer.text(element, `${manager.getSysString(SysString_T.SymbolFee)} ${row.price}`, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, nameX, feeY);
        });
    }
}

export default NCHennaListWnd;
