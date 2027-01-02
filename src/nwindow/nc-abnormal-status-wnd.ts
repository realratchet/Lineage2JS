import NCFrameCtrl from "./nc-frame-ctrl";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import { DigitFont_T } from "./nwindow-canvas";
import type NDomLayer from "./ndom";
import type { AbnormalStatus_T } from "../network/game-packets";
import NWindowStyle from "./nwindow-style";

const timerSecondsPerMillisecond = Math.fround(0.001);

type EffectItem_T = AbnormalStatus_T & { alpha: number, isFading: boolean, tooltipTime: number };
type EffectSlot_T = { back: HTMLDivElement, icon: HTMLDivElement, debuff: HTMLDivElement, digits: HTMLDivElement, remaining: number };

const TEX_BACK = "L2UI.EtcWndBack.AbnormalBack";
const TEX_DEBUFF = "L2UI_CH3.PlayerStatusWnd.debuff";
const TEX_FRAME = "L2UI_CH3.FrameCtrl.smallbar";

export class NCAbnormalStatusWnd {
    public static getTextures(): string[] { return [TEX_BACK, TEX_DEBUFF, `${TEX_FRAME}1`, `${TEX_FRAME}2`, `${TEX_FRAME}3`, "NWindow.BlackTexture"]; }

    public readonly element: HTMLDivElement;
    protected readonly arrFrame: HTMLDivElement[];
    protected readonly arrSlots: EffectSlot_T[] = [];
    protected readonly slots: HTMLDivElement;
    protected readonly grip: HTMLDivElement;
    protected readonly tooltip = new NCTooltip();
    protected readonly columns: number = 10;
    protected readonly rowHeight: number = 25;
    protected readonly digitFont: DigitFont_T = DigitFont_T.LARGE;
    protected readonly flashSeconds: number = 30;
    protected effects: EffectItem_T[] = [];
    protected secondaryEffects: AbnormalStatus_T[] = [];
    protected shortEffect: EffectItem_T = null;
    protected arrTimerElapsed = [0, 0];
    protected hoveredSlot = -1;
    protected hoveredTooltip: HTMLDivElement = null;
    protected tooltipEffect: AbnormalStatus_T = null;
    protected tooltipTime = -1;
    protected width = 0;
    protected height = 0;

    public constructor(protected readonly layer: NDomLayer) {
        this.element = layer.createWindow(172, 0, 0, 0);
        this.element.hidden = true;
        this.element.classList.add("ndom-opaque");
        this.arrFrame = this.createFrame();
        this.slots = layer.createWindow(0, 0, 0, 0, this.element);
        this.grip = NCFrameCtrl.createGrip(layer, this.element, 0, 0, 12, 0);
        this.element.addEventListener("mousemove", event => {
            const rect = this.element.getBoundingClientRect();

            this.setHoveredSlot(this.getSlotAt(layer.toUI(event.clientX - rect.left), layer.toUI(event.clientY - rect.top)));
        });
        this.element.addEventListener("mouseleave", () => this.setHoveredSlot(-1));
    }

    public isVisible() { return !this.element.hidden; }
    public setVisible(isVisible: boolean) {
        if (!isVisible) this.setHoveredSlot(-1);
        this.element.hidden = !isVisible;
    }
    public placeOnScreen() { }
    public getEffects() { return this.effects; }
    public hasEffects() { return this.effects.length > 0 || this.secondaryEffects.length > 0 || this.shortEffect !== null; }

    public setEffects(effects: AbnormalStatus_T[]) {
        this.effects = effects.map(effect => ({ ...effect, alpha: 255, isFading: true, tooltipTime: effect.duration }));
        void this.loadIcons();
    }

    public setSecondaryEffects(effects: AbnormalStatus_T[]) {
        this.secondaryEffects = effects.slice(0, 10);
        void this.loadIcons();
    }

    public setShortEffect(effect: AbnormalStatus_T) {
        this.shortEffect = effect ? { ...effect, alpha: 255, isFading: true, tooltipTime: effect.duration } : null;
        void this.loadIcons();
    }

    public tick(deltaSeconds: number) {
        const delta = Math.fround(deltaSeconds);

        for (let i = 0; i < 2; i++) {
            const elapsed = this.arrTimerElapsed[i] + delta, period = (i ? 100 : 1000) * timerSecondsPerMillisecond;

            this.arrTimerElapsed[i] = Math.fround(elapsed);

            if (!(elapsed > period)) continue;

            this.arrTimerElapsed[i] = Math.fround(elapsed - period);
            this.onTimer(i ? 233 : 249);
        }
    }

