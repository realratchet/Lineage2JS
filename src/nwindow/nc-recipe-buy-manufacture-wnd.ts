import NCRecipeManufactureWnd from "@chronicle/nwindow/nc-recipe-manufacture-wnd";
import type NDomLayer from "./ndom";
import type { RecipeInfo_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { ItemType2_T, type InventoryItem_T, type RecipeShopItemInfo_T } from "@chronicle/network/game-packets";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import NWindowStyle from "./nwindow-style";

export class NCRecipeBuyManufactureWnd extends NCRecipeManufactureWnd {
    public onShopCreate: (objectId: number, recipeId: number, price: number) => void = null;
    public onShopBack: (objectId: number) => void = null;
    protected ownerId = 0;
    protected price = 0;

    public constructor(layer: NDomLayer) {
        super(layer);

        this.onCreate = recipeId => { if (this.onShopCreate) this.onShopCreate(this.ownerId, recipeId, this.price); };
        this.onBack = () => { if (this.onShopBack) this.onShopBack(this.ownerId); };
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 302, Math.trunc(height * 0.5 - 252)); }
    public async showShop(recipe: RecipeInfo_T, state: RecipeShopItemInfo_T, inventory: InventoryItem_T[]) {
        this.ownerId = state.objectId;
        this.price = state.price;
        await this.show(recipe, { ...state, isDwarven: true }, inventory);
    }
    public setInventory(items: InventoryItem_T[]) {
        if (!this.recipe) return;
        const normal = items.filter(item => !item.isEquipped && item.type2 !== ItemType2_T.TYPE2_QUEST);
        const quest = items.filter(item => !item.isEquipped && item.type2 === ItemType2_T.TYPE2_QUEST);
        let count = 0;

        for (const item of normal)
            if (item.itemId === this.recipe.productId) count = count + item.count | 0;
        for (let i = 0; i < quest.length; i++) {
            if (quest[i].itemId !== this.recipe.productId) continue;
            const item = normal[i]; // NCRecipeBuyManufactureWnd::Paint C4 0x100f15a2
            if (!item) throw new Error(`Recipe retained-item count reads outside the normal inventory at '${i}'.`);
            count = count + item.count | 0;
        }
        this.layer.renderText(this.inventoryCount, String(count), NWindowStyle.VALUE_COLOR);
    }
    protected drawResult(text: string) { // One line cut at the frame: C4 0x100f0f50.
        this.layer.place(this.result, 14, 329, 242, 39);
        this.result.style.overflow = "hidden";
        this.layer.text(this.result, text, NWindowStyle.DESCRIPTION_COLOR, FontType_T.SMALL, 0, 0);
    }
    protected close() { this.setVisible(false); }
}

export default NCRecipeBuyManufactureWnd;
