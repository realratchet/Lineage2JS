import { SHORTCUT_SLOTS_PER_PAGE, SHORTCUT_PAGE_COUNT } from "@chronicle/network/game-packets";
import NCFrameCtrl from "../nc-frame-ctrl";
import NCTooltip, { type TooltipInfo_T } from "@chronicle/nwindow/nc-tooltip";
import type NCCoolTimeIcon from "../nc-cool-time-icon";
import type NDomLayer from "../ndom";
import type { NDomButton_T } from "../ndom";
import NWindowStyle from "../nwindow-style";
import { getJoypadSlot, JOYPAD_HEIGHT, JOYPAD_TEXTURES, JOYPAD_WIDTH, JoypadSide_T, layoutJoypad, paintJoypadSide, TEX_JOYPAD } from "../joypad-layout";
import { SHORTCUT_LAYOUT } from "@chronicle/nwindow/window-layout";
import { SHORTCUT_STYLE } from "@chronicle/nwindow/window-style";
import { minChronicle } from "../../chronicle-range";

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const { outline: TEX_OUTLINE, outlineDown: TEX_OUTLINE_DOWN, pageColor: PAGE_COLOR } = SHORTCUT_STYLE;
const TEX_BACK = "L2UI_CH3.ShortcutWnd.shortcut_back";
const TEX_BACKV = "L2UI_CH3.ShortcutWnd.shortcut_backv";
export const TEX_TOGGLE = "L2_SkillTime.ToggleEffect.ToggleEffect001";
const TEX_RECIPE = "L2UI_CH3.ShortcutWnd.shortcut_recipeicon";
const TEX_NEXT = "L2UI_CH3.ShortcutWnd.shortcut_next";
const TEX_NEXTV = "L2UI_CH3.ShortcutWnd.shortcut_nextv";
const TEX_PREV = "L2UI_CH3.ShortcutWnd.shortcut_prev";
const TEX_PREVV = "L2UI_CH3.ShortcutWnd.shortcut_prevv";
const TEX_ROTATE = "L2UI_CH3.ShortcutWnd.shortcut_rotate";
const TEX_SMALLBAR1 = "L2UI_CH3.FrameCtrl.smallbar1";
const TEX_SMALLBAR2 = "L2UI_CH3.FrameCtrl.smallbar2";
const TEX_SMALLBAR3 = "L2UI_CH3.FrameCtrl.smallbar3";
const TEX_SMALLBAR_H1 = "L2UI_CH3.FrameCtrl.smallbar_h1";
const TEX_SMALLBAR_H2 = "L2UI_CH3.FrameCtrl.smallbar_h2";
const TEX_SMALLBAR_H3 = "L2UI_CH3.FrameCtrl.smallbar_h3";
const TEX_FKEYS = Array.from({ length: SHORTCUT_SLOTS_PER_PAGE }, (_, i) => `L2UI_CH3.ShortcutWnd.shortcut_f${String(i + 1).padStart(2, "0")}`);
const WINDOW_NAME = "ShortCutWnd";
const { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, iconAcross: ICON_ACROSS, hitAcross } = SHORTCUT_LAYOUT;

export const ICON_SIZE = 32;

export const SLOT_OFFSETS = [33, 70, 107, 144, 186, 223, 260, 297, 339, 376, 413, 450]; // start 33 (0x10106994), step icon+5 (0x10106e05), +5 after slots 3 and 7 (0x10106dfc)

const RECT_NEXT = [[31, 13, 14, 14], [13, 1, 14, 14]]; // [x, y, w, h] vertical / horizontal: 0x10109377, 0x1010942d, 0x101094e3; relayout 0x10105b4c, 0x10105b28, 0x10105b6e.
const RECT_PREV = [[1, 13, 14, 14], [13, 31, 14, 14]];
const RECT_ROTATE = [[16, 489, 15, 15], [489, 16, 15, 15]];
const RECT_GRIP = [[0, 0, 46, 12], [0, 0, 12, 46]];

export type ShortcutEntry_T = { icon: string, label: string, tooltip: string | TooltipInfo_T, skillKey?: string, skillId?: number, repeatDelay?: number, toggleKey?: string, isAutoSoulShot?: boolean, isPluginActive?: boolean, isRecipe?: boolean, acronym?: string };

type ShortcutSlot_T = { icon: HTMLDivElement, outline: HTMLDivElement, outlineDown: HTMLDivElement, toggle: HTMLDivElement, recipe: HTMLDivElement, acronym: HTMLDivElement, coolTime: HTMLDivElement, fkey: HTMLDivElement, coolTexture: string, coolColor: number };

