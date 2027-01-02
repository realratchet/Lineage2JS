import NDomLayer, { type NDomButton_T, type NDomEdit_T } from "./ndom";
import type { EventMatchManage_T, EventMatchManagePlayer_T } from "../network/network-event-match";
import type { ConfigCache } from "../ue-script/config-cache";
import { EventMatchMessage_T } from "@chronicle/network/game-packets";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCListCtrl from "./nc-list-ctrl";
import NWindowStyle from "./nwindow-style";
import SysString_T from "./sys-string";
import SystemMessage_T from "./system-message";
import { SKIN_SLOTS } from "./skin-textures";
import { EVENT_MATCH_STYLE } from "@chronicle/nwindow/window-style";

const WIDTH = 700, HEIGHT = 500, FENCE_WIDTH = 500, FENCE_HEIGHT = 170, TEAM_SIZE = 9, COUNT_DOWN = 4, COUNT_DOWN_PERIOD = 1000;

enum MatchPhase_T { Waiting, Creating, Created, CountDown, Gaming }

export class NCBroadcastGMFenceWnd { // C4 0x101253b0, EventMatchGMFenceWnd.uc
    public readonly element: HTMLDivElement;
    public onSubmit: (values: number[]) => void = null;
    public onAlert: (messageId: number) => void = null;
    public onGetLocation: () => number[] = null;
    protected readonly edits: NDomEdit_T[];

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = createBack(layer, FENCE_WIDTH, FENCE_HEIGHT);
        NCFrameCtrl.createDOM(layer, this.element, FENCE_WIDTH, manager.getSysString(SysString_T.EventMatchFenceMenu)); // C4 0x100638a7
        for (const [id, x, y] of [[SysString_T.EventMatchFenceLocation, 25, 35], [SysString_T.EventMatchFenceWidth, 25, 70], [SysString_T.EventMatchFenceHeight, 150, 70]])
            layer.text(this.element, manager.getSysString(id), NWindowStyle.DEFAULT_COLOR, undefined, x, y);
        this.edits = [[115, 32], [215, 32], [315, 32], [55, 68], [180, 68]].map(([x, y]) => layer.edit(this.element, x, y, 80, 16));
        addButton(layer, this.element, 150, 100, SysString_T.OK, () => this.submit());
        addButton(layer, this.element, 250, 100, SysString_T.Cancel, () => this.setVisible(false));
        addButton(layer, this.element, 415, 30, SysString_T.EventMatchMyLocation, () => this.onGetLocation().forEach((value, index) => this.edits[index].setValue(String(Math.trunc(value)))));
    }

    protected submit(): void {
        const values = this.edits.map(edit => parseInt(edit.getValue()) || 0);

        if (values.slice(3).some(length => length < 100 || length >= 5000)) {
            this.onAlert(SystemMessage_T.EventMatchFenceSize);
            return;
        }

        this.setVisible(false);
        this.onSubmit(values);
    }

    public placeOnScreen(width: number, height: number): void { this.layer.place(this.element, Math.trunc(width / 2) - 250, Math.trunc(height / 2) - 150); }
    public setVisible(visible: boolean): void { this.element.hidden = !visible; }
    public isVisible(): boolean { return !this.element.hidden; }
}

