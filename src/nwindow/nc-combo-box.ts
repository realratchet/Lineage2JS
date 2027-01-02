import { FontType_T } from "./nwindow-canvas";
import type { NDomLayer, NDomButton_T } from "./ndom";
import { SKIN_SLOTS } from "./skin-textures";
import NWindowStyle from "./nwindow-style";
import { COMBO_METRICS } from "@chronicle/nwindow/control-style";

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const { face: COMBO_FACE, row: COMBO_ROW, rowPitch: COMBO_ROW_PITCH, captionOffset } = COMBO_METRICS;
const TEX_TEXTBOX1 = "L2UI_CH3.Etc.textbox1";
const TEX_TEXTBOX2 = "L2UI_CH3.Etc.textbox2";
const TEX_TEXTBOX3 = "L2UI_CH3.Etc.textbox3";
const TEX_TEXTSELECT = SKIN_SLOTS.listSelect;
const TEX_TEXTSELECT2 = SKIN_SLOTS.listSelectEnd;
const TEX_DOWNBUTTON = "L2UI_CH3.Button.downbutton";
const TEX_DOWNBUTTON_DOWN = "L2UI_CH3.Button.downbutton_down";

export class NCComboBox { // NCComboBox OnCreate 0x100064d0, OnPaint 0x10005e40; the list drops below the box in 17px rows.
    public static getTextures(): string[] {
        return [TEX_TEXTBOX1, TEX_TEXTBOX2, TEX_TEXTBOX3, TEX_TEXTSELECT, TEX_TEXTSELECT2, TEX_DOWNBUTTON, TEX_DOWNBUTTON_DOWN, `?${TEX_DOWNBUTTON}_over`];
    }
    public readonly element: HTMLDivElement;
    public onChange: (index: number) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly caption: HTMLDivElement;
    protected readonly button: NDomButton_T;
    protected readonly list: HTMLDivElement;
    protected readonly width: number;
    protected readonly listTop: number;
    protected items: string[] = [];
    protected selected = -1;
    protected readonly onOutside = (event: MouseEvent) => { if (!this.element.contains(event.target as Node)) this.setOpen(false); };

    public constructor(layer: NDomLayer, parent: HTMLElement, x: number, y: number, width: number, height: number) {
        this.layer = layer;
        this.width = width;
        this.element = layer.createWindow(x, y, width, height, parent);
        this.listTop = this.drawFace(height);

        this.caption = layer.text(this.element, "", TEXT_COLOR, FontType_T.SMALL, 5, this.getTextY(COMBO_FACE) + captionOffset);
        this.caption.hidden = true;

        this.button = this.createButton(height);
        this.list = layer.createWindow(0, this.listTop, width, 0, this.element);
        this.list.hidden = true;

        this.element.addEventListener("mousedown", event => { // slot68 0x10005c60: a press on the closed box opens the list
            if (event.button !== 0 || this.list.contains(event.target as Node) || this.button.contains(event.target as Node)) return;
            if (this.list.hidden) this.setOpen(true);
        });
    }

    protected drawFace(height: number) {
        this.tileRow(this.element, Math.trunc(height * 0.5 - (COMBO_FACE >> 1)), [TEX_TEXTBOX1, TEX_TEXTBOX2, TEX_TEXTBOX3]);

        return height;
    }

    protected createButton(height: number) { return this.layer.button(this.element, Math.trunc(this.width - 16), Math.trunc(height * 0.5 - 7), 15, 15, TEX_DOWNBUTTON, TEX_DOWNBUTTON_DOWN, null, null, () => this.setOpen(this.list.hidden)); }

    protected getTextY(height: number) { return (height >> 1) - (this.layer.getManager().canvas.getLineHeight() >> 1); }

    protected tileRow(element: HTMLElement, y: number, textures: string[]) {
        this.layer.tile(element, 0, y, 8, COMBO_ROW, 0, 0, 8, COMBO_ROW, textures[0]);
        this.layer.tile(element, 8, y, this.width - 16, COMBO_ROW, 0, 0, 8, COMBO_ROW, textures[1]);
        this.layer.tile(element, this.width - 8, y, 8, COMBO_ROW, 0, 0, 8, COMBO_ROW, textures[2]);
    }

    protected createRow(index: number) {
        const row = this.layer.createWindow(0, index * COMBO_ROW_PITCH, this.width, COMBO_ROW_PITCH, this.list);

        this.tileRow(row, 0, [TEX_TEXTBOX1, TEX_TEXTBOX2, TEX_TEXTBOX3]);

        return row;
    }

    protected createHighlight(row: HTMLElement) { return [this.layer.tile(row, 1, 0, this.width - 32, 16, 0, 0, 16, 13, TEX_TEXTSELECT), this.layer.tile(row, this.width - 31, 0, 32, 16, 0, 0, 32, 13, TEX_TEXTSELECT2)]; }
    protected getRowTextY() { return this.getTextY(COMBO_ROW); }
    protected drawListBack(count: number) { this.layer.place(this.list, 0, this.listTop, this.width, count * COMBO_ROW_PITCH); }

    public setItems(items: string[]) {
        this.items = items;
        this.list.replaceChildren();
        this.drawListBack(items.length);

        items.forEach((item, index) => {
            const row = this.createRow(index), highlight = this.createHighlight(row);

            for (const element of highlight) element.hidden = true;

            this.layer.text(row, item, TEXT_COLOR, FontType_T.SMALL, 5, this.getRowTextY());
            row.addEventListener("mouseenter", () => { for (const element of highlight) element.hidden = false; });
            row.addEventListener("mouseleave", () => { for (const element of highlight) element.hidden = true; });
            row.addEventListener("mousedown", event => {
                if (event.button !== 0) return;

                this.setSelected(index);
                this.setOpen(false);

                if (this.onChange) this.onChange(index);
            });
        });

        this.setSelected(-1);
    }

    public setSelected(index: number) {
        this.selected = index;
        this.caption.hidden = index < 0 || index >= this.items.length;

        if (!this.caption.hidden) this.layer.renderText(this.caption, this.items[index], TEXT_COLOR);
    }

    public getSelected() { return this.selected; }
    public isOpen() { return !this.list.hidden; }

    public setOpen(isOpen: boolean) {
        this.list.hidden = !isOpen || this.items.length === 0;
        this.element.style.zIndex = this.list.hidden ? "" : "1";

        if (this.list.hidden) window.removeEventListener("mousedown", this.onOutside, true);
        else window.addEventListener("mousedown", this.onOutside, true);
    }
}

export default NCComboBox;