export class NCShortCutBar { // NCShortCutWnd: NCConsole 0x10061d76 SetWindowPos(W - 46, H/2 - 252, 46, 504); paint 0x10106860.
    public static getTextures(): string[] {
        const textures = [
            TEX_BACK, TEX_BACKV, TEX_OUTLINE, TEX_OUTLINE_DOWN, TEX_TOGGLE, TEX_SMALLBAR1, TEX_SMALLBAR2, TEX_SMALLBAR3, TEX_SMALLBAR_H1, TEX_SMALLBAR_H2, TEX_SMALLBAR_H3, ...TEX_FKEYS,
            ...[TEX_NEXT, TEX_NEXTV, TEX_PREV, TEX_PREVV].flatMap(texture => [texture, `${texture}_down`, `?${texture}_over`]), TEX_ROTATE, `${TEX_ROTATE}_down`, `?${TEX_ROTATE}_over`
        ];
        this.addRecipeTexture(textures);
        return textures;
    }

    @minChronicle("C4")
    protected static addRecipeTexture(textures: string[]) { textures.push(TEX_RECIPE); }

    public readonly element: HTMLDivElement;
    protected readonly back: HTMLDivElement;
    protected readonly arrBars: HTMLDivElement[];
    protected readonly pageDigits: HTMLDivElement;
    protected readonly pageZero: HTMLDivElement;
    protected readonly arrSlots: ShortcutSlot_T[] = [];
    protected grip: HTMLDivElement;
    protected nextButton: NDomButton_T;
    protected prevButton: NDomButton_T;
    protected rotateButton: NDomButton_T;
    protected readonly tooltip = new NCTooltip();
    protected readonly entries: ShortcutEntry_T[] = new Array(SHORTCUT_SLOTS_PER_PAGE * SHORTCUT_PAGE_COUNT).fill(null);
    protected readonly usedSlots = new Map<number, number>();
    protected activeSkills = new Set<string>();
    protected hoveredTooltip: HTMLDivElement = null;
    protected isHorizontal = false;
    protected page = 0;
    protected hoveredSlot = -1;
    protected hoveredInfo: ShortcutEntry_T["tooltip"] = null;
    protected pressedSlot = -1;
    protected pressedPage = 0;
    protected isPressed = false;
    protected isDragging = false;

    public onUse: (page: number, slot: number, ctrl: boolean, shift: boolean) => void = null;
    public onMove: (page: number, slot: number, targetPage: number, targetSlot: number) => void = null;
    public onDelete: (page: number, slot: number) => void = null;
    public onDrop: (page: number, slot: number, x: number, y: number) => boolean = null;
    public onDrag: (entry: ShortcutEntry_T) => void = null;
    public onDragMove: (x: number, y: number) => void = null;
    public onAutoSoulShot: (page: number, slot: number) => void = null;

    public constructor(protected readonly layer: NDomLayer, protected readonly coolTimes: Map<number, NCCoolTimeIcon>) {
        this.element = layer.createWindow(0, 0, WINDOW_WIDTH, WINDOW_HEIGHT);
        this.element.hidden = true;
        this.element.classList.add("ndom-opaque");
        this.back = this.createBack();
        this.arrBars = this.createBars();
        this.pageDigits = layer.digits(this.element, "", PAGE_COLOR, undefined, 0, 0);
        this.pageZero = layer.digits(this.element, "0", PAGE_COLOR, undefined, 0, 0);

        const hasRecipe = layer.hasTexture(TEX_RECIPE);
        for (let i = 0; i < SHORTCUT_SLOTS_PER_PAGE; i++) {
            const icon = layer.tile(this.element, 0, 0, ICON_SIZE, ICON_SIZE, 0, 0, ICON_SIZE, ICON_SIZE, TEX_OUTLINE);
            const outline = layer.tile(this.element, 0, 0, 34, 34, 0, 0, 34, 34, TEX_OUTLINE);
            const outlineDown = layer.tile(this.element, 0, 0, 34, 34, 0, 0, 34, 34, TEX_OUTLINE_DOWN);
            const toggle = layer.tile(this.element, 0, 0, ICON_SIZE, ICON_SIZE, 0, 0, ICON_SIZE, ICON_SIZE, TEX_TOGGLE);
            const recipe = hasRecipe ? layer.tile(this.element, 0, 0, ICON_SIZE, ICON_SIZE, 0, 0, ICON_SIZE, ICON_SIZE, TEX_RECIPE) : null;
            const acronym = layer.createWindow(0, 0, 0, 0, this.element);
            const coolTime = layer.tile(this.element, 0, 0, ICON_SIZE, ICON_SIZE, 0, 0, ICON_SIZE, ICON_SIZE, TEX_OUTLINE);
            const fkey = this.createSlotLabel(i);

            this.arrSlots.push({ icon, outline, outlineDown, toggle, recipe, acronym, coolTime, fkey, coolTexture: null, coolColor: NWindowStyle.NO_TINT });
        }

        this.grip = NCFrameCtrl.createGrip(layer, this.element, 0, 0, 46, 12);
        this.createButtons();
        this.layoutChildren(true);
        this.element.addEventListener("mousedown", event => this.onMouseDown(event));
        this.element.addEventListener("mousemove", event => { if (!this.isPressed) this.setHoveredSlot(this.getSlotAtClient(event.clientX, event.clientY)); });
        this.element.addEventListener("mouseleave", () => this.setHoveredSlot(-1));

    }

