import { type default as NDomLayer, NDOM_SCROLL_TEXTURES, type NDomScrollPane_T } from "./ndom";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { ItemType2_T, type QuestState_T, type InventoryItem_T } from "@chronicle/network/game-packets";
import type { GameStrings_T, QuestInfo_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_PATH = "L2UI_CH3.QUESTWND.";
const TEX_CHECK = SKIN_SLOTS.checkBox;
const TEX_CHECKED = SKIN_SLOTS.checkBoxChecked; // Core 0x1014dfed resolves the native Control request with outerIndex -1.
const TEX_SELECT = SKIN_SLOTS.listSelect;
const TEX_SELECT_END = SKIN_SLOTS.listSelectEnd;
const TEX_OUTLINE = "L2UI_CH3.Etc.menu_outline";

enum QuestNodeKind_T { Group = 1, Quest = 2, Description = 3 }

export type QuestNode_T = { kind: QuestNodeKind_T, info: QuestInfo_T, completed: boolean, expanded: boolean, selected: boolean, children: QuestNode_T[], available: number[] };
export type QuestLocation_T = { id: number, name: string, x: number, y: number, z: number, isHuntingTarget: boolean };

export function getQuestProgress(state: QuestState_T) {
    const mask = state.condition & 0x80000000 ? state.condition : state.condition > 0 ? (2 ** Math.min(state.condition, 30) - 1) | 0 : 0;
    const progress: number[] = [];

    for (let bit = 0; bit < 30; bit++) if (mask & (1 << bit)) progress.push(bit + 1);
    return progress;
}

export function createQuestHelp(layer: NDomLayer, parent: HTMLElement, anchor: HTMLElement, count: number) {
    const canvas = layer.getManager().canvas;
    const width = 184, height = count * (canvas.getLineHeight() + 6) + 10;
    const rect = anchor.getBoundingClientRect(), parentRect = parent.getBoundingClientRect();
    const x = Math.max(0, Math.min(layer.toUI(rect.left), canvas.width - width));
    let y = layer.toUI(rect.top) - height;

    if (y < 0) y = layer.toUI(rect.top) + 32;
    const help = layer.createWindow(x - layer.toUI(parentRect.left), y - layer.toUI(parentRect.top), width, height, parent);

    help.classList.add("ndom-opaque", "ndom-tooltip");
    help.setAttribute("role", "tooltip");
    help.style.zIndex = "2147483647";
    help.style.pointerEvents = "none";
    NCTooltip.createDOMFrame(layer, help, width, height);
    for (let index = 0; index < count; index++) {
        const texture = `${TEX_PATH}QuestWndInfoIcon_${index + 1}`, image = canvas.getTexture(texture);
        const y = 5 + index * (canvas.getLineHeight() + 6);

        layer.tile(help, 5, y, image.width, image.height, 0, 0, image.width, image.height, texture);
        layer.text(help, layer.getManager().strings.sysStrings[SysString_T.RepeatableQuest + index], NWindowStyle.DEFAULT_COLOR, undefined, image.width + 10, y);
    }
    return help;
}

export type QuestText_T = [x: number, y: number, part: string];

export class NCQuestWnd {
    public static getTextures() { return ["QuestWndBack", "QuestWndToolTipBtn", "QuestWndPlusBtn", "QuestWndMinusBtn", "QuestWndDownBtn", "QuestWndUpBtn", "QUESTWNDPANEL1", "QUESTWNDPANEL2", "QUESTWNDPANEL3", ...Array.from({ length: 5 }, (_, i) => `QuestWndInfoIcon_${i + 1}`)].map(name => `${TEX_PATH}${name}`).concat([TEX_CHECK, TEX_CHECKED, TEX_SELECT, TEX_SELECT_END, TEX_OUTLINE, "L2UI_CH3.BUTTON.Btn1_normal", "L2UI_CH3.BUTTON.Btn1_normalOn", ...NDOM_SCROLL_TEXTURES, ...NCTooltip.getTextures()]); }
    public readonly element: HTMLDivElement;
    public onShow: () => void = null;
    public onHide: () => void = null;
    public onAbort: (id: number) => void = null;
    public onLocationChange: (location: QuestLocation_T) => void = null;
    protected readonly list: NDomScrollPane_T;
    protected readonly count: HTMLDivElement;
    protected readonly abort: HTMLDivElement;
    protected readonly checkbox: HTMLDivElement;
    protected readonly keepParentOnMissingProgress: boolean = false;
    protected strings: GameStrings_T;
    protected states: QuestState_T[] = [];
    protected inventory: InventoryItem_T[] = [];
    protected nodes: QuestNode_T[] = [];
    protected current: QuestNode_T = null;
    protected cachedQuestId = 0;
    protected location: QuestLocation_T = null;
    protected isLocationChecked = true;
    protected readonly metrics = { levelX: 19, levelGap: 21, barWidth: 177, itemPitch: 37, itemGap: 10, countGap: 10 };
    protected help: HTMLDivElement = null;

    public constructor(protected readonly layer: NDomLayer, parent: HTMLElement) {
        this.strings = layer.getManager().strings;
        this.element = layer.createWindow(0, 66, 256, 335, parent);
        this.element.hidden = true;
        this.element.dataset.window = "quest";
        layer.tile(this.element, 0, 0, 256, 335, 0, 0, 256, 335, `${TEX_PATH}QuestWndBack`);
        layer.text(this.element, this.strings.sysStrings[SysString_T.AcceptedQuest], NWindowStyle.DEFAULT_COLOR, undefined, 11, 12);
        this.count = layer.text(this.element, "(0/15)", NWindowStyle.VALUE_COLOR, undefined, 190, 12);
        this.list = this.createList();
        this.list.content.classList.add("ndom-selectable");
        this.list.content.style.width = "226px";
        this.list.content.style.overflow = "hidden";
        this.list.setAttribute("role", "tree");
        this.list.tabIndex = -1;
        this.abort = layer.button(this.element, 91, 306, 77, 23, "L2UI_CH3.BUTTON.Btn1_normal", "L2UI_CH3.BUTTON.Btn1_normalOn", "L2UI_CH3.BUTTON.Btn1_normal", this.strings.sysStrings[SysString_T.Abort], () => {
            if (this.onAbort) this.onAbort(this.getAbortQuestId());
        });

        this.checkbox = layer.checkbox(this.element, 10, 310, 100, 12, this.strings.sysStrings[SysString_T.QuestLocation], checked => {
            this.isLocationChecked = checked;
            this.updateLocation();
        }, true);

        const help = layer.createWindow(232, 10, 15, 15, this.element);

        help.dataset.questHelp = "true";
        layer.tile(help, 0, 0, 15, 15, 0, 0, 15, 15, `${TEX_PATH}QuestWndToolTipBtn`);
        help.addEventListener("mouseenter", () => this.showHelp(help));
        help.addEventListener("mouseleave", () => this.hideHelp());
    }

    protected createList() { return this.layer.scrollPane(this.element, 7, 27, 242, 274, 16, false, 17); }
    protected getAbortQuestId() { return this.nodes.find(node => node.selected)?.info.id ?? -1; }

    protected removeGMControls() {
        this.abort.remove();
        this.checkbox.remove();
    }

    public setVisible(isVisible: boolean) {
        if (isVisible) {
            this.element.hidden = false;
            this.clear();
            if (this.onShow) this.onShow();
        } else {
            this.element.hidden = true;
            this.hideHelp();
            if (this.onHide) this.onHide();
        }
    }

    public clear() {
        this.states = [];
        this.nodes = [];
        this.current = null;
        this.list.setScroll(0);
        this.paint(false);
    }

    public selectQuest(id: number) { this.cachedQuestId = id; } // C4 +0x13c
    public setStrings(strings: GameStrings_T) { this.strings = strings; }
    public getLocation() { return this.location; }
    public getLocationChecked() { return this.isLocationChecked; }

    public clearLocation() {
        this.location = null;
        if (this.onLocationChange) this.onLocationChange(null);
    }

    public async setStates(states: QuestState_T[]) {
        states = states.filter(state => this.strings.quests.some(info => info.tag !== 0 && info.id === state.id));
        if (this.location && !states.some(state => state.id === this.location.id)) this.clearLocation();
        this.states = states;
        const nodes: QuestNode_T[] = [];
        const textures: string[] = [];

        for (const state of states) {
            const progress = getQuestProgress(state);
            let parent: QuestNode_T = null;

            progress.forEach((progressId, index) => {
                const info = this.strings.quests.find(info => info.tag !== 0 && info.id === state.id && info.progressId === progressId);

                if (!info) {
                    if (progressId === 1) throw new Error(`Quest ${state.id} has no initial quest data.`);
                    if (!this.keepParentOnMissingProgress) parent = null; // C4 0x100ec0b5 carries the previous insert result.
                    return;
                }
                if (progressId === 1) {
                    parent = { kind: QuestNodeKind_T.Group, info, completed: false, expanded: false, selected: false, children: [], available: [] };
                    nodes.push(parent);
                }
                if (!parent) return;

                const completed = index !== progress.length - 1;
                const description: QuestNode_T = { kind: QuestNodeKind_T.Description, info, completed, expanded: false, selected: false, children: [], available: info.itemIds.map(() => 0) };
                const node: QuestNode_T = { kind: QuestNodeKind_T.Quest, info, completed, expanded: false, selected: false, children: [description], available: [] };

                parent.children.push(node);
                info.itemIds.forEach(id => textures.push(this.strings.itemIcons[id]));
            });
        }
        this.expandNodes(nodes);
        await this.layer.loadTextures([...new Set(textures)]);
        if (this.states !== states) return;

        this.nodes = nodes;
        this.current = null;
        this.list.setScroll(0);
        this.paint();
    }

    protected expandNodes(nodes: QuestNode_T[]) { for (const node of nodes) if (node.info.id === this.cachedQuestId) this.expandQuest(node); }

    protected expandQuest(node: QuestNode_T) {
        node.expanded = node.selected = true;
        this.expandLastProgress(node);
    }

    protected expandLastProgress(node: QuestNode_T) {
        const progress = node.children[node.children.length - 1];

        progress.expanded = progress.selected = true;
    }

    public setInventory(inventory: InventoryItem_T[]) {
        this.inventory = inventory;
        this.paint();
    }

    protected getItemCounts(ids: number[]) {
        return ids.map(id => {
            let count = 0;

            for (const item of this.inventory) if (!item.isEquipped && item.type2 !== ItemType2_T.TYPE2_MONEY && item.itemId === id) count = count + item.count | 0;

            return count;
        });
    }

    protected updateItemCounts() {
        const description = this.current.children[this.current.children.length - 1];

        if (description && description.kind === QuestNodeKind_T.Description) description.available = this.getItemCounts(description.info.itemIds);
    }

    protected paint(isUpdatingLocation = true) {
        const layer = this.layer;

        this.list.content.replaceChildren();
        layer.renderText(this.count, `(${this.states.length}/15)`, NWindowStyle.VALUE_COLOR);
        const isVisible = !this.element.closest("[hidden]");

        if (isVisible) for (const node of this.nodes) if (node.expanded) for (const progress of node.children) this.current = progress;
        if (isVisible && this.current) {
            this.cachedQuestId = this.current.expanded ? this.current.info.id : 0;
            this.updateItemCounts();
        }
        let y = 5;

        for (const node of this.nodes) y += this.paintNode(node, this.nodes, 3, y);

        this.list.setContentHeight(y);
        if (isVisible && isUpdatingLocation) this.updateLocation();
    }

    protected drawNodeButton(button: HTMLElement, texture: string, title: string) {
        button.setAttribute("aria-label", title);
        return this.layer.tile(button, 0, 0, 14, 14, 0, 0, 14, 14, texture);
    }

    protected paintNode(node: QuestNode_T, siblings: QuestNode_T[], x: number, y: number): number {
        const layer = this.layer, canvas = layer.getManager().canvas, info = node.info;
        const lineHeight = canvas.getLineHeight();
        let height = 0;

        if (node.kind === QuestNodeKind_T.Description) {
            const button = layer.createWindow(x, y, 34, 32, this.list.content);

            button.style.zIndex = "1";
            button.dataset.questDescription = "true";
            button.addEventListener("mousedown", event => {
                if (event.button !== 0 || event.detail === 2) return;

                event.preventDefault();
                siblings.forEach(sibling => sibling.selected = false);
                this.current = node;
                this.paint();
                this.list.focus();
            });
            return this.paintDescription(node, x, y);
        }

        const title = node.kind === QuestNodeKind_T.Group ? info.title : info.progressTitle || info.title;
        const width = canvas.measureText(title);
        const button = layer.createWindow(x, y, width + 32, 14, this.list.content);

        button.style.zIndex = "1";
        button.setAttribute("role", "treeitem");
        button.setAttribute("aria-expanded", String(node.expanded));
        button.setAttribute("aria-selected", String(node.selected));
        button.dataset.questId = String(info.id);
        button.dataset.progressId = String(node.kind === QuestNodeKind_T.Group ? 0 : info.progressId);
        button.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2) return;

            event.preventDefault();
            const rect = button.getBoundingClientRect();

            siblings.forEach(sibling => sibling.selected = false);
            node.expanded = !node.expanded;
            if (node.expanded) node.selected = true;
            if (layer.toUI(event.clientX - rect.left) === 0 && layer.toUI(event.clientY - rect.top) === 0) node.expanded = !node.expanded;
            if (node.kind === QuestNodeKind_T.Group && node.expanded) {
                siblings.forEach(sibling => {
                    if (sibling !== node) sibling.expanded = false;
                });
                this.expandLastProgress(node);
            }
            this.current = node;
            this.paint();
            this.list.focus();
        });
        const texture = node.kind === QuestNodeKind_T.Group ? node.expanded ? "QuestWndMinusBtn" : "QuestWndPlusBtn" : node.expanded ? "QuestWndUpBtn" : "QuestWndDownBtn";

        this.drawNodeButton(button, `${TEX_PATH}${texture}`, title);
        if (node.kind === QuestNodeKind_T.Group) {
            if (node.expanded) {
                layer.tile(this.list.content, x + 14, y + 1, this.metrics.barWidth, 13, 0, 0, 16, 13, TEX_SELECT);
                layer.tile(this.list.content, x + 14 + this.metrics.barWidth, y + 1, 32, 13, 0, 0, 32, 13, TEX_SELECT_END);
            }
            layer.text(this.list.content, title, NWindowStyle.DEFAULT_COLOR, undefined, x + 19, y + 2);
            const level = info.minLevel > 0 ? info.maxLevel > 0 ? `${info.minLevel}~${info.maxLevel}` : `${info.minLevel} ${this.strings.sysStrings[SysString_T.Abnormal]}` : this.strings.sysStrings[SysString_T.NoLimitExists];

            layer.text(this.list.content, `(${this.strings.sysStrings[SysString_T.QuestLevel]}:${level})`, NWindowStyle.VALUE_COLOR, undefined, x + this.metrics.levelX, y + lineHeight + 2);
            if (info.classification >= 0 && info.classification <= 3) {
                const icons = info.classification < 2 ? [4, info.classification + 1] : [3, info.classification - 1];

                icons.forEach((icon, index) => layer.tile(this.list.content, x + 24 + width + index * 11, y, 11, 11, 0, 0, 11, 11, `${TEX_PATH}QuestWndInfoIcon_${icon}`));
            }
            height = lineHeight + this.metrics.levelGap;
        } else {
            layer.text(this.list.content, title, NWindowStyle.DEFAULT_COLOR, undefined, x + 19, y);
            if (info.entityName) layer.tile(this.list.content, x + 24 + width, y, 11, 11, 0, 0, 11, 11, `${TEX_PATH}QuestWndInfoIcon_5`);
            if (node.completed && info.showsProgressComplete) layer.text(this.list.content, this.strings.sysStrings[SysString_T.Complete], NWindowStyle.VALUE_COLOR, undefined, x + width + (info.entityName ? 40 : 24), y);
            height = 19;
        }
        if (node.expanded) for (const child of node.children) height += this.paintNode(child, node.children, x + 7, y + height);

        return height;
    }

    protected layoutDescription(x: number, y: number, text: string, width: number): QuestText_T[] {
        const arrText: QuestText_T[] = [];

        this.layer.getManager().canvas.layoutWrappedText(x, y, text, width, 0, FontType_T.SMALL, (penX, penY, part) => arrText.push([penX, penY, part])); // C4 NWindow 0x100ead3a.
        return arrText;
    }

    protected paintDescription(node: QuestNode_T, x: number, y: number) {
        const layer = this.layer, canvas = layer.getManager().canvas, info = node.info;
        const text = info.description.replace(/\\n/g, "\n").replace(/[\x00-\x09\x0b-\x1f]/g, "");
        const width = 226 - x - 5, lineHeight = canvas.getLineHeight();
        const arrText = this.layoutDescription(x, y, text, width);
        const textHeight = (arrText.length ? arrText[arrText.length - 1][1] - y : 0) + lineHeight;
        const height = textHeight + info.itemIds.length * this.metrics.itemPitch + this.metrics.itemGap;

        layer.tile(this.list.content, x - 5, y - 2, 211, 8, 0, 0, 211, 8, `${TEX_PATH}QUESTWNDPANEL1`);
        layer.tile(this.list.content, x - 5, y + 6, 211, height - 16, 0, 0, 211, 8, `${TEX_PATH}QUESTWNDPANEL2`);
        layer.tile(this.list.content, x - 5, y + height - 10, 211, 8, 0, 0, 211, 8, `${TEX_PATH}QUESTWNDPANEL3`);
        arrText.forEach(([penX, penY, part]) => layer.text(this.list.content, part, NWindowStyle.QUEST_DESCRIPTION_COLOR, FontType_T.SMALL, Math.trunc(penX), Math.trunc(penY)));
        info.itemIds.forEach((id, index) => {
            const itemY = y + textHeight + index * this.metrics.itemPitch;
            const required = info.itemCounts[index] | 0;
            const available = node.completed && info.showsItemsComplete ? this.strings.sysStrings[SysString_T.Complete] : String(node.available[index]);
            const target = required > 0 ? String(required) : required === 0 ? this.strings.sysStrings[SysString_T.Unlimited] : `${-required | 0}${this.strings.sysStrings[SysString_T.Abnormal]}`;

            layer.tile(this.list.content, x, itemY + 5, 32, 32, 0, 0, 32, 32, this.strings.itemIcons[id]);
            layer.tile(this.list.content, x - 1, itemY + 4, 34, 34, 0, 0, 34, 34, TEX_OUTLINE);
            layer.text(this.list.content, this.strings.itemNames[id], NWindowStyle.VALUE_COLOR, undefined, x + 37, itemY + 5);
            layer.text(this.list.content, `(${available}/${target})`, NWindowStyle.DEFAULT_COLOR, undefined, x + 37, itemY + canvas.getLineHeight() + this.metrics.countGap);
        });

        return height;
    }

    protected updateLocation() {
        const node = this.current;

        if (!this.isLocationChecked || !node || node.kind !== QuestNodeKind_T.Quest || node.completed || !node.info.entityName) { this.clearLocation(); return; }

        const info = node.info;
        const location = { id: info.id, name: info.entityName, x: info.questX, y: info.questY, z: info.questZ, isHuntingTarget: info.isHuntingTarget };

        this.location = location;
        if (this.onLocationChange) this.onLocationChange(location);
    }

    protected hideHelp() {
        if (this.help) this.help.remove();
        this.help = null;
    }

    protected showHelp(anchor: HTMLElement) {
        this.hideHelp();
        this.help = createQuestHelp(this.layer, this.element, anchor, 5);
    }
}

export default NCQuestWnd;
