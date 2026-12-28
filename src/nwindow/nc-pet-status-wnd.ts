import NCStatusWnd from "@chronicle/nwindow/nc-status-wnd";
import type NDomLayer from "./ndom";
import type { NDomButton_T } from "./ndom";
import { PetStatusType_T, type PetStatus_T, type AbnormalStatus_T } from "@chronicle/network/game-packets";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { PET_STATUS_LAYOUT } from "@chronicle/nwindow/window-layout";
import { minChronicle } from "../chronicle-range";

const TEX_BACK = "L2UI_CH3.SmallWnd.smallwindow_back";
export const arrBars = ["HPBAR", "MPBAR", "FATIGUEBAR"].map(name => `L2UI_CH3.SmallWnd.${name}`);
const TEX_BUTTON = "L2UI_CH3.Etc.pet_button";
const HEIGHT = PET_STATUS_LAYOUT.height;

export class NCPetStatusWnd extends NCStatusWnd {
    public static getTextures(): string[] {
        return [...NCStatusWnd.getTextures(), `${TEX_BACK}1`, `${TEX_BACK}2`, `${TEX_BACK}3_ex`, TEX_BUTTON, `${TEX_BUTTON}_down`, `?${TEX_BUTTON}_over`, ...arrBars, ...arrBars.map(path => `${path}_BACK`)];
    }

    public onTargetAction: (objectId: number, shift: boolean) => void = null;
    protected readonly arrBarBacks: HTMLDivElement[];
    protected readonly arrBarFills: HTMLDivElement[];
    protected readonly effects: HTMLDivElement;
    protected readonly button: NDomButton_T;
    protected info: PetStatus_T = null;
    protected arrEffects: AbnormalStatus_T[] = [];
    protected areEffectsVisible = false;
    protected gaugeMaximum = 10000;
    protected gaugeElapsed = 0;
    protected isGaugePaused = true;
    protected isGaugeInitialized = false;

    public constructor(layer: NDomLayer, protected readonly statusType = PetStatusType_T.Pet) {
        super(layer, statusType === PetStatusType_T.Summon ? "SummonedStatusWnd" : "PetStatusWnd", PET_STATUS_LAYOUT.position[0], PET_STATUS_LAYOUT.position[1], HEIGHT);

        this.element.classList.remove("ndom-opaque"); // C4 style 0x5002
        this.arrBarBacks = this.createBars("_BACK");
        this.arrBarFills = this.createBars("");
        this.effects = layer.createWindow(0, 0, 0, 0, this.element);
        this.effects.style.pointerEvents = "none";
        this.button = this.createEffectButton();
        this.element.addEventListener("mousedown", event => {
            const target = event.target as Node;

            if (event.button !== 0 || event.detail > 1 || this.button?.contains(target) || this.grip.contains(target) || this.sizeCtrl?.contains(target) || !this.info || this.info.objectId <= 0) return;
            if (layer.toUI(event.clientX) - layer.toUI(this.element.getBoundingClientRect().left) <= 13) return;

            if (this.onTargetAction) this.onTargetAction(this.info.objectId, event.shiftKey);
        });
        this.update();
    }

    protected createBars(suffix: string) { return arrBars.map(texture => this.layer.tile(this.element, 16, 0, 0, 5, 0, 0, 8, 6, `${texture}${suffix}`)); }

    protected createEffectButton() {
        const layer = this.layer, button = layer.button(this.element, 1, 6, 11, 13, TEX_BUTTON, `${TEX_BUTTON}_down`, null, null, () => this.toggleEffectIcons());

        layer.tooltip(this.element, button, layer.getManager().getSysString(SysString_T.IndicatorOfTheAbnormalStateOfAPartyMember), 0);
        button.addEventListener("mousedown", event => { if (event.detail > 1) event.stopImmediatePropagation(); }, true);
        this.createSizeCtrl();
        return button;
    }

    @minChronicle("C3")
    public placeOnScreen() { this.restoreWidth(); }

    public toggleEffectIcons() {
        this.areEffectsVisible = !this.areEffectsVisible;
        this.update();
    }

    public setInfo(info: PetStatus_T) {
        this.info = info;
        this.update();
    }

    public setVisible(visible: boolean) {
        super.setVisible(visible);
        if (visible && (!this.info || this.info.objectId === -1 || this.info.statusType !== this.statusType)) super.setVisible(false);
    }

    public showStatus() {
        if (this.isVisible()) return;

        this.setVisible(!!this.info && this.info.objectId !== -1 && this.info.statusType === this.statusType);
        this.setEffects([]);
    }

    @minChronicle("C3")
    public setEffects(effects: AbnormalStatus_T[]) {
        this.arrEffects = effects;
        void this.loadIcons();
    }