    protected createBack() { return this.layer.tile(this.element, 0, 12, 46, 492, 0, 0, 46, 492, TEX_BACKV); }
    protected createBars() { return [0, 1, 2].map(() => this.layer.tile(this.element, 0, 0, 8, 12, 0, 0, 8, 12, TEX_SMALLBAR_H3)); }
    protected createSlotLabel(index: number): HTMLDivElement { return this.layer.tile(this.element, 0, 0, 16, 16, 0, 0, 16, 16, TEX_FKEYS[index]); }

    protected createButtons() {
        const layer = this.layer;

        this.nextButton = layer.button(this.element, 0, 0, 14, 14, TEX_NEXT, `${TEX_NEXT}_down`, null, null, () => this.nextPage());
        this.prevButton = layer.button(this.element, 0, 0, 14, 14, TEX_PREV, `${TEX_PREV}_down`, null, null, () => this.prevPage());
        this.rotateButton = layer.button(this.element, 0, 0, 15, 15, TEX_ROTATE, `${TEX_ROTATE}_down`, null, null, () => this.rotate());
    }

    public onKeyDown(event: KeyboardEvent) {
        const match = /^F(\d+)$/.exec(event.key);

        if (!match || Number(match[1]) > SHORTCUT_SLOTS_PER_PAGE) return;

        event.preventDefault();

        this.useSlot(this.page, Number(match[1]) - 1, event.ctrlKey, event.shiftKey, event.repeat);
    }

    public useSlot(page: number, slot: number, ctrl: boolean, shift: boolean, isRepeat = false) {
        const index = page * SHORTCUT_SLOTS_PER_PAGE + slot, entry = this.entries[index];

        if (!entry) this.playEmptySound();
        else if (this.isSlotUsed(index, isRepeat)) return;

        if (this.onUse) this.onUse(page, slot, ctrl, shift);
        if (entry) this.markSlotUsed(index);
    }

    protected playEmptySound() { this.layer.getManager().playButtonSound(false); } // C4 0x10108b50

    @minChronicle("C1")
    protected markSlotUsed(index: number) { this.usedSlots.set(index, performance.now()); } // C4 0x10108860

    protected isSlotUsed(index: number, isRepeat: boolean) { // C4 0x101085d0
        const entry = this.entries[index];

        if (!this.usedSlots.has(index)) return false;
        if (entry.repeatDelay) return performance.now() - this.usedSlots.get(index) <= entry.repeatDelay;

        return isRepeat && (!entry.skillId || this.coolTimes.has(this.getCoolTimeKey(index, entry)));
    }

    public isVisible() { return !this.element.hidden; }

    public setVisible(isVisible: boolean) {
        if (!isVisible) {
            this.cancelPress();
            this.setHoveredSlot(-1);
        }
        this.element.hidden = !isVisible;
    }

    protected getX() { return parseFloat(this.element.style.left); }
    protected getY() { return parseFloat(this.element.style.top); }

    public placeOnScreen(screenWidth: number, screenHeight: number) {
        const owner = this.layer.getManager().getWindowOwner();
        const saved = owner === null ? null : localStorage.getItem(`wnd:${owner}:${WINDOW_NAME}:horizontal`);
        const horizontal = saved === null ? false : JSON.parse(saved);

        if (typeof horizontal !== "boolean") throw new Error(`Invalid shortcut orientation.`);
        if (horizontal !== this.isHorizontal) this.rotate(false);
        if (this.isHorizontal) return;

        this.placeUpright(screenWidth, screenHeight);
    }

