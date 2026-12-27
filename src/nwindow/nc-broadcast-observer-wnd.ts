import type NDomLayer from "./ndom";
import type { EventMatchPlayer_T, EventMatchState_T } from "../network/network-event-match";
import NCTooltip from "@chronicle/nwindow/nc-tooltip";
import type { GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import NWindowStyle from "./nwindow-style";
import { FontType_T } from "./nwindow-canvas";

enum ETopPhase { IDLE, IN, SHOWN, OUT }
enum EMessageMode { MESSAGEMODE_Normal, MESSAGEMODE_LeftRight, MESSAGEMODE_Off }

export type SkillMsgInfo_T = { attackerTeam: number, attackerIndex: number, attackerName: string, defenderTeam: number, defenderIndex: number, defenderName: string, skillName: string };
type Position_T = { x: number, y: number };

const PREFIX = "L2UI_CH3.BroadcastObs.";
export const BAR_TYPES = ["cp", "hp", "mp"];
const TOP_HEIGHT = 113;
const RED_COLOR = 0xffff3737, SKILL_COLOR = 0xffffd23c;

export function texture(name: string) { return PREFIX + name; }

export function ratio(value: number, maximum: number): number { return maximum > 0 ? Math.max(0, Math.min(1, value / maximum)) : 0; }

export class NCBroadcastObserverWnd { // C4 0x1012cad0..0x1012e8f0
    public static getTextures(): string[] {
        return [
            ...Array.from({ length: 6 }, (_, i) => texture(`br_top_back${i + 1}`)),
            ...Array.from({ length: 10 }, (_, i) => texture(`br_score${i}`)), texture("br_scorecolon"),
            ...[1, 2, 3].flatMap(i => [texture(`br_party1_back${i}`), texture(`br_party2_back${i}`), texture(`br_dead1_back${i}`), texture(`br_dead2_back${i}`), texture(`br_partyon_back${i}`)]),
            ...[1, 2].flatMap(i => BAR_TYPES.flatMap(type => [texture(`br_bar${i}back_${type}`), texture(`br_bar${i}_${type}`)])),
            texture("br_msg3_back"), texture("br_party_X"),
            ...Array.from({ length: 9 }, (_, i) => [texture(`br_party1_${i + 1}`), texture(`br_party2_${i + 1}`)]).flat()
        ];
    }

    public readonly element: HTMLDivElement;
    protected readonly teamColors: number[] = [RED_COLOR, NWindowStyle.DEFAULT_COLOR];
    protected readonly teamIconSets: number[] = [1, 2];
    protected state: EventMatchState_T = null;
    protected width = 840;
    protected height = 600;
    protected matchId = -1;
    protected readonly selectedUsers: [number, number] = [-1, -1];
    protected readonly messages: SkillMsgInfo_T[] = [];
    protected readonly teamMessages: SkillMsgInfo_T[][] = [[], []];
    protected readonly positions = new Map<string, Position_T>();
    protected readonly teamIcons = new Map<number, HTMLDivElement>();
    protected topWnd: HTMLDivElement = null;
    protected hasSkillMessages = false;
    protected topUntil = 0;
    protected topY = 0;
    protected topPhase = ETopPhase.IDLE;
    protected lastTick = 0;
    protected msgUntil = 0;
    protected msgMode = EMessageMode.MESSAGEMODE_Normal;
    protected isClassShown = false;
    protected isPartyShown = true;
    protected isDraggable = true;
    protected isTargetNameShown = true;
    protected readonly selectedPanelHeight: number = 224;
    protected readonly buffColumns: number = 10;
    protected readonly scoreDuration: number = 5000; // NCBroadcastObserverTopWnd::OnTimer 0x101c9784
    protected readonly skillDuration: number = 10000; // NCBroadcastObserverMsgWnd::AddSkillMsg 0x101c576a

    public onSelect: (team: number, index: number) => void = null;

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
        const previous = this.state, isNew = state.observing && (!previous?.observing || this.matchId !== state.id);

        if (isNew) {
            this.messages.length = 0;
            this.teamMessages.forEach(messages => messages.length = 0);
            this.positions.clear();
            this.selectedUsers.fill(-1);
        }
        if (!state.observing && previous?.observing) {
            this.element.replaceChildren();
            this.topWnd = null;
            this.hasSkillMessages = false;
            this.teamIcons.clear();
        }
        if (isNew || state.scores !== previous?.scores) this.showTop();
        this.matchId = state.id;
        this.state = { ...state, teams: [state.teams[0], state.teams[1]] };
        this.setVisible(state.observing);
        if (state.observing) this.draw();
    }

    protected getIcon(team: number, index: number) { return texture(`br_party${this.teamIconSets[team]}_${index + 1}`); }

    public isNameHidden(objectId: number) { return !this.isTargetNameShown && this.isSelected(objectId); }

    protected isSelected(objectId: number) { return !!this.state?.observing && this.state.teams.some((members, team) => members[this.selectedUsers[team]]?.objectId === objectId); }

    protected selectUser(team: number, index: number): void {
        this.selectedUsers[team] = index;
        this.onSelect?.(team, index);
        this.draw();
    }

    public placeTeamIcons(getAnchor: (objectId: number) => Position_T) { // UCanvas::DrawTargetName C4 0x1051dc9b
        if (!this.state?.observing) return;
        const layer = this.layer, shown = new Set<number>();

        this.state.teams.forEach((members, team) => members.slice(0, 9).forEach((player, index) => {
            const anchor = index === this.selectedUsers[team] && getAnchor(player.objectId);

            if (!anchor) return;

            const x = layer.toUI(anchor.x) - 22, y = layer.toUI(anchor.y) - (this.isTargetNameShown ? 69 : 54), path = this.getIcon(team, index);
            let icon = this.teamIcons.get(player.objectId);

            if (!icon) this.teamIcons.set(player.objectId, icon = layer.tile(this.element, x, y, 64, 64, 0, 0, 64, 64, path));
            else layer.placeTile(icon, x, y, 64, 64, 0, 0, 64, 64, path);
            if (icon.parentElement !== this.element) this.element.prepend(icon);
            shown.add(player.objectId);
        }));
        for (const [objectId, icon] of this.teamIcons) {
            if (shown.has(objectId)) continue;

            icon.remove();
            this.teamIcons.delete(objectId);
        }
    }

    protected showTop(): void { this.topPhase = ETopPhase.IN; }

    protected moveTop(now: number): void { // NCBroadcastObserverTopWnd::OnTimer C4 0x1012d6d0, 3 pixels a frame
        const step = Math.min(100, now - this.lastTick) * 0.18;

        this.lastTick = now;
        if (this.topPhase === ETopPhase.IN) {
            this.topY = Math.min(0, this.topY + step);
            if (this.topY < 0) return;
            this.topUntil = now + this.scoreDuration;
            this.topPhase = ETopPhase.SHOWN;
        } else if (this.topPhase === ETopPhase.SHOWN) {
            if (now >= this.topUntil) this.topPhase = ETopPhase.OUT;
        } else if (this.topPhase === ETopPhase.OUT) {
            this.topY = Math.max(-TOP_HEIGHT, this.topY - step);
            if (this.topY === -TOP_HEIGHT) this.topPhase = ETopPhase.IDLE;
        }
    }

    public tick(): void {
        const now = performance.now();

        this.moveTop(now);
        if (this.topWnd) this.topWnd.style.top = `${Math.round(this.topY)}px`;
        if (this.hasSkillMessages && now >= this.msgUntil) this.expireSkillMessages(now);
    }

    protected expireSkillMessages(now: number) { // 0x101c61c4 removes the oldest message in each visible column.
        const columns = this.getMessageColumns();

        for (const column of columns) column.shift();
        this.msgUntil = now + this.skillDuration;
        this.draw();
    }

    public addSkillMessage(attackerId: number, defenderId: number, skillName: string): void {
        if (!this.state?.observing) return;
        const [attacker, defender] = [attackerId, defenderId].map(id => {
            const team = this.state.teams.findIndex(members => members.some(member => member.objectId === id));

            return team < 0 ? null : { team, index: this.state.teams[team].findIndex(member => member.objectId === id) };
        });

        if (!attacker || !defender) return;
        const message = {
            attackerTeam: attacker.team, attackerIndex: attacker.index, attackerName: this.state.teams[attacker.team][attacker.index].name,
            defenderTeam: defender.team, defenderIndex: defender.index, defenderName: this.state.teams[defender.team][defender.index].name, skillName
        };

        for (const messages of [this.messages, this.teamMessages[attacker.team]]) {
            messages.push(message);
            if (messages.length > 6) messages.shift();
        }
        this.msgUntil = performance.now() + this.skillDuration;
        this.draw();
    }

    public onShortcut(key: string): boolean {
        if (!this.state?.observing) return false;
        switch (key) {
            case "KeyP": this.isPartyShown = !this.isPartyShown; break;
            case "KeyL": this.isDraggable = !this.isDraggable; break;
            case "KeyI": this.positions.clear(); break;
            case "KeyN": this.isClassShown = !this.isClassShown; break;
            case "KeyM": this.isTargetNameShown = !this.isTargetNameShown; return true; // UCanvas::ToggleBroadcastObserverTargetName 0x1053f8b0
            case "KeyG":
                this.msgMode = (this.msgMode + 1) % 3;
                this.msgUntil = performance.now() + this.skillDuration;
                break;
            default: return false;
        }
        this.draw();
        return true;
    }

    protected draw(): void {
        const { state } = this;

        this.element.replaceChildren();
        this.drawTop();
        for (const team of [0, 1]) {
            const player = state.teams[team][this.selectedUsers[team]];

            this.drawSelectedUser(player, team);
            if (this.isPartyShown) this.drawParty(state.teams[team], team);
        }
        this.drawSkillMessages();
    }

    protected getScorePositions(): [number, number, number] { return [-105, -51, 5]; } // C4 0x1012d48e..0x1012d535
    protected getTeamNameX(): [number, number] { return [-105, 100]; }

    protected drawTop(): void {
        const { layer, state } = this, width = this.width - 120, middle = Math.trunc(width / 2), side = middle - 420;
        const top = this.topWnd = layer.createWindow(60, Math.round(this.topY), width, TOP_HEIGHT, this.element);
        const widths = [256, side, 64, 200, 64, side, 256], textures = [1, 2, 3, 4, 5, 2, 6];
        let x = 0;

        top.style.overflow = "hidden";
        this.moveTop(performance.now());
        widths.forEach((size, i) => {
            if (size > 0) layer.tile(top, x, 0, size, 128, 0, 0, i === 3 ? 32 : i === 2 || i === 4 ? 64 : 256, 128, texture(`br_top_back${textures[i]}`));
            x += size;
        });
        const [left, colon, right] = this.getScorePositions(), nameX = this.getTeamNameX();

        layer.tile(top, middle + colon, 18, 128, 128, 0, 0, 128, 128, texture("br_scorecolon"));
        state.scores.forEach((score, team) => layer.tile(top, middle + (team ? right : left), 28, 128, 128, 0, 0, 128, 128, texture(`br_score${score >= 0 && score <= 9 ? score : 0}`)));
        state.teamNames.forEach((name, team) => layer.text(top, name, this.getTeamNameColor(team), FontType_T.LARGE, middle + nameX[team] - (team ? 0 : Math.ceil(layer.measureText(name, FontType_T.LARGE))), 40));
    }

    protected getTeamNameColor(team: number) { return this.teamColors[team]; }
    protected getPlayerNameColor() { return SKILL_COLOR; }
    protected isDead(player: EventMatchPlayer_T) { return !!player && player.hp < 1; }

    protected createPanel(name: string, x: number, y: number, width: number, height: number): HTMLDivElement {
        const { layer } = this, position = this.positions.get(name) || { x, y };
        const panel = layer.createWindow(position.x, position.y, width, height, this.element);

        panel.dataset.window = name;
        panel.style.pointerEvents = "auto";
        panel.addEventListener("mousedown", event => {
            if (event.button !== 0 || !this.isDraggable) return;
            event.preventDefault();
            // Selecting a party row redraws its parent before this event reaches it.
            const current = () => this.element.querySelector<HTMLDivElement>(`[data-window="${name}"]`);

            layer.dragWindow(current(), event, (x, y) => {
                const target = current();

                if (!target || !this.isDraggable || !this.state?.observing) return;
                layer.place(target, x, y);
                this.positions.set(name, { x, y });
            });
        });

        return panel;
    }

    protected drawBack(panel: HTMLElement, prefix: string, width: number, height: number): void {
        [32, width - 64, 32].forEach((size, i) => this.layer.tile(panel, [0, 32, width - 32][i], 0, size, height, 0, 0, 32, height, texture(`${prefix}${i + 1}`)));
    }

    protected drawSelectedUser(player: EventMatchPlayer_T, team: number): void {
        const { layer } = this, manager = layer.getManager(), strings = manager.strings;
        const panel = this.createPanel(`Player${team + 1}Wnd`, team ? this.width - 520 : 0, 98, 520, this.selectedPanelHeight);

        panel.style.overflow = "hidden";
        this.drawBack(panel, this.isDead(player) ? "br_dead1_back" : "br_party1_back", 520, 256);
        const bars = player ? [[player.cp, player.maxCp], [player.hp, player.maxHp], [player.mp, player.maxMp]] : [[0, 0], [0, 0], [0, 0]];

        bars.forEach(([value, maximum], i) => {
            layer.tile(panel, 10, 98 + i * 14, 500, 12, 0, 0, 8, 16, texture(`br_bar1back_${BAR_TYPES[i]}`));
            layer.tile(panel, 10, 98 + i * 14, Math.trunc(500 * ratio(value, maximum)), 12, 0, 0, 8, 16, texture(`br_bar1_${BAR_TYPES[i]}`));
        });
        if (!player) return;
        layer.text(panel, `Lv${player.attributes[0]} ${manager.getClassName(player.attributes[1])}`, NWindowStyle.DEFAULT_COLOR, FontType_T.LARGE, 20, 10);
        layer.text(panel, player.name, this.getPlayerNameColor(), FontType_T.LARGE, 20, 40);
        if (player.effects.length) void this.drawEffects(player, team, strings.skillInfos, panel);
    }

    protected createBuffPanel(player: HTMLDivElement, team: number) { // 0x101c7ed5, 400x80 anchored to the player window
        return this.layer.createWindow(team ? 110 : 10, 144, 400, 80, player);
    }

    protected async drawEffects(player: EventMatchPlayer_T, team: number, skillInfos: GameStrings_T["skillInfos"], owner: HTMLDivElement): Promise<void> {
        const { layer } = this, effects = player.effects.filter(effect => skillInfos[`${effect.id}:1`]);
        const panel = this.createBuffPanel(owner, team);

        await layer.loadTextures(effects.map(effect => skillInfos[`${effect.id}:1`].icon));
        if (!panel.isConnected) return;
        effects.forEach((effect, i) => {
            const slot = layer.tile(panel, i % this.buffColumns * 40, Math.trunc(i / this.buffColumns) * 40, 40, 40, 0, 0, 32, 32, skillInfos[`${effect.id}:1`].icon);

            layer.tooltip(panel, slot, () => NCTooltip.skill(layer.getManager().strings, effect.id, 1));
        });
    }

    protected drawParty(members: EventMatchPlayer_T[], team: number): void {
        const { layer } = this, panel = this.createPanel(`Party${team + 1}Wnd`, team ? this.width - 280 : 0, 340, 280, 70 * members.length);

        members.forEach((player, index) => {
            const row = layer.createWindow(0, index * 70, 280, 70, panel);
            const label = this.isClassShown ? layer.getManager().getClassName(player.attributes[1]) : player.name;

            row.dataset.objectId = String(player.objectId);
            row.style.overflow = "hidden";
            row.addEventListener("mousedown", event => {
                if (event.button !== 0) return;
                this.selectUser(team, index);
            });
            this.drawMember(row, player, team, index, label);
            if (this.selectedUsers[team] === index) {
                const selected = layer.createWindow(0, 0, 280, 70, row);

                selected.style.opacity = String(128 / 255);
                this.drawBack(selected, "br_partyon_back", 280, 128);
            }
        });
    }

    protected drawMember(row: HTMLDivElement, player: EventMatchPlayer_T, team: number, index: number, label: string): void { // C4 0x1012b760
        const { layer } = this, isDead = this.isDead(player), barX = team ? 5 : 56, back = layer.createWindow(0, 0, 280, 70, row);
        let text = label, width = Math.ceil(layer.measureText(text, FontType_T.LARGE));

        for (; width > 219 && text; width = Math.ceil(layer.measureText(text, FontType_T.LARGE))) text = text.slice(0, -1);
        if (this.selectedUsers[team] !== index) back.style.opacity = String(128 / 255);
        this.drawBack(back, isDead ? "br_dead2_back" : "br_party2_back", 280, 128);
        layer.tile(back, team ? 231 : 7, 9, 64, 64, 0, 0, 64, 64, isDead ? texture("br_party_X") : this.getIcon(team, index));
        layer.text(row, text, isDead ? 0xff000000 : NWindowStyle.DEFAULT_COLOR, FontType_T.LARGE, team ? 225 - width : 56, 5);
        [[player.cp, player.maxCp], [player.hp, player.maxHp], [player.mp, player.maxMp]].forEach(([value, maximum], i) => {
            const y = [38, 46, 56][i], height = i === 0 ? 6 : 8, size = Math.trunc(220 * ratio(value, maximum));

            layer.tile(back, barX, y, 220, height, 0, 0, 8, 8, texture(`br_bar2back_${BAR_TYPES[i]}`));
            layer.tile(back, team ? barX + 220 - size : barX, y, size, height, 0, 0, 8, 8, texture(`br_bar2_${BAR_TYPES[i]}`));
        });
    }

    protected getMessageColumns() { return this.msgMode === EMessageMode.MESSAGEMODE_Normal ? [this.messages] : this.teamMessages; }

    protected drawSkillMessages(): void {
        const { layer } = this, wnd = layer.createWindow(0, this.height - 236, this.width, 236, this.element);

        this.hasSkillMessages = false;
        layer.tile(wnd, 0, 0, this.width, 236, 0, 0, 32, 256, texture("br_msg3_back")); // C4 0x1012a490
        if (this.msgMode === EMessageMode.MESSAGEMODE_Off) return;
        const isNormal = this.msgMode === EMessageMode.MESSAGEMODE_Normal;
        const columns = this.getMessageColumns(), width = Math.trunc(this.width / columns.length);

        columns.forEach((messages, column) => messages.forEach((message, i) => {
            const row = 6 - messages.length + i;
            const line = layer.createWindow(column * width, row * 30, width, 30, wnd);
            let x = 20;
            const parts: [string, number][] = [
                [`${message.attackerIndex + 1}${isNormal ? message.attackerName : ""}`, this.teamColors[message.attackerTeam]], [">", this.teamColors[message.attackerTeam]],
                [`${message.defenderIndex + 1}${isNormal ? message.defenderName : ""}`, this.teamColors[message.defenderTeam]], [": ", RED_COLOR],
                [message.skillName, SKILL_COLOR]
            ];

            this.hasSkillMessages = true;
            for (const [text, color] of parts) {
                layer.text(line, text, color, FontType_T.LARGE, x, 0);
                x += Math.ceil(layer.measureText(text, FontType_T.LARGE));
            }
        }));
    }
}

export default NCBroadcastObserverWnd;
