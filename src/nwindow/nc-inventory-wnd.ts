import getCrystalGradeSymbol from "./item-symbol";
import NDomLayer, { NDOM_SCROLL_TEXTURES, type NDomButton_T, type NDomScrollPane_T } from "./ndom";
import { DigitFont_T, FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import { ItemConsumeType_T, ItemEtcType_T, ItemWeaponType_T, ItemArmorType_T, CrystalGrade_T, type ItemInfo_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { InventoryChange_T, ItemType2_T, type HennaStatus_T } from "@chronicle/network/game-packets";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { INVENTORY_LAYOUT, PAGE_LAYOUT, TOOLTIP_LAYOUT } from "@chronicle/nwindow/window-layout";
import SysString_T from "./sys-string";
import NCItemSearch from "./nc-item-search";
import { getFrameCrop } from "./nc-frame-ctrl";
import { FRAME_CROPS, FRAME_METRICS, FRAME_TEXTURES } from "@chronicle/nwindow/frame-style";
import NWindowStyle from "./nwindow-style";
import { INVENTORY_STYLE } from "@chronicle/nwindow/window-style";
import { minChronicle } from "../chronicle-range";

const { back: TEX_BACK, tab: TEX_TAB, tabSelected: TEX_TAB_SELECTED, henna: TEX_HENNA, folded: TEX_FOLDED, caption: TEX_CAPTION, trash: TEX_TRASH, trashActive: TEX_TRASH_ACTIVE, crystal: TEX_CRYSTAL, crystalActive: TEX_CRYSTAL_ACTIVE, weightBars: arrWeightBars, lightBarCropHeight } = INVENTORY_STYLE;
const TEX_OUTLINE = "L2UI_CH3.InventoryWnd.Inventory_OutLine";
const TEX_OUTLINE_DOWN = "L2UI_CH3.InventoryWnd.Inventory_OutLine_down";
export const TEX_SELECTED = "L2UI.NWindow.item_click";
export const TEX_DISABLED = "NWindow.ChatBack";
const arrHennaSlots = [1, 2, 3, 3, 2, 3, 3, 2, 3, 3, 1, 2, 3, 3, 3, 2, 3, 3, 1, 2, 3, 3, 2, 3, 3, 1, 2, 3, 3, 2, 3, 1, 2, 3, 3, 2, 3, 3, 1, 2, 3, 3, 2, 3, 1, 2, 3, 2, 3, 1, 2, 3, 3, 1, 2, 3, 2, 3]; // NWindow 0x10074450, class table 0x100744a0.
export const TEX_DUAL = "L2UI.InventoryWnd.Icon_dualcap";
const TEX_FRAME_LEFT = FRAME_TEXTURES.frameLeft;
const TEX_FRAME_MID = FRAME_TEXTURES.frameMid;
const TEX_FRAME_RIGHT = FRAME_TEXTURES.frameRight;
const TEX_CLOSE = FRAME_TEXTURES.frameClose;
const TEX_CLOSE_DOWN = FRAME_TEXTURES.frameCloseDown;
const TEX_MINIMIZE = FRAME_TEXTURES.frameMinimize;
const TEX_MINIMIZE_DOWN = FRAME_TEXTURES.frameMinimizeDown;
const TEX_ADENA = "L2UI.WindowIcon.WindowIconAdena";
const TEX_WEIGHT = "L2UI.WindowIcon.Weight";
const arrWeaponPAtk = [[0, 2, 3, 3, 4, 5], [0, 2, 4, 4, 5, 6], [0, 4, 6, 6, 8, 10]]; // 0x100741b0: one-handed 0x101af218, two-handed 0x101af248, bow 0x101af278.
const arrWeaponMAtk = [0, 2, 3, 3, 3, 4]; // 0x10074250: 0x10242790, 0x102427c0 and 0x102427f0 are identical.
const arrDefenceBonus = [0, 1, 1, 1, 1, 1]; // 0x100742f0: 0x101af2a8.

const SLOT_UNDERWEAR = 0x1;
const SLOT_EARS = 0x6;
const SLOT_NECK = 0x8;
const SLOT_FINGERS = 0x30;
const SLOT_HEAD = 0x40;
const SLOT_R_HAND = 0x80;
const SLOT_L_HAND = 0x100;
const SLOT_GLOVES = 0x200;
const SLOT_CHEST = 0x400;
const SLOT_LEGS = 0x800;
const SLOT_FEET = 0x1000;
const SLOT_BACK = 0x2000;
const SLOT_LR_HAND = 0x4000;
const SLOT_FULL_ARMOR = 0x8000;
const SLOT_HAIR = 0x10000;
const SLOT_ALLDRESS = 0x20000;

export enum InventoryEquipmentSlot_T {
    Underwear = 0,
    Head = 1,
    Back = 2,
    Hair = 3,
    Neck = 4,
    RightHand = 5,
    Chest = 6,
    LeftHand = 7,
    RightEar = 8,
    LeftEar = 9,
    Gloves = 10,
    Legs = 11,
    Feet = 12,
    RightFinger = 13,
    LeftFinger = 14
}

export type InventoryEntry_T = { objectId: number, itemId: number, name: string, icon: string, count: number, enchant: number, itemClass: number, bodyPart: number, slot: number, isQuest: boolean, isMoney: boolean, info: ItemInfo_T, customType1?: number, customType2?: number, maxCount?: number };
type ItemLine_T = { label: string, value: string, color?: number };
type ItemTooltip_T = { item: InventoryEntry_T, isDetailed: boolean, context: ItemTooltipContext_T, price: number, flags: ItemTooltipFlags_T, width: number, height: number };
type InventoryInput_T = { pressed: number, hovered: number, selected: number, isArmed: boolean, isDoubleClick: boolean, isReleaseBlocked: boolean };

export enum ItemTooltipContext_T { None = 0, HideEnchant = 0x1, HideCount = 0x2, Price = 0x4, UnitPrice = 0x8, ManufacturingCost = 0x20, Materials = 0x40, PurchaseLimit = 0x800 }
export enum ItemTooltipFlags_T { WeightOnly = 0x1, Details = 0x2 }

enum PetNameStatus_T { Unnamed = 0, Named = 1 }

function getWeaponEnchant(enchant: number) { return enchant > 3 ? enchant * 2 - 3 : enchant; } // 0x1006b690
function getArmorEnchant(enchant: number) { return enchant > 3 ? enchant * 3 - 6 : enchant; } // 0x1006b6a0

function getWeaponTable(weaponType: number, bodyPart: number) { // 0x100741b0 jump table
    switch (weaponType) {
        case ItemWeaponType_T.Sword: case ItemWeaponType_T.Blunt: return bodyPart === SLOT_LR_HAND ? 1 : 0;
        case ItemWeaponType_T.Dagger: case ItemWeaponType_T.Pole: case ItemWeaponType_T.Etc: return 0;
        case ItemWeaponType_T.Fist: case ItemWeaponType_T.Dual: return 1;
        case ItemWeaponType_T.Bow: return 2;
        default: return -1;
    }
}

export class NCInventoryWnd { // NCConsole 0x10060bc2, NCInventoryWnd::OnCreate 0x10099a60, OnPaint 0x10095870.
    public static getTextures(): string[] {
        return [TEX_BACK, TEX_TAB, TEX_TAB_SELECTED, TEX_FRAME_LEFT, TEX_FRAME_MID, TEX_FRAME_RIGHT, TEX_CLOSE, TEX_CLOSE_DOWN, TEX_MINIMIZE, TEX_MINIMIZE_DOWN, TEX_FOLDED, TEX_CAPTION, TEX_ADENA, TEX_WEIGHT, TEX_TRASH, TEX_TRASH_ACTIVE, TEX_CRYSTAL, TEX_CRYSTAL_ACTIVE, TEX_SELECTED, `${TEX_TAB}_over`, TEX_OUTLINE, TEX_OUTLINE_DOWN, TEX_DUAL, TEX_HENNA, TEX_DISABLED, ...arrWeightBars, ...NCTooltip.getTextures(), "L2UI.NWindow.Number", ...NCItemSearch.getTextures(), ...NDOM_SCROLL_TEXTURES];
    }

    public readonly element: HTMLDivElement;
    public onUse: (item: InventoryEntry_T, isRight: boolean) => void = null;
    public onDestroy: (item: InventoryEntry_T) => void = null;
    public onCrystallize: (item: InventoryEntry_T) => void = null;
    public onUnequip: (item: InventoryEntry_T) => boolean = null;
    public onEquip: (objectId: number) => void = null;
    public onChoose: (objectId: number) => void = null;
    public onDropItem: (objectId: number, clientX: number, clientY: number, item: InventoryEntry_T) => boolean = null;
    public onHideBag: (owner: HTMLElement) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly folded: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly foldedCaptionBack: HTMLDivElement;
    protected readonly foldedCaptionText: HTMLDivElement;
    protected readonly trash: HTMLDivElement;
    protected readonly crystal: HTMLDivElement;
    protected readonly equipment: HTMLDivElement;
    protected readonly henna: HTMLDivElement;
    protected hennaStatus: HennaStatus_T = null;
    protected hennaSlots = 0;
    protected hennaGeneration = 0;
    protected readonly hennaTooltip = new NCTooltip();
    protected readonly arrBags: NDomScrollPane_T[] = [];
    protected getBag() { return this.arrBags[Number(this.isQuest)]; }
    protected readonly adena: HTMLDivElement;
    protected readonly count: HTMLDivElement;
    protected readonly weightBar: HTMLDivElement;
    protected readonly weightText: HTMLDivElement;
    protected weights: [number, number] = [0, 0];
    protected limit = 0;
    protected readonly tabs: NDomButton_T[] = [];
    protected items: InventoryEntry_T[] = [];
    protected readonly arrBagOrder: number[][] = [[], []];
    protected orderKey: string = null;
    protected isOrderRestored = false;
    protected hasDwarvenCraft = false;
    protected isCrystalVisible = true;
    protected isTrashVisible = false;
    protected isQuest = false;
    protected chooseItemId = 0;
    protected isChoosingItem = false;
    protected readonly tooltip: HTMLDivElement;
    protected tooltipInfo: ItemTooltip_T = null;
    protected readonly selection = new Map<HTMLElement, number>();
    protected readonly frames = new Map<number, HTMLDivElement[]>();
    protected readonly arrInput: InventoryInput_T[] = Array.from({ length: 3 }, () => ({ pressed: -1, hovered: -1, selected: -1, isArmed: false, isDoubleClick: false, isReleaseBlocked: false }));
    protected heldSource = -1;
    protected cursorSource = -1;
    protected readonly search: NCItemSearch;

    public constructor(layer: NDomLayer) {
        this.layer = layer;
        this.element = layer.createWindow(0, 0, INVENTORY_LAYOUT.width, INVENTORY_LAYOUT.height);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        this.element.setAttribute("role", "dialog");
        this.element.setAttribute("aria-label", layer.getManager().getSysString(SysString_T.Inventory));
        layer.tile(this.element, 0, INVENTORY_LAYOUT.backY, INVENTORY_LAYOUT.width, INVENTORY_LAYOUT.backHeight, 0, 0, INVENTORY_LAYOUT.width, INVENTORY_LAYOUT.backHeight, TEX_BACK);

        const { width } = INVENTORY_LAYOUT, { height, left, right, captionX, captionY, close: closeRect, minimize: minimizeRect } = FRAME_METRICS;
        const frame = layer.createWindow(0, 0, width, height, this.element), canvas = layer.getManager().canvas;

        layer.tile(frame, 0, 0, left, height, 0, 0, ...getFrameCrop(layer, TEX_FRAME_LEFT, 16, 20, FRAME_CROPS.left), TEX_FRAME_LEFT);
        layer.tile(frame, left, 0, width - left - right, height, 0, 0, ...getFrameCrop(layer, TEX_FRAME_MID, 32, 20, FRAME_CROPS.middle), TEX_FRAME_MID);
        layer.tile(frame, width - right, 0, right, height, 0, 0, ...getFrameCrop(layer, TEX_FRAME_RIGHT, 16, 20, FRAME_CROPS.right), TEX_FRAME_RIGHT);
        layer.text(frame, layer.getManager().getSysString(SysString_T.Inventory), NWindowStyle.WINDOW_TITLE_COLOR, FontType_T.SMALL, captionX, captionY);

        const closeCrop = FRAME_CROPS.close ? (path: string) => getFrameCrop(layer, path, 15, 15, FRAME_CROPS.close) : null;
        const minimizeCrop = FRAME_CROPS.minimize ? (path: string) => getFrameCrop(layer, path, 15, 15, FRAME_CROPS.minimize) : null;
        const close = layer.button(frame, width - closeRect[0], closeRect[1], closeRect[2], closeRect[3], TEX_CLOSE, TEX_CLOSE_DOWN, null, null, () => { layer.getManager().playWindowCloseSound(); this.setVisible(false); }, null, 15, closeCrop);
        const minimize = layer.button(frame, width - minimizeRect[0], minimizeRect[1], minimizeRect[2], minimizeRect[3], TEX_MINIMIZE, TEX_MINIMIZE_DOWN, null, null, () => this.minimize(), null, 15, minimizeCrop);

        minimize.setAttribute("aria-label", "Minimize");

        this.folded = layer.createWindow(0, 0, 32, 32);
        layer.setMinimized(this.folded, this.element);
        this.folded.hidden = true;
        this.folded.tabIndex = -1;
        this.folded.setAttribute("aria-label", layer.getManager().getSysString(SysString_T.InventoryAltV));
        layer.tile(this.folded, 0, 0, 32, 32, 0, 0, 32, 32, TEX_FOLDED);

        const captionText = layer.getManager().getSysString(SysString_T.InventoryAltV);
        const captionWidth = Math.ceil(layer.measureText(captionText)), captionHeight = canvas.getLineHeight();
        const texture = canvas.getTexture(TEX_CAPTION);

        this.caption = layer.createWindow(0, 32, captionWidth, captionHeight, this.folded);
        this.caption.hidden = true;
        this.caption.style.pointerEvents = "none";
        this.foldedCaptionBack = layer.tile(this.caption, 0, 0, captionWidth, captionHeight, 0, 0, texture.width, texture.height, TEX_CAPTION);
        this.foldedCaptionText = layer.text(this.caption, captionText, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0);
        this.folded.addEventListener("mousedown", event => { // NWindow 0x1001dd10 / 0x1001dd50 / 0x100356e0.
            if (event.button !== 0) return;

            event.preventDefault();
            this.folded.focus();

            const startX = layer.toUI(event.clientX) - this.folded.offsetLeft, startY = layer.toUI(event.clientY) - this.folded.offsetTop;
            let isDragging = false;

            layer.beginDrag(move => {
                isDragging = true;
                layer.place(this.folded, layer.toUI(move.clientX) - startX, layer.toUI(move.clientY) - startY);
                this.placeCaption();
            }, up => {
                if (isDragging) {
                    this.element.focus();
                    this.folded.blur();
                    return;
                }
                if (up.type !== "mouseup" && up.type !== "pointerup" || (up as MouseEvent).button !== 0) return;

                layer.getManager().playRestoreSound();
                this.setVisible(true);
                this.element.focus();
            });
        });
        window.addEventListener("mousemove", event => {
            if (this.folded.hidden || event.buttons & 1) return;

            const x = layer.toUI(event.clientX) - this.folded.offsetLeft, y = layer.toUI(event.clientY) - this.folded.offsetTop;

            this.caption.hidden = x < 0 || x > 32 || y < 0 || y > 32;
            this.placeCaption();
        });

        close.tabIndex = 0;
        close.setAttribute("role", "button");
        close.setAttribute("aria-label", "Close");
        close.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;

            event.preventDefault();
            this.layer.getManager().playButtonSound(true);
            this.layer.getManager().playWindowCloseSound();
            this.setVisible(false);
        });
        this.element.addEventListener("keydown", event => { if (event.key === "Escape") this.setVisible(false); });
        window.addEventListener("pagehide", () => this.saveOrder(true));
        frame.addEventListener("mousedown", event => {
            if (event.button !== 0 || close.contains(event.target as Node) || minimize.contains(event.target as Node)) return;

            event.preventDefault();
            layer.dragWindow(this.element, event, (x, y) => this.place(x, y));
        });
        const createPane = ([x, y, w, h]: number[]) => layer.createWindow(x, y, w, h, this.element);

        this.equipment = createPane(INVENTORY_LAYOUT.equipment);
        this.equipment.tabIndex = -1;
        this.henna = createPane(INVENTORY_LAYOUT.henna);
        [false, true].forEach(isQuest => {
            const [x, y, w, h] = INVENTORY_LAYOUT.bag;
            const bag = layer.scrollPane(this.element, x, y, w, h, 35);

            bag.hidden = isQuest;
            bag.tabIndex = -1;
            this.arrBags.push(bag);
        });

        [SysString_T.Item, SysString_T.Quest].forEach((id, index) => {
            const select = () => {
                this.hideBags();
                this.isQuest = index === 1;
                this.getBag().hidden = false;
                this.getBag().focus();
                this.paintTabs();
            };
            const label = layer.getManager().getSysString(id);
            const tab = layer.tab(this.element, INVENTORY_LAYOUT.tabX + index * INVENTORY_LAYOUT.tabPitch, INVENTORY_LAYOUT.tabY, INVENTORY_LAYOUT.tabWidth, INVENTORY_LAYOUT.tabHeight, TEX_TAB, TEX_TAB_SELECTED, label, null, select);

            this.tabs.push(tab);
        });
        layer.tile(this.element, INVENTORY_LAYOUT.adenaIcon[0], INVENTORY_LAYOUT.adenaIcon[1], 16, 12, 0, 0, 16, 12, TEX_ADENA);
        this.adena = layer.text(this.element, "0", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, INVENTORY_LAYOUT.adena[0], INVENTORY_LAYOUT.adena[1]);
        this.count = layer.text(this.element, "", NWindowStyle.VALUE_COLOR, FontType_T.SMALL, 0, INVENTORY_LAYOUT.countY ?? 0);
        this.count.hidden = INVENTORY_LAYOUT.countY === null;
        layer.tile(this.element, INVENTORY_LAYOUT.weightIcon[0], INVENTORY_LAYOUT.weightIcon[1], 16, 12, 0, 0, 16, 12, TEX_WEIGHT);

        const weight = createPane(INVENTORY_LAYOUT.weight); // NCInvenWeightWnd at (117, 372, 85, 12), OnPaint 0x10095630.

        this.weightBar = layer.tile(weight, 0, 0, 0, 12, 0, 0, 1, lightBarCropHeight, arrWeightBars[0]);
        this.weightText = layer.digits(weight, "", NWindowStyle.DEFAULT_COLOR, DigitFont_T.NORMAL, 0, INVENTORY_LAYOUT.weightText[1]);

        this.crystal = layer.tile(this.element, INVENTORY_LAYOUT.crystal[0], INVENTORY_LAYOUT.crystal[1], INVENTORY_LAYOUT.targetSize, INVENTORY_LAYOUT.targetSize, 0, 0, INVENTORY_LAYOUT.targetSize, INVENTORY_LAYOUT.targetSize, TEX_CRYSTAL);
        this.trash = layer.tile(this.element, INVENTORY_LAYOUT.trash[0], INVENTORY_LAYOUT.trash[1], INVENTORY_LAYOUT.targetSize, INVENTORY_LAYOUT.targetSize, 0, 0, INVENTORY_LAYOUT.targetSize, INVENTORY_LAYOUT.targetSize, TEX_TRASH); // OnCreate 0x1009a015: trash drop target at (208, 351), tooltip sysstring 890.

        this.trash.hidden = true;
        this.createTooltips();
        [this.trash, this.crystal].forEach(button => button.addEventListener("mousedown", event => { // NWindow 0x10001200, control id0 has no inventory command handler.
            if (event.button === 0) layer.getManager().playButtonSound(true);
        }));
        this.setWeight(0, 0);

        this.tooltip = layer.createWindow(0, 0, 0, 0);
        this.tooltip.classList.add("ndom-opaque", "ndom-tooltip");
        this.tooltip.hidden = true;

        this.search = new NCItemSearch(layer, this.element, this.arrBags, () => {
            this.endDrag();
            this.heldSource = -1;
            this.arrInput.forEach(input => { input.pressed = input.hovered = -1; input.isArmed = false; });
            this.tooltip.hidden = true;
        });

        [this.arrBags[0], this.arrBags[1], this.equipment].forEach((pane, source) => {
            pane.addEventListener("mousedown", event => {
                if (!this.admitsInput(source, event.target as Node) || event.button !== 0 && event.button !== 2 || this.isChoosingItem) return;

                event.preventDefault();
                pane.focus();
                this.pressItem(source, event);
                if (event.button === 0) this.heldSource = source;
            });
            pane.addEventListener("mousemove", event => {
                if (!this.admitsInput(source, event.target as Node)) { this.hideTooltip(); return; }
                if (!(event.buttons & 1)) this.moveItem(source, event);
                this.showInputTooltip(source);
            });
            pane.addEventListener("mouseenter", () => this.showInputTooltip(source));
            pane.addEventListener("mouseleave", () => this.hideTooltip());
            pane.addEventListener("contextmenu", event => event.preventDefault());
        });
        window.addEventListener("mousemove", event => {
            const source = this.heldSource;

            if (this.element.hidden || source < 0 || !(event.buttons & 1) || this.getInputPane(source).hidden || document.activeElement !== this.getInputPane(source)) return;

            this.moveItem(source, event);
        }, true);
        window.addEventListener("mouseup", event => {
            if (event.button !== 0 || this.element.hidden) return;

            const source = this.arrInput.findIndex((_input, index) => !this.getInputPane(index).hidden && document.activeElement === this.getInputPane(index));

            this.heldSource = -1;
            this.endDrag();
            if (source < 0) return;

            const input = this.arrInput[source], item = this.getPressedItem(source);

            if (item && input.isArmed && !input.isReleaseBlocked) this.dropItem(item, event);
            if (source < 2 && item) input.isReleaseBlocked = false;
            input.isArmed = false;
        }, true);
    }

    public setDwarvenCraft(hasDwarvenCraft: boolean) {
        this.hasDwarvenCraft = hasDwarvenCraft;
        if (hasDwarvenCraft) this.showTrash();
    }

    protected showTrash() { // NWindow 0x10095a1a, show-only after User.dwarfCraft.
        this.isTrashVisible = true;
        this.trash.hidden = this.equipment.hidden;
    }

    public setWeight(current: number, maximum: number) {
        this.weights = [current, maximum];
        const width = maximum > 0 ? Math.trunc(current * INVENTORY_LAYOUT.weight[2] / maximum) : 0;
        const percent = width > 0 ? current / maximum * 100 : 0;

        this.paintWeight(width, percent);
    }

    @minChronicle("C3")
    protected createTooltips() { // C4 0x10099a60
        const layer = this.layer, manager = layer.getManager();

        layer.tooltip(this.element, this.crystal, manager.getSysString(SysString_T.Crystallization), 0);
        layer.tooltip(this.element, this.trash, manager.getSysString(SysString_T.Destruction), 0);
        this.createWeightTooltip();
    }

    @minChronicle("C4")
    protected createWeightTooltip() { this.layer.tooltip(this.element, this.weightBar.parentElement, () => `[${this.weights[0]}]/[${this.weights[1]}]`, 0); } // 0x10098ae9

    protected getWeightIndex(percent: number) { return percent > 100 ? 4 : percent > 80 ? 3 : percent > 66.6 ? 2 : percent > 50 ? 1 : 0; }

    protected paintWeight(width: number, percent: number) {
        const index = this.getWeightIndex(percent), canvas = this.layer.getManager().canvas, text = `${percent.toFixed(2)}%`;

        this.weightBar.hidden = width <= 0;
        if (width > 0) {
            this.weightBar.style.width = `${width}px`;
            this.layer.setTile(this.weightBar, width, 12, 0, 0, width, index === 0 ? lightBarCropHeight : 12, arrWeightBars[index]);
        }

        const [textX, textY] = INVENTORY_LAYOUT.weightText, textWidth = canvas.measureText(text); // 0x100957d5 measures with the text font, 0x10095811 draws digits.

        this.layer.renderDigits(this.weightText, text, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(this.weightText, Math.trunc(textX - textWidth / 2), textY);
    }

    @minChronicle("C2")
    public setClass(classId: number) {
        const slots = arrHennaSlots[classId] ?? (classId >= 88 && classId <= 118 ? 3 : 0);

        if (this.hennaSlots === slots) return;

        this.hennaSlots = slots;
        this.paintHenna();
    }

    protected filterHenna(status: HennaStatus_T) { return status; }

    public async setHenna(status: HennaStatus_T) {
        const generation = ++this.hennaGeneration;
        const strings = this.layer.getManager().strings;

        status = this.filterHenna(status);
        this.hennaStatus = status;
        this.henna.replaceChildren();
        if (status) await this.layer.loadTextures(status.symbols.map(symbol => {
            const henna = strings.hennas[symbol.symbolId];

            if (!henna) throw new Error(`Henna symbol '${symbol.symbolId}' does not exist.`);

            return henna.icon;
        }));
        if (generation !== this.hennaGeneration) return;

        this.paintHenna();
    }

    protected paintHenna() { // NCEquipItemWnd::OnPaint 0x100946bf..0x100947b7.
        const layer = this.layer, strings = layer.getManager().strings;

        this.henna.replaceChildren();
        for (let i = 0; i < this.hennaSlots; i++) {
            const frame = layer.tile(this.henna, 0, i * 27, 26, 26, 0, 0, 26, 26, TEX_HENNA);
            const symbol = this.hennaStatus?.symbols[i];

            if (!symbol) continue;

            const info = strings.hennas[symbol.symbolId];

            if (!layer.hasTexture(info.icon)) continue;

            const icon = layer.tile(frame, 1, 1, 24, 24, 0, 0, 32, 32, info.icon);

            icon.setAttribute("aria-label", info.name);
            if (!symbol.itemId) layer.tile(frame, 2, 1, 24, 24, 0, 0, 24, 24, TEX_DISABLED);
            this.hennaTooltip.bind(layer, this.henna, frame, { title: info.name, lines: [], description: info.description });
        }
    }

    public setLimit(limit: number) {
        this.limit = limit;
        this.paintItems();
    }

    public placeOnScreen(width: number, height: number) { this.layer.place(this.element, width - 302, Math.trunc(height * 0.5 - 252)); }

    protected place(x: number, y: number) {
        this.layer.place(this.element, x, y);
        this.placeFoldedOnScreen();
    }

    public placeFoldedOnScreen(isReset: boolean = false) {
        this.placeWithinScreen(this.folded, isReset || this.folded.hidden ? this.element : this.folded);
        this.placeCaption();
    }

    protected placeWithinScreen(element: HTMLElement, anchor: HTMLElement) {
        const { width, height } = this.layer.getManager().canvas;
        const x = Math.max(0, Math.min(width - parseFloat(element.style.width), parseFloat(anchor.style.left)));
        const y = Math.max(0, Math.min(height - parseFloat(element.style.height), parseFloat(anchor.style.top)));

        this.layer.place(element, x, y);
    }

    public isVisible() { return !this.element.hidden; }
    public isItemDropTarget(target: Node) { return this.equipment.contains(target) || this.arrBags.some(bag => target === bag || bag.content.contains(target)); }
    protected minimize() { // NCInventoryWnd 0x10093ea0.
        this.layer.getManager().playMinimizeSound();
        this.setVisible(false);
        this.folded.hidden = false;
        this.placeFoldedOnScreen(true);
        this.folded.focus();
    }

    protected placeCaption() { // NWindow 0x1001dfb0, final inventory Hide clears above-caption flag.
        const width = parseFloat(this.caption.style.width), screenWidth = this.layer.getManager().canvas.width;

        this.layer.place(this.caption, Math.min(0, screenWidth - width - this.folded.offsetLeft), 32);
    }

    public getItemOwner(item: InventoryEntry_T) { return item.slot >= 0 ? this.equipment : this.arrBags[Number(item.isQuest)]; }
    public updateKeyBindings() {
        const manager = this.layer.getManager(), text = manager.getSysString(SysString_T.InventoryAltV), canvas = manager.canvas;
        const width = Math.ceil(this.layer.measureText(text)), height = canvas.getLineHeight(), texture = canvas.getTexture(TEX_CAPTION);

        this.folded.setAttribute("aria-label", text);
        this.layer.place(this.caption, 0, 32, width, height);
        this.layer.setTile(this.foldedCaptionBack, width, height, 0, 0, texture.width, texture.height, TEX_CAPTION);
        this.layer.renderText(this.foldedCaptionText, text, NWindowStyle.DEFAULT_COLOR);
        this.placeCaption();
    }
    public setVisible(isVisible: boolean) {
        const anchor = this.folded.hidden ? this.element : this.folded;

        if (!isVisible) this.search.close(false);
        this.folded.hidden = true;
        this.caption.hidden = true;

        if (isVisible) {
            this.placeWithinScreen(this.element, anchor);
            this.placeFoldedOnScreen();
            this.hideBags();
            this.getBag().hidden = false;
            this.isTrashVisible = true;
            this.trash.hidden = false;
            this.isCrystalVisible = this.hasDwarvenCraft;
            this.crystal.hidden = !this.isCrystalVisible || this.equipment.hidden;
        }

        this.element.hidden = !isVisible;

        if (!isVisible) {
            this.hideBags();
            this.saveOrder();
            if (this.chooseItemId) this.endChoice();
            this.tooltip.hidden = true;
        }
    }

    public getEnchantItems() {
        const cacheItems = new Map(this.items.map(item => [item.objectId, item]));
        const equipment = this.items.filter(item => item.slot >= 0).sort((a, b) => a.slot - b.slot);

        return [...equipment, ...this.arrBagOrder[0].map(objectId => cacheItems.get(objectId)!)].filter(item => item.itemClass === ItemType2_T.TYPE2_WEAPON || item.itemClass === ItemType2_T.TYPE2_SHIELD_ARMOR || item.itemClass === ItemType2_T.TYPE2_ACCESSORY);
    }

    public chooseItem(itemId: number) {
        this.isChoosingItem = true;
        this.chooseItemId = itemId;
        this.setVisible(true);
        this.paintItems();
    }
    protected canChoose(item: InventoryEntry_T) { return item.itemId === this.chooseItemId; }
    protected endChoice() {
        this.isChoosingItem = false;
        this.chooseItemId = 0;
    }
    protected finishChoice(objectId: number) {
        this.endChoice();
        if (this.onChoose) this.onChoose(objectId);
    }
    public clearChoice() {
        if (!this.isChoosingItem) return;

        this.endChoice();
        this.paintItems();
    }

    protected hideBags() { // NWindow 0x1002e330 / 0x1001e980.
        this.arrBags.forEach(bag => {
            if (this.onHideBag) this.onHideBag(bag);
            bag.hidden = true;
        });
    }

    public setOrderOwner(name: string, namespace: number) {
        const key = name === null ? null : `iwo:${JSON.stringify([name, namespace])}`;

        if (key === this.orderKey) return;

        this.orderKey = key;
        this.isOrderRestored = false;
    }

    public saveOrder(isForced: boolean = false) { // NWindow 0x100982c0 / 0x10098670 / 0x10098be0.
        if (!this.orderKey || !isForced && !this.arrBagOrder[0].length) return;

        const cacheItems = new Map(this.items.map(item => [item.objectId, item]));

        const arrSavedOrder = this.arrBagOrder[0].map(objectId => cacheItems.get(objectId)!.itemId);

        localStorage.setItem(this.orderKey, JSON.stringify(arrSavedOrder));
    }

    protected restoreOrder() { // NWindow 0x10099010: search begins at savedIndex, not targetIndex.
        const arrSavedOrder: number[] = JSON.parse(localStorage.getItem(this.orderKey) || "[]");
        const order = this.arrBagOrder[0], cacheItems = new Map(this.items.map(item => [item.objectId, item]));
        let targetIndex = 0;

        if (!Array.isArray(arrSavedOrder) || arrSavedOrder.some(id => !Number.isInteger(id) || id < -2147483648 || id > 2147483647)) throw new Error(`Invalid inventory order '${this.orderKey}'.`);
        while (targetIndex < order.length && !arrSavedOrder.includes(cacheItems.get(order[targetIndex])!.itemId)) targetIndex++;
        for (let i = 0; i < arrSavedOrder.length; i++) {
            for (let j = i; j < order.length; j++) {
                if (cacheItems.get(order[j])!.itemId !== arrSavedOrder[i] || targetIndex >= order.length) continue;

                const objectId = order[targetIndex];

                order[targetIndex++] = order[j];
                order[j] = objectId;
                break;
            }
        }
    }

    public updateOrder(change: InventoryChange_T, objectId: number, isEquipped: boolean, isQuest: boolean) { // NWindow 0x10098f50 / 0x10098610.
        const tab = isQuest ? 1 : 0;

        for (const [list, selectedId] of this.selection) if (selectedId === objectId) this.selection.delete(list); // 0x100950e0 and 0x10094a40 copy a fresh item
        this.arrBagOrder.forEach((order, index) => {
            const itemIndex = order.indexOf(objectId);

            if (itemIndex >= 0 && (change === InventoryChange_T.REMOVE || isEquipped || index !== tab)) order.splice(itemIndex, 1);
        });
        if (change === InventoryChange_T.REMOVE || isEquipped || this.arrBagOrder[tab].includes(objectId)) return;

        if (!isQuest) this.arrBagOrder[tab].unshift(objectId); // C4 0x10098610
        else this.arrBagOrder[tab].push(objectId);
    }

    public async setItems(items: InventoryEntry_T[], isFull: boolean = false) {
        const shouldRestoreOrder = isFull && !this.isOrderRestored && this.orderKey !== null;

        if (isFull) {
            this.selection.clear();
            for (let source = 0; source < this.arrBags.length; source++)
                this.arrInput[source].pressed = this.arrInput[source].hovered = -1;
        }
        this.arrBagOrder.forEach((order, tab) => {
            const objectIds = new Set<number>();

            for (const item of items)
                if (item.slot < 0 && Number(item.isQuest) === tab) objectIds.add(item.objectId);

            if (shouldRestoreOrder) order.length = 0;
            for (let i = order.length - 1; i >= 0; i--)
                if (!objectIds.delete(order[i])) order.splice(i, 1);
            order.push(...objectIds);
        });
        this.items = items;
        if (shouldRestoreOrder) {
            this.restoreOrder();
            this.isOrderRestored = true;
        }
        const symbols = this.layer.getManager().strings.symbols;

        const textures = [...new Set(items.flatMap(item => [item.icon, ...(item.slot >= 0 ? item.info.equipmentIcons : []), ...(item.info.crystalType > CrystalGrade_T.None ? [symbols[getCrystalGradeSymbol(item.info.crystalType)]] : [])]).filter(path => path && path.toLowerCase() !== "none"))];

        if (textures.some(path => !this.layer.hasTexture(path))) this.paintItems(true, !isFull);
        await this.layer.loadTextures(textures);

        if (this.items !== items) return;

        this.paintItems(false, !isFull);
    }

    protected paintTabs() {
        this.tabs.forEach((tab, index) => {
            const isSelected = (index === 1) === this.isQuest;

            tab.setTextures(isSelected ? TEX_TAB_SELECTED : TEX_TAB, TEX_TAB_SELECTED);
            tab.setAttribute("aria-pressed", String(isSelected));
        });
    }

    protected paintItems(preserveScroll: boolean = false, preserveTooltip: boolean = false) {
        this.equipment.replaceChildren();
        this.arrBags.forEach(bag => bag.content.replaceChildren());
        this.frames.clear();
        if (!preserveTooltip) this.tooltip.hidden = true;
        this.paintTabs();

        const arrCounts = [0, 0];
        let money = 0;

        const cacheItems = new Map(this.items.map(item => [item.objectId, item]));
        const arrItems = [...this.items.filter(item => item.slot >= 0), ...this.arrBagOrder.flat().map(objectId => cacheItems.get(objectId)!)];

        for (const item of arrItems) {
            if (item.slot < 0 && !item.isQuest && item.itemId === 57) money += item.count;

            if (item.slot >= 0) {
                if (!this.layer.hasTexture(item.icon)) continue;

                const arrSlots = this.getEquipSlots(item), arrIcons = this.getEquipIcons(item, arrSlots);
                if (arrIcons.some(path => path && path.toLowerCase() !== "none" && !this.layer.hasTexture(path))) continue;
                let icon = arrIcons[0] && arrIcons[0].toLowerCase() !== "none" ? arrIcons[0] : null;

                arrSlots.forEach((slot, index) => { // NCEquipItemWnd::OnPaint 0x1009433b..0x100946ac.
                    if (icon && arrIcons[index] && arrIcons[index].toLowerCase() !== "none") icon = arrIcons[index];
                    if (index > 0 && arrItems.some(equipped => equipped.slot === slot)) return;

                    const [x, y] = this.getEquipPosition(slot);

                    this.addItem(this.equipment, x, y, item, icon || item.icon, index > 0);
                });
            } else {
                // NCInvenItemWnd::OnPaint 0x1009528f..0x10095369.
                const tab = Number(item.isQuest), index = arrCounts[tab]++, parent = this.arrBags[tab].content;

                if (!this.layer.hasTexture(item.icon)) { // NWindow 0x10095342 advances the cell even when the icon is missing.
                    const pending = document.createElement("div");

                    pending.hidden = true;
                    pending.setAttribute("aria-label", item.name);
                    parent.appendChild(pending);
                    continue;
                }

                this.addItem(parent, index % 6 * PAGE_LAYOUT.cellPitch, Math.trunc(index / 6) * 35, item);
            }
        }

        this.arrBags.forEach((bag, tab) => bag.setContentHeight(Math.ceil(arrCounts[tab] / 6) * 35, preserveScroll));
        this.search.refresh();

        const count = `(${this.items.length}/${this.limit})`; // 0x10095a50 sums both bags and equipment, including Adena.

        this.layer.renderText(this.count, count, NWindowStyle.VALUE_COLOR);
        this.layer.place(this.count, Math.trunc(INVENTORY_LAYOUT.width - this.layer.measureText(count) - 5), INVENTORY_LAYOUT.countY ?? 0); // OnPaint 0x10095a7b: "(%d/%d)" at width - textWidth - 5.

        const text = money.toLocaleString("en-US");

        this.layer.renderText(this.adena, text, NWindowStyle.DEFAULT_COLOR);
        this.layer.place(this.adena, INVENTORY_LAYOUT.adena[0] - this.layer.measureText(text), INVENTORY_LAYOUT.adena[1]);

        if (preserveTooltip && !this.tooltip.hidden)
            this.arrInput.forEach((_input, source) => { if (this.getInputPane(source).matches(":hover")) this.showInputTooltip(source); });
    }

    protected getEquipPosition(slot: number) { return INVENTORY_LAYOUT.slots[slot]; }
    protected getEquipSlots(item: InventoryEntry_T): number[] {
        return item.bodyPart === SLOT_LR_HAND ? [InventoryEquipmentSlot_T.RightHand, InventoryEquipmentSlot_T.LeftHand]
            : item.bodyPart === SLOT_FULL_ARMOR ? [InventoryEquipmentSlot_T.Chest, InventoryEquipmentSlot_T.Legs]
            : item.bodyPart === SLOT_ALLDRESS ? [InventoryEquipmentSlot_T.Chest, InventoryEquipmentSlot_T.Legs, InventoryEquipmentSlot_T.Gloves, InventoryEquipmentSlot_T.Feet] : [item.slot];
    }
    protected getEquipIcons(item: InventoryEntry_T, arrSlots: number[]) { return arrSlots.length > 1 ? item.info.equipmentIcons : []; }

    @minChronicle("C1")
    protected drawDual(button: HTMLElement) { this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, TEX_DUAL); }
    protected createFrames(button: HTMLElement) { return [this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_OUTLINE_DOWN), this.layer.tile(button, 0, 0, 35, 35, 0, 0, 35, 35, TEX_OUTLINE)]; }

    protected addItem(parent: HTMLElement, x: number, y: number, item: InventoryEntry_T, icon = item.icon, isSecondary = false) {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "ndom-inventory-item";
        button.dataset.objectId = String(item.objectId);
        button.dataset.searchName = item.name;
        button.setAttribute("aria-label", `${item.name}${item.count > 1 ? ` (${item.count.toLocaleString("en-US")})` : ""}`);
        this.layer.place(button, x, y, 34, 34);
        this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, icon);
        if (isSecondary) {
            this.drawDual(button);
        } else {
            this.frames.set(item.objectId, this.createFrames(button));
            this.paintFrame(item.objectId, this.selection.get(parent) === item.objectId);
        }

        const choose = () => {
            if (!this.canChoose(item)) return;

            this.finishChoice(item.objectId);
        };
        button.addEventListener("mousedown", event => {
            if (this.isChoosingItem && event.button === 0) this.layer.getManager().playButtonSound(this.canChoose(item));
        });
        button.addEventListener("click", event => { if (event.button === 0 && this.isChoosingItem) choose(); });
        button.addEventListener("keydown", event => {
            if (event.repeat || event.key !== "Enter" && event.key !== " ") return;

            event.preventDefault();
            if (this.isChoosingItem) {
                this.layer.getManager().playButtonSound(this.canChoose(item));
                choose();
            } else {
                if (this.onUse) this.onUse(item, false);
                this.select(parent, 0);
            }
        });
        parent.appendChild(button);
    }

    protected getInputPane(source: number) { return source === 2 ? this.equipment : this.arrBags[source]; }
    protected getInputParent(source: number) { return source === 2 ? this.equipment : this.arrBags[source].content; }
    protected admitsInput(source: number, target: Node) { return source === 2 ? this.equipment.contains(target) : target === this.arrBags[source] || this.arrBags[source].content.contains(target); }

    protected hitItem(source: number, event: MouseEvent) {
        const rect = this.getInputPane(source).getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left), y = this.layer.toUI(event.clientY - rect.top);

        if (source === 2) {
            for (let i = 0; i < 15; i++) {
                const left = INVENTORY_LAYOUT.slots[i][0] + 1, top = INVENTORY_LAYOUT.slots[i][1] + 1;

                if (x >= left && x <= left + 32 && y >= top && y <= top + 32) return i;
            }
            return -1;
        }
        const rows = this.search.isOpen() ? 3 : 4;

        if (x < 1 || x > 6 * PAGE_LAYOUT.cellPitch + 1 || y < 1 || y > rows * 35 + 1) return -1;

        return Math.min(rows - 1, Math.trunc((y - 1) / 35)) * 6 + Math.min(5, Math.trunc((x - 1) / PAGE_LAYOUT.cellPitch));
    }

    protected getScrolledIndex(source: number, index: number) {
        if (source === 2 || index < 0) return index;

        return Math.trunc(this.arrBags[source].getScroll() / 35) * 6 + index;
    }

    protected getEquipSlot(item: InventoryEntry_T) { return item.bodyPart === SLOT_LR_HAND ? InventoryEquipmentSlot_T.RightHand : item.bodyPart === SLOT_FULL_ARMOR || item.bodyPart === SLOT_ALLDRESS ? InventoryEquipmentSlot_T.Chest : item.slot; }
    protected getInputItem(source: number, index: number) {
        if (index < 0) return null;
        if (source === 2) return this.items.find(item => item.slot >= 0 && this.getEquipSlot(item) === index && this.frames.has(item.objectId));

        const orderIndex = this.search.getIndex(source, index);
        let objectId = this.arrBagOrder[source][orderIndex];

        if (this.search.isOpen()) {
            const button = this.arrBags[source].content.children[orderIndex] as HTMLElement;

            if (!button) return null;

            objectId = Number(button.dataset.objectId);
        }

        if (!this.frames.has(objectId)) return null;

        return this.items.find(item => item.objectId === objectId && item.slot < 0 && Number(item.isQuest) === source);
    }

    protected getPressedItem(source: number) { return this.getInputItem(source, this.arrInput[source].pressed); }

    protected pressItem(source: number, event: MouseEvent) {
        const input = this.arrInput[source], parent = this.getInputParent(source), index = this.hitItem(source, event);

        input.pressed = this.getScrolledIndex(source, index);
        const item = this.getPressedItem(source);

        if (event.button === 2) {
            if (item && this.onUse) this.onUse(item, true);
            input.isArmed = false;
            this.endDrag();
            return;
        }
        if (event.detail === 2) {
            input.isDoubleClick = true;
            if (source < 2) input.isArmed = false;
            if (item && this.onUse) this.onUse(item, false);
            this.select(parent, 0);
            if (source === 2) input.pressed = -1;
            else input.isReleaseBlocked = true;
            input.isArmed = false;
            this.endDrag();
            return;
        }
        input.hovered = index;
        if (source === 2) {
            const equipped = this.items.filter(entry => entry.slot >= 0);

            input.selected = -1;
            for (let i = 0; i < equipped.length; i++) {
                const entry = equipped[i];

                if (entry.bodyPart === SLOT_LR_HAND || entry.bodyPart === SLOT_FULL_ARMOR || entry.bodyPart === SLOT_ALLDRESS) this.select(parent, 0);
                if (this.getEquipSlot(entry) !== input.pressed) continue;
                if (!item) { input.pressed = -1; input.isArmed = false; return; }

                this.select(parent, entry.objectId);
                input.selected = i;
                break;
            }
        } else {
            if (!item) { this.showInputTooltip(source); return; }

            this.select(parent, item.objectId);
        }
        if (input.isDoubleClick) input.isDoubleClick = false;
        else {
            input.isArmed = true;
            this.layer.getManager().playPickupSound();
        }
        this.showInputTooltip(source);
    }

    protected moveItem(source: number, event: MouseEvent) {
        const input = this.arrInput[source];

        input.hovered = this.hitItem(source, event);
        if (document.activeElement !== this.getInputPane(source)) return;

        const item = source === 2 ? this.items.filter(entry => entry.slot >= 0)[input.selected] : this.getPressedItem(source);

        if (input.isArmed && input.pressed >= 0 && item && this.frames.has(item.objectId)) {
            this.cursorSource = source;
            this.layer.getManager().setCursor(`url(${this.layer.getWrapUrl(item.icon)}) 16 16, default`);
            document.documentElement.classList.add("ndom-item-drag");
        }
        this.updateDragTargets(event);
    }

    protected showInputTooltip(source: number) {
        const pane = this.getInputPane(source), item = this.getInputItem(source, this.getScrolledIndex(source, this.arrInput[source].hovered));

        if (this.element.hidden || pane.hidden || !pane.matches(":hover") || !item) { this.hideTooltip(); return; }

        const button = this.getInputParent(source).querySelector(`[data-object-id="${item.objectId}"]`) as HTMLElement;

        if (!button) { this.hideTooltip(); return; }

        this.showTooltip(item, button);
    }

    protected paintFrame(objectId: number, isSelected: boolean) { // NCInvenItemWnd::OnPaint 0x10095369: item_click when selected, else OutLine_down 34x34 under OutLine 35x35.
        const [frame, outline] = this.frames.get(objectId);

        this.layer.setTile(frame, 34, 34, 0, 0, 34, 34, isSelected ? TEX_SELECTED : TEX_OUTLINE_DOWN);
        outline.hidden = isSelected;
    }

    protected select(parent: HTMLElement, objectId: number) {
        const previous = this.selection.get(parent);

        if (previous && this.frames.has(previous)) this.paintFrame(previous, false);

        this.selection.set(parent, objectId);

        if (objectId) this.paintFrame(objectId, true);
    }

    protected containsPoint(element: HTMLElement, event: MouseEvent) { // NWindow 0x10093f00 / 0x10093f60, inclusive bounds.
        const rect = this.element.getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left) - parseFloat(element.style.left);
        const y = this.layer.toUI(event.clientY - rect.top) - parseFloat(element.style.top);

        return x >= 0 && x <= parseFloat(element.style.width) && y >= 0 && y <= parseFloat(element.style.height);
    }

    protected updateDragTargets(event: MouseEvent = null) { // NWindow 0x10095410 / 0x10097b44.
        const size = INVENTORY_LAYOUT.targetSize;

        this.layer.setTile(this.trash, size, size, 0, 0, size, size, event && this.containsPoint(this.trash, event) ? TEX_TRASH_ACTIVE : TEX_TRASH);
        this.layer.setTile(this.crystal, size, size, 0, 0, size, size, event && this.containsPoint(this.crystal, event) ? TEX_CRYSTAL_ACTIVE : TEX_CRYSTAL);
    }

    protected endDrag() {
        this.updateDragTargets();
        if (this.cursorSource < 0) return;

        this.cursorSource = -1;
        this.layer.getManager().setCursor("");
        document.documentElement.classList.remove("ndom-item-drag");
    }

    protected reorderItem(item: InventoryEntry_T, event: MouseEvent) { // NWindow 0x1009775a / 0x1001e790.
        const rect = this.getBag().getBoundingClientRect();
        const x = this.layer.toUI(event.clientX - rect.left) - 1, y = this.layer.toUI(event.clientY - rect.top) - 1;

        const rows = this.search.isOpen() ? 3 : 4;

        if (x < 0 || y < 0 || x > 6 * PAGE_LAYOUT.cellPitch || y > rows * 35) return;

        let index = (Math.trunc(this.getBag().getScroll() / 35) + Math.min(rows - 1, Math.trunc(y / 35))) * 6 + Math.min(5, Math.trunc(x / PAGE_LAYOUT.cellPitch));
        const order = this.arrBagOrder[Number(this.isQuest)], source = order.indexOf(item.objectId);

        if (this.search.isOpen()) {
            const target = this.getInputItem(Number(this.isQuest), index);

            index = target ? order.indexOf(target.objectId) : order.length;
        }

        if (source < 0 || source === index) return;

        order.splice(source, 1);
        order.splice(index, 0, item.objectId);
        this.paintItems(true, true);
    }

    protected dropItem(item: InventoryEntry_T, event: MouseEvent) { // NCInvenItemWnd::OnLButtonUp 0x100976c0.
        const target = event.target as Element;

        if (item.slot < 0 && !this.getBag().hidden && this.containsPoint(this.getBag(), event)) {
            this.reorderItem(item, event);
            return;
        }

        if (item.slot < 0 && this.containsPoint(this.trash, event)) {
            if (this.onDestroy) this.onDestroy(item);
            return;
        }

        if (item.slot < 0 && this.containsPoint(this.crystal, event)) {
            if (this.onCrystallize) this.onCrystallize(item);
            return;
        }

        if (item.slot >= 0 && (target === this.getBag() || this.getBag().content.contains(target))) {
            if (!item.info.isArrowOrLure && this.onUnequip && this.onUnequip(item)) this.select(this.equipment, 0);
            return;
        }

        if (this.equipment.contains(target)) {
            if (item.slot < 0 && this.onEquip) this.onEquip(item.objectId);
            this.select(this.getBag().content, 0);
            return;
        }

        if (!this.onDropItem || !this.onDropItem(item.objectId, event.clientX, event.clientY, item)) return;

        this.select(this.equipment, 0);
        this.select(this.getBag().content, 0);
    }

    protected showsEnchant(item: InventoryEntry_T, context: ItemTooltipContext_T, isDetailed: boolean) { return (isDetailed || !(context & ItemTooltipContext_T.HideEnchant)) && item.enchant > 0 && item.itemClass < ItemType2_T.TYPE2_MONEY; }
    protected showsCount(context: ItemTooltipContext_T) { return !(context & ItemTooltipContext_T.HideCount); }
    protected getCountText(item: InventoryEntry_T) { return ` (${item.count.toLocaleString("en-US")})`; }

    public getItemTitle(item: InventoryEntry_T, context = ItemTooltipContext_T.None, isDetailed = false): [string, number][] { // 0x100301f0 / 0x1002f750 first line.
        const runs: [string, number][] = [];

        if (this.showsEnchant(item, context, isDetailed)) runs.push([`+${item.enchant} `, NWindowStyle.VALUE_COLOR]);

        runs.push([item.name, NWindowStyle.DEFAULT_COLOR]);

        if (item.info.addName) runs.push([` ${item.info.addName}`, NWindowStyle.ITEM_ADD_NAME_COLOR]);
        if (item.info.crystalType > CrystalGrade_T.None) runs.push([" ", NWindowStyle.DEFAULT_COLOR], [`\`${getCrystalGradeSymbol(item.info.crystalType)}`, 0]);
        if (this.showsCount(context) && item.info.consumeType >= ItemConsumeType_T.Charge && item.info.consumeType <= ItemConsumeType_T.Asset) runs.push([this.getCountText(item), NWindowStyle.DEFAULT_COLOR]); // 0x1002ea70

        return runs;
    }

    protected getSlotName(item: InventoryEntry_T) { // 0x1006acd0
        const manager = this.layer.getManager(), bodyPart = item.bodyPart;

        switch (item.itemClass) {
            case ItemType2_T.TYPE2_WEAPON: return bodyPart === SLOT_R_HAND || bodyPart === SLOT_L_HAND ? manager.getSysString(SysString_T.OneHanded) : bodyPart === SLOT_LR_HAND ? manager.getSysString(SysString_T.TwoHanded) : "";
            case ItemType2_T.TYPE2_SHIELD_ARMOR: {
                switch (bodyPart) {
                    case SLOT_UNDERWEAR: return manager.getSysString(SysString_T.Underwear);
                    case SLOT_HEAD: return manager.getSysString(SysString_T.Headgear);
                    case SLOT_R_HAND: case SLOT_L_HAND: return manager.getSysString(SysString_T.Shield);
                    case SLOT_GLOVES: return manager.getSysString(SysString_T.Gloves);
                    case SLOT_FEET: return manager.getSysString(SysString_T.Boots);
                    case SLOT_BACK: return manager.getSysString(SysString_T.Cloak);
                    case SLOT_HAIR: return manager.getSysString(SysString_T.HairAccessory);
                    case SLOT_CHEST: case SLOT_LEGS: case SLOT_FULL_ARMOR: {
                        const armorType = [0, SysString_T.LightArmor, SysString_T.HeavyArmor, SysString_T.Robe][item.info.armorType];

                        return `${manager.getSysString(bodyPart === SLOT_CHEST ? SysString_T.UpperBody : bodyPart === SLOT_LEGS ? SysString_T.LowerBody : SysString_T.UpperAndLowerBody)} / ${armorType ? manager.getSysString(armorType) : ""}`;
                    }
                    default: return "";
                }
            }
            case ItemType2_T.TYPE2_ACCESSORY: return bodyPart & SLOT_EARS ? manager.getSysString(SysString_T.Earring) : bodyPart & SLOT_NECK ? manager.getSysString(SysString_T.Necklace) : bodyPart & SLOT_FINGERS ? manager.getSysString(SysString_T.Ring) : "";
            case ItemType2_T.TYPE2_QUEST: return manager.getSysString(SysString_T.QuestItem);
            case ItemType2_T.TYPE2_MONEY: return manager.getSysString(SysString_T.Money);
            default: return "";
        }
    }

    protected showsShots(count: number, isMultiSell: boolean) { return isMultiSell || count > 0; }

    @minChronicle("C4")
    protected addWeaponCostLine(info: ItemInfo_T, line: (id: number, value: number) => void) { // 0x1003102c
        if (info.mpConsume) line(SysString_T.MPCost, info.mpConsume);
    }

    @minChronicle("C3")
    protected addPetNameLine(item: InventoryEntry_T, line: (id: number, value: string) => void) { // C4 0x10031411
        const manager = this.layer.getManager(), status = (item.customType2 || PetNameStatus_T.Unnamed) as PetNameStatus_T;

        line(SysString_T.PetName, status === PetNameStatus_T.Unnamed ? manager.getSysString(SysString_T.NoNameExists) : status === PetNameStatus_T.Named ? manager.getSysString(SysString_T.NameExists) : "");
    }

    protected addPetCollarLines(item: InventoryEntry_T, line: (id: number, value: number | string) => void) {
        this.addPetNameLine(item, line);
        line(SysString_T.Level, item.enchant);
        line(SysString_T.Weight, item.info.weight);
    }

    public getItemLines(item: InventoryEntry_T, context = ItemTooltipContext_T.None, price = 0, isMultiSell = false, flags = ItemTooltipFlags_T.Details): ItemLine_T[] { // 0x10030770 mode 2: 0x10030d1b..0x100317d7.
        const manager = this.layer.getManager(), info = item.info, lines: ItemLine_T[] = [];
        const line = (id: number, value: number | string) => lines.push({ label: manager.getSysString(id), value: String(value) });
        const defence = (base: number) => Math.trunc(arrDefenceBonus[info.crystalType] * getArmorEnchant(item.enchant) + base);

        if (context & ItemTooltipContext_T.Materials) {
            line(SysString_T.NumberOfNeededItems, item.maxCount);
            line(SysString_T.NumberOfKeptItems, item.count);
            return lines;
        }

        if (context & (ItemTooltipContext_T.Price | ItemTooltipContext_T.UnitPrice | ItemTooltipContext_T.ManufacturingCost)) {
            const value = price.toLocaleString("en-US"), digits = value.replace(/,/g, "").length;
            const text = `${value} ${manager.getSysString(SysString_T.AdenaUnit)}`;
            const color = digits < 5 ? NWindowStyle.DEFAULT_COLOR : [NWindowStyle.PRICE_PINK_COLOR, NWindowStyle.YELLOW_COLOR, NWindowStyle.GREEN_COLOR, NWindowStyle.CYAN_COLOR][(digits - 2) % 4];

            const label = manager.getSysString(SysString_T.Price);
            if (context & ItemTooltipContext_T.Price) lines.push({ label, value: text, color });
            if (context & ItemTooltipContext_T.UnitPrice) lines.push({ label, value: `${manager.getSysString(SysString_T.ForEach)} ${text}`, color });
            if (context & ItemTooltipContext_T.ManufacturingCost) lines.push({ label: manager.getSysString(SysString_T.ManufacturingCost), value, color });
        }

        if (flags & ItemTooltipFlags_T.WeightOnly) {
            line(SysString_T.Weight, info.weight);
            return lines;
        }

        if (context & ItemTooltipContext_T.PurchaseLimit && info.consumeType >= ItemConsumeType_T.Charge && info.consumeType <= ItemConsumeType_T.Asset && item.maxCount > 0) line(SysString_T.QuantityPurchased, item.maxCount); // 0x10030770 appItoa

        switch (item.itemClass) {
            case ItemType2_T.TYPE2_WEAPON: {
                const weaponTypes = [0, SysString_T.Sword, SysString_T.Blunt, SysString_T.Dagger, SysString_T.Pole, SysString_T.Fist, SysString_T.Bow, SysString_T.Etc, SysString_T.DoubleBlades];
                const table = getWeaponTable(info.weaponType, item.bodyPart);
                const enchant = getWeaponEnchant(item.enchant);
                const speed = info.speed < 260 ? SysString_T.VerySlow : info.speed < 309 ? SysString_T.Slow : info.speed < 352 ? SysString_T.AttackSpeedNormal : info.speed < 406 ? SysString_T.Fast : SysString_T.VeryFast; // 0x1006afc0

                if (weaponTypes[info.weaponType]) lines.push({ label: null, value: `${manager.getSysString(weaponTypes[info.weaponType])} / ${this.getSlotName(item)}` }); // 0x1006abe0

                line(SysString_T.PhysicalAttack, Math.trunc((table < 0 ? 0 : arrWeaponPAtk[table][info.crystalType]) * enchant + info.pAtk));
                line(SysString_T.MagicAttack, Math.trunc((table < 0 ? 0 : arrWeaponMAtk[info.crystalType]) * enchant + info.mAtk));
                line(SysString_T.AttackSpeed, manager.getSysString(speed));

                if (this.showsShots(info.soulshots, isMultiSell)) line(SysString_T.SoulshotUsed, `X ${info.soulshots}`);
                if (this.showsShots(info.spiritshots, isMultiSell)) line(SysString_T.SpiritshotUsed, `X ${info.spiritshots}`);

                line(SysString_T.Weight, info.weight);

                if (!isMultiSell) this.addWeaponCostLine(info, line);
                break;
            }
            case ItemType2_T.TYPE2_SHIELD_ARMOR:
                if (item.bodyPart & (SLOT_R_HAND | SLOT_L_HAND)) {
                    if (isMultiSell) lines.push({ label: null, value: this.getSlotName(item) });
                    line(SysString_T.PhysicalDefense, defence(info.shieldPDef));
                    line(SysString_T.DEFRate, info.shieldRate);
                    line(SysString_T.Evasion, info.avoidModify);
                } else {
                    lines.push({ label: null, value: this.getSlotName(item) });

                    if (info.armorType === ItemArmorType_T.Robe) line(SysString_T.MPIncrease, info.mpBonus); // 0x1007d730: armorgrp armor_type 3.

                    line(SysString_T.PhysicalDefense, defence(info.pDef));
                }

                line(SysString_T.Weight, info.weight);
                break;
            case ItemType2_T.TYPE2_ACCESSORY:
                lines.push({ label: null, value: this.getSlotName(item) });
                line(SysString_T.MagicDefense, defence(info.mDef));
                line(SysString_T.Weight, info.weight);
                break;
            case ItemType2_T.TYPE2_QUEST: lines.push({ label: null, value: this.getSlotName(item) }); break;
            case ItemType2_T.TYPE2_OTHER:
                if (isMultiSell) {
                    line(SysString_T.Weight, info.weight);
                    break;
                }

                if (info.etcType === ItemEtcType_T.PetCollar) {
                    this.addPetCollarLines(item, line);
                    break;
                }
                if (info.etcType === ItemEtcType_T.TicketOfLord) line(SysString_T.SevenSignsEventPeriod, item.enchant); // 0x100314ac..0x100314eb.
                else if (info.etcType === ItemEtcType_T.Lotto) { // 0x100314ec..0x10031678.
                    const numbers: number[] = [];

                    for (let i = 0; i < 16; i++) if (item.enchant & 1 << i) numbers.push(i + 1);
                    for (let i = 0; i < 16; i++) if ((item.customType2 || 0) & 1 << i) numbers.push(i + 17);

                    line(SysString_T.EventNumber, (item.customType1 || 0) & 0xffff);
                    line(SysString_T.SelectedNumber, numbers.join(","));
                } else if (info.etcType === ItemEtcType_T.RaceTicket) { // 0x1003167d..0x10031794.
                    const selectors = (item.customType1 || 0) & 0xffff;
                    const first = selectors & 15, second = selectors >>> 4;

                    line(SysString_T.EventNumber, item.enchant);
                    line(SysString_T.SelectedNumber, `${first > 0 ? first : ""}${second > 0 ? `,${second}` : ""}`);
                    line(SysString_T.PurchasePrice, Math.imul(item.customType2 || 0, 100));
                }

                line(SysString_T.Weight, info.weight);
                break;
        }

        return lines;
    }

    public measureRuns(runs: [string, number][]) { return runs.reduce((width, [text, color]) => width + (color ? this.layer.measureText(text) : 12), 0); }

    protected drawRuns(runs: [string, number][], x: number, y: number) {
        for (const [text, color] of runs) {
            if (color) this.layer.text(this.tooltip, text, color, FontType_T.SMALL, x, y);
            else if (this.layer.hasTexture(this.layer.getManager().strings.symbols[text.slice(1)])) this.layer.tile(this.tooltip, x, y, 12, 12, 0, 0, 12, 12, this.layer.getManager().strings.symbols[text.slice(1)]); // UCanvas::DrawNormalText -> FL2GameData::GetSymbolTexture, 12x12.

            x += color ? this.layer.measureText(text) : 12;
        }
    }

    public hideTooltip() { this.tooltip.hidden = true; }

    public showTooltip(item: InventoryEntry_T, button: HTMLElement, isDetailed = this.selection.get(button.parentElement) === item.objectId, context = ItemTooltipContext_T.None, price = 0, flags = ItemTooltipFlags_T.Details) { // NCItemWnd 0x10020370: simple box 0x10032860, detailed box 0x10032560 once the item is selected.
        const tooltip = this.tooltipInfo;

        if (!this.tooltip.hidden && tooltip && tooltip.isDetailed === isDetailed && tooltip.context === context && tooltip.price === price && tooltip.flags === flags) {
            const previous = tooltip.item;

            if (previous.info === item.info && previous.name === item.name && previous.count === item.count && previous.maxCount === item.maxCount && previous.enchant === item.enchant &&
                previous.itemClass === item.itemClass && previous.bodyPart === item.bodyPart && previous.customType1 === item.customType1 && previous.customType2 === item.customType2)
                return this.placeTooltip(button);
        }

        this.paintTooltip(item, button, isDetailed, context, price, flags);
    }

    protected getSimpleLines(item: InventoryEntry_T, context: ItemTooltipContext_T, price: number) { // C4 0x100301f0.
        return context & (ItemTooltipContext_T.Price | ItemTooltipContext_T.UnitPrice) ? this.getItemLines(item, context, price).slice(0, 1) : [];
    }
    protected measureLines(lines: ItemLine_T[]) { return lines.length ? this.layer.measureText(lines[0].label ? `${lines[0].label} : ${lines[0].value}` : lines[0].value) : 0; }

    protected paintTooltip(item: InventoryEntry_T, button: HTMLElement, isDetailed: boolean, context: ItemTooltipContext_T, price: number, flags: ItemTooltipFlags_T) {
        const layer = this.layer, lineHeight = layer.getManager().canvas.getLineHeight();
        const title = this.getItemTitle(item, context, isDetailed);
        const titleWidth = this.measureRuns(isDetailed && context & ItemTooltipContext_T.HideEnchant ? this.getItemTitle(item, context) : title);
        const lines = isDetailed ? this.getItemLines(item, context, price, false, flags) : this.getSimpleLines(item, context, price);
        const { padding: inset, pitch } = TOOLTIP_LAYOUT;
        const baseWidth = isDetailed ? Math.max(144, titleWidth) : titleWidth;
        const width = Math.max(baseWidth, this.measureLines(lines));
        const description = isDetailed && item.info.description ? item.info.description.replace(/\\n/g, "\n") : "";
        const count = description ? layer.getManager().canvas.wrapText(description, baseWidth, baseWidth, null, true).length : 0;
        const w = width + 2 * inset, h = lineHeight + (lines.length + count) * pitch + 2 * inset;

        this.tooltip.replaceChildren();
        NCTooltip.createDOMFrame(layer, this.tooltip, w, h);
        this.drawRuns(title, inset, inset);

        lines.forEach((line, index) => { // 0x1002f750: label #A3A3A3, " : " #DCDCDC, value #B09B79, one line per lineHeight + 6.
            const y = inset + (index + 1) * pitch;
            let x = inset;

            if (line.label) {
                layer.text(this.tooltip, line.label, NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, x, y);
                x += layer.measureText(line.label);
                layer.text(this.tooltip, " : ", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, x, y);
                x += layer.measureText(" : ");
            }

            layer.text(this.tooltip, line.value, line.color ?? NWindowStyle.VALUE_COLOR, FontType_T.SMALL, x, y);
        });
        if (description) layer.wrappedText(this.tooltip, inset, inset + (lines.length + 1) * pitch, NWindowStyle.DESCRIPTION_COLOR, description, width, pitch - lineHeight);

        this.tooltipInfo = { item: { ...item }, isDetailed, context, price, flags, width: w, height: h };
        this.placeTooltip(button);
        this.tooltip.style.zIndex = "2147483647";
        this.tooltip.hidden = false;
    }

    protected placeTooltip(button: HTMLElement) {
        const layer = this.layer, { width: w, height: h, isDetailed } = this.tooltipInfo;
        const rect = button.getBoundingClientRect(), screenWidth = layer.getManager().canvas.width;
        let x = layer.toUI(rect.left), y = layer.toUI(rect.top) - h;

        if (x + w > screenWidth) x = screenWidth - w;
        if (x < 0) x = 0;
        if (y < 0) y += isDetailed ? h + 32 : h;

        layer.place(this.tooltip, x, y, w, h);
    }
}

export default NCInventoryWnd;