    protected placeUpright(screenWidth: number, screenHeight: number) { this.layer.place(this.element, Math.trunc(screenWidth - 46), Math.trunc(screenHeight * 0.5 - 252)); }

    public getPage() { return this.page; }

    public setPage(page: number) {
        if (page < 0 || page >= SHORTCUT_PAGE_COUNT) return;

        this.page = page;
        this.update();
    }

    public resetLayout() { if (this.isHorizontal) this.rotate(); }

    public hasCoolTime(id: number) {
        if (!this.isVisible()) return false;

        const start = this.page * SHORTCUT_SLOTS_PER_PAGE;

        return this.entries.slice(start, start + SHORTCUT_SLOTS_PER_PAGE).some(entry => entry && entry.skillId === id);
    }

    public clearSlots() {
        this.entries.fill(null);
        this.update(); // 0x10108500 clears the slot data only, the pointed and the held slot stay
    }

    public setSlot(page: number, slot: number, entry: ShortcutEntry_T) {
        this.entries[page * SHORTCUT_SLOTS_PER_PAGE + slot] = entry;

        if (entry) void this.loadIcon(entry.icon);

        this.update();
    }

    public setActiveSkills(skills: Set<string>) {
        this.activeSkills = skills;
        this.update();
    }

    protected async loadIcon(path: string) {
        await this.layer.loadTextures([path]);

        this.update();
    }

    protected nextPage() { // 0x10108c30 / 0x10108ca0 wrap between the first and last page.
        this.page = this.page < SHORTCUT_PAGE_COUNT - 1 ? this.page + 1 : 0;
        this.update();
    }

    protected prevPage() {
        this.page = this.page > 0 ? this.page - 1 : SHORTCUT_PAGE_COUNT - 1;
        this.update();
    }

    protected rotate(save = true) { // slot80 0x10106300 -> slot75 0x101058e0: swap w/h around x+W-H, y+H-W, clamped to >= 0.
        const w = this.element.offsetWidth || parseFloat(this.element.style.width);
        const h = this.element.offsetHeight || parseFloat(this.element.style.height);

        this.isHorizontal = !this.isHorizontal;
        const [width, height] = this.getRotatedSize(w, h);

        this.layer.place(this.element, Math.max(0, this.getX() + w - h), Math.max(0, this.getY() + h - w), width, height);
        this.layoutChildren();

        const owner = this.layer.getManager().getWindowOwner();

        if (save && owner !== null) {
            localStorage.setItem(`wnd:${owner}:${WINDOW_NAME}:horizontal`, JSON.stringify(this.isHorizontal));
            this.layer.saveWindowPosition(this.element);
        }
    }

    protected getRotatedSize(width: number, height: number): [number, number] { return [height, width]; }
    protected hasVerticalArrows(_isInitial: boolean) { return this.isHorizontal; }

    protected layoutChildren(isInitial = false) {
        const layout = this.isHorizontal ? 1 : 0, layer = this.layer;

        layer.place(this.grip, ...RECT_GRIP[layout] as [number, number, number, number]);
        layer.place(this.nextButton, RECT_NEXT[layout][0], RECT_NEXT[layout][1]);
        layer.place(this.prevButton, RECT_PREV[layout][0], RECT_PREV[layout][1]);
        layer.place(this.rotateButton, RECT_ROTATE[layout][0], RECT_ROTATE[layout][1]);

        const hasArrowsV = this.hasVerticalArrows(isInitial);

        for (const [button, texture] of [[this.nextButton, hasArrowsV ? TEX_NEXTV : TEX_NEXT], [this.prevButton, hasArrowsV ? TEX_PREVV : TEX_PREV]] as [NDomButton_T, string][]) // The vertical bar shows the left/right arrows (L2.4_20 capture); the "v" up/down pair belongs to the horizontal bar.
            button.setTextures(texture, `${texture}_down`, layer.hasTexture(`${texture}_over`) ? `${texture}_over` : texture);

        if (this.isHorizontal) {
            layer.placeTile(this.back, 12, 0, 492, 46, 0, 0, 492, 46, TEX_BACK);
            layer.placeTile(this.arrBars[0], 0, 0, 12, 8, 0, 0, 12, 8, TEX_SMALLBAR1);
            layer.placeTile(this.arrBars[1], 0, 8, 12, 46 - 16, 0, 0, 12, 8, TEX_SMALLBAR2);
            layer.placeTile(this.arrBars[2], 0, 46 - 8, 12, 8, 0, 0, 12, 8, TEX_SMALLBAR3);
        } else {
            layer.placeTile(this.back, 0, 12, 46, 492, 0, 0, 46, 492, TEX_BACKV);
            layer.placeTile(this.arrBars[0], 0, 0, 8, 12, 0, 0, 8, 12, TEX_SMALLBAR_H3);
            layer.placeTile(this.arrBars[1], 8, 0, 46 - 16, 12, 0, 0, 8, 12, TEX_SMALLBAR_H2);
            layer.placeTile(this.arrBars[2], 46 - 8, 0, 8, 12, 0, 0, 8, 12, TEX_SMALLBAR_H1);
        }

        this.update();
    }

