import type { default as NDomLayer, NDomButton_T } from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import type { SUMMON_STYLE } from "@chronicle/nwindow/window-style";
import type { SUMMON_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { FontType_T } from "@chronicle/nwindow/nwindow-canvas";
import type { ActionCategory_T, GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import type { PetStatusType_T, PetStatus_T } from "@chronicle/network/game-packets";
import type { InventoryWndView_T } from "./skin";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const arrLabels = [SysString_T.PhysicalAttack, SysString_T.PhysicalDefense, SysString_T.Accuracy, SysString_T.Critical, SysString_T.AttackSpeed, SysString_T.SoulshotUsed, SysString_T.MagicAttack, SysString_T.MagicDefense, SysString_T.Evasion, SysString_T.Speed, SysString_T.CastingSpeed, SysString_T.SpiritshotUsed];

export enum PetTab_T { Information = 0, Actions = 1, Inventory = 2 }

type PetWnd_T = { layout: typeof SUMMON_LAYOUT, style: typeof SUMMON_STYLE, title: SysString_T, caption: SysString_T, statusType: PetStatusType_T, category: ActionCategory_T };

export abstract class NCPetWndBase {
    public readonly element: HTMLDivElement;
    public onAction: (id: number, ctrl: boolean, shift: boolean) => void = null;
    protected readonly folded: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly panes: HTMLDivElement[] = [];
    protected readonly tabs: NDomButton_T[] = [];
    protected actionGrid: HTMLDivElement;
    protected readonly values: HTMLDivElement;
    protected stats: HTMLDivElement;
    protected readonly bars: HTMLDivElement[];
    protected info: PetStatus_T = null;
    protected tab = PetTab_T.Information;
    protected actionsReady = false;
    protected releaseAction: (event?: MouseEvent) => void = null;

    protected constructor(protected readonly layer: NDomLayer, protected readonly inventory: InventoryWndView_T, protected readonly config: PetWnd_T) {
        const { layout, style } = config, manager = layer.getManager();
        const { position: [positionX, positionY], width, height, headerY, headerHeight, paneY, tabY } = layout;
        const { header, headerCrop, strip, bars, barCropHeight } = style;

        layer.bindDragCancel(() => this.releaseAction?.());
        this.element = layer.createWindow(positionX, positionY, width, height);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        const title = NCFrameCtrl.createDOM(layer, this.element, width, manager.getSysString(config.title), false, () => this.setVisible(false));
        const minimize = NCFrameCtrl.createMinimize(layer, title.parentElement, width, () => this.minimize());

        minimize.addEventListener("mousedown", event => event.stopPropagation());
        this.element.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;

            event.stopImmediatePropagation();
            this.setVisible(false);
        }, true);
        layer.tile(this.element, 0, headerY, width, headerHeight, 0, 0, headerCrop[0], headerCrop[1], header);
        for (const texture of strip) layer.tile(this.element, 0, tabY, 256, 23, 0, 0, 256, 23, texture);
        this.bars = layout.bars.map(([x, y], index) => layer.tile(this.element, x, y, 0, 12, 0, 0, 8, barCropHeight, bars[index]));
        this.values = this.createValues(this.element, width, paneY);

        this.folded = layer.createWindow(positionX, positionY, 32, 32);
        this.folded.hidden = true;
        this.folded.tabIndex = -1;
        layer.setMinimized(this.folded, this.element);

        const captionText = manager.getSysString(config.caption);
        const captionWidth = layer.measureText(captionText), captionHeight = manager.canvas.getLineHeight();
        const texture = manager.canvas.getTexture(style.caption);

        this.folded.setAttribute("aria-label", captionText);
        layer.tile(this.folded, 0, 0, 32, 32, 0, 0, 32, 32, style.folded);
        this.caption = layer.createWindow(0, 32, captionWidth, captionHeight, this.folded);
        this.caption.hidden = true;
        this.caption.style.pointerEvents = "none";
        layer.tile(this.caption, 0, 0, captionWidth, captionHeight, 0, 0, texture.width, texture.height, style.caption);
        layer.text(this.caption, captionText, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0);
        this.folded.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            layer.dragMinimized(this.folded, this.caption, event, () => {
                this.setVisible(true);
                this.element.focus();
            });
        });
        window.addEventListener("mousemove", event => {
            if (this.folded.hidden || event.buttons & 1) return;

            const rect = this.folded.getBoundingClientRect();

            this.caption.hidden = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
            layer.placeIconCaption(this.folded, this.caption);
        }, true);
    }

    protected createPane(index: PetTab_T) {
        const { layout, style } = this.config;
        const pane = this.layer.createWindow(0, layout.paneY, layout.width, layout.paneHeight, this.element);

        this.layer.tile(pane, ...style.paneRect, style.panes[index]);
        this.panes.push(pane);
        if (index === PetTab_T.Information) this.stats = this.createValues(pane, layout.width, layout.paneHeight);
        if (index === PetTab_T.Actions) {
            const [x, y, w, h] = layout.actions;

            this.actionGrid = this.layer.createWindow(x, y, w, h, pane);
            this.actionGrid.style.overflow = "hidden";
        }
    }

    protected createTab(index: PetTab_T) {
        const { layout, style } = this.config;
        const x = layout.tabX + index * layout.tabPitch, y = layout.tabY;
        const label = this.layer.getManager().getSysString(SysString_T.Information + index);
        const tab = this.layer.tab(this.element, x, y, style.tabCrop[0], style.tabCrop[1], style.tab, style.tabSelected, label, null, () => this.selectTab(index));

        this.layer.place(tab, x, y, layout.tabSize[0], layout.tabSize[1]);
        this.tabs.push(tab);
    }

    protected createValues(parent: HTMLElement, width: number, height: number): HTMLDivElement {
        const values = this.layer.createWindow(0, 0, width, height, parent);

        values.style.pointerEvents = "none";
        return values;
    }

    public isVisible() { return !this.element.hidden; }

    public setVisible(visible: boolean) {
        if (visible && !this.folded.hidden) this.layer.place(this.element, parseFloat(this.folded.style.left), parseFloat(this.folded.style.top));
        this.folded.hidden = true;
        this.caption.hidden = true;
        this.element.hidden = !visible;
        if (visible) {
            this.selectTab(this.tab);
            this.paintActions();
        } else this.onHide();
    }

    protected abstract onHide(): void;

    protected minimize() {
        this.layer.getManager().playMinimizeSound();
        this.layer.place(this.folded, Math.max(0, this.element.offsetLeft), this.element.offsetTop);
        this.setVisible(false);
        this.folded.hidden = false;
        this.folded.focus();
        this.layer.placeIconCaption(this.folded, this.caption);
    }

    protected selectTab(index: PetTab_T) {
        const { style } = this.config;

        this.tab = index;
        this.resetSelection();
        this.panes.forEach((pane, i) => pane.hidden = i !== index);
        this.tabs.forEach((tab, i) => {
            tab.setTextures(i === index ? style.tabSelected : style.tab, style.tabSelected);
            tab.setAttribute("aria-pressed", String(i === index));
        });
    }

    protected resetSelection() {
        this.inventory.hideTooltip();
        this.releaseAction?.();
    }

    public setInfo(info: PetStatus_T) {
        this.info = info;
        this.values.replaceChildren();
        this.stats.replaceChildren();
        this.bars.forEach(bar => bar.hidden = true);
        if (!info) return;

        this.paintStatus(info);
        this.drawStats(info);
    }

    protected abstract paintStatus(info: PetStatus_T): void;

    protected drawText(parent: HTMLElement, x: number, y: number, text: string, color: number, align: CanvasTextAlign = "left", digits = false) {
        const width = this.layer.measureText(text);

        if (align === "right") x -= width;
        else if (align === "center") x -= Math.trunc(width / 2);
        if (digits) this.layer.digits(parent, text, color, undefined, x, y);
        else this.layer.text(parent, text, color, FontType_T.SMALL, Math.trunc(x), Math.trunc(y));
    }

    protected drawGauge(panel: HTMLElement, y: number, current: number, maximum: number, x: number) {
        this.drawText(panel, x - 10, y, String(current), NWindowStyle.DEFAULT_COLOR, "right", true);
        this.drawText(panel, x, y, "/", NWindowStyle.DEFAULT_COLOR, "center", true);
        this.drawText(panel, x + 6, y, String(maximum), NWindowStyle.DEFAULT_COLOR, "left", true);
    }

    protected drawHeader(info: PetStatus_T) {
        const { level: [labelX, nameX, levelY], gauges } = this.config.layout;

        this.drawText(this.values, labelX, levelY, this.layer.getManager().getSysString(SysString_T.Level), NWindowStyle.MUTED_LABEL_COLOR);
        this.drawText(this.values, nameX, levelY, `${info.level} ${info.name || "(null)"}`, NWindowStyle.VALUE_COLOR);
        [[info.curHp, info.maxHp], [info.curMp, info.maxMp]].forEach(([current, maximum], index) => this.drawGauge(this.values, gauges[index][1], current, maximum, gauges[index][0]));
    }

    protected drawStats(info: PetStatus_T) {
        const { stats } = this.config.layout;
        const values = [info.pAtk, info.pDef, info.accuracy, info.critical, info.attackSpeed, info.soulshotsUsed, info.mAtk, info.mDef, info.evasion, info.speed, info.castSpeed, info.spiritshotsUsed];
        const rows = values.length / 2;

        values.forEach((value, index) => {
            const y = 3 + index % rows * stats.pitch, column = Number(index >= rows);

            this.drawText(this.stats, stats.labelX[column], y, this.layer.getManager().getSysString(arrLabels[index]), NWindowStyle.MUTED_LABEL_COLOR);
            this.drawText(this.stats, stats.valueX[column], y, String(value), NWindowStyle.VALUE_COLOR, "center");
        });
    }

    public async setActions(strings: GameStrings_T) {
        this.actionsReady = false;
        await this.layer.loadTextures([...new Set(Object.values(strings.actions).filter(action => action.category === this.config.category).map(action => action.icon))]);
        this.actionsReady = true;
        if (this.isVisible()) this.paintActions();
    }

    protected paintActions() {
        this.releaseAction?.();
        this.actionGrid.replaceChildren();
        this.panes[PetTab_T.Actions].querySelectorAll(".ndom-tooltip").forEach(tooltip => tooltip.remove());
        if (!this.actionsReady || !this.info || this.info.objectId === -1 || this.info.statusType !== this.config.statusType) return;

        let index = 0;
        const strings = this.layer.getManager().strings;
        const { layout: { cellWidth }, style: { outline, pressed: pressedTexture } } = this.config;

        for (const [id, action] of Object.entries(strings.actions)) {
            if (action.category !== this.config.category || action.allowedNpcIds[0] !== -2 && !action.allowedNpcIds.includes(this.info.npcId)) continue;

            const button = document.createElement("button");

            button.type = "button";
            button.draggable = false;
            button.className = "ndom-inventory-item";
            button.dataset.actionId = id;
            button.dataset.icon = action.icon;
            button.setAttribute("aria-label", action.command);
            this.layer.place(button, index % 6 * cellWidth, Math.trunc(index / 6) * 35, cellWidth, 35);
            this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, action.icon);
            this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, outline);
            const pressed = this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, pressedTexture);

            pressed.hidden = true;
            this.layer.tooltip(this.panes[PetTab_T.Actions], button, NCTooltip.action(strings, Number(id)));
            button.addEventListener("mousedown", event => {
                if (event.button !== 0 || event.detail === 2) return;

                this.releaseAction?.();
                pressed.hidden = false;
                this.layer.getManager().playPickupSound();

                const release = (up?: MouseEvent) => {
                    if (up && up.button !== 0) return;

                    window.removeEventListener("mouseup", release, true);
                    this.releaseAction = null;
                    pressed.hidden = true;

                    if (up && button.contains(up.target as Node) && this.onAction) this.onAction(Number(id), up.ctrlKey, up.shiftKey);
                };
                this.releaseAction = release;
                window.addEventListener("mouseup", release, true);
            });
            button.addEventListener("contextmenu", event => event.preventDefault());
            this.actionGrid.appendChild(button);
            index++;
        }
    }
}

export default NCPetWndBase;
