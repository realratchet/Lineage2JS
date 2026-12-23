import type NDomLayer from "./ndom";
import type { EventMatchPlayer_T, EventMatchState_T } from "../network/network-event-match";
import { EventMatchMessage_T } from "../network/game-packets";
import NWindowStyle from "./nwindow-style";
import { FontType_T } from "./nwindow-canvas";

const PREFIX = "L2UI_CH3.BroadcastObs.";
const BAR_TYPES = ["cp", "hp", "mp"];

function texture(name: string) { return PREFIX + name; }

function ratio(value: number, maximum: number): number { return maximum > 0 ? Math.max(0, Math.min(1, value / maximum)) : 0; }

export class NCBroadcastObserverWnd {
    public static getTextures(): string[] {
        return [
            ...Array.from({ length: 6 }, (_, i) => texture(`br_top_back${i + 1}`)),
            ...Array.from({ length: 10 }, (_, i) => texture(`br_score${i}`)), texture("br_scorecolon"),
            ...[1, 2, 3].flatMap(i => [texture(`br_party1_back${i}`), texture(`br_party2_back${i}`), texture(`br_dead1_back${i}`), texture(`br_dead2_back${i}`), texture(`br_partyon_back${i}`), texture(`br_msg1_back${i}`), texture(`br_msg2_back${i}`)]),
            ...[1, 2].flatMap(i => BAR_TYPES.flatMap(type => [texture(`br_bar${i}back_${type}`), texture(`br_bar${i}_${type}`)])),
            ...Array.from({ length: 5 }, (_, i) => texture(`br_msg1_count${i + 1}`)),
            texture("br_msg1_gameover"), texture("br_msg1_finish"), texture("br_msg1_start")
        ];
    }

    public readonly element: HTMLDivElement;
    protected state: EventMatchState_T = null;
    protected selected: number = -1;
    protected width = 840;
    protected height = 600;
    protected messageUntil = 0;
    protected messageType = -1;
    protected messageSerial = -1;
    protected matchId = -1;
    protected message = "";
    protected messageWnd: HTMLDivElement;

    public constructor(protected readonly layer: NDomLayer) {
        this.element = layer.createWindow(0, 0, this.width, this.height);
        this.element.dataset.window = "broadcast-observer";
        this.element.style.pointerEvents = "none";
        this.element.hidden = true;
    }

    public setVisible(visible: boolean): void { this.element.hidden = !visible; }
    public isVisible(): boolean { return !this.element.hidden; }

    public placeOnScreen(width: number, height: number): void {
        this.width = width;
        this.height = height;
        this.layer.place(this.element, 0, 0, width, height);
        if (this.state?.observing) this.draw();
    }

    public setState(state: EventMatchState_T): void {
        if (this.matchId !== state.id || !state.observing) this.selected = -1;
        this.matchId = state.id;
        if (state.messageSerial !== this.messageSerial) {
            this.messageSerial = state.messageSerial;
            this.messageType = state.messageType;
            this.message = state.message;
            this.messageUntil = performance.now() + 3000;
        }
        this.state = state;
        this.setVisible(state.observing);
        if (state.observing) this.draw();
    }

    public tick(): void {
        if (this.messageWnd && performance.now() >= this.messageUntil) this.messageWnd.hidden = true;
    }

    protected draw(): void {
        const { layer, state, width, height } = this;
        this.element.replaceChildren();

        // NWindow.dll NCBroadcastObserverTopWnd::OnPaint 0x1012d2a0.
        const side = Math.max(0, Math.trunc(width / 2 - 420));
        let x = 0;
        const widths = [256, side, 64, 200, 64, side, 256], textures = [1, 2, 3, 4, 5, 2, 6];
        for (let i = 0; i < widths.length; i++) {
            const w = widths[i];
            if (w) layer.tile(this.element, x, 0, w, 128, 0, 0, i === 3 ? 32 : i === 2 || i === 4 ? 64 : 256, 128, texture(`br_top_back${textures[i]}`));
            x += w;
        }
        const middle = Math.trunc(width / 2);
        for (let team = 0; team < 2; team++) {
            const score = state.scores[team], digit = score >= 0 && score <= 9 ? score : 0;
            layer.tile(this.element, middle + (team ? 5 : -105), 28, 128, 128, 0, 0, 128, 128, texture(`br_score${digit}`));
            const name = state.teamNames[team], textWidth = Math.ceil(layer.measureText(name, FontType_T.LARGE));
            layer.text(this.element, name, NWindowStyle.DEFAULT_COLOR, FontType_T.LARGE, team ? middle + 162 : middle - 162 - textWidth, 34);
        }
        layer.tile(this.element, middle - 51, 18, 128, 128, 0, 0, 128, 128, texture("br_scorecolon"));

        for (let team = 0; team < 2; team++) {
            const list = state.teams[team];
            for (let i = 0; i < list.length; i++) this.drawPlayer(list[i], team ? width - 256 : 0, 128 + i * 64);
        }

        const player = state.teams.flat().find(member => member.objectId === this.selected);
        if (player) void this.drawSelected(player);

        if (performance.now() < this.messageUntil && (this.message || this.messageType !== EventMatchMessage_T.STRING)) {
            this.messageWnd = layer.createWindow(Math.trunc((width - 512) / 2), Math.trunc((height - 256) / 2), 512, 256, this.element);
            this.messageWnd.style.pointerEvents = "none";
            if (this.messageType === EventMatchMessage_T.STRING) {
                layer.tile(this.messageWnd, 0, 96, 512, 64, 0, 0, 256, 64, texture("br_msg2_back2"));
                const w = layer.measureText(this.message, FontType_T.LARGE);
                layer.text(this.messageWnd, this.message, NWindowStyle.DEFAULT_COLOR, FontType_T.LARGE, Math.trunc((512 - w) / 2), 116);
            } else {
                const name = this.messageType === EventMatchMessage_T.STATIC_FINISH ? "finish" : this.messageType === EventMatchMessage_T.STATIC_START ? "start" : this.messageType === EventMatchMessage_T.STATIC_GAME_OVER ? "gameover" : `count${this.messageType - EventMatchMessage_T.STATIC_1 + 1}`;
                layer.tile(this.messageWnd, 0, 0, 512, 256, 0, 0, 512, 256, texture(`br_msg1_${name}`));
            }
        }
    }