export class NCBroadcastGMWnd { // C4 0x10122ab0..0x10127660, EventMatchGMWnd.uc
    public readonly element: HTMLDivElement;
    public readonly fenceWnd: NCBroadcastGMFenceWnd;
    public onCommand: (command: string) => void = null;
    public onAlert: (messageId: number, value?: string) => void = null;
    public onShowCommands: (commands: string[]) => void = null;
    public onGetTargetName: () => string = null;
    public onGetConfig: () => ConfigCache = null;
    protected readonly idText: HTMLDivElement;
    protected readonly teams: NDomEdit_T[];
    protected readonly leaders: NDomEdit_T[];
    protected readonly scores: NDomEdit_T[];
    protected readonly optionFile: NDomEdit_T;
    protected readonly commandFile: NDomEdit_T;
    protected readonly announce: NDomEdit_T;
    protected readonly lists: NCListCtrl[];
    protected readonly createButton: NDomButton_T;
    protected readonly leaderButtons: NDomButton_T[];
    protected readonly lockButtons: NDomButton_T[];
    protected readonly pauseButton: NDomButton_T;
    protected readonly startButton: NDomButton_T;
    protected readonly fenceButton: NDomButton_T;
    protected readonly commonButtons: NDomButton_T[];
    protected readonly isLocked = [false, false];
    protected readonly rosters: EventMatchManagePlayer_T[][] = [[], []];
    protected state: EventMatchManage_T = null;
    protected players: EventMatchManagePlayer_T[] = null;
    protected phase = MatchPhase_T.Waiting;
    protected matchId = -1;
    protected isPaused = false;
    protected isWallFence = false;
    protected countDown = -1;
    protected timer = 0;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = createBack(layer, WIDTH, HEIGHT);
        this.element.dataset.window = "broadcast-gm";
        NCFrameCtrl.createDOM(layer, this.element, WIDTH, manager.getSysString(SysString_T.EventMatchMenu), true, () => this.close()); // C4 0x100637d3

        for (const [id, x, y] of [
            [SysString_T.EventMatchTeam1Name, 25, 35], [SysString_T.EventMatchTeam2Name, 265, 35], [SysString_T.EventMatchTeam1Leader, 25, 90], [SysString_T.EventMatchTeam2Leader, 265, 90],
            [SysString_T.EventMatchOptionFile, 25, 150], [SysString_T.EventMatchCommandFile, 350, 150], [SysString_T.EventMatchTeam1Members, 25, 235], [SysString_T.EventMatchTeam2Members, 355, 235],
            [SysString_T.EventMatchScore, 25, 420], [SysString_T.EventMatchTeam1Score, 80, 420], [SysString_T.EventMatchTeam2Score, 150, 420]
        ]) layer.text(this.element, manager.getSysString(id), NWindowStyle.DEFAULT_COLOR, undefined, x, y);
        layer.text(this.element, ":", NWindowStyle.DEFAULT_COLOR, undefined, 140, 420);
        layer.text(this.element, `${manager.getSysString(SysString_T.EventMatchAnnounce)}:`, NWindowStyle.DEFAULT_COLOR, undefined, 25, 450);
        this.idText = layer.text(this.element, "", NWindowStyle.DEFAULT_COLOR, undefined, 495, 55);

