import type NDomLayer from "./ndom";
import { EventMatchMessage_T } from "@chronicle/network/game-packets";
import NWindowStyle from "./nwindow-style";
import { FontType_T } from "./nwindow-canvas";

const PREFIX = "L2UI_CH3.BroadcastObs.";
const WIDTH = 720;

export class EventMatchMessageWnd { // NCBroadcastObserverGMMsgWnd and SpecialMsgWnd belong to no UI state: C4 0x1006cae0
    public static getTextures(): string[] {
        return [...[1, 2, 3].flatMap(i => [`br_msg1_back${i}`, `br_msg2_back${i}`]), ...Array.from({ length: 5 }, (_, i) => `br_msg1_count${i + 1}`), "br_msg1_gameover", "br_msg1_finish", "br_msg1_start"].map(name => PREFIX + name);
    }

    public readonly text: HTMLDivElement;
    public readonly special: HTMLDivElement;
    protected textUntil = 0;
    protected specialUntil = 0;

    public constructor(protected readonly layer: NDomLayer) {
        this.text = this.createPanel("event-match-text", 88);
        this.special = this.createPanel("event-match-special", 320);
    }

    protected createPanel(name: string, height: number): HTMLDivElement {
        const panel = this.layer.createWindow(0, 0, WIDTH, height);

        panel.dataset.window = name;
        panel.style.pointerEvents = "none";
        panel.style.overflow = "hidden";
        panel.hidden = true;
        panel.setAttribute("role", "status");
        return panel;
    }

    public placeOnScreen(width: number, height: number): void {
        const x = Math.trunc((width - WIDTH) / 2);

        this.layer.place(this.text, x, this.getTextY(height));
        this.layer.place(this.special, x, 390);
    }

    protected getTextY(height: number): number { return Math.trunc(height / 2) + 100; }
    protected getDuration(type: EventMatchMessage_T): number { return type === EventMatchMessage_T.STATIC_START ? 1000 : 5000; } // C4 0x1012c7d0

    public show(type: EventMatchMessage_T, message: string): void {
        const { layer } = this, until = performance.now() + this.getDuration(type);

        if (type === EventMatchMessage_T.STRING) {
            this.drawBack(this.text, "br_msg2_back", 128);
            layer.text(this.text, message, NWindowStyle.DEFAULT_COLOR, FontType_T.LARGE, Math.trunc((WIDTH - layer.measureText(message, FontType_T.LARGE)) / 2), 36);
            this.textUntil = until;
            this.text.hidden = false;
            return;
        }
        const isCount = type >= EventMatchMessage_T.STATIC_1, width = isCount ? 256 : 512, height = type === EventMatchMessage_T.STATIC_START ? 512 : 256;
        const name = type === EventMatchMessage_T.STATIC_FINISH ? "finish" : type === EventMatchMessage_T.STATIC_START ? "start" : type === EventMatchMessage_T.STATIC_GAME_OVER ? "gameover" : `count${type - EventMatchMessage_T.STATIC_1 + 1}`;

        this.drawBack(this.special, "br_msg1_back", 512);
        layer.tile(this.special, Math.trunc((WIDTH - width) / 2), 32, width, height, 0, 0, width, height, `${PREFIX}br_msg1_${name}`);
        this.specialUntil = until;
        this.special.hidden = false;
    }

    protected drawBack(panel: HTMLDivElement, name: string, height: number): void {
        panel.replaceChildren();
        [32, WIDTH - 64, 32].forEach((size, i) => this.layer.tile(panel, [0, 32, WIDTH - 32][i], 0, size, height, 0, 0, 32, height, `${PREFIX}${name}${i + 1}`));
    }

    public tick(): void {
        const now = performance.now();

        if (now >= this.textUntil) this.text.hidden = true;
        if (now >= this.specialUntil) this.special.hidden = true;
    }

    public hide(): void { this.text.hidden = this.special.hidden = true; }
}

export default EventMatchMessageWnd;
