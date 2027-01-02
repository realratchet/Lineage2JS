import NCFrameCtrl from "./nc-frame-ctrl";
import { type default as NDomLayer, NDOM_SCROLL_TEXTURES } from "./ndom";
import NCItemListWndBase from "./nc-item-list-wnd-base";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { HennaEquipEntry_T, HennaEquipList_T } from "../network/game-packets";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_CH3.HennaWnd.henna1_back";
const TEX_EMPTY = "NWindow.BlackTexture";
const ROW_HEIGHT = 48;

type HennaListLayout_T = {
    width: number, height: number, backY: number, background: string, heading: [x: number, y: number], adenaRight: number, adenaY: number,
    list: [x: number, y: number, width: number, height: number], rows: number, rowsY: number, iconX: number, nameX: number, nameWidth: number, descriptionY: number, feeY: number
};

const hennaListLayout: HennaListLayout_T = {
    width: 256, height: 401, backY: 20, background: TEX_BACK, heading: [15, 28], adenaRight: 230, adenaY: 374,
    list: [7, 46, 241, 309], rows: 6, rowsY: 9, iconX: 5, nameX: 47, nameWidth: 181, descriptionY: 23, feeY: 36
};

type HennaListRow_T = HennaEquipEntry_T & { name: string, description: string, icon: string };

export class NCHennaListWnd extends NCItemListWndBase<HennaListRow_T> {
    public static getTextures() { return [TEX_BACK, TEX_EMPTY, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public onOpen: (symbolId: number, isRemove: boolean) => void = null;
    protected readonly caption: HTMLDivElement;
    protected readonly heading: HTMLDivElement;
    protected readonly adena: HTMLDivElement;
    protected isRemove = false;

    public constructor(layer: NDomLayer) {
        const layout = hennaListLayout;

        super(layer, layout.width, layout.height, layout.list, layout.rows);
        layer.tile(this.element, 0, layout.backY, layout.width, layout.height - layout.backY, 0, 0, layout.width, layout.height - layout.backY, layout.background);
        this.caption = NCFrameCtrl.createDOM(layer, this.element, layout.width, "", false, () => this.setVisible(false));
        this.heading = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, ...layout.heading);
        this.adena = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, layout.adenaRight, layout.adenaY);
        this.createList(layout.rowsY, ROW_HEIGHT, row => {
            if (row && this.onOpen) this.onOpen(row.symbolId, this.isRemove);
        });
    }

    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public clear() {
        this.generation++;
        this.items = [];
        this.scroll = 0;
        this.selected = -1;
        this.content.replaceChildren();
        this.updateScroll();
    }
    public async show(list: HennaEquipList_T, isRemove = false) {
        const manager = this.layer.getManager(), strings = manager.strings;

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
        const title = manager.getSysString(isRemove ? SysString_T.DeletingASymbol : SysString_T.SymbolDrawing), adena = String(list.adena);

        this.element.setAttribute("aria-label", title);
        this.layer.renderText(this.caption, title, NWindowStyle.WINDOW_TITLE_COLOR);
        this.layer.renderText(this.heading, manager.getSysString(isRemove ? SysString_T.ListOfSymbols : SysString_T.DyeList), NWindowStyle.DEFAULT_COLOR);
        this.layer.renderText(this.adena, adena, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(this.adena, hennaListLayout.adenaRight - this.layer.measureText(adena), hennaListLayout.adenaY);
        await this.showRows(row => row.icon);
    }

    protected paintRows() {
        const layer = this.layer, manager = layer.getManager(), { rows, iconX, nameX, nameWidth, descriptionY, feeY } = hennaListLayout;

        this.content.replaceChildren();
        this.items.slice(this.scroll, this.scroll + rows).forEach((row, index) => {
            const element = layer.createWindow(0, index * ROW_HEIGHT, this.contentWidth, ROW_HEIGHT, this.content);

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
