import NCFrameCtrl from "./nc-frame-ctrl";
import { getRecipeMpWidth } from "@chronicle/nwindow/nc-recipe-manufacture-wnd";
import NDomLayer, { NDOM_SCROLL_TEXTURES } from "./ndom";
import { SCROLLBAR_METRICS } from "@chronicle/nwindow/control-style";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { RecipeInfo_T } from "@chronicle/assets/decode-worker/decode-protocol";
import type { RecipeShopSellList_T, RecipeShopItem_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { RECIPE_LIST_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, backCrop, mp: TEX_MP, mpCrop: [mpCropWidth, mpCropHeight], selected: TEX_SELECTED, selectedCropHeight, hitTop, hitPitch, rowTop, rowPitch, size: [WIDTH, HEIGHT], backY, label, mpLabel, mpBar: [mpX, mpY, mpFullWidth, mpHeight], adena: [adenaRight, adenaY], list: [listX, listY, listWidth, listHeight], textX, iconAt, textY, selection } = RECIPE_LIST_STYLE;
const { scrollThumbTop: TEX_THUMB_TOP, scrollThumbCenter: TEX_THUMB_CENTER, scrollThumbBottom: TEX_THUMB_BOTTOM } = SKIN_SLOTS;
const { width: BAR_WIDTH, thumbX, thumbWidth: thumbCropWidth, thumbCapHeight: thumbCapCropHeight, thumbCenterSourceHeight: thumbCenterCropHeight } = SCROLLBAR_METRICS;
const CONTENT_WIDTH = listWidth - BAR_WIDTH;
const TRAVEL = listHeight - 2 * BAR_WIDTH;
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const TEX_DEFAULT_ICON = "NWindow.BlackTexture";

type RecipeBuyRow_T = RecipeShopItem_T & { recipe: RecipeInfo_T };

export class NCRecipeBuyListWnd {
    public static getTextures() { return [TEX_BACK, TEX_MP, TEX_SELECTED, TEX_BUTTON, TEX_BUTTON_DOWN, TEX_DEFAULT_ICON, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public readonly element: HTMLDivElement;
    public readonly list: HTMLDivElement;
    public onOpen: (objectId: number, recipeId: number) => void = null;
    protected readonly content: HTMLDivElement;
    protected readonly thumb: HTMLDivElement;
    protected readonly thumbCenter: HTMLDivElement;
    protected readonly thumbBottom: HTMLDivElement;
    protected readonly mp: HTMLDivElement;
    protected readonly adena: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected items: RecipeBuyRow_T[] = [];
    protected ownerId = 0;
    protected scroll = 0;
    protected selected = -1;
    protected thumbLength = 0;
    protected generation = 0;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, WIDTH, HEIGHT);
        this.element.hidden = true;
        layer.tile(this.element, 0, backY, WIDTH, HEIGHT - backY, 0, 0, backCrop[0], backCrop[1], TEX_BACK);
        this.caption = NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.ItemCreation), false, () => this.setVisible(false));
        this.element.setAttribute("aria-label", manager.getSysString(SysString_T.ItemCreation));
        layer.text(this.element, manager.getSysString(SysString_T.RecipeList), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, label[0], label[1]);
        const mpText = manager.getSysString(SysString_T.CreatorMP);

        layer.text(this.element, mpText, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, mpLabel[0], mpLabel[1]);
        this.mp = layer.tile(this.element, mpX, mpY, mpFullWidth, mpHeight, 0, 0, mpCropWidth, mpCropHeight, TEX_MP);
        this.adena = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, adenaRight, adenaY);
        this.list = layer.createWindow(listX, listY, listWidth, listHeight, this.element);
        this.list.style.overflow = "hidden";
        this.content = layer.createWindow(0, 0, CONTENT_WIDTH, listHeight, this.list);
        this.content.style.overflow = "hidden";
        this.thumb = layer.createWindow(CONTENT_WIDTH, BAR_WIDTH, BAR_WIDTH, 0, this.list);
        layer.tile(this.thumb, thumbX, 0, thumbCropWidth, thumbCapCropHeight, 0, 0, thumbCropWidth, thumbCapCropHeight, TEX_THUMB_TOP);
        this.thumbCenter = layer.tile(this.thumb, thumbX, thumbCapCropHeight, thumbCropWidth, thumbCapCropHeight, 0, 0, thumbCropWidth, thumbCenterCropHeight, TEX_THUMB_CENTER);
        this.thumbBottom = layer.tile(this.thumb, thumbX, thumbCapCropHeight, thumbCropWidth, thumbCapCropHeight, 0, 0, thumbCropWidth, thumbCapCropHeight, TEX_THUMB_BOTTOM);
        [-1, 1].forEach(direction => {
            const normal = direction < 0 ? SKIN_SLOTS.scrollUp : SKIN_SLOTS.scrollDown, down = direction < 0 ? SKIN_SLOTS.scrollUpDown : SKIN_SLOTS.scrollDownDown;
            const button = layer.button(this.list, CONTENT_WIDTH, direction < 0 ? 0 : listHeight - BAR_WIDTH, BAR_WIDTH, BAR_WIDTH, normal, down);

            button.addEventListener("mousedown", event => {
                if (event.button === 0) this.setScroll(this.scroll + direction);
            });
        });
        this.thumb.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            const startY = layer.toUI(event.clientY), startPosition = this.thumb.offsetTop - BAR_WIDTH;

            layer.beginDrag(moveEvent => {
                const travel = TRAVEL - this.thumbLength;

                if (travel <= 0) return;
                const position = Math.max(0, Math.min(travel, Math.trunc(startPosition + layer.toUI(moveEvent.clientY) - startY)));

                if (position === this.thumb.offsetTop - BAR_WIDTH) return;
                this.setScroll(Math.trunc(position * Math.max(0, this.items.length - 5) / travel));
                layer.place(this.thumb, CONTENT_WIDTH, BAR_WIDTH + position);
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
            this.paintRows();
            const row = this.items[this.selected];

            if (row && this.onOpen) this.onOpen(this.ownerId, row.recipeId);
        });
        layer.button(this.element, 91, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Close), () => {
            this.setVisible(false);
            manager.playCancelSound();
        });
        this.updateScroll();
    }

    protected selectRow(event: MouseEvent) {
        const rect = this.list.getBoundingClientRect(), x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top);

        if (x < 0 || x > listWidth || y < 0 || y > listHeight) this.selected = -1;
        else if (x < listWidth && y >= hitTop) {
            const index = Math.trunc((y - hitTop) / hitPitch);

            if (index < 5 && this.scroll + index < this.items.length) this.selected = this.scroll + index;
        }
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 302, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public getOwnerId() { return this.ownerId; }
    public getItems() { return this.items; }
    public getScroll() { return this.scroll; }
    public getSelectedIndex() { return this.selected; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (!visible) this.generation++;
    }
    public setScroll(position: number) {
        this.scroll = Math.max(0, Math.min(Math.trunc(position), this.items.length - 5));
        this.updateScroll();
        this.paintRows();
    }
    public async show(list: RecipeShopSellList_T) {
        const strings = this.layer.getManager().strings, generation = ++this.generation;

        this.ownerId = list.objectId;
        this.items = [];
        list.items.forEach(item => {
            const recipe = strings.recipes.find(recipe => recipe.id === item.recipeId);

            if (recipe && this.items.length < 100) this.items.push({ ...item, recipe });
        });
        this.scroll = 0;
        this.selected = -1;
        const mpWidth = getRecipeMpWidth(list.curMp, list.maxMp), adena = list.adena.toLocaleString("en-US");

        this.mp.hidden = !(mpWidth > 0);
        if (mpWidth > 0) {
            this.layer.place(this.mp, mpX, mpY, mpWidth, mpHeight);
            this.layer.setTile(this.mp, mpWidth, mpHeight, 0, 0, mpCropWidth, mpCropHeight, TEX_MP);
        }
        this.layer.renderText(this.adena, adena, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(this.adena, adenaRight - this.layer.measureText(adena), adenaY);
        this.content.replaceChildren();
        this.updateScroll();
        this.setVisible(true);
        this.layer.activate(this.element);
        this.element.focus();
        await this.layer.loadTextures([...new Set(this.items.map(row => strings.itemIcons[row.recipe.productId]).filter(path => !!path))]);
        if (generation !== this.generation) return;

        this.paintRows();
    }
    protected updateScroll() {
        this.thumb.hidden = this.items.length <= 5;
        if (this.thumb.hidden) return;

        this.thumbLength = Math.max(SCROLLBAR_METRICS.minThumbHeight, Math.trunc(5 * TRAVEL / this.items.length));
        this.layer.place(this.thumb, CONTENT_WIDTH, BAR_WIDTH + Math.trunc((TRAVEL - this.thumbLength) * this.scroll / (this.items.length - 5)), BAR_WIDTH, this.thumbLength);
        this.layer.place(this.thumbCenter, thumbX, thumbCapCropHeight, thumbCropWidth, Math.max(0, this.thumbLength - 2 * thumbCapCropHeight));
        this.layer.setTile(this.thumbCenter, thumbCropWidth, Math.max(0, this.thumbLength - 2 * thumbCapCropHeight), 0, 0, thumbCropWidth, thumbCenterCropHeight, TEX_THUMB_CENTER);
        this.layer.place(this.thumbBottom, thumbX, this.thumbLength - thumbCapCropHeight);
    }
    protected getCostLabelColor(): number { return NWindowStyle.YELLOW_COLOR; }
    protected paintRows() {
        const layer = this.layer, manager = layer.getManager(), strings = manager.strings;

        this.content.replaceChildren();
        this.items.slice(this.scroll, this.scroll + 5).forEach((row, index) => {
            const y = rowTop + index * rowPitch;
            const requestedIcon = strings.itemIcons[row.recipe.productId];
            const icon = requestedIcon && layer.hasTexture(requestedIcon) ? requestedIcon : TEX_DEFAULT_ICON;
            const element = layer.createWindow(0, y, CONTENT_WIDTH, rowPitch, this.content);

            element.dataset.recipeId = String(row.recipeId);
            if (this.selected === this.scroll + index) layer.tile(element, selection[0], selection[1], selection[2], selection[3], 0, 0, 32, selectedCropHeight, TEX_SELECTED);
            layer.tile(element, iconAt[0], iconAt[1], 32, 32, 0, 0, 32, 32, icon);
            layer.text(element, strings.itemNames[row.recipe.productId] ?? "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, textX, textY[0]);
            const costLabel = manager.getSysString(SysString_T.ManufacturingCost);
            const separator = " : ";
            const price = row.cost.toLocaleString("en-US");
            const digits = price.replace(/,/g, "").length;
            const color = digits < 5 ? NWindowStyle.DEFAULT_COLOR : [NWindowStyle.PRICE_PINK_COLOR, NWindowStyle.YELLOW_COLOR, NWindowStyle.GREEN_COLOR, NWindowStyle.CYAN_COLOR][(digits - 2) % 4];
            const separatorX = textX + layer.measureText(costLabel), priceX = separatorX + layer.measureText(separator);

            layer.text(element, costLabel, this.getCostLabelColor(), FontType_T.SMALL, textX, textY[1]);
            layer.text(element, separator, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, separatorX, textY[1]);
            layer.text(element, price, color, FontType_T.SMALL, priceX, textY[1]);
            layer.text(element, manager.getSysString(SysString_T.AdenaUnit), NWindowStyle.YELLOW_COLOR, FontType_T.SMALL, priceX + layer.measureText(price) + 5, textY[1]);
            const rateLabel = manager.getSysString(SysString_T.SuccessRate), rateSeparatorX = textX + layer.measureText(rateLabel);

            layer.text(element, rateLabel, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, textX, textY[2]);
            layer.text(element, separator, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, rateSeparatorX, textY[2]);
            layer.text(element, `${row.recipe.successRate}%`, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, rateSeparatorX + layer.measureText(separator), textY[2]);
        });
    }
}

export default NCRecipeBuyListWnd;
