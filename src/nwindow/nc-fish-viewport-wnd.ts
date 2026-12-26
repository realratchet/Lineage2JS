import NDomLayer from "./ndom";
import { DigitFont_T, FontType_T } from "./nwindow-canvas";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { FishingMode_T, FishingLureType_T, FishingAnimation_T } from "@chronicle/network/game-packets";

const effectFlashEnd = Math.fround(.04);
const effectFadeStart = Math.fround(.05);
const effectFadeChange = Math.fround(.08);
const effectFadeEnd = Math.fround(.095);
const hintFirstEnd = Math.fround(.1);
const hintSecondStart = Math.fround(.2);
const hintSecondEnd = Math.fround(.3);
const hintLastStart = Math.fround(.4);

const TEX_BACK = "L2UI_CH3.FishingWnd.fishing_back";
const TEX_CLOCK = "L2UI_CH3.FishingWnd.fishing_clockicon";
const TEX_BAR = "L2UI_CH3.FishingWnd.fishing_bar1";
const TEX_BAR_BACK = "L2UI_CH3.FishingWnd.fishing_bar2";
const TEX_EFFECT = "L2UI_CH3.FishingWnd.fishing_effect";
const TEX_HINT = ["Icon.skill_i.skill1313", "Icon.skill_i.skill1314"];
const TEX_FRAME = ["FrameBackLeft", "FrameBackMid", "FrameBackRight"].map(name => `L2UI_CH3.FrameCtrl.${name}`);

type MessageFormatter_T = (id: number, ...params: string[]) => string;

export class NCFishViewportWnd {
    public static getTextures() { return [TEX_BACK, TEX_CLOCK, TEX_BAR, TEX_BAR_BACK, TEX_EFFECT, ...TEX_HINT, ...TEX_FRAME]; }
    public readonly element: HTMLDivElement;
    protected readonly viewport: HTMLCanvasElement;
    protected readonly hud: HTMLDivElement;
    protected maxHp = 0;
    protected hp = 0;
    protected maxTime = 0;
    protected time = 0;
    protected hasCombatUI = false;
    protected effectAlpha = 0;
    protected effectActive = false;
    protected effectTime = 0;
    protected endDelay = 0;
    protected message = "";
    protected delta = 0;
    protected messageFade = 0;
    protected redMessage = false;
    protected hintsEnabled = false;
    protected hintPhase = 0;
    protected lureType: FishingLureType_T = FishingLureType_T.Beginner;
    protected mode = FishingMode_T.Exhausted;

