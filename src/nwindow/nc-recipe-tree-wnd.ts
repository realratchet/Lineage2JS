import getCrystalGradeSymbol from "./item-symbol";
import NCFrameCtrl from "./nc-frame-ctrl";
import NDomLayer, { NDOM_SCROLL_TEXTURES, type NDomScrollPane_T } from "./ndom";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { RecipeInfo_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { ItemType2_T, type InventoryItem_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { RECIPE_TREE_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, backCrop, size: [WIDTH, HEIGHT], backY, icon, text: [textX, textY], labelY, labelPitch, level, list: arrList, viewWidth, button: arrButton } = RECIPE_TREE_STYLE;
const TEX_NODE = "L2UI.RecipeWnd.RecipeTreeIconBack";
const TEX_OPEN = "L2UI.RecipeWnd.RecipeTreeIconBack_click";
const TEX_LEAF = "L2UI.RecipeWnd.RecipeTreeIconDisableBack";
const TEX_PLUS = "L2UI.RecipeWnd.TreePlus";
const TEX_MINUS = "L2UI.RecipeWnd.TreeMinus";
const TEX_SHORTAGE = "NWindow.ChatBack";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;

type RecipeNode_T = { itemId: number, required: number, available: number, isExpanded: boolean, children: RecipeNode_T[] };

export class NCRecipeTreeWnd {
    public static getTextures() { return [TEX_BACK, TEX_NODE, TEX_OPEN, TEX_LEAF, TEX_PLUS, TEX_MINUS, TEX_SHORTAGE, TEX_BUTTON, TEX_BUTTON_DOWN, ...NCFrameCtrl.getTextures(), ...NDOM_SCROLL_TEXTURES]; }
    public readonly element: HTMLDivElement;
    protected readonly header: HTMLDivElement;
    protected readonly list: NDomScrollPane_T;
    protected readonly viewport: HTMLDivElement;
    protected root: RecipeNode_T = null;
    protected generation = 0;

    public constructor(protected readonly layer: NDomLayer) {
        this.element = layer.createWindow(0, 0, WIDTH, HEIGHT);
        this.element.hidden = true;
        layer.tile(this.element, 0, backY, WIDTH, HEIGHT - backY, 0, 0, backCrop[0], backCrop[1], TEX_BACK);
        NCFrameCtrl.createDOM(layer, this.element, WIDTH, layer.getManager().getSysString(SysString_T.RecipeInformation), false, () => this.setVisible(false));
        this.header = layer.createWindow(0, 20, WIDTH, 88, this.element);
        this.list = layer.scrollPane(this.element, arrList[0], arrList[1], arrList[2], arrList[3], 15, true);
        const viewport = this.viewport = layer.createWindow(0, 0, viewWidth, 246, this.list);

        viewport.style.overflow = "hidden";
        viewport.appendChild(this.list.content);
        layer.place(this.list.content, 0, 0, viewWidth);
        this.list.addEventListener("wheel", event => {
            event.stopImmediatePropagation();
            const delta = typeof (event as any).wheelDelta === "number" ? Math.trunc((event as any).wheelDelta / 120) : -Math.sign(event.deltaY);

            this.list.setScroll(this.list.getScroll() - delta * 45);
        }, true);
        layer.button(this.element, arrButton[0], arrButton[1], arrButton[2], arrButton[3], TEX_BUTTON, TEX_BUTTON_DOWN, null, layer.getManager().getSysString(SysString_T.Close), () => {
            this.root = null;
            this.list.content.replaceChildren();
            this.list.setScroll(0, false);
            this.setVisible(false);
            layer.getManager().playCancelSound();
        });
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 558, Math.trunc(height * 0.5 - 252)); }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) { this.element.hidden = !visible; }

    protected getContentHeight(bottom: number) { return bottom + 16; }
    protected getProductName(itemId: number) { return this.layer.getManager().strings.itemNames[itemId]; }
    public async show(recipe: RecipeInfo_T, inventory: InventoryItem_T[]) {
        const strings = this.layer.getManager().strings, generation = ++this.generation;
        const makeNode = (itemId: number, successRate: number, required: number): RecipeNode_T => {
            if (!strings.itemInfos[itemId]) return null;

            const match = strings.recipes.find(entry => entry.productId === itemId && entry.successRate === successRate);

            return { itemId, required, available: inventory.reduce((count, item) => count + (item.itemId === itemId && !item.isEquipped && item.type2 !== ItemType2_T.TYPE2_QUEST ? item.count : 0), 0), isExpanded: false, children: match ? match.materials.map(([id, count]) => makeNode(id, 100, count)).filter(node => !!node) : [] };
        };
        this.root = makeNode(recipe.productId, recipe.successRate, 0);
        this.header.replaceChildren();
        this.list.content.replaceChildren();
        this.list.setScroll(0, false);
        const ids: number[] = [];
        function collect(node: RecipeNode_T) { ids.push(node.itemId); node.children.forEach(collect); }
        collect(this.root);
        const grade = strings.itemInfos[recipe.productId]?.crystalType ?? 0;

        this.setVisible(true);
        this.element.focus();
        await this.layer.loadTextures([...ids.map(id => strings.itemIcons[id]), grade ? strings.symbols[getCrystalGradeSymbol(grade)] : null].filter(path => !!path));
        if (generation !== this.generation) return;

        const name = this.getProductName(recipe.productId);

        this.layer.tile(this.header, icon[0], icon[1], 32, 32, 0, 0, 32, 32, strings.itemIcons[recipe.productId]);
        this.layer.text(this.header, name, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, textX, textY);
        if (grade) this.layer.tile(this.header, textX + 2 + this.layer.measureText(name), textY, 12, 12, 0, 0, 12, 12, strings.symbols[getCrystalGradeSymbol(grade)]);
        [[SysString_T.MPCost, String(recipe.mpCost)], [SysString_T.SuccessRate, `${recipe.successRate}%`]].forEach(([id, value], index) => {
            const label = this.layer.getManager().getSysString(id as number), x = textX + this.layer.measureText(label);

            this.layer.text(this.header, label, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, textX, labelY + index * labelPitch);
            this.layer.text(this.header, " : ", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, x, labelY + index * labelPitch);
            this.layer.text(this.header, value as string, NWindowStyle.VALUE_COLOR, FontType_T.SMALL, x + this.layer.measureText(" : "), labelY + index * labelPitch);
        });
        this.layer.text(this.header, `Lv.${recipe.level}`, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, level[0], level[1]);
        this.paintRows();
    }

    protected paintRows() {
        this.list.content.replaceChildren();
        let y = 5;
        const paint = (node: RecipeNode_T, x: number) => {
            const strings = this.layer.getManager().strings, name = strings.itemNames[node.itemId];
            const row = document.createElement("button");

            row.type = "button";
            row.tabIndex = -1;
            row.className = "ndom-inventory-item";
            row.setAttribute("aria-label", name);
            row.dataset.itemId = String(node.itemId);
            this.layer.place(row, x, y, this.layer.measureText(name) + 34 + (node.children.length ? 16 : 0), 32);
            this.layer.tile(row, 0, 0, 32, 32, 0, 0, 32, 32, strings.itemIcons[node.itemId]);
            this.layer.tile(row, 0, 0, 32, 32, 0, 0, 32, 32, node.isExpanded ? TEX_OPEN : node.children.length ? TEX_NODE : TEX_LEAF);
            if (node.children.length) this.layer.tile(row, -14, 10, 12, 12, 0, 0, 12, 12, node.isExpanded ? TEX_MINUS : TEX_PLUS);
            this.layer.text(row, name, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 37, 4);
            if (node !== this.root) {
                this.layer.text(row, `(${node.available}/${node.required})`, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 37, 18);
                if (node.available < node.required) this.layer.tile(row, 0, 0, 32, 32, 0, 0, 32, 32, TEX_SHORTAGE);
            }
            row.addEventListener("mousedown", event => {
                if (event.button !== 0 || event.detail === 2 || !node.children.length) return;
                const rect = row.getBoundingClientRect();

                if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
                if (event.clientX === rect.left && event.clientY === rect.top) return;

                event.preventDefault();
                node.isExpanded = !node.isExpanded;
                this.paintRows();
            });
            this.list.content.appendChild(row);
            y += 37;
            if (node.isExpanded) node.children.forEach(child => paint(child, x + 16));
        };

        if (this.root) paint(this.root, 15);
        this.list.setContentHeight(this.getContentHeight(y), true);
    }
}

export default NCRecipeTreeWnd;