    public getSlotAt(x: number, y: number): number { // 0x101060f0: cross axis 6..38, along axis offset..offset+32, both inclusive.
        const across = this.isHorizontal ? y : x, along = this.isHorizontal ? x : y;

        if (across < hitAcross || across > ICON_SIZE + hitAcross) return -1;

        for (let i = 0; i < SHORTCUT_SLOTS_PER_PAGE; i++) {
            const offset = this.getSlotOffset(i);

            if (along >= offset && along <= offset + ICON_SIZE) return i;
        }

        return -1;
    }

    protected getSlotOffset(slot: number) { return SLOT_OFFSETS[slot]; }

    protected getLocal(clientX: number, clientY: number): [number, number] {
        const rect = this.element.getBoundingClientRect();

        return [this.layer.toUI(clientX - rect.left), this.layer.toUI(clientY - rect.top)];
    }

    protected getSlotAtClient(clientX: number, clientY: number) { return this.getSlotAt(...this.getLocal(clientX, clientY)); }

    protected isOwnTarget(target: Element) { return !!target && this.element.contains(target) && ![this.grip, this.nextButton, this.prevButton, this.rotateButton].some(child => child.contains(target)); }
    protected canDragShortCut() { return true; }
    protected canMoveShortCut() { return true; }
    protected getDeleteMargin() { return 30; }

    protected onMouseDown(event: MouseEvent) {
        if (!this.isOwnTarget(event.target as Element)) return;

        if (event.button === 2) {
            const slot = this.getSlotAtClient(event.clientX, event.clientY);

            if (slot >= 0 && this.onAutoSoulShot) this.onAutoSoulShot(this.page, slot);
            return;
        }
        if (event.button !== 0) return;

        event.preventDefault();
        this.pressedSlot = this.getSlotAtClient(event.clientX, event.clientY);
        this.pressedPage = this.page;
        this.isPressed = true;
        this.isDragging = false;
        this.setHoveredSlot(-1);
        this.update();
        this.layer.beginDrag(move => {
            if (!this.canDragShortCut()) return;

            const entry = this.entries[this.pressedPage * SHORTCUT_SLOTS_PER_PAGE + this.pressedSlot];

            if (this.pressedSlot >= 0 && entry && !this.isDragging) {
                this.isDragging = true;
                if (this.onDrag) this.onDrag(entry);
            }
            if (this.isDragging && this.onDragMove) this.onDragMove(this.layer.toUI(move.clientX), this.layer.toUI(move.clientY));
        }, up => this.onMouseUp(up as MouseEvent));
    }

    protected onMouseUp(event: MouseEvent) { // NWindow 0x10107df0: register destination, delete source, then register the old destination.
        const source = this.pressedSlot, page = this.pressedPage;

        this.cancelPress();

        if (!(event instanceof MouseEvent) || event.type !== "mouseup" && event.type !== "pointerup") return;

        const [x, y] = this.getLocal(event.clientX, event.clientY), slot = this.getSlotAt(x, y);
        const target = document.elementFromPoint(event.clientX, event.clientY), isOwn = this.isOwnTarget(target);

        if (source < 0 || !this.entries[page * SHORTCUT_SLOTS_PER_PAGE + source]) return;

        if (slot === source && this.page === page) {
            if (isOwn) this.useSlot(page, source, event.ctrlKey, event.shiftKey);
            return;
        }
        if (!this.canDragShortCut()) return;

        if (this.onDrop && this.onDrop(page, source, this.layer.toUI(event.clientX), this.layer.toUI(event.clientY))) return;

        if (isOwn) {
            if (slot >= 0 && this.canMoveShortCut() && this.onMove) this.onMove(page, source, this.page, slot);
            return;
        }
        if (target && target.closest(".ndom-edit")) return;

        const width = this.element.offsetWidth, height = this.element.offsetHeight, margin = this.getDeleteMargin();
        const dx = x < 0 ? x + margin : x > width ? x - margin : x, dy = y < 0 ? y + margin : y > height ? y - margin : y;

        if ((dx < 0 || dy < 0 || dx > width || dy > height) && this.onDelete) this.onDelete(page, source);
    }