    protected drawPlayer(player: EventMatchPlayer_T, x: number, y: number): void {
        const { layer } = this;
        const row = layer.createWindow(x, y, 256, 64, this.element);
        row.dataset.objectId = String(player.objectId);
        row.style.pointerEvents = "auto";
        row.style.cursor = "pointer";
        row.addEventListener("click", () => {
            this.selected = this.selected === player.objectId ? -1 : player.objectId;
            this.draw();
        });
        row.title = player.name;
        const prefix = player.objectId === this.selected ? "br_partyon_back" : player.hp <= 0 ? "br_dead2_back" : "br_party2_back";
        for (let i = 0; i < 3; i++)
            layer.tile(row, i === 0 ? 0 : i === 1 ? 32 : 224, 0, i === 1 ? 192 : 32, 64, 0, 0, 32, 64, texture(prefix + (i + 1)));
        layer.text(row, player.name, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 26, 7);
        const bars = [[player.cp, player.maxCp], [player.hp, player.maxHp], [player.mp, player.maxMp]];
        for (let i = 0; i < bars.length; i++) {
            const y = [38, 46, 56][i], h = i === 0 ? 6 : 8;
            layer.tile(row, 18, y, 220, h, 0, 0, 8, 8, texture(`br_bar2back_${BAR_TYPES[i]}`));
            layer.tile(row, 18, y, Math.trunc(220 * ratio(...bars[i] as [number, number])), h, 0, 0, 8, 8, texture(`br_bar2_${BAR_TYPES[i]}`));
        }
    }

    protected async drawSelected(player: EventMatchPlayer_T): Promise<void> {
        const { layer } = this;
        const details = layer.createWindow(Math.trunc((this.width - 520) / 2), this.height - 164, 520, 164, this.element);
        details.style.pointerEvents = "none";
        for (let i = 0; i < 3; i++)
            layer.tile(details, i === 0 ? 0 : i === 1 ? 32 : 488, 0, i === 1 ? 456 : 32, 164, 0, 0, 32, 256, texture(`br_party1_back${i + 1}`));
        layer.text(details, player.name, NWindowStyle.DEFAULT_COLOR, FontType_T.LARGE, 20, 10);
        const bars = [[player.cp, player.maxCp], [player.hp, player.maxHp], [player.mp, player.maxMp]];
        for (let i = 0; i < bars.length; i++) {
            const y = 98 + i * 14;
            layer.tile(details, 10, y, 500, 12, 0, 0, 8, 16, texture(`br_bar1back_${BAR_TYPES[i]}`));
            layer.tile(details, 10, y, Math.trunc(500 * ratio(...bars[i] as [number, number])), 12, 0, 0, 8, 16, texture(`br_bar1_${BAR_TYPES[i]}`));
        }
        const icons = player.effects.map(effect => layer.getManager().strings.skillInfos[`${effect.id}:${effect.level}`]?.icon || layer.getManager().strings.skillIcons[effect.id]).filter(Boolean);
        if (!icons.length) return;
        await layer.loadTextures(icons);
        if (!details.isConnected) return;
        icons.forEach((icon, i) => layer.tile(details, 10 + i % 15 * 32, 28 + Math.floor(i / 15) * 32, 32, 32, 0, 0, 32, 32, icon));
    }
}
export default NCBroadcastObserverWnd;
