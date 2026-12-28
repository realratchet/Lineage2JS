import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer from "./ndom";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { HennaItemInfo_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_CH3.HennaWnd.henna2_back";
const TEX_EMPTY = "NWindow.BlackTexture";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;

type HennaInfoLayout_T = {
    width: number, height: number, backY: number, background: string, buttonX: [back: number, ok: number], buttonY: number, buttonSize: [width: number, height: number],
    sections: [firstTitle: number, firstIcon: number, firstText: number, secondTitle: number, secondIcon: number, secondText: number], statsTitleY: number, statsY: number, adenaRight: number, adenaY: number
};

const hennaInfoLayout: HennaInfoLayout_T = {
    width: 256, height: 401, backY: 20, background: TEX_BACK, buttonX: [51, 131], buttonY: 372, buttonSize: [76, 23],
    sections: [23, 51, 46, 112, 141, 136], statsTitleY: 201, statsY: 227, adenaRight: 229, adenaY: 309
};

export class NCHennaInfoWnd {
    public static getTextures() { return [TEX_BACK, TEX_EMPTY, TEX_BUTTON, TEX_BUTTON_DOWN, ...NCFrameCtrl.getTextures()]; }
    public readonly element: HTMLDivElement;
    public onBack: (isRemove: boolean) => void = null;
    public onConfirm: (symbolId: number, isRemove: boolean) => void = null;
    protected readonly content: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected isRemove = false;
    protected symbolId = 0;
    protected dyeName = "";
    protected dyeDescription = "";
    protected dyeIcon = "";
    protected symbolName = "";
    protected symbolDescription = "";
    protected symbolIcon = "";
    protected price = 0;
    protected adena = 0;
    protected stats = [0, 0, 0, 0, 0, 0];
    protected equippedStats = [0, 0, 0, 0, 0, 0];
    protected generation = 0;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager(), { width, height, backY, background, buttonX, buttonY, buttonSize } = hennaInfoLayout;

        this.element = layer.createWindow(0, 0, width, height);
        this.element.hidden = true;
        layer.tile(this.element, 0, backY, width, height - backY, 0, 0, width, height - backY, background);
        this.caption = NCFrameCtrl.createDOM(layer, this.element, width, "", false, () => this.setVisible(false));
        this.content = layer.createWindow(0, backY, width, buttonY - backY - 4, this.element);
        layer.button(this.element, buttonX[0], buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Back), () => {
            this.setVisible(false);
            if (this.onBack) this.onBack(this.isRemove);
        });
        layer.button(this.element, buttonX[1], buttonY, ...buttonSize, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.OK), () => {
            if (this.onConfirm) this.onConfirm(this.symbolId, this.isRemove);
            this.setVisible(false);
        });
    }

    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) { this.element.hidden = !visible; if (!visible) this.generation++; }
    public async show(info: HennaItemInfo_T, isRemove = false) {
        const manager = this.layer.getManager();
        const strings = manager.strings;
        const henna = strings.hennas[info.symbolId];
        const dye = strings.itemInfos[info.dyeItemId];
        const generation = ++this.generation;

        this.isRemove = isRemove;
        this.adena = info.adena;
        this.stats.fill(0);
        this.equippedStats.fill(0);
        if (henna && dye) {
            this.symbolId = info.symbolId;
            this.symbolName = henna.name;
            this.symbolDescription = henna.description;
            this.symbolIcon = henna.icon;
            this.dyeName = strings.itemNames[info.dyeItemId];
            this.dyeDescription = dye.addName;
            this.dyeIcon = strings.itemIcons[info.dyeItemId];
            this.price = info.price;
            this.stats = info.stats.slice();
            this.equippedStats = info.equippedStats.slice();
        }
        const title = manager.getSysString(isRemove ? SysString_T.DeletingASymbol : SysString_T.SymbolDrawing);

        this.element.setAttribute("aria-label", title);
        this.layer.renderText(this.caption, title, NWindowStyle.WINDOW_TITLE_COLOR);
        this.paint();
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
        await this.layer.loadTextures([this.dyeIcon, this.symbolIcon].filter(path => !!path));
        if (generation !== this.generation) return;

        this.paint();
    }
    protected paint() {
        const layer = this.layer, manager = layer.getManager(), gray = NWindowStyle.DEFAULT_COLOR;
        const { sections: [firstTitle, firstIcon, firstText, secondTitle, secondIcon, secondText], statsTitleY, statsY, adenaRight, adenaY } = hennaInfoLayout;

        this.content.replaceChildren();
        layer.text(this.content, manager.getSysString(this.isRemove ? SysString_T.SymbolInformation : SysString_T.DyeInformation), gray, FontType_T.SMALL, 18, firstTitle);
        layer.text(this.content, manager.getSysString(this.isRemove ? SysString_T.DyeInformation : SysString_T.SymbolInformation), gray, FontType_T.SMALL, 18, secondTitle);
        const dyeY = this.isRemove ? secondIcon : firstIcon, symbolY = this.isRemove ? firstIcon : secondIcon;

        if (this.dyeIcon) layer.tile(this.content, 16, dyeY, 32, 32, 0, 0, 32, 32, layer.hasTexture(this.dyeIcon) ? this.dyeIcon : TEX_EMPTY);
        if (this.symbolIcon) layer.tile(this.content, 16, symbolY, 32, 32, 0, 0, 32, 32, layer.hasTexture(this.symbolIcon) ? this.symbolIcon : TEX_EMPTY);
        if (this.isRemove) {
            layer.text(this.content, `${manager.getSysString(SysString_T.DeletingASymbol)} ${this.symbolName}`, gray, FontType_T.SMALL, 58, firstText);
            this.paintLines(this.symbolDescription, 58, firstText + 14);
            layer.text(this.content, this.dyeName, gray, FontType_T.SMALL, 58, secondText);
            this.paintLines(this.dyeDescription, 58, secondText + 14);
        } else {
            manager.canvas.wrapText(this.dyeName, hennaInfoLayout.width - 60).forEach((line, index) => layer.text(this.content, line, gray, FontType_T.SMALL, 58, firstText + index * manager.canvas.getLineHeight(FontType_T.SMALL)));
            layer.text(this.content, this.symbolName, gray, FontType_T.SMALL, 58, secondText);
            this.paintLines(this.symbolDescription, 58, secondText + 14);
        }
        layer.text(this.content, `${manager.getSysString(SysString_T.SymbolFee)} ${this.price}`, gray, FontType_T.SMALL, 58, (this.isRemove ? secondText : firstText) + 28);
        layer.text(this.content, manager.getSysString(SysString_T.ChangeOfBasicAbility), gray, FontType_T.SMALL, 18, statsTitleY);
        [[1, 4, 2], [0, 5, 3]].forEach((indices, column) => {
            indices.forEach((index, row) => {
                const y = statsY + row * 16, before = String(this.stats[index]), after = String(this.equippedStats[index]);

                layer.text(this.content, manager.getSysString(SysString_T.Strength + column * 3 + row), NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 17 + column * 118, y);
                layer.text(this.content, before, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 64 + column * 118 - Math.floor(layer.measureText(before) / 2), y);
                layer.text(this.content, ">", NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 78 + column * 118, y);
                layer.text(this.content, after, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 97 + column * 118 - Math.floor(layer.measureText(after) / 2), y);
            });
        });
        const adena = String(this.adena), adenaX = adenaRight - layer.measureText(adena);

        layer.text(this.content, adena, gray, FontType_T.SMALL, adenaX, adenaY);
    }
    protected paintLines(text: string, x: number, y: number) {
        text.replace(/\\n/g, "\n").split("\n").forEach((line, index) => this.layer.text(this.content, line, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, x, y + index * this.layer.getManager().canvas.getLineHeight(FontType_T.SMALL)));
    }
}

export default NCHennaInfoWnd;