    protected cancelPress() {
        if (!this.isPressed) return;

        this.pressedSlot = -1;
        this.isPressed = false;
        this.isDragging = false;
        if (this.onDrag) this.onDrag(null);
        this.update();
    }

    protected getTooltipInset() { return 0; }

    protected setHoveredSlot(slot: number) { // slot63 0x101097e0: tooltip pass after the children, anchored at the icon corner.
        const entry = slot < 0 ? null : this.entries[this.page * SHORTCUT_SLOTS_PER_PAGE + slot];

        this.hoveredSlot = slot;
        if (!entry || entry.tooltip !== this.hoveredInfo) {
            if (this.hoveredTooltip) this.hoveredTooltip.remove();
            this.hoveredTooltip = null;
            this.hoveredInfo = entry ? entry.tooltip : null;
        }

        if (!this.hoveredInfo) return;

        const [x, y] = this.getTooltipPosition(slot);

        if (this.hoveredTooltip) this.tooltip.placeDOM(this.layer, this.hoveredTooltip, x, y);
        else this.hoveredTooltip = this.tooltip.createDOM(this.layer, this.element, x, y, this.hoveredInfo);
    }

    protected getTooltipPosition(slot: number): [number, number] {
        const along = this.getSlotOffset(slot) - this.getTooltipInset(), across = ICON_ACROSS - this.getTooltipInset();

        return [this.getX() + (this.isHorizontal ? along : across), this.getY() + (this.isHorizontal ? across : along)];
    }

    protected placeSlotTile(element: HTMLDivElement, across: number, along: number, size: number, texture: string, color: number = NWindowStyle.NO_TINT) {
        if (this.isHorizontal) this.layer.placeTile(element, along, across, size, size, 0, 0, size, size, texture, color);
        else this.layer.placeTile(element, across, along, size, size, 0, 0, size, size, texture, color);
    }

    protected getCoolTimeKey(_index: number, entry: ShortcutEntry_T) { return entry.skillId; }

    public renderCoolTimes() {
        for (let i = 0; i < SHORTCUT_SLOTS_PER_PAGE; i++) {
            const slot = this.arrSlots[i], index = this.page * SHORTCUT_SLOTS_PER_PAGE + i, entry = this.entries[index];
            const coolTime = entry && this.coolTimes.get(this.getCoolTimeKey(index, entry)), texture = coolTime && coolTime.texture && this.layer.hasTexture(coolTime.texture) ? coolTime.texture : null, color = coolTime ? coolTime.color : NWindowStyle.NO_TINT;

            if (texture === slot.coolTexture && color === slot.coolColor) continue;

            slot.coolTexture = texture;
            slot.coolColor = color;
            slot.coolTime.hidden = !texture;
            if (texture) this.placeSlotTile(slot.coolTime, ICON_ACROSS, this.getSlotOffset(i), ICON_SIZE, texture, color);
        }
    }

    protected placeSlotLabel(element: HTMLDivElement, index: number, offset: number) { this.placeSlotTile(element, 4, offset - 1, 16, TEX_FKEYS[index]); }

    protected getDigitPosition() { return SHORTCUT_LAYOUT.page[this.isHorizontal ? 1 : 0]; }

    protected placePageDigits() {
        const layer = this.layer, text = String(this.page + 1), [centerX, digitY, tensX] = this.getDigitPosition();

        this.pageZero.hidden = this.page + 1 < 10;
        if (this.page + 1 < 10) {
            layer.renderDigits(this.pageDigits, text, PAGE_COLOR);
            layer.place(this.pageDigits, centerX - Math.trunc(layer.measureText(text) / 2), digitY);
        } else {
            layer.renderDigits(this.pageDigits, "1", PAGE_COLOR);
            layer.place(this.pageDigits, tensX, digitY);
            layer.place(this.pageZero, tensX + 4, digitY);
        }
    }

    protected placeMacroAcronym(element: HTMLDivElement, acronym: string, offset: number) {
        for (let j = 0; j < acronym.length; j++) {
            const x = (this.isHorizontal ? offset : ICON_ACROSS) + 4 + j % 2 * 13, y = (this.isHorizontal ? ICON_ACROSS : offset) + 4 + Math.trunc(j / 2) * 13; // C4 0x10106b0e

            this.layer.text(element, acronym[j], TEXT_COLOR, undefined, x, y);
        }
    }