    protected getIcon(id: number) {
        const skill = this.layer.getManager().strings.skillInfos[`${id}:1`];

        return skill && skill.icon;
    }

    protected async loadIcons() {
        await this.layer.loadTextures([...new Set(this.arrEffects.slice(0, 20).map(effect => this.getIcon(effect.id)).filter(Boolean))]);
        this.update();
    }

    public setRemainTime(maximum: number, remaining: number) {
        if (!this.isGaugeInitialized) {
            this.setEffects([]);
            this.isGaugeInitialized = true;
            this.gaugeMaximum = maximum >>> 0;
            this.isGaugePaused = false;
        } else this.gaugeElapsed = (this.gaugeMaximum - remaining) >>> 0;

        this.update();
    }

    public resetGauge() {
        this.isGaugePaused = true;
        this.gaugeElapsed = 0;
        this.isGaugeInitialized = false;
        this.update();
    }

    public tick(deltaTime: number) {
        if (this.isGaugePaused || !this.isVisible() || !this.info || this.statusType !== PetStatusType_T.Summon) return;

        this.gaugeElapsed = (this.gaugeElapsed + Math.trunc(Math.fround(deltaTime / 1000) * 1000)) >>> 0;
        if (this.gaugeElapsed >= this.gaugeMaximum) {
            this.gaugeElapsed = this.gaugeMaximum;
            this.isGaugePaused = true;
        }

        this.updateGauge();
    }

    protected getBarWidth() { return this.width - 22; }

    @minChronicle("C1")
    protected updateGauge() {
        const barWidth = this.getBarWidth();

        if (!this.info || this.statusType !== PetStatusType_T.Summon) return;
        if (!this.gaugeMaximum) throw new Error(`Invalid summon gauge maximum ${this.gaugeMaximum}.`);

        const fill = (barWidth - Math.trunc((Math.imul(this.gaugeElapsed, barWidth) >>> 0) / this.gaugeMaximum)) | 0;

        this.drawGauge(barWidth, fill);
    }

    protected drawGauge(barWidth: number, fill: number) {
        this.layer.placeTile(this.arrBarBacks[2], 16, 33, barWidth, 6, 0, 0, barWidth, 6, `${arrBars[2]}_BACK`);
        this.layer.placeTile(this.arrBarFills[2], 16, 33, fill, 6, 0, 0, barWidth, 6, arrBars[2]);
    }

    protected getFill(current: number, maximum: number, barWidth: number) {
        if (!maximum) throw new Error(`Invalid pet status bar maximum ${maximum}.`); // NWindow 0x1010f930/0x1010f950/0x1010f975 leave zero-maximum widths undefined.

        return Math.trunc(Math.imul(current, barWidth) / maximum);
    }

    protected update() {
        const layer = this.layer, width = this.width, barWidth = this.getBarWidth(), info = this.info;

        this.layoutFrame(HEIGHT, [`${TEX_BACK}1`, `${TEX_BACK}2`, `${TEX_BACK}3_ex`], HEIGHT);
        this.setName(info ? info.name || "" : "", NWindowStyle.DEFAULT_COLOR, 12, 6, width - 12, true); // C4 0x1010f99a
        this.effects.replaceChildren();

        for (let i = 0; i < 3; i++) {
            const isShown = !!info && info.statusType === this.statusType && i < (this.statusType === PetStatusType_T.Summon ? 2 : 3);

            this.arrBarBacks[i].hidden = this.arrBarFills[i].hidden = !isShown;
            if (!isShown) continue;

            const current = i === 0 ? info.curHp : i === 1 ? info.curMp : info.curFood;
            const maximum = i === 0 ? info.maxHp : i === 1 ? info.maxMp : info.maxFood;

            const fill = this.getFill(current, maximum, barWidth), y = 19 + i * 7;

            layer.placeTile(this.arrBarBacks[i], 16, y, barWidth, 5, 0, 0, 8, 6, `${arrBars[i]}_BACK`);
            layer.placeTile(this.arrBarFills[i], 16, y, fill, this.statusType === PetStatusType_T.Summon ? 5 : 6, 0, 0, 8, 6, arrBars[i]);
        }

        this.updateGauge();

        if (info && this.areEffectsVisible) this.drawEffects(Math.min(20, this.arrEffects.length), width + 1);
    }

    protected drawEffects(count: number, x: number) {
        const layer = this.layer;

        for (let i = 0; i < count; i++) {
            const icon = this.getIcon(this.arrEffects[i].id), texture = icon && layer.hasTexture(icon) && layer.getManager().canvas.getTexture(icon);

            if (texture) layer.tile(this.effects, x + i % 10 * 16, 5 + Math.trunc(i / 10) * 16, 16, 16, 0, 0, texture.width, texture.height, icon);
        }
    }
}

export default NCPetStatusWnd;