    protected onTimer(id: number) {
        const count = this.effects.length, strings = this.layer.getManager().strings;

        for (let i = 0; i < count + (this.shortEffect ? 1 : 0); i++) {
            const effect = i < count ? this.effects[i] : this.shortEffect;

            if (id === 249) {
                if (effect.duration <= 0) continue;

                effect.duration--;

                const skill = strings.skillInfos[`${effect.id}:${effect.level}`];

                effect.tooltipTime = skill && skill.isDebuff ? -1 : effect.duration;
            } else if (effect.duration >= 0 && effect.duration <= this.flashSeconds) {
                if (i < count) {
                    if (effect.alpha < 0) { effect.alpha = 0; effect.isFading = false; }
                    else if (effect.alpha > 255) { effect.alpha = 255; effect.isFading = true; }
                } else {
                    if (effect.alpha === 0) effect.isFading = false;
                    if (effect.alpha === 255) effect.isFading = true;
                }

                effect.alpha += effect.isFading ? -25 : 25;

                if (effect.alpha < 0) { effect.alpha = 0; effect.isFading = false; }
                else if (effect.alpha > 255) { effect.alpha = 255; effect.isFading = true; }
            }
        }

        this.update();
    }

    protected updateLayout() {
        const count = this.effects.length;
        const secondaryCount = this.secondaryEffects.length + (this.shortEffect ? 1 : 0);
        const rows = Math.ceil(Math.min(count, 30) / 10);
        const H = secondaryCount ? 26 + rows * 25 : count ? 1 + rows * 25 : 0, layer = this.layer;

        this.width = count > 10 ? 272 : count || secondaryCount ? 12 + Math.max(count, secondaryCount) * 26 : 0;
        this.height = H;
        this.element.style.width = `${this.width}px`;
        this.element.style.height = `${H}px`;
        layer.place(this.grip, 0, 0, 12, H);
        this.paintFrame(H);
    }

    protected createFrame() { return [1, 2, 3].map(index => this.layer.tile(this.element, 0, 0, 12, 8, 0, 0, 12, 8, `${TEX_FRAME}${index}`)); }

    protected paintFrame(H: number) {
        const layer = this.layer;

        layer.placeTile(this.arrFrame[0], 0, 0, H ? 12 : 0, 8, 0, 0, 12, 8, `${TEX_FRAME}1`);
        layer.placeTile(this.arrFrame[1], 0, 8, 12, H - 16, 0, 0, 12, 8, `${TEX_FRAME}2`);
        layer.placeTile(this.arrFrame[2], 0, H - 8, H ? 12 : 0, 8, 0, 0, 12, 8, `${TEX_FRAME}3`);
    }

    protected getIcon(effect: AbnormalStatus_T) {
        const skill = this.layer.getManager().strings.skillInfos[`${effect.id}:${effect.level}`];

        return skill && skill.icon || "NWindow.BlackTexture";
    }

    protected async loadIcons() {
        await this.layer.loadTextures([...new Set([...this.effects.slice(0, this.getNormalCount()), ...this.secondaryEffects, ...(this.shortEffect ? [this.shortEffect] : [])].map(effect => this.getIcon(effect)))]);
        this.updateLayout();
        this.update();
    }

    protected getSlotAt(x: number, y: number): number {
        x -= 12;
        if (x < 0 || x > 270 || y < 0 || y > 108) return -1;

        const slot = Math.trunc(y / 27) * 10 + Math.trunc(x / 27);

        const secondaryStart = Math.ceil(Math.min(this.effects.length, 30) / 10) * 10;

        return slot < Math.min(this.effects.length, 30) || slot >= secondaryStart && slot < secondaryStart + this.secondaryEffects.length + (this.shortEffect ? 1 : 0) ? slot : -1;
    }

    protected getNormalCount() { return Math.min(this.effects.length, 30); }
    protected getSlotX(column: number) { return 13 + column * 26; }
    protected getSlotY(row: number) { return 1 + row * this.rowHeight; }
    protected get slotBackground(): string { return TEX_BACK; }
    protected get debuffTexture(): string { return TEX_DEBUFF; }

    protected getTooltipOffset(column: number, row: number): [number, number] { return [this.getSlotX(column), this.getSlotY(row)]; }

    protected setHoveredSlot(slot: number) {
        if (slot === this.hoveredSlot) return;

        this.hoveredSlot = slot;
        this.updateTooltip();
    }

    protected getSlot(index: number) {
        const layer = this.layer;

        while (this.arrSlots.length <= index) {
            const back = this.slotBackground ? layer.tile(this.slots, 0, 0, 26, 26, 0, 0, 26, 26, this.slotBackground) : null;
            const icon = layer.tile(this.slots, 0, 0, 24, 24, 0, 0, 32, 32, this.slotBackground || "NWindow.BlackTexture");
            const debuff = this.debuffTexture ? layer.tile(this.slots, 0, 0, 24, 24, 0, 0, 26, 26, this.debuffTexture) : null;

            this.arrSlots.push({ back, icon, debuff, digits: layer.digits(this.slots, "", NWindowStyle.COOLDOWN_DIGIT_COLOR, this.digitFont, 0, 0), remaining: -1 });
        }

        return this.arrSlots[index];
    }