    protected update() {
        const layer = this.layer;

        this.placePageDigits();

        for (let i = 0; i < SHORTCUT_SLOTS_PER_PAGE; i++) {
            const slot = this.arrSlots[i], entry = this.entries[this.page * SHORTCUT_SLOTS_PER_PAGE + i], offset = this.getSlotOffset(i);
            const isPressed = this.isPressed && i === this.pressedSlot;

            slot.icon.hidden = slot.outline.hidden = slot.outlineDown.hidden = slot.toggle.hidden = true;
            if (slot.recipe) slot.recipe.hidden = true;
            slot.acronym.replaceChildren();
            slot.coolTexture = null;
            slot.coolColor = NWindowStyle.NO_TINT;
            slot.coolTime.hidden = true;
            this.placeSlotLabel(slot.fkey, i, offset);

            if (!entry) continue;

            if (layer.hasTexture(entry.icon)) this.placeSlotTile(slot.icon, ICON_ACROSS, offset, ICON_SIZE, entry.icon);

            this.placeSlotTile(slot.outline, ICON_ACROSS - 1, offset - 1, 34, TEX_OUTLINE);

            if (isPressed) this.placeSlotTile(slot.outlineDown, ICON_ACROSS - 1, offset - 1, 34, TEX_OUTLINE_DOWN);
            if (entry.isAutoSoulShot || entry.isPluginActive || this.activeSkills.has(entry.toggleKey)) this.placeSlotTile(slot.toggle, ICON_ACROSS, offset, ICON_SIZE, TEX_TOGGLE);

            if (entry.isRecipe && slot.recipe) this.placeSlotTile(slot.recipe, ICON_ACROSS, offset, ICON_SIZE, TEX_RECIPE);
            if (entry.acronym) this.placeMacroAcronym(slot.acronym, entry.acronym, offset);
        }

        if (this.hoveredSlot >= 0) this.setHoveredSlot(this.hoveredSlot);
        this.renderCoolTimes();
    }
}

export class NCShortCutWnd extends NCShortCutBar { // mode 1 is the joypad bar, C4 0x10106550
    public static getTextures(): string[] { return [...super.getTextures(), ...JOYPAD_TEXTURES, TEX_JOYPAD, `${TEX_JOYPAD}_down`]; }

    declare protected isJoypad: boolean;
    declare protected side: JoypadSide_T;
    declare protected joypadButton: NDomButton_T;
    declare protected shoulders: HTMLDivElement[];
    protected isJoypadOn = false;
    protected owner: string = null;

    @minChronicle("C3")
    public setJoypadOn(isOn: boolean) { // GL2UsingJoystick and GL2CanUseJoystick, C4 0x101066f0
        this.isJoypadOn = isOn;
        if (!isOn) this.setJoypad(false);
        this.joypadButton.hidden = !isOn;
    }

    @minChronicle("C3")
    public setJoypadSide(index: number, isPressed: boolean) { // C4 0x10106510, 0x10106530
        if (index > 1) return;

        this.side = isPressed ? index + 1 : JoypadSide_T.Center;
        if (!this.isJoypad) return;

        this.setHoveredSlot(-1);
        this.paintSide();
        this.update();
    }

    protected setJoypad(isJoypad: boolean, save = true) {
        if (!!this.isJoypad === isJoypad || isJoypad && !this.isJoypadOn) return;

        const width = parseFloat(this.element.style.width), height = parseFloat(this.element.style.height);

        this.layer.cancelDrag();
        this.setHoveredSlot(-1);
        this.isJoypad = isJoypad;
        this.side = JoypadSide_T.Center;
        if (isJoypad) this.resizeTo(this.getX(), this.getY(), JOYPAD_WIDTH, JOYPAD_HEIGHT);
        else this.resizeTo(this.getX() + width - height, this.getY() + height - width, ...(this.isHorizontal ? [WINDOW_HEIGHT, WINDOW_WIDTH] : [WINDOW_WIDTH, WINDOW_HEIGHT]) as [number, number]); // C4 0x101058e0
        this.rotateButton.hidden = isJoypad;
        this.layoutChildren();
        if (save) this.layer.saveWindowPosition(this.element);
    }

    protected resizeTo(x: number, y: number, width: number, height: number) {
        const canvas = this.layer.getManager().canvas;

        this.layer.place(this.element, Math.max(0, Math.min(canvas.width - width, x)), Math.max(0, Math.min(canvas.height - height, y)), width, height);
    }

    public placeOnScreen(screenWidth: number, screenHeight: number) {
        const owner = this.layer.getManager().getWindowOwner();

        if (owner !== this.owner) this.setJoypad(false, false);
        this.owner = owner;
        if (this.isJoypad) this.resizeTo(this.getX(), this.getY(), JOYPAD_WIDTH, JOYPAD_HEIGHT);
        else super.placeOnScreen(screenWidth, screenHeight);
    }

