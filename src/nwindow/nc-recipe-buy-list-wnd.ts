import NCFrameCtrl from "./nc-frame-ctrl";
import { getRecipeMpWidth } from "@chronicle/nwindow/nc-recipe-manufacture-wnd";
import { type default as NDomLayer, NDOM_SCROLL_TEXTURES } from "./ndom";
import NCItemListWndBase from "./nc-item-list-wnd-base";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { RecipeInfo_T } from "@chronicle/assets/decode-worker/decode-protocol";
import type { RecipeShopSellList_T, RecipeShopItem_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { RECIPE_LIST_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, backCrop, mp: TEX_MP, mpCrop: [mpCropWidth, mpCropHeight], selected: TEX_SELECTED, selectedCropHeight, hitTop, hitPitch, rowTop, rowPitch, size: [WIDTH, HEIGHT], backY, label, mpLabel, mpBar: [mpX, mpY, mpFullWidth, mpHeight], adena: [adenaRight, adenaY], list: arrList, textX, iconAt, textY, selection } = RECIPE_LIST_STYLE;
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const TEX_DEFAULT_ICON = "NWindow.BlackTexture";

type RecipeBuyRow_T = RecipeShopItem_T & { recipe: RecipeInfo_T };

export class NCRecipeBuyListWnd extends NCItemListWndBase<RecipeBuyRow_T> {
    public static getTextures() { return [TEX_BACK, TEX_MP, TEX_SELECTED, TEX_BUTTON, TEX_BUTTON_DOWN, TEX_DEFAULT_ICON, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public onOpen: (objectId: number, recipeId: number) => void = null;
    protected readonly mp: HTMLDivElement;
    protected readonly adena: HTMLDivElement;
    protected ownerId = 0;

    public constructor(layer: NDomLayer) {
        super(layer, WIDTH, HEIGHT, arrList, 5);
        const manager = layer.getManager();

        layer.tile(this.element, 0, backY, WIDTH, HEIGHT - backY, 0, 0, backCrop[0], backCrop[1], TEX_BACK);
        NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.ItemCreation), false, () => this.setVisible(false));
        layer.text(this.element, manager.getSysString(SysString_T.RecipeList), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, label[0], label[1]);
        const mpText = manager.getSysString(SysString_T.CreatorMP);

        layer.text(this.element, mpText, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, mpLabel[0], mpLabel[1]);
        this.mp = layer.tile(this.element, mpX, mpY, mpFullWidth, mpHeight, 0, 0, mpCropWidth, mpCropHeight, TEX_MP);
        this.adena = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, adenaRight, adenaY);
        this.createList(hitTop, hitPitch, row => {
            this.paintRows();
            if (row && this.onOpen) this.onOpen(this.ownerId, row.recipeId);
        });
        layer.button(this.element, 91, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Close), () => {
            this.setVisible(false);
            manager.playCancelSound();
        });
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 302, Math.trunc(height * 0.5 - 252)); }
    public getOwnerId() { return this.ownerId; }
    public async show(list: RecipeShopSellList_T) {
        const strings = this.layer.getManager().strings;

        this.ownerId = list.objectId;
        this.items = [];
        list.items.forEach(item => {
            const recipe = strings.recipes.find(recipe => recipe.id === item.recipeId);

            if (recipe && this.items.length < 100) this.items.push({ ...item, recipe });
        });
        const mpWidth = getRecipeMpWidth(list.curMp, list.maxMp), adena = list.adena.toLocaleString("en-US");

        this.mp.hidden = !(mpWidth > 0);
        if (mpWidth > 0) {
            this.layer.place(this.mp, mpX, mpY, mpWidth, mpHeight);
            this.layer.setTile(this.mp, mpWidth, mpHeight, 0, 0, mpCropWidth, mpCropHeight, TEX_MP);
        }
        this.layer.renderText(this.adena, adena, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(this.adena, adenaRight - this.layer.measureText(adena), adenaY);
        await this.showRows(row => strings.itemIcons[row.recipe.productId]);
    }

    protected paintRows() {
        const layer = this.layer, manager = layer.getManager(), strings = manager.strings;

        this.content.replaceChildren();
        this.items.slice(this.scroll, this.scroll + this.rows).forEach((row, index) => {
            const y = rowTop + index * rowPitch;
            const requestedIcon = strings.itemIcons[row.recipe.productId];
            const icon = requestedIcon && layer.hasTexture(requestedIcon) ? requestedIcon : TEX_DEFAULT_ICON;
            const element = layer.createWindow(0, y, this.contentWidth, rowPitch, this.content);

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

            layer.text(element, costLabel, NWindowStyle.YELLOW_COLOR, FontType_T.SMALL, textX, textY[1]);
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