    protected paintSlot(index: number, x: number, y: number, effect: AbnormalStatus_T, alpha: number, isDebuff: boolean, remaining: number) {
        const slot = this.getSlot(index);
        const layer = this.layer;
        const showDigits = !isDebuff && remaining >= 0 && remaining < 60;
        const icon = this.getIcon(effect);

        slot.icon.hidden = !layer.hasTexture(icon);
        if (slot.back) {
            slot.back.hidden = false;
            layer.place(slot.back, x - 1, y - 1);
        }
        if (!slot.icon.hidden) {
            layer.place(slot.icon, x, y);
            layer.setTile(slot.icon, 24, 24, 0, 0, 32, 32, icon);
            layer.setAlpha(slot.icon, alpha);
        }
        if (slot.debuff) {
            slot.debuff.hidden = !isDebuff;
            if (isDebuff) {
                layer.place(slot.debuff, x, y);
                layer.setAlpha(slot.debuff, alpha);
            }
        }
        slot.digits.hidden = !showDigits;
        if (showDigits && effect === this.shortEffect) { // C4 0x1010e9b1
            layer.renderDigits(slot.digits, String(remaining), NWindowStyle.DEFAULT_COLOR, DigitFont_T.NORMAL);
            layer.place(slot.digits, x + 12 - Math.trunc(layer.measureText(String(remaining)) / 2), y + 8);
            slot.remaining = -1;
        } else if (showDigits) {
            if (slot.remaining !== remaining) {
                layer.renderDigits(slot.digits, String(remaining), NWindowStyle.COOLDOWN_DIGIT_COLOR, this.digitFont);
                slot.remaining = remaining;
            }
            layer.place(slot.digits, x + (remaining < 10 ? 7 : 2), y + 10);
        }
    }

    protected update() { // NCAbnormalStatusWnd: NWindow RVA 0x10e560 layout, 0x10eef0 countdown and flashing.
        const strings = this.layer.getManager().strings, secondaryRow = Math.ceil(this.getNormalCount() / this.columns);
        let index = 0;

        for (let i = 0; i < this.getNormalCount(); i++) {
            const effect = this.effects[i], skill = strings.skillInfos[`${effect.id}:${effect.level}`], row = Math.floor(i / this.columns);

            this.paintSlot(index++, this.getSlotX(i % this.columns), this.getSlotY(row), effect, effect.alpha, !!(skill && skill.isDebuff), effect.duration);
        }

        if (this.shortEffect) {
            const effect = this.shortEffect, skill = strings.skillInfos[`${effect.id}:${effect.level}`];
            const isDebuff = !!(skill && skill.isDebuff);

            this.paintSlot(index++, this.getSlotX(0), this.getSlotY(secondaryRow), effect, effect.alpha, false, isDebuff ? -1 : effect.duration);
        }

        this.secondaryEffects.forEach((effect, i) => this.paintSlot(index++, this.getSlotX(i + (this.shortEffect ? 1 : 0)), this.getSlotY(secondaryRow), effect, 255, false, -1));

        for (let i = index; i < this.arrSlots.length; i++) {
            const slot = this.arrSlots[i];

            if (slot.back) slot.back.hidden = true;
            if (slot.debuff) slot.debuff.hidden = true;
            slot.icon.hidden = slot.digits.hidden = true;
        }

        this.updateTooltip();
    }

    protected updateTooltip() {
        const secondaryRow = Math.ceil(this.getNormalCount() / this.columns), extraSlot = this.hoveredSlot - secondaryRow * this.columns;
        const isShort = this.shortEffect && extraSlot === 0, isSecondary = extraSlot >= (this.shortEffect ? 1 : 0);
        const effect = this.hoveredSlot < 0 ? null : isShort ? this.shortEffect : isSecondary ? this.secondaryEffects[extraSlot - (this.shortEffect ? 1 : 0)] : this.effects[this.hoveredSlot];
        const time = !effect || isSecondary ? -1 : (effect as EffectItem_T).tooltipTime;

        if (effect !== this.tooltipEffect || time !== this.tooltipTime) {
            if (this.hoveredTooltip) this.hoveredTooltip.remove();
            this.hoveredTooltip = null;
            this.tooltipEffect = effect;
            this.tooltipTime = time;
        }

        if (!effect) return;

        const row = isShort || isSecondary ? secondaryRow : Math.floor(this.hoveredSlot / this.columns);
        const [x, y] = this.getTooltipOffset(isShort || isSecondary ? extraSlot : this.hoveredSlot % this.columns, row);

        const left = parseFloat(this.element.style.left) + x, top = parseFloat(this.element.style.top) + y;

        if (this.hoveredTooltip) this.tooltip.placeDOM(this.layer, this.hoveredTooltip, left, top);
        else this.hoveredTooltip = this.tooltip.createDOM(this.layer, this.element, left, top, NCTooltip.abnormal(this.layer.getManager().strings, effect.id, effect.level, time, isSecondary));
    }
}

export default NCAbnormalStatusWnd;