    public resetLayout() {
        this.setJoypad(false);
        super.resetLayout();
    }

    protected createBars() {
        this.isJoypad = false;
        this.side = JoypadSide_T.Center;
        this.shoulders = [0, 1].map(() => this.layer.createWindow(0, 0, 0, 0, this.element));
        this.shoulders[0].hidden = this.shoulders[1].hidden = true;

        return super.createBars();
    }

    protected createButtons() {
        super.createButtons();
        this.joypadButton = this.layer.button(this.element, 1, 489, 15, 15, TEX_JOYPAD, `${TEX_JOYPAD}_down`, null, null, () => this.setJoypad(!this.isJoypad));
        this.joypadButton.setAttribute("aria-label", "Joypad shortcut bar");
        this.joypadButton.hidden = true;
    }

    protected getJoypadFrame() { return { back: this.back, grip: this.grip, arrBars: this.arrBars, nextButton: this.nextButton, prevButton: this.prevButton }; }
    protected paintSide() { paintJoypadSide(this.layer, this.shoulders, this.side); }

    protected layoutChildren(isInitial = false) {
        if (!this.isJoypad) {
            this.shoulders[0].hidden = this.shoulders[1].hidden = true;
            this.layer.place(this.joypadButton, this.isHorizontal ? 489 : 1, this.isHorizontal ? 1 : 489);
            super.layoutChildren(isInitial);
            return;
        }

        layoutJoypad(this.layer, this.getJoypadFrame());
        this.layer.place(this.joypadButton, JOYPAD_WIDTH - 15, 34);
        this.paintSide();
        this.update();
    }

    protected getJoypadSlot(slot: number) { return getJoypadSlot(slot, this.side); }

    public getSlotAt(x: number, y: number) { // C4 0x101061f0
        if (!this.isJoypad) return super.getSlotAt(x, y);

        return this.arrSlots.findIndex((_, slot) => {
            const position = this.getJoypadSlot(slot);

            return position && x >= position[0] && x < position[0] + ICON_SIZE && y >= position[1] && y <= position[1] + ICON_SIZE;
        });
    }

    protected isOwnTarget(target: Element) { return super.isOwnTarget(target) && !this.joypadButton?.contains(target); }
    protected getDigitPosition() { return this.isJoypad ? [19, 37, 13] : super.getDigitPosition(); }

    protected getTooltipPosition(slot: number): [number, number] {
        if (!this.isJoypad) return super.getTooltipPosition(slot);

        const [x, y] = this.getJoypadSlot(slot), [dx, dy] = [[-4, 1], [-3, 1], [-2, 1], [-3, 0]][slot % 4]; // C4 0x101097e0

        return [this.getX() + x + dx, this.getY() + y + dy];
    }

    protected placeSlotTile(element: HTMLDivElement, across: number, along: number, size: number, texture: string, color: number = NWindowStyle.NO_TINT) {
        if (!this.isJoypad) { super.placeSlotTile(element, across, along, size, texture, color); return; }

        const position = this.getJoypadSlot(this.arrSlots.findIndex(slot => Object.values(slot).includes(element))), offset = size === ICON_SIZE ? 0 : -1;

        element.hidden = !position;
        if (position) this.layer.placeTile(element, position[0] + offset, position[1] + offset, size, size, 0, 0, size, size, texture, color);
    }

    protected placeMacroAcronym(element: HTMLDivElement, acronym: string, offset: number) {
        if (!this.isJoypad) { super.placeMacroAcronym(element, acronym, offset); return; }

        const position = this.getJoypadSlot(this.arrSlots.findIndex(slot => slot.acronym === element));

        if (position) for (let i = 0; i < acronym.length; i++) this.layer.text(element, acronym[i], TEXT_COLOR, undefined, position[0] + 4 + i % 2 * 13, position[1] + 4 + Math.trunc(i / 2) * 13);
    }

    protected update() {
        super.update();
        if (!this.isJoypad) {
            this.arrSlots.forEach(slot => slot.fkey.hidden = false);
            return;
        }

        for (const slot of this.arrSlots) { // C4 0x10107400 outlines empty slots and leaves out the recipe mark
            this.placeSlotTile(slot.outline, 0, 0, 34, TEX_OUTLINE);
            if (slot.recipe) slot.recipe.hidden = true;
        }
    }
}

export default NCShortCutWnd;
