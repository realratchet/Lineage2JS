import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer, { NDOM_SCROLL_TEXTURES, type NDomScrollPane_T } from "./ndom";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { RecipeInfo_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { RecipeMakeStatus_T, type InventoryItem_T, type RecipeItemMakeInfo_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { RECIPE_MAKE_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, backCrop, mp: TEX_MP, mpCrop: [mpCropWidth, mpCropHeight], outline: arrOutline, size: [WIDTH, HEIGHT], backY, header: [headerX, headerY], icon, labelY, labelPitch, ingredientLabel, resultLabel, mpLabel, mpBar: [mpX, mpY, mpWidth, mpHeight], count: [countX, countY], countGap, result: arrResult, list: arrList, cellWidth, tree: [treeX, treeY], buttonX, buttonY, buttonSize } = RECIPE_MAKE_STYLE;
const TEX_TREE = "L2UI.RecipeWnd.RecipeTreeBtn";
const TEX_TREE_DOWN = "L2UI.RecipeWnd.RecipeTreeBtn_click";
const TEX_SHORTAGE = "NWindow.ChatBack";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;

type RecipeMaterial_T = { itemId: number, count: number, required: number };

export function getRecipeMpWidth(current: number, maximum: number) { return maximum === 0 ? 0 : Math.min(mpWidth, Math.max(0, Math.trunc(Math.imul(current, mpWidth) / maximum))); }

export class NCRecipeManufactureWnd {
    public static getTextures() { return [TEX_BACK, TEX_MP, TEX_TREE, TEX_TREE_DOWN, ...arrOutline, TEX_SHORTAGE, TEX_BUTTON, TEX_BUTTON_DOWN, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public readonly element: HTMLDivElement;
    public onCreate: (id: number) => void = null;
    public onBack: (isDwarven: boolean) => void = null;
    public onTree: (recipe: RecipeInfo_T) => void = null;
    public onTooltip: (material: RecipeMaterial_T, button: HTMLElement, isDetailed: boolean) => void = null;
    public onHideTooltip: () => void = null;
    public onSelect: () => void = null;
    public onFocusDialog: () => void = null;
    public onHide: () => void = null;
    protected readonly header: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly result: HTMLDivElement;
    protected readonly mp: HTMLDivElement;
    protected readonly list: NDomScrollPane_T;
    protected readonly inventoryCount: HTMLDivElement;
    protected recipe: RecipeInfo_T = null;
    protected materials: RecipeMaterial_T[] = [];
    protected selected = -1;
    protected hoverIndex = -1;
    protected isHeld = false;
    protected generation = 0;
    protected isDwarven = true;
    protected curMp = 0;
    protected maxMp = 0;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, WIDTH, HEIGHT);
        this.element.tabIndex = -1;
        this.element.hidden = true;
        layer.tile(this.element, 0, backY, WIDTH, HEIGHT - backY, 0, 0, backCrop[0], backCrop[1], TEX_BACK);
        this.caption = NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.ItemCreation), false, () => this.setVisible(false));
        this.element.setAttribute("aria-label", manager.getSysString(SysString_T.ItemCreation));
        this.header = layer.createWindow(headerX, headerY, WIDTH - headerX, 90, this.element);
        this.header.style.overflow = "hidden"; // Long product names end at the frame (C4 0x100f0f50)
        layer.text(this.element, manager.getSysString(SysString_T.IngredientS), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, ingredientLabel[0], ingredientLabel[1]);
        layer.text(this.element, manager.getSysString(SysString_T.ResultS), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, resultLabel[0], resultLabel[1]);
        layer.text(this.element, manager.getSysString(SysString_T.CreatorMP), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, mpLabel[0], mpLabel[1]);
        this.mp = layer.tile(this.element, mpX, mpY, mpWidth, mpHeight, 0, 0, mpCropWidth, mpCropHeight, TEX_MP);
        const countLabel = manager.getSysString(SysString_T.NumberOfRetainedItems), separatorX = countX + countGap + layer.measureText(countLabel);

        layer.text(this.element, countLabel, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, countX, countY);
        layer.text(this.element, " : ", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, separatorX, countY);
        this.inventoryCount = layer.text(this.element, "", NWindowStyle.VALUE_COLOR, FontType_T.SMALL, separatorX + layer.measureText(" : "), countY);
        this.result = layer.createWindow(arrResult[0], arrResult[1], arrResult[2], arrResult[3], this.element);
        this.list = layer.scrollPane(this.element, arrList[0], arrList[1], arrList[2], arrList[3], 35);
        this.list.tabIndex = -1;
        this.list.addEventListener("scroll", () => this.showMaterialTooltip());
        this.list.addEventListener("wheel", event => {
            event.stopImmediatePropagation();
            const delta = typeof (event as any).wheelDelta === "number" ? Math.trunc((event as any).wheelDelta / 120) : -Math.sign(event.deltaY);

            this.list.setScroll(this.list.getScroll() - delta * 35);
        }, true);
        this.list.addEventListener("mousedown", event => {
            if (event.button !== 0 && event.button !== 2) return;
            if (event.target !== this.list && !this.list.content.contains(event.target as Node)) return;

            event.preventDefault();
            this.list.focus();
            if (event.buttons & 1) {
                layer.beginDrag(moveEvent => {
                    if (document.activeElement !== this.list) return;

                    this.hoverIndex = this.hitMaterial(moveEvent.clientX, moveEvent.clientY);
                    this.showMaterialTooltip();
                }, () => this.isHeld = false);
                this.isHeld = true;
            }
            if (event.button !== 0 || event.detail === 2) return;

            this.hoverIndex = this.hitMaterial(event.clientX, event.clientY);
            if (this.hoverIndex < 0) { this.showMaterialTooltip(); return; }

            this.selected = this.hoverIndex;
            if (this.onSelect) this.onSelect();
            manager.playPickupSound();
            this.showMaterialTooltip();
            if (this.onFocusDialog) this.onFocusDialog();
        });
        this.list.addEventListener("mousemove", event => {
            if (event.target !== this.list && !this.list.content.contains(event.target as Node)) {
                if (this.onHideTooltip) this.onHideTooltip();
                return;
            }
            if (!(event.buttons & 1) || (this.isHeld && document.activeElement === this.list)) this.hoverIndex = this.hitMaterial(event.clientX, event.clientY);
            this.showMaterialTooltip();
        });
        this.list.addEventListener("mouseenter", () => this.showMaterialTooltip());
        this.list.addEventListener("mouseleave", () => { if (this.onHideTooltip) this.onHideTooltip(); });
        this.list.addEventListener("contextmenu", event => event.preventDefault());
        const outline = arrOutline.length ? layer.tile(this.element, treeX - 1, treeY - 1, 36, 36, 0, 0, 34, 34, arrOutline[0]) : null;
        const treeButton = layer.button(this.element, treeX, treeY, 32, 32, TEX_TREE, TEX_TREE_DOWN, null, null, () => { if (this.onTree) this.onTree(this.recipe); });

        if (outline) {
            treeButton.addEventListener("mouseenter", () => layer.setTile(outline, 36, 36, 0, 0, 34, 34, arrOutline[1]));
            treeButton.addEventListener("mouseleave", () => layer.setTile(outline, 36, 36, 0, 0, 34, 34, arrOutline[0]));
        }
        layer.tooltip(this.element, treeButton, manager.getSysString(SysString_T.RecipeInformation));
        layer.button(this.element, buttonX[0], buttonY, buttonSize[0], buttonSize[1], TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.CreateItem), () => { if (this.onCreate) this.onCreate(this.recipe.id); });
        layer.button(this.element, buttonX[1], buttonY, buttonSize[0], buttonSize[1], TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Back), () => {
            this.setVisible(false);
            if (this.onBack) this.onBack(this.isDwarven);
            manager.playCancelSound();
        });
        layer.button(this.element, buttonX[2], buttonY, buttonSize[0], buttonSize[1], TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Close), () => this.close());
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 558, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        this.element.hidden = !visible;
        if (visible) return;

        if (this.isHeld) this.layer.cancelDrag();
        if (this.onHideTooltip) this.onHideTooltip();
        if (this.onHide) this.onHide();
    }
    public getGrid() { return this.list; }
    protected close() { this.setVisible(false); this.layer.getManager().playCancelSound(); }
    public setInventory(items: InventoryItem_T[]) {
        if (!this.recipe) return;

        let count = 0;

        for (const item of items)
            if (!item.isEquipped && item.itemId === this.recipe.productId) count += item.count;
        this.layer.renderText(this.inventoryCount, String(count), NWindowStyle.VALUE_COLOR);
    }
    public setMp(curMp = this.curMp, maxMp = this.maxMp) {
        this.curMp = curMp;
        this.maxMp = maxMp;
        const width = getRecipeMpWidth(curMp, maxMp);

        this.mp.hidden = !(width > 0);
        if (width > 0) {
            this.layer.place(this.mp, mpX, mpY, width, mpHeight);
            this.layer.setTile(this.mp, width, mpHeight, 0, 0, mpCropWidth, mpCropHeight, TEX_MP);
        }
    }
    protected drawResult(text: string) { this.layer.wrappedText(this.result, 0, 0, NWindowStyle.DESCRIPTION_COLOR, text, 226); }
    protected getProductName(itemId: number) { return this.layer.getManager().strings.itemNames[itemId]; }
    public async show(recipe: RecipeInfo_T, state: RecipeItemMakeInfo_T, inventory: InventoryItem_T[]) {
        const manager = this.layer.getManager(), strings = manager.strings, generation = ++this.generation;

        this.recipe = recipe;
        this.isDwarven = state.isDwarven;
        this.selected = this.hoverIndex = -1;
        this.header.replaceChildren();
        this.list.content.replaceChildren();
        this.result.replaceChildren();
        if (this.onHideTooltip) this.onHideTooltip();
        this.materials = recipe.materials.slice(0, 160).map(([itemId, required]) => ({ itemId, required, count: inventory.reduce((count, item) => count + (!item.isEquipped && item.itemId === itemId ? item.count : 0), 0) }));
        this.setInventory(inventory);
        this.setMp(state.curMp, state.maxMp);
        if (state.status === RecipeMakeStatus_T.Failure || state.status === RecipeMakeStatus_T.Success) {
            const text = manager.getSystemMessage(state.status === RecipeMakeStatus_T.Failure ? SystemMessage_T.ManufacturingFailure : SystemMessage_T.ManufacturingSuccess).replace(/\$[sc](\d)/g, (match, index) => [this.getProductName(recipe.productId), state.status === RecipeMakeStatus_T.Failure ? "0" : String(recipe.count)][Number(index) - 1] ?? match).replace(/\\n/g, "\n").replace(/[\x00-\x09\x0b-\x1f]/g, "");

            this.drawResult(text);
        }
        this.setVisible(true);
        this.element.focus();
        const grade = strings.itemInfos[recipe.productId].crystalType, gradeSymbol = ["", "graded", "gradec", "gradeb", "gradea", "grades"][grade];

        await this.layer.loadTextures([strings.itemIcons[recipe.productId], ...this.materials.map(material => strings.itemIcons[material.itemId]), ...(gradeSymbol ? [strings.symbols[gradeSymbol]] : [])]);
        if (generation !== this.generation) return;

        this.layer.tile(this.header, icon[0], icon[1], 32, 32, 0, 0, 32, 32, strings.itemIcons[recipe.productId]);
        const name = this.getProductName(recipe.productId);

        this.layer.text(this.header, name, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 58, 28);
        if (gradeSymbol) this.layer.tile(this.header, 60 + this.layer.measureText(name), 28, 12, 12, 0, 0, 12, 12, strings.symbols[gradeSymbol]);
        [[SysString_T.MPCost, recipe.mpCost], [SysString_T.SuccessRate, `${recipe.successRate}%`], [SysString_T.NumberOfResultingItems, recipe.count]].forEach(([id, value], index) => {
            const label = manager.getSysString(Number(id)), y = labelY + index * labelPitch, x = 58 + this.layer.measureText(label);

            this.layer.text(this.header, label, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 58, y);
            this.layer.text(this.header, " : ", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, x, y);
            this.layer.text(this.header, String(value), NWindowStyle.VALUE_COLOR, FontType_T.SMALL, x + this.layer.measureText(" : "), y);
        });
        this.list.setContentHeight(arrList[3] + Math.max(0, Math.ceil(this.materials.length / 6) - 3) * 35);
        this.materials.forEach((material, index) => {
            const button = document.createElement("button");

            button.type = "button";
            button.tabIndex = -1;
            button.className = "ndom-inventory-item";
            button.dataset.materialIndex = String(index);
            button.dataset.itemId = String(material.itemId);
            button.setAttribute("aria-label", strings.itemNames[material.itemId]);
            this.layer.place(button, index % 6 * cellWidth, Math.trunc(index / 6) * 35, cellWidth, 35);
            this.layer.tile(button, 0, 0, 32, 32, 0, 0, 32, 32, strings.itemIcons[material.itemId]);
            if (material.count < material.required) this.layer.tile(button, 0, 0, 32, 32, 0, 0, 32, 32, TEX_SHORTAGE);
            this.list.content.appendChild(button);
        });
    }

    protected hitMaterial(clientX: number, clientY: number) {
        const rect = this.list.getBoundingClientRect();
        const x = this.layer.toUI(clientX - rect.left), y = this.layer.toUI(clientY - rect.top);

        if (x < 0 || x > cellWidth * 6 || y < 0 || y > 105) return -1;
        const index = (Math.min(2, Math.floor(y / 35)) + this.list.getScroll() / 35) * 6 + Math.min(5, Math.floor(x / cellWidth));

        return index < this.materials.length ? index : -1;
    }

    protected showMaterialTooltip() {
        const material = this.materials[this.hoverIndex], button = this.list.content.children[this.hoverIndex] as HTMLElement;
        const hovered = this.list.querySelector(":scope > :hover");

        if (!material || !button || !this.list.matches(":hover") || (hovered && hovered !== this.list.content) || this.element.closest("[hidden]")) {
            if (this.onHideTooltip) this.onHideTooltip();
            return;
        }
        if (this.onTooltip) this.onTooltip(material, button, true);
    }
}

export default NCRecipeManufactureWnd;