        this.teams = [25, 265].map(x => layer.edit(this.element, x, 50, 150, 16));
        this.leaders = [25, 265].map(x => layer.edit(this.element, x, 105, 150, 16));
        [this.optionFile, this.commandFile] = [25, 350].map(x => layer.edit(this.element, x, 165, 250, 16));
        this.scores = [100, 170].map(x => layer.edit(this.element, x, 418, 25, 16));
        this.announce = layer.edit(this.element, 80, 448, 500, 16);
        this.announce.input.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing && this.phase >= MatchPhase_T.Created) this.sendAnnounce(); });

        const add = (x: number, y: number, id: number, onPress: () => void) => addButton(layer, this.element, x, y, id, onPress);

        this.createButton = add(495, 30, SysString_T.EventMatchCreate, () => this.create());
        this.leaderButtons = [177, 417].map((x, team) => add(x, 90, SysString_T.EventMatchSetLeader, () => { const name = this.onGetTargetName(); if (name) this.leaders[team].setValue(name); }));
        this.lockButtons = [177, 417].map((x, team) => add(x, 114, SysString_T.EventMatchLock, () => this.lock(team)));
        this.pauseButton = add(495, 190, SysString_T.EventMatchPause, () => this.setPaused(!this.isPaused, true));
        this.startButton = add(580, 190, SysString_T.EventMatchStart, () => this.start());
        this.fenceButton = add(550, 102, SysString_T.EventMatchSetFence, () => {
            this.setFence(!this.isWallFence);
            this.send("fence", this.isWallFence ? "2" : "1");
        });
        this.commonButtons = [
            this.fenceButton,
            add(200, 415, SysString_T.EventMatchSetScore, () => this.send("score", this.scores.map(edit => edit.getValue()).join(" "))),
            add(590, 445, SysString_T.EventMatchSendAnnounce, () => this.sendAnnounce()),
            add(110, 470, SysString_T.EventMatchGameEnd, () => this.sendMessage(EventMatchMessage_T.STATIC_GAME_OVER)),
            add(195, 470, SysString_T.EventMatchTeam1Firecracker, () => this.firecracker(0)),
            add(280, 470, SysString_T.EventMatchTeam2Firecracker, () => this.firecracker(1))
        ];
        add(25, 470, SysString_T.EventMatchCommands, () => this.showCommands());
        this.lists = [25, 355].map(x => new NCListCtrl(layer, this.element, x, 250, 300, 150, [{ width: 120, label: SysString_T.CharacterNameLabel, numeric: false }, { width: 60, label: SysString_T.ItemLevel, numeric: false }, { width: 120, label: SysString_T.ClassAbbreviation, numeric: false }]));

        this.fenceWnd = new NCBroadcastGMFenceWnd(layer);
        this.fenceWnd.onAlert = messageId => this.onAlert(messageId);
        this.fenceWnd.onSubmit = values => {
            if (this.phase !== MatchPhase_T.Waiting) return;
            this.onCommand(`eventmatch create 1 ${[...this.teams.map(edit => edit.getValue()), ...values].join(" ")}`);
            this.setPhase(MatchPhase_T.Creating);
        };
        this.setPhase(MatchPhase_T.Waiting);
    }

    protected send(command: string, suffix = ""): void { this.onCommand(`eventmatch ${command} ${this.matchId}${suffix ? ` ${suffix}` : ""}`); }
    protected sendMessage(type: EventMatchMessage_T): void { this.send("msg", `${type} NULL`); }

    protected sendAnnounce(): void {
        this.send("msg", `${EventMatchMessage_T.STRING} "${this.announce.getValue()}"`);
        this.announce.setValue("");
    }

    protected setPhase(phase: MatchPhase_T): void {
        const manager = this.layer.getManager(), isReady = phase === MatchPhase_T.Created, isPlaying = phase === MatchPhase_T.Gaming;

        clearInterval(this.timer);
        this.phase = phase;
        this.createButton.setLabel(manager.getSysString(phase === MatchPhase_T.Waiting ? SysString_T.EventMatchCreate : phase === MatchPhase_T.Creating ? SysString_T.EventMatchCreating : SysString_T.EventMatchRemove));
        this.createButton.setEnabled(phase !== MatchPhase_T.Creating);

        if (phase === MatchPhase_T.Creating) return;
        if (phase === MatchPhase_T.CountDown) {
            this.startButton.setLabel(manager.getSysString(SysString_T.EventMatchCountDown));
            this.startButton.setEnabled(false);
            return;
        }
        if (phase === MatchPhase_T.Waiting) {
            this.setMatchId(-1);
            for (const team of [0, 1]) this.setTeam(team, false, []);
        }

        this.startButton.setLabel(manager.getSysString(isPlaying ? SysString_T.EventMatchEnd : SysString_T.EventMatchStart));
        this.startButton.setEnabled(isPlaying || isReady && this.isLocked.every(Boolean));
        this.pauseButton.setEnabled(isPlaying);
        this.setPaused(false);
        for (const button of [...this.leaderButtons, ...this.lockButtons]) button.setEnabled(isReady);
        for (const button of this.commonButtons) button.setEnabled(isReady || isPlaying);
    }

    protected setMatchId(id: number): void {
        this.matchId = id;
        this.idText.textContent = `${this.layer.getManager().getSysString(SysString_T.EventMatchId)}: ${id < 0 ? "" : id}`;
    }

    protected setTeam(team: number, isLocked: boolean, players: EventMatchManagePlayer_T[]): void {
        const manager = this.layer.getManager();

        this.isLocked[team] = isLocked;
        this.rosters[team] = players.slice(0, TEAM_SIZE);
        this.lockButtons[team].setLabel(manager.getSysString(isLocked ? SysString_T.EventMatchUnlock : SysString_T.EventMatchLock));
        this.lists[team].setRows(this.rosters[team].map(player => ({ id: player.objectId, cells: [player.name, String(player.level), manager.getClassName(player.classId)] })), true);
        if (this.phase === MatchPhase_T.Created) this.startButton.setEnabled(this.isLocked.every(Boolean));
    }

    protected setPaused(isPaused: boolean, isSent = false): void {
        if (isSent) this.send(isPaused ? "pause" : "start");
        this.isPaused = isPaused;
        this.pauseButton.setLabel(this.layer.getManager().getSysString(isPaused ? SysString_T.EventMatchResume : SysString_T.EventMatchPause));
    }

    protected setFence(isWall: boolean): void {
        this.isWallFence = isWall;
        this.fenceButton.setLabel(this.layer.getManager().getSysString(isWall ? SysString_T.EventMatchClearFence : SysString_T.EventMatchSetFence));
    }

    protected create(): void {
        if (this.phase !== MatchPhase_T.Waiting) {
            this.send("remove");
            this.setPhase(MatchPhase_T.Waiting);
            return;
        }

        const [first, second] = this.teams.map(edit => edit.getValue());

        if (!first) this.onAlert(SystemMessage_T.EventMatchEnterTeam1Name);
        else if (!second) this.onAlert(SystemMessage_T.EventMatchEnterTeam2Name);
        else if (first === second) this.onAlert(SystemMessage_T.EventMatchSameTeamNames);
        else {
            this.fenceWnd.setVisible(true);
            this.layer.activate(this.fenceWnd.element);
        }
    }

    protected lock(team: number): void {
        if (this.isLocked[team]) {
            this.send("unlock", String(team + 1));
            this.setTeam(team, false, []);
            return;
        }

        this.send("leader", `${team + 1} ${this.leaders[team].getValue()}`);
        this.send("lock", String(team + 1));
    }

    protected firecracker(team: number): void { for (const player of this.rosters[team]) this.onCommand(`eventmatch firecracker ${player.name}`); }

    protected start(): void {
        if (this.phase === MatchPhase_T.Gaming) {
            this.send("dispelall");
            this.send("end");
            this.sendMessage(EventMatchMessage_T.STATIC_FINISH);
            this.setPhase(MatchPhase_T.Created);
            return;
        }
        if (!this.optionFile.getValue()) {
            this.onAlert(SystemMessage_T.EventMatchEnterOptionFile);
            return;
        }
        if (!this.applyRule("skill") || !this.applyRule("item") || !this.getBuffs()) return;

        this.setPhase(MatchPhase_T.CountDown);
        this.countDown = COUNT_DOWN;
        this.sendMessage(EventMatchMessage_T.STATIC_5);
        this.timer = window.setInterval(() => this.tickCountDown(), COUNT_DOWN_PERIOD);
    }

    protected tickCountDown(): void {
        if (this.countDown > 0) {
            this.sendMessage(EventMatchMessage_T.STATIC_1 + --this.countDown);
            return;
        }

        const buffs = this.getBuffs();

        clearInterval(this.timer);
        this.sendMessage(EventMatchMessage_T.STATIC_START);
        if (!buffs) return;
        if (buffs.length) this.send("useskill", buffs.join(" "));
        this.send("start");
        this.setPhase(MatchPhase_T.Gaming);
    }

    protected getOption(section: string, key: string): number {
        const value = this.onGetConfig()?.getString(section, key, this.optionFile.getValue()) ?? null;

        return value === null ? null : /^\s*true/i.test(value) ? 1 : parseInt(value) || 0;
    }

    protected applyRule(kind: "skill" | "item"): boolean {
        const isAllowed = this.getOption(kind, "DefaultAllow"), key = kind === "skill" ? "ExpSkill" : "ExpItem", ids: string[] = [];

        if (isAllowed === null) {
            this.onAlert(SystemMessage_T.EventMatchNoDefaultRule);
            return false;
        }

        for (let i = 0, count = this.getOption(kind, `${key}Cnt`) ?? 0; i < count; i++) {
            const id = this.getOption(kind, `${key}ID${i}`);

            if (id === null) {
                this.onAlert(SystemMessage_T.EventMatchNoRuleId, String(i));
                return false;
            }
            ids.push(`${isAllowed === 1 ? "D" : "A"}${id}`);
        }

        this.send(`${kind}_rule`, [isAllowed === 1 ? "allow_all" : "deny_all", ...ids].join(" "));
        return true;
    }

    protected getBuffs(): number[] {
        const count = this.getOption("Buff", "BuffCnt"), buffs: number[] = [];

        if (count === null) {
            this.onAlert(SystemMessage_T.EventMatchNoBuffCount);
            return null;
        }

        for (let i = 0; i < count; i++) {
            const id = this.getOption("Buff", `BuffID${i}`), level = this.getOption("Buff", `BuffLv${i}`);

            if (id === null || level === null) {
                this.onAlert(id === null ? SystemMessage_T.EventMatchNoBuffId : SystemMessage_T.EventMatchNoBuffLevel, String(i));
                return null;
            }
            buffs.push(id, level);
        }

        return buffs;
    }

    protected showCommands(): void {
        const name = this.commandFile.getValue(), config = this.onGetConfig(), commands: string[] = [];

        if (!name) {
            this.onAlert(SystemMessage_T.EventMatchEnterCommandFile);
            return;
        }

        for (let i = 0, count = parseInt(config?.getString("Cmd", "CmdCnt", name)) || 0; i < count; i++) {
            const command = config.getString("Cmd", `Cmd${i}`, name);

            if (command !== null) commands.push(command);
        }
        this.onShowCommands(commands);
    }

    public setState(state: EventMatchManage_T, isShown: boolean): void {
        if (isShown && !this.isVisible()) this.setVisible(true);
        if (!state) {
            if (this.state) this.reset();
            return;
        }

        if (this.state !== state) {
            this.state = state;
            this.players = state.players;
            this.setMatchId(state.id);
            this.setPhase(state.state === 2 || state.state === 3 ? MatchPhase_T.Gaming : MatchPhase_T.Created);
            if (!state.state) return; // ExEventMatchCreate carries the id alone

            this.setPaused(state.state === 3);
            this.setFence(state.fenceState === 2);
            this.teams[0].setValue(state.team1);
            this.teams[1].setValue(state.team2);
            [state.team1State, state.team2State].forEach((locked, team) => this.setTeam(team, locked !== 0, state.players.filter(player => player.team === team + 1)));
            return;
        }
        if (this.players === state.players || this.phase === MatchPhase_T.Waiting) return;

        this.players = state.players;
        for (const team of [0, 1]) {
            const players = state.players.filter(player => player.team === team + 1);

            if (players.length || this.rosters[team].length) this.setTeam(team, players.length > 0, players);
        }
    }

    protected reset(): void {
        this.state = this.players = null;
        for (const edit of [...this.teams, ...this.leaders, ...this.scores, this.announce]) edit.setValue("");
        this.setPhase(MatchPhase_T.Waiting);
        this.setFence(false);
        this.fenceWnd.setVisible(false);
    }

    protected close(): void {
        this.setPhase(MatchPhase_T.Waiting);
        this.setVisible(false);
    }

    public placeOnScreen(width: number, height: number): void {
        this.layer.place(this.element, Math.trunc(width / 2) - WIDTH / 2, Math.trunc(height / 2) - HEIGHT / 2);
        this.fenceWnd.placeOnScreen(width, height);
    }
    public setVisible(visible: boolean): void {
        this.element.hidden = !visible;
        if (!visible) this.fenceWnd.setVisible(false);
    }
    public isVisible(): boolean { return !this.element.hidden; }
}

function createBack(layer: NDomLayer, width: number, height: number): HTMLDivElement {
    const element = layer.createWindow(0, 0, width, height);

    element.hidden = true;
    layer.tile(element, 0, 20, width, height - 20, 0, 0, EVENT_MATCH_STYLE.backCrop[0], EVENT_MATCH_STYLE.backCrop[1], EVENT_MATCH_STYLE.back);
    return element;
}

function addButton(layer: NDomLayer, parent: HTMLElement, x: number, y: number, labelId: number, onPress: () => void): NDomButton_T {
    return layer.button(parent, x, y, 76, 23, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, null, layer.getManager().getSysString(labelId), onPress);
}

export default NCBroadcastGMWnd;
