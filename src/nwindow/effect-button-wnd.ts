import NDomLayer, { type NDomButton_T } from "./ndom";

const TEX_PATH = "L2UI_ch3.ConsoleBtn.";
const TEX_GLOW1 = "L2UI_ch3.etc.glowbtn1";
const TEX_GLOW2 = "L2UI_ch3.etc.glowbtn2";
const arrNames = ["TutorialBtn", "QuestBtn", "MailBtn"];

export enum EffectButton_T { Tutorial, Quest, Mail }

export class NCEffectButtonWnd {
    public static getTextures() { return [...arrNames.flatMap(name => [name, `${name}_down`, `${name}_light`].map(texture => TEX_PATH + texture)), TEX_GLOW1, TEX_GLOW2]; }

    public readonly element: NDomButton_T;
    public onPress: (id: number) => void = null;
    protected readonly glow1: HTMLDivElement;
    protected readonly glow2: HTMLDivElement;
    protected readonly texture: string;
    protected readonly offset: number;
    protected id = 0;
    protected chatTop = NaN;
    protected offsetX = 0;
    protected elapsed = 0;
    protected isLight = false;
    protected isActive = false;

    public constructor(protected readonly layer: NDomLayer, type: EffectButton_T) {
        this.texture = TEX_PATH + arrNames[type];
        this.offset = 5 + type * 37;
        this.element = layer.button(layer.root, this.offset, 0, 32, 32, this.texture, `${this.texture}_down`, this.texture, null, () => {
            this.hide();
            if (this.onPress) this.onPress(this.id);
        });
        this.element.style.overflow = "visible";
        this.element.classList.add("ndom-opaque"); // NCConsole 0x100625ee, 0x1006268e, 0x1006272e style 0x80002
        this.element.setAttribute("aria-label", ["Tutorial", "Quest", "Mail"][type]);
        this.element.hidden = true;
        this.glow1 = layer.tile(this.element, -48, -48, 128, 128, 0, 0, 128, 128, TEX_GLOW1);
        this.glow2 = layer.tile(this.element, -16, -16, 64, 64, 0, 0, 128, 128, TEX_GLOW2);
        for (const glow of [this.glow1, this.glow2]) {
            glow.hidden = true;
            glow.style.pointerEvents = "none";
        }
    }

    public placeOnScreen(_screenWidth: number, screenHeight: number) { this.setAnchor(screenHeight - 187); }
    public setAnchor(chatTop: number, offsetX = 0) {
        if (chatTop === this.chatTop && offsetX === this.offsetX) return;
        this.chatTop = chatTop;
        this.offsetX = offsetX;
        this.layer.place(this.element, offsetX + this.offset, Math.max(0, chatTop - 37));
    }

    public show(id: number, chatTop: number, offsetX = 0) {
        this.id = id;
        this.isActive = true;
        this.elapsed = 0;
        this.setLight(false);
        this.setAnchor(chatTop, offsetX);
        this.element.hidden = false;
        this.layer.activate(this.element);
        this.updateEffect();
    }

    public tick(deltaMs: number) {
        if (this.element.hidden) return;

        this.elapsed += deltaMs;
        this.updateEffect();
    }

    protected updateEffect() { // NCEffectButton OnTimer C4 0x10002120, OnPaint 0x10002700
        const tick = Math.trunc(this.elapsed / 10);
        const alpha = tick <= 18 ? Math.min(255, tick * 15) : Math.max(0, 255 - (tick - 18) * 15);
        const isGlowing = tick < 36;

        this.glow1.hidden = this.glow2.hidden = !isGlowing;
        if (isGlowing) {
            const size = Math.trunc(1.28 * (50 + Math.trunc(this.elapsed / 50) * 5));

            this.layer.setAlpha(this.glow1, alpha);
            this.layer.setAlpha(this.glow2, alpha);
            this.layer.placeTile(this.glow2, 16 - Math.trunc(size / 2), 16 - Math.trunc(size / 2), size, size, 0, 0, 128, 128, TEX_GLOW2);
        }
        this.setLight(!isGlowing && Math.trunc(this.elapsed / 500) % 2 !== 0);
    }

    protected setLight(isLight: boolean) {
        if (isLight === this.isLight) return;
        this.isLight = isLight;
        const texture = isLight ? `${this.texture}_light` : this.texture;

        this.element.setTextures(texture, `${this.texture}_down`, texture);
    }

    public isVisible() { return !this.element.hidden; }
    public hide() { this.isActive = false; this.element.hidden = true; }
    public setVisible(isVisible: boolean) { this.element.hidden = !isVisible || !this.isActive; }
}

export default NCEffectButtonWnd;