    public constructor(protected readonly layer: NDomLayer, protected readonly formatSystemMessage: MessageFormatter_T) {
        this.element = layer.createWindow(100, 100, 256, 276);
        this.element.hidden = true;
        this.element.style.overflow = "hidden";
        this.element.setAttribute("role", "dialog");
        this.element.setAttribute("aria-label", layer.getManager().getSysString(SysString_T.Fishing));
        layer.tile(this.element, 0, 20, 256, 256, 0, 0, 256, 256, TEX_BACK);

        this.viewport = document.createElement("canvas");
        this.viewport.width = 252;
        this.viewport.height = 254;
        this.viewport.className = "ndom-absolute";
        this.viewport.style.pointerEvents = "none";
        layer.place(this.viewport, 2, 20, 252, 254);
        this.element.appendChild(this.viewport);
        this.hud = layer.createWindow(0, 0, 256, 276, this.element);
        this.hud.style.overflow = "hidden";
        this.hud.style.pointerEvents = "none";

        const frame = layer.createWindow(0, 0, 256, 20, this.element);
        layer.tile(frame, 0, 0, 16, 20, 0, 0, 16, 20, TEX_FRAME[0]);
        layer.tile(frame, 16, 0, 224, 20, 0, 0, 32, 20, TEX_FRAME[1]);
        layer.tile(frame, 240, 0, 16, 20, 0, 0, 16, 20, TEX_FRAME[2]);
        const height = layer.getManager().canvas.getLineHeight(FontType_T.SMALL);
        layer.text(frame, layer.getManager().getSysString(SysString_T.Fishing), NWindowStyle.WINDOW_TITLE_COLOR, FontType_T.SMALL, 20, 12 - Math.trunc(height / 2));
        frame.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            layer.dragWindow(this.element, event);
        });
    }

    public getViewportCanvas() { return this.viewport; }
    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) { this.element.hidden = !visible; }
    public placeOnScreen(_width: number, _height: number) {}

    public reset() {
        this.maxHp = this.hp = this.maxTime = this.time = 0;
        this.hasCombatUI = this.effectActive = this.redMessage = this.hintsEnabled = false;
        this.effectAlpha = this.effectTime = this.endDelay = this.delta = this.messageFade = this.hintPhase = 0;
        this.lureType = FishingLureType_T.Beginner;
        this.mode = FishingMode_T.Exhausted;
        this.message = "";
        this.paint();
    }

    public start() { this.reset(); this.setVisible(true); }

    public init(maxHp: number, time: number, lureType: FishingLureType_T) {
        this.maxHp = this.hp = maxHp;
        this.maxTime = this.time = time;
        this.lureType = lureType;
        this.mode = FishingMode_T.Exhausted;
        this.hintPhase = this.delta = this.messageFade = 0;
        this.hasCombatUI = this.hintsEnabled = this.redMessage = false;
        this.message = "";
        this.paint();
    }

    protected setMessage(id: SysString_T | SystemMessage_T, delta: number, penalty = 0) {
        this.message = penalty > 0 ? this.formatSystemMessage(id, String(penalty)) : this.layer.getManager().getSysString(id as SysString_T);
        this.delta = delta;
        this.redMessage = penalty > 0 || delta > 0;
        this.messageFade = 2;
    }

    protected startEffect() { this.effectActive = true; this.effectAlpha = 255; this.effectTime = 0; }

    public update(hp: number, time: number, goodUse: boolean, mode: FishingMode_T, animation: FishingAnimation_T, penalty: number) {
        const delta = (hp - this.hp) | 0;

        if (mode !== this.mode) { this.mode = mode; this.hintPhase = 0; }
        if (animation !== FishingAnimation_T.Caught) { this.hp = hp; this.time = time; }
        if (!this.hasCombatUI && ((this.maxTime - this.time) | 0) === 3) {
            this.hasCombatUI = true;
            if (this.lureType === FishingLureType_T.Beginner) this.hintsEnabled = true;
        }
        if (animation === FishingAnimation_T.Bite) this.setMessage(SysString_T.FishTookBait, 0);
        else if (animation === FishingAnimation_T.Caught) { this.hintsEnabled = false; this.setMessage(SysString_T.FishingSuccessful, 0); }
        if (this.hasCombatUI) {
            if (goodUse) this.startEffect();
            if (animation === FishingAnimation_T.Pumping || animation === FishingAnimation_T.Reeling) {
                if (delta < 0) this.setMessage(
                    penalty > 0 ? animation === FishingAnimation_T.Pumping ? SystemMessage_T.PumpingMasteryPenalty : SystemMessage_T.ReelingMasteryPenalty : animation === FishingAnimation_T.Pumping ? SysString_T.PumpingSuccessful : SysString_T.ReelingSuccessful,
                    delta,
                    penalty
                );
                else this.setMessage(animation === FishingAnimation_T.Pumping ? SysString_T.PumpingFailed : SysString_T.ReelingFailed, delta);
            }
        }
        this.paint();
    }

    public end(isWin: boolean) {
        if (!isWin) { this.setVisible(false); return; }

        this.endDelay = 2;
        if (this.hasCombatUI) this.startEffect();
        this.update(0, 0, false, FishingMode_T.Exhausted, FishingAnimation_T.Caught, 0);
    }

    public tick(deltaSeconds: number) {
        const dt = Math.fround(deltaSeconds);

        if (this.effectActive) {
            const t = this.effectTime = Math.fround(this.effectTime + dt);

            if (t <= effectFlashEnd) this.effectAlpha = 255;
            else if (t <= effectFadeChange) this.effectAlpha = 0;
            else if (t <= effectFadeEnd) this.effectAlpha = Math.trunc(255 - (t - effectFadeStart) * 10000);
            else if (t <= hintSecondStart) this.effectAlpha = Math.trunc(105 - (t - effectFadeChange) * 500);
            else { this.effectActive = false; this.effectTime = this.effectAlpha = 0; }
        }
        if (this.hintsEnabled) this.hintPhase = Math.fround(this.hintPhase + dt);
        if (this.messageFade > 0) this.messageFade = Math.max(0, Math.fround(this.messageFade - dt));
        if (this.endDelay > 0) {
            this.endDelay = Math.fround(this.endDelay - dt);
            if (this.endDelay <= 0) this.setVisible(false);
        }
        if (this.isVisible()) this.paint();
    }

    protected paintTile(path: string, x: number, y: number, width: number, height: number, sourceWidth: number, sourceHeight: number, alpha = 255) {
        if (!this.layer.hasTexture(path) || width <= 0 || height <= 0) return;

        this.layer.setAlpha(this.layer.tile(this.hud, x, y, width, height, 0, 0, sourceWidth, sourceHeight, path), alpha & 255);
    }

    protected getBarTexture() { return TEX_BAR; }

    protected paint() {
        const layer = this.layer, canvas = layer.getManager().canvas, hud = this.hud;

        hud.replaceChildren();
        const alpha = this.messageFade >= 1 ? 255 : Math.trunc(this.messageFade * 255);
        const color = NWindowStyle.DEFAULT_COLOR & 0xffffff;
        layer.text(hud, this.message, ((alpha << 24) | (this.redMessage ? (NWindowStyle.RED_COLOR & 0xffffff) : color)) >>> 0, FontType_T.SMALL, 13, 256);
        if (this.delta) layer.text(hud, String(this.delta), ((alpha << 24) | (this.delta > 0 ? (NWindowStyle.RED_COLOR & 0xffffff) : color)) >>> 0, FontType_T.SMALL, 242 - canvas.measureText(String(this.delta)), 256);
        if (this.hasCombatUI) {
            this.paintTile(TEX_CLOCK, 110, 215, 12, 16, 12, 16);
            layer.digits(hud, String(this.time), NWindowStyle.DEFAULT_COLOR, DigitFont_T.LARGE, 125, 216);
            if (this.maxHp !== 0) {
                const filled = Math.trunc(Math.imul(this.hp, 115) / this.maxHp);
                this.paintTile(this.getBarTexture(), 13, 236, filled, 11, 8, 11);
                this.paintTile(TEX_BAR_BACK, 13 + filled, 236, 230 - filled, 11, 8, 11);
            }
            if (this.effectActive) this.paintTile(TEX_EFFECT, -22, 221, 297, 41, 297, 41, this.effectAlpha);
        }
        const phase = this.hintPhase;
        if (this.hintsEnabled && (phase >= 0 && phase < hintFirstEnd || phase >= hintSecondStart && phase < hintSecondEnd || phase >= hintLastStart)) {
            this.paintTile(TEX_HINT[this.mode === FishingMode_T.Exhausted ? 0 : 1], 13, 33, 32, 32, 32, 32);
            layer.wrappedText(hud, 53, 33, NWindowStyle.FISHING_STATUS_COLOR, layer.getManager().getSystemMessage(this.mode === FishingMode_T.Exhausted ? SystemMessage_T.FishExhausted : SystemMessage_T.FishResisting), 193);
        }
    }
}

export default NCFishViewportWnd;
