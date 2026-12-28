import NDomLayer, { NDomButton_T } from "./ndom";
import NCFrameCtrl, { getFrameCrop } from "./nc-frame-ctrl";
import { FRAME_CROPS, FRAME_METRICS, FRAME_TEXTURES } from "@chronicle/nwindow/frame-style";
import { SUMMON_STYLE } from "@chronicle/nwindow/window-style";
import { SUMMON_LAYOUT } from "@chronicle/nwindow/window-layout";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { FontType_T } from "./nwindow-canvas";
import { ActionCategory_T, type GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { PetStatusType_T, type PetStatus_T } from "@chronicle/network/game-packets";
import type { InventoryWndView_T } from "./skin";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const { header: TEX_HEADER, headerCrop, strip: arrStrip, panes: arrPanes, paneRect, tab: TEX_TAB, tabSelected: TEX_TAB_SELECTED, tabOver: arrTabOver, tabCrop, folded: TEX_FOLDED, caption: TEX_CAPTION, outline: TEX_OUTLINE, pressed: TEX_PRESSED, bars: arrBars, barCropHeight } = SUMMON_STYLE;
const { position: [positionX, positionY], width: WIDTH, height: HEIGHT, headerY, headerHeight, paneY, paneHeight, tabX, tabY, tabPitch, tabSize: [tabWidth, tabHeight], cellWidth, actions: actionRect, stats: statsLayout } = SUMMON_LAYOUT;
const arrLabels = [SysString_T.PhysicalAttack, SysString_T.PhysicalDefense, SysString_T.Accuracy, SysString_T.Critical, SysString_T.AttackSpeed, SysString_T.SoulshotUsed, SysString_T.MagicAttack, SysString_T.MagicDefense, SysString_T.Evasion, SysString_T.Speed, SysString_T.CastingSpeed, SysString_T.SpiritshotUsed];

export class NCSummonedWnd {
    public static getTextures(): string[] {
        return [TEX_HEADER, ...arrStrip, ...arrPanes, TEX_TAB, TEX_TAB_SELECTED, ...arrTabOver, TEX_FOLDED, TEX_CAPTION, TEX_OUTLINE, TEX_PRESSED, "L2UI.NWindow.Number", ...arrBars, ...NCFrameCtrl.getTextures(), ...NCTooltip.getTextures()];
    }
    public readonly element: HTMLDivElement;
    public onAction: (id: number, ctrl: boolean, shift: boolean) => void = null;
    protected readonly folded: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly panes: HTMLDivElement[] = [];
    protected readonly tabs: NDomButton_T[] = [];
    protected readonly actionGrid: HTMLDivElement;
    protected readonly values: HTMLDivElement;
    protected readonly stats: HTMLDivElement;
    protected readonly bars: HTMLDivElement[];
    protected info: PetStatus_T = null;
    protected tab = 0;
    protected actionsReady = false;
    protected pressedAction: HTMLDivElement = null;

    public constructor(protected readonly layer: NDomLayer, protected readonly inventory: InventoryWndView_T) {
        const manager = layer.getManager();

        this.element = layer.createWindow(positionX, positionY, WIDTH, HEIGHT);
        this.element.hidden = true;
        this.element.tabIndex = -1;
        const title = NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.SummonInterface), false, () => this.setVisible(false));
        const frame = title.parentElement;
        const minimizeCrop = FRAME_CROPS.minimize ? (path: string) => getFrameCrop(layer, path, 15, 15, FRAME_CROPS.minimize) : null, [minimizeX, minimizeY, minimizeWidth, minimizeHeight] = FRAME_METRICS.minimize;
        const minimize = layer.button(frame, WIDTH - minimizeX, minimizeY, minimizeWidth, minimizeHeight, FRAME_TEXTURES.frameMinimize, FRAME_TEXTURES.frameMinimizeDown, null, null, () => this.minimize(), null, 15, minimizeCrop);

        minimize.setAttribute("aria-label", "Minimize");
        minimize.addEventListener("mousedown", event => event.stopPropagation());
        this.element.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;

            event.stopImmediatePropagation();
            this.setVisible(false);
        }, true);
        layer.tile(this.element, 0, headerY, WIDTH, headerHeight, 0, 0, headerCrop[0], headerCrop[1], TEX_HEADER);
        for (const texture of arrStrip) layer.tile(this.element, 0, tabY, 256, 23, 0, 0, 256, 23, texture);
        this.bars = SUMMON_LAYOUT.bars.map(([x, y], index) => layer.tile(this.element, x, y, 0, 12, 0, 0, 8, barCropHeight, arrBars[index]));
        this.values = this.createValues(this.element, WIDTH, paneY);

        for (let index = 0; index < 2; index++) {
            this.panes.push(this.createPane(index));
            const x = tabX + index * tabPitch;
            const tab = layer.tab(this.element, x, tabY, tabCrop[0], tabCrop[1], TEX_TAB, TEX_TAB_SELECTED, manager.getSysString(this.getTabLabel(index)), null, () => this.selectTab(index));

            layer.place(tab, x, tabY, tabWidth, tabHeight);
            this.tabs.push(tab);
        }
        this.stats = this.createValues(this.panes[0], WIDTH, paneHeight);
        this.actionGrid = layer.createWindow(actionRect[0], actionRect[1], actionRect[2], actionRect[3], this.panes[1]);
        this.actionGrid.style.overflow = "hidden";
        this.selectTab(0);

        this.folded = layer.createWindow(positionX, positionY, 32, 32);
        this.folded.hidden = true;
        this.folded.tabIndex = -1;
        layer.setMinimized(this.folded, this.element);
        this.folded.setAttribute("aria-label", manager.getSysString(SysString_T.Servitors));
        layer.tile(this.folded, 0, 0, 32, 32, 0, 0, 32, 32, TEX_FOLDED);
        const captionText = manager.getSysString(SysString_T.Servitors);
        const width = layer.measureText(captionText);
        const height = manager.canvas.getLineHeight();
        const texture = manager.canvas.getTexture(TEX_CAPTION);

        this.caption = layer.createWindow(0, 32, width, height, this.folded);
        this.caption.hidden = true;
        this.caption.style.pointerEvents = "none";
        layer.tile(this.caption, 0, 0, width, height, 0, 0, texture.width, texture.height, TEX_CAPTION);
        layer.text(this.caption, captionText, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0);
        this.folded.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            this.folded.focus();
            const x = layer.toUI(event.clientX) - this.folded.offsetLeft, y = layer.toUI(event.clientY) - this.folded.offsetTop;
            let moved = false;

            layer.beginDrag(move => {
                moved = true;
                layer.place(this.folded, layer.toUI(move.clientX) - x, layer.toUI(move.clientY) - y);
                this.placeCaption();
            }, up => {
                if (moved) { this.element.focus(); this.folded.blur(); return; }
                if (up.type !== "mouseup" && up.type !== "pointerup" || (up as MouseEvent).button !== 0) return;

                manager.playRestoreSound();
                this.setVisible(true);
                this.element.focus();
            });
        });
        window.addEventListener("mousemove", event => {
            if (!this.folded.hidden && !(event.buttons & 1)) {
                const rect = this.folded.getBoundingClientRect();

                this.caption.hidden = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
                this.placeCaption();
            }
        }, true);
    }

    protected getTabLabel(index: number): number { return SysString_T.Information + index; }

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
        } else {
            this.inventory.hideTooltip();
            this.clearAction();
            this.actionGrid.replaceChildren();
            this.panes[1].querySelectorAll(".ndom-tooltip").forEach(tooltip => tooltip.remove());
        }
    }

    protected minimize() {
        this.layer.getManager().playMinimizeSound();
        this.layer.place(this.folded, Math.max(0, this.element.offsetLeft), this.element.offsetTop);
        this.setVisible(false);
        this.folded.hidden = false;
        this.folded.focus();
        this.placeCaption();
    }

    protected placeCaption() {
        this.layer.place(this.caption, Math.min(0, this.layer.getManager().canvas.width - parseFloat(this.caption.style.width) - this.folded.offsetLeft), 32);
    }

    protected selectTab(index: number) {
        this.tab = index;
        this.inventory.hideTooltip();
        this.clearAction();
        this.panes.forEach((pane, i) => pane.hidden = i !== index);
        this.tabs.forEach((tab, i) => {
            tab.setTextures(i === index ? TEX_TAB_SELECTED : TEX_TAB, TEX_TAB_SELECTED);
            tab.setAttribute("aria-pressed", String(i === index));
        });
    }

    public setInfo(info: PetStatus_T) {
        this.info = info;
        this.paint();
    }

    protected drawText(parent: HTMLElement, x: number, y: number, text: string, color: number, align: CanvasTextAlign = "left", digits = false) {
        const width = this.layer.measureText(text);

        if (align === "right") x -= width;
        else if (align === "center") x -= Math.trunc(width / 2);
        if (digits) this.layer.digits(parent, text, color, undefined, x, y);
        else this.layer.text(parent, text, color, FontType_T.SMALL, Math.trunc(x), Math.trunc(y));
    }

    protected createPane(index: number) {
        const pane = this.layer.createWindow(0, paneY, WIDTH, paneHeight, this.element);

        this.layer.tile(pane, ...paneRect, arrPanes[index]);

        return pane;
    }

    protected getBarWidth() { return 85; }

    protected paintBar(bar: HTMLDivElement, index: number, width: number) {
        const maximumWidth = this.getBarWidth(), overflow = index === 1 && width > maximumWidth, w = Math.min(width, maximumWidth), h = overflow ? 10 : 12;

        this.layer.place(bar, ...SUMMON_LAYOUT.bars[index] as [number, number], w, h);
        this.layer.setTile(bar, w, h, 0, 0, overflow ? 84 : 8, h, arrBars[index]);
    }

    protected drawGauge(panel: HTMLElement, y: number, current: number, maximum: number, x: number) {
        this.drawText(panel, x - 10, y, String(current), NWindowStyle.DEFAULT_COLOR, "right", true);
        this.drawText(panel, x, y, "/", NWindowStyle.DEFAULT_COLOR, "center", true);
        this.drawText(panel, x + 6, y, String(maximum), NWindowStyle.DEFAULT_COLOR, "left", true);
    }

    protected paint() {
        const panel = this.values, stats = this.stats, info = this.info;

        panel.replaceChildren();
        stats.replaceChildren();

        this.bars.forEach(bar => bar.hidden = true);
        if (!info) return;

        const maximumWidth = this.getBarWidth();
        const widths = [info.maxHp ? Math.trunc(Math.imul(info.curHp, maximumWidth) / info.maxHp) : 0, info.maxMp ? Math.trunc(Math.imul(info.curMp, maximumWidth) / info.maxMp) : 0];

        widths.forEach((width, index) => {
            const bar = this.bars[index];

            bar.hidden = width <= 0;
            if (!bar.hidden) this.paintBar(bar, index, width);
        });
        const { level: [labelX, nameX, levelY], gauges } = SUMMON_LAYOUT;

        this.drawText(panel, labelX, levelY, this.layer.getManager().getSysString(SysString_T.Level), NWindowStyle.MUTED_LABEL_COLOR);
        this.drawText(panel, nameX, levelY, `${info.level} ${info.name || "(null)"}`, NWindowStyle.VALUE_COLOR);
        [[info.curHp, info.maxHp], [info.curMp, info.maxMp]].forEach(([current, maximum], index) => this.drawGauge(panel, gauges[index][1], current, maximum, gauges[index][0]));
        const values = [info.pAtk, info.pDef, info.accuracy, info.critical, info.attackSpeed, info.soulshotsUsed, info.mAtk, info.mDef, info.evasion, info.speed, info.castSpeed, info.spiritshotsUsed];

        this.drawStats(stats, values, arrLabels, 3);
    }

    protected drawStats(stats: HTMLDivElement, values: number[], labels: SysString_T[], top: number) {
        const rows = values.length / 2;

        values.forEach((value, index) => {
            const y = top + index % rows * statsLayout.pitch;

            this.drawText(stats, statsLayout.labelX[Number(index >= rows)], y, this.layer.getManager().getSysString(labels[index]), NWindowStyle.MUTED_LABEL_COLOR);
            this.drawText(stats, statsLayout.valueX[Number(index >= rows)], y, String(value), NWindowStyle.VALUE_COLOR, "center");
        });
    }

    public async setActions(strings: GameStrings_T) {
        this.actionsReady = false;
        await this.layer.loadTextures([...new Set(Object.values(strings.actions).filter(action => action.category === ActionCategory_T.Summon).map(action => action.icon))]);
        this.actionsReady = true;
        if (this.isVisible()) this.paintActions();
    }

    protected clearAction() {
        if (this.pressedAction) this.pressedAction.hidden = true;
        this.pressedAction = null;
    }

    protected paintActions() {
        this.clearAction();
        this.actionGrid.replaceChildren();
        this.panes[1].querySelectorAll(".ndom-tooltip").forEach(tooltip => tooltip.remove());
        if (!this.actionsReady || !this.info || this.info.objectId === -1 || this.info.statusType !== PetStatusType_T.Summon) return;

        let index = 0;
        const strings = this.layer.getManager().strings;

        for (const [id, action] of Object.entries(strings.actions)) {
            if (action.category !== ActionCategory_T.Summon || action.allowedNpcIds[0] !== -2 && !action.allowedNpcIds.includes(this.info.npcId)) continue;

            const button = document.createElement("button");

            button.type = "button";
            button.draggable = false;
            button.className = "ndom-inventory-item";
            button.dataset.actionId = id;
            button.dataset.icon = action.icon;
            button.setAttribute("aria-label", action.command);
            this.layer.place(button, index % 6 * cellWidth, Math.trunc(index / 6) * 35, cellWidth, 35);
            this.layer.tile(button, 1, 1, 32, 32, 0, 0, 32, 32, action.icon);
            this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_OUTLINE);
            const pressed = this.layer.tile(button, 0, 0, 34, 34, 0, 0, 34, 34, TEX_PRESSED);

            pressed.hidden = true;
            this.layer.tooltip(this.panes[1], button, NCTooltip.action(strings, Number(id)));
            button.addEventListener("mousedown", event => {
                if (event.button !== 0 || event.detail === 2) return;

                this.clearAction();
                this.pressedAction = pressed;
                pressed.hidden = false;
                this.layer.getManager().playPickupSound();
                const release = (up: MouseEvent) => {
                    if (up.button !== 0) return;

                    window.removeEventListener("mouseup", release, true);
                    const active = this.pressedAction === pressed;

                    this.clearAction();
                    if (active && button.contains(up.target as Node) && this.onAction) this.onAction(Number(id), up.ctrlKey, up.shiftKey);
                };
                window.addEventListener("mouseup", release, true);
            });
            button.addEventListener("contextmenu", event => event.preventDefault());
            this.actionGrid.appendChild(button);
            index++;
        }
    }

}

export default NCSummonedWnd;
