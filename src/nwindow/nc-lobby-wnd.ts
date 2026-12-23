import EXPERIENCE_TABLE from "@chronicle/game/experience";
import NCComboBox from "@chronicle/nwindow/nc-combo-box";
import { DigitFont_T, FontType_T, NAMEPLATE_FONT } from "./nwindow-canvas";
import type { NDomLayer, NDomButton_T } from "./ndom";
import { SKIN_SLOTS } from "./skin-textures";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

export type LobbyCharacter_T = { name: string, level: number, className: string, curHp: number, maxHp: number, curMp: number, maxMp: number, sp: number, exp: number, karma: number, deleteSeconds: number, isDeletionMarked: boolean };
export type LobbyPawnLabel_T = { x: number, y: number, name: string, karma: number, deleteSeconds: number };

type Point_T = [number, number];

type PawnSelectSkin_T = {
    x: number, y: number, width: number, height: number, background: string, hpBar: string, mpBar: string, expBar: string,
    name: Point_T, level: Point_T, karma: Point_T, levelValue: Point_T, spValue: Point_T, karmaValue: Point_T,
    hp: Point_T, mp: Point_T, exp: Point_T, vitalWidth: number, expWidth: number, barHeight: number, barTextureWidth: number,
    hpDigits: Point_T, mpDigits: Point_T, expDigits: Point_T, combo: [number, number, number, number]
};

type PawnLabelElements_T = { name: HTMLCanvasElement, time: HTMLDivElement, text: string, color: number, timeText: string };

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const LABEL_COLOR = NWindowStyle.MUTED_LABEL_COLOR;
const VALUE_COLOR = NWindowStyle.VALUE_COLOR;
const MAX_CHARACTERS = 7;
const BOTTOM_STRIP = 52;

export const TEX_START_BACK = "L2UI_CH3.LobbyWnd.lobby_startbtnback";
const TEX_MENU_BACK = "L2UI_CH3.LobbyWnd.lobby_menuback";
const TEX_BIGBUTTON = SKIN_SLOTS.bigButton;
const TEX_BIGBUTTON_DOWN = SKIN_SLOTS.bigButtonDown;
const TEX_BIGBUTTON2 = "L2UI_CH3.Button.BigButton2";
const TEX_BIGBUTTON2_DOWN = "L2UI_CH3.Button.BigButton2_down";
const TEX_DIGITS = "L2UI.NWindow.Number";

const pawnSelectSkin: PawnSelectSkin_T = {
    x: 24, y: 27, width: 270, height: 108, background: "L2UI_CH3.LobbyWnd.select1_back",
    hpBar: "L2UI_CH3.PlayerStatusWnd.ps_hpbar", mpBar: "L2UI_CH3.PlayerStatusWnd.ps_mpbar", expBar: "L2UI_CH3.PlayerStatusWnd.ps_expbar",
    name: [15, 16], level: [15, 39], karma: [131, 69], levelValue: [32, 39], spValue: [250, 56], karmaValue: [250, 70],
    hp: [35, 55], mp: [35, 69], exp: [35, 83], vitalWidth: 85, expWidth: 220, barHeight: 12, barTextureWidth: 8,
    hpDigits: [77, 57], mpDigits: [77, 71], expDigits: [145, 85], combo: [46, 13, 138, 17]
};

function karmaColor(karma: number): number { // NCLobbyWnd paint 0x1009c8cd: white, fading to red as karma grows.
    let a = 0;

    if (karma > 0) {
        const floor = Math.trunc(karma / 16) + 100;

        a = karma < floor ? floor : Math.min(karma, 255);
    }

    return (NWindowStyle.RED_COLOR | ((255 - a) << 8) | (255 - a)) >>> 0;
}

function makeTimeStr(layer: NDomLayer, seconds: number): string { // NWndUtil::MakeTimeStr 0x10037bc0: "%d%s %d%s %d%s" with sysstring 1109/1110/1111.
    const manager = layer.getManager();
    const days = Math.trunc(seconds / (24 * 60 * 60)), rest = seconds % (24 * 60 * 60);

    return `${days}${manager.getSysString(SysString_T.Days)} ${Math.trunc(rest / 3600)}${manager.getSysString(SysString_T.Hours)} ${Math.trunc((rest % 3600) / 60)}${manager.getSysString(SysString_T.Minutes)}`;
}

function isPendingDelete(character: LobbyCharacter_T) { return character.deleteSeconds > 0; }

export class NCPawnSelectWnd { // NCPawnSelectWnd OnCreate 0x1009ccc0, OnPaint 0x1009bbe0: (24,27) 256x108 character info panel.
    public static getTextures(): string[] { return [pawnSelectSkin.background, pawnSelectSkin.hpBar, pawnSelectSkin.mpBar, pawnSelectSkin.expBar, TEX_DIGITS, ...NCComboBox.getTextures()]; }

    public readonly element: HTMLDivElement;
    public readonly combo: NCComboBox;
    protected readonly layer: NDomLayer;
    protected readonly values: HTMLDivElement;
    protected readonly hpBar: HTMLDivElement;
    protected readonly mpBar: HTMLDivElement;
    protected readonly expBar: HTMLDivElement;
    protected readonly digits: HTMLDivElement;
    protected readonly levelText: HTMLDivElement;
    protected readonly spText: HTMLDivElement;
    protected readonly karmaText: HTMLDivElement;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        const manager = layer.getManager();

        this.layer = layer;
        this.element = layer.createWindow(pawnSelectSkin.x, pawnSelectSkin.y, pawnSelectSkin.width, pawnSelectSkin.height, parent);
        this.element.style.pointerEvents = "auto";

        layer.tile(this.element, 0, 0, 153, 108, 0, 0, 153, 108, pawnSelectSkin.background);
        layer.tile(this.element, 153, 0, 14, 108, 152, 0, 1, 108, pawnSelectSkin.background);
        layer.tile(this.element, 167, 0, 103, 108, 153, 0, 103, 108, pawnSelectSkin.background);
        layer.text(this.element, manager.getSysString(SysString_T.Name), LABEL_COLOR, FontType_T.SMALL, ...pawnSelectSkin.name);
        layer.text(this.element, manager.getSysString(SysString_T.Level), LABEL_COLOR, FontType_T.SMALL, ...pawnSelectSkin.level);
        layer.text(this.element, manager.getSysString(SysString_T.Karma), TEXT_COLOR, FontType_T.SMALL, ...pawnSelectSkin.karma);

        this.values = layer.createWindow(0, 0, pawnSelectSkin.width, pawnSelectSkin.height, this.element);
        this.values.style.pointerEvents = "none";
        this.hpBar = this.createBar(pawnSelectSkin.hp, pawnSelectSkin.vitalWidth, pawnSelectSkin.hpBar);
        this.mpBar = this.createBar(pawnSelectSkin.mp, pawnSelectSkin.vitalWidth, pawnSelectSkin.mpBar);
        this.expBar = this.createBar(pawnSelectSkin.exp, pawnSelectSkin.expWidth, pawnSelectSkin.expBar);
        this.digits = layer.createWindow(0, 0, pawnSelectSkin.width, pawnSelectSkin.height, this.values);
        this.digits.style.pointerEvents = "none";
        this.levelText = layer.text(this.values, "", VALUE_COLOR, FontType_T.SMALL, ...pawnSelectSkin.levelValue);
        this.spText = layer.text(this.values, "", VALUE_COLOR, FontType_T.SMALL, 0, pawnSelectSkin.spValue[1]);
        this.karmaText = layer.text(this.values, "", VALUE_COLOR, FontType_T.SMALL, 0, pawnSelectSkin.karmaValue[1]);

        this.combo = new NCComboBox(layer, this.element, ...pawnSelectSkin.combo);
    }

    protected createBar([x, y]: Point_T, width: number, texture: string) {
        return this.layer.tile(this.values, x, y, width, pawnSelectSkin.barHeight, 0, 0, pawnSelectSkin.barTextureWidth, pawnSelectSkin.barHeight, texture);
    }

    protected setBar(element: HTMLDivElement, [x, y]: Point_T, width: number, limit: number, texture: string) { // 0x1009bdd8: a bar past its limit is clamped and drawn 10px tall instead of 12.
        element.hidden = width <= 0;

        if (element.hidden) return;

        const w = Math.min(width, limit), h = width > limit ? 10 : pawnSelectSkin.barHeight;

        this.layer.place(element, x, y, w, h);
        this.layer.setTile(element, w, h, 0, 0, pawnSelectSkin.barTextureWidth, pawnSelectSkin.barHeight, texture);
    }

    protected drawVital([x, y]: Point_T, value: number, max: number) { // 0x10013350 font 1 -> UCanvas::DrawSpecialDigit: cell k is (k*8, 0, 8, 8), characters outside the strip skip without advancing.
        const layer = this.layer;

        layer.digits(this.digits, "/", TEXT_COLOR, DigitFont_T.NORMAL, x - Math.trunc(layer.measureText("/") / 2), y);
        layer.digits(this.digits, String(value), TEXT_COLOR, DigitFont_T.NORMAL, x - 10 - layer.measureText(String(value)), y);
        layer.digits(this.digits, String(max), TEXT_COLOR, DigitFont_T.NORMAL, x + 6, y);
    }

    protected setValue(element: HTMLDivElement, [x, y]: Point_T, text: string) {
        const width = this.layer.measureText(text);

        this.layer.renderText(element, text, VALUE_COLOR);
        this.layer.place(element, x - width, y);
    }

    public setCharacter(character: LobbyCharacter_T) {
        this.values.hidden = !character;

        if (!character) return;

        const levelStart = EXPERIENCE_TABLE[character.level], levelEnd = EXPERIENCE_TABLE[character.level + 1];

        if (levelEnd === undefined) throw new Error(`Level ${character.level} is outside the experience table.`);

        const percent = `${((character.exp - levelStart) * 100 / (levelEnd - levelStart)).toFixed(2)}%`;
        const curHp = Math.trunc(character.curHp), maxHp = Math.trunc(character.maxHp), curMp = Math.trunc(character.curMp), maxMp = Math.trunc(character.maxMp); // Engine 0x103ffa8b..0x103ffadb converts all four doubles before NCPawnSelectWnd.

        this.setBar(this.hpBar, pawnSelectSkin.hp, maxHp ? Math.trunc(curHp * pawnSelectSkin.vitalWidth / maxHp) : 0, pawnSelectSkin.vitalWidth, pawnSelectSkin.hpBar);
        this.setBar(this.mpBar, pawnSelectSkin.mp, maxMp ? Math.trunc(curMp * pawnSelectSkin.vitalWidth / maxMp) : 0, pawnSelectSkin.vitalWidth, pawnSelectSkin.mpBar);
        this.setBar(this.expBar, pawnSelectSkin.exp, levelEnd ? Math.trunc((character.exp - levelStart) * pawnSelectSkin.expWidth / (levelEnd - levelStart)) : 0, pawnSelectSkin.expWidth, pawnSelectSkin.expBar);

        this.digits.replaceChildren();
        this.layer.digits(this.digits, percent, TEXT_COLOR, DigitFont_T.NORMAL, pawnSelectSkin.expDigits[0] - Math.trunc(this.layer.measureText(percent) / 2), pawnSelectSkin.expDigits[1]); // digit strings are positioned with the regular-font extent 0x10012960, not the 8px cell width
        this.drawVital(pawnSelectSkin.hpDigits, curHp, maxHp);
        this.drawVital(pawnSelectSkin.mpDigits, curMp, maxMp);

        this.layer.renderText(this.levelText, `${character.level} ${character.className}`, VALUE_COLOR);
        this.setValue(this.spText, pawnSelectSkin.spValue, String(character.sp));
        this.setValue(this.karmaText, pawnSelectSkin.karmaValue, character.karma >= 999999 ? `${character.karma}+` : String(character.karma));
    }
}

export class NCLobbyStartWnd { // NCLobbyStartWnd OnCreate 0x1009b3a0, OnPaint 0x1009b220: 140x49 plate with the Start button.
    public readonly element: HTMLDivElement;
    public readonly startButton: NDomButton_T;

    public constructor(layer: NDomLayer, parent: HTMLElement, onStart: () => void) {
        this.element = layer.createWindow(0, 0, 140, 49, parent);
        this.element.style.pointerEvents = "auto";

        const label = layer.getManager().getSysString(SysString_T.StartGame);

        layer.tile(this.element, 0, 0, 140, 49, 0, 0, 140, 49, TEX_START_BACK);
        this.startButton = layer.button(this.element, 13, 10, 116, 31, TEX_BIGBUTTON2, TEX_BIGBUTTON2_DOWN, null, label, onStart);
        this.startButton.setEnabled(false);
    }
}

export class NCLobbyFunctionWnd { // NCLobbyFunctionWnd OnCreate 0x1009ada0, OnPaint 0x1009aaa0: 120x138 menu with Create / Delete / Re-Login.
    public readonly element: HTMLDivElement;
    public readonly createButton: NDomButton_T;
    public readonly deleteButton: NDomButton_T;
    public readonly reloginButton: NDomButton_T;

    public constructor(layer: NDomLayer, parent: HTMLElement, onCreate: () => void, onDelete: () => void, onRelogin: () => void) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, 120, 138, parent);
        this.element.style.pointerEvents = "auto";

        layer.tile(this.element, 0, 0, 120, 138, 0, 0, 120, 138, TEX_MENU_BACK);
        this.createButton = layer.button(this.element, 13, 20, 96, 23, TEX_BIGBUTTON, TEX_BIGBUTTON_DOWN, null, manager.getSysString(SysString_T.CreateCharacterButton), onCreate);
        this.deleteButton = layer.button(this.element, 13, 45, 96, 23, TEX_BIGBUTTON, TEX_BIGBUTTON_DOWN, null, manager.getSysString(SysString_T.DeleteCharacter), onDelete);
        this.reloginButton = layer.button(this.element, 13, 95, 96, 23, TEX_BIGBUTTON, TEX_BIGBUTTON_DOWN, null, manager.getSysString(SysString_T.ReLogin), onRelogin);
        this.deleteButton.setEnabled(false);
    }
}

export class NCLobbyWnd { // NCLobbyWnd OnCreate 0x1009cff0, OnPaint 0x1009c7e0: character select root, (0,0) ScreenX x ScreenY-52.
    public static getTextures(): string[] {
        return [...NCPawnSelectWnd.getTextures(), TEX_START_BACK, TEX_MENU_BACK, TEX_BIGBUTTON, TEX_BIGBUTTON_DOWN, `?${TEX_BIGBUTTON}_over`, TEX_BIGBUTTON2, TEX_BIGBUTTON2_DOWN, `?${TEX_BIGBUTTON2}_over`];
    }

    public readonly element: HTMLDivElement;
    public onSelect: (index: number) => void = null;
    public onStart: (index: number) => void = null;
    public onCreate: () => void = null;
    public onDelete: (index: number) => void = null;
    public onRestore: (index: number) => void = null;
    public onRelogin: () => void = null;
    public onSystemMessage: (id: number) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly pawnSelect: NCPawnSelectWnd;
    protected readonly startWnd: NCLobbyStartWnd;
    protected readonly functionWnd: NCLobbyFunctionWnd;
    protected readonly labels: HTMLDivElement;
    protected readonly arrLabels: PawnLabelElements_T[] = [];
    protected characters: LobbyCharacter_T[] = [];
    protected selected = -1;

    public constructor(layer: NDomLayer) {
        this.layer = layer;
        this.element = layer.createWindow(0, 0, 0, 0);
        this.element.style.pointerEvents = "none";

        this.labels = layer.createWindow(0, 0, 0, 0, this.element);
        this.pawnSelect = new NCPawnSelectWnd(layer, this.element);
        this.startWnd = new NCLobbyStartWnd(layer, this.element, () => this.gameStart());
        this.functionWnd = new NCLobbyFunctionWnd(layer, this.element, () => this.newCharacter(), () => this.delCharacter(), () => { if (this.onRelogin) this.onRelogin(); });

        this.pawnSelect.combo.onChange = index => this.pick(index);
    }

    public placeOnScreen(screenWidth: number, screenHeight: number) { // NCWnd::MoveChildWindow 0x100351d0: Start anchored bottom-centre (0,-10), menu bottom-right (-34,-10).
        const width = screenWidth, height = screenHeight - BOTTOM_STRIP;

        this.layer.place(this.element, 0, 0, width, height);
        this.layer.place(this.startWnd.element, Math.trunc(width / 2 - 140 / 2), height - 49 - 10);
        this.layer.place(this.functionWnd.element, width - 120 - 34, height - 138 - 10);
    }

    public setVisible(isVisible: boolean) { this.element.hidden = !isVisible; }

    public setCharacters(characters: LobbyCharacter_T[]) {
        if (characters.length > MAX_CHARACTERS) throw new Error(`Lobby holds at most ${MAX_CHARACTERS} characters, got ${characters.length}.`);

        this.characters = characters;
        this.pawnSelect.combo.setItems(characters.map(character => character.name));
        this.setSelected(-1);
    }

    public setSelected(index: number) {
        if (index >= this.characters.length) throw new Error(`Character index ${index} is out of range (${this.characters.length}).`);

        const character = index >= 0 ? this.characters[index] : null;
        const isSelectable = !!character && !character.isDeletionMarked && !isPendingDelete(character);

        this.selected = character?.isDeletionMarked ? -1 : index; // C4 0x1009c722.
        this.pawnSelect.combo.setSelected(index);
        this.pawnSelect.setCharacter(character);
        this.startWnd.startButton.setEnabled(isSelectable);
        this.functionWnd.deleteButton.setEnabled(isSelectable);
    }

    public pick(index: number) { // NCPawnSelectWnd slot75 0x1009c590: a pending-delete pick deselects the pawn and asks systemmsg 1555 instead.
        this.setSelected(index);
        if (this.selected < 0) return;

        if (isPendingDelete(this.characters[index])) {
            if (this.onSelect) this.onSelect(-1);
            if (this.onRestore) this.onRestore(index);

            return;
        }

        if (this.onSelect) this.onSelect(index);
    }

    public gameStart() { // 0x1009b8e0
        if (this.selected < 0 || isPendingDelete(this.characters[this.selected])) return;
        if (this.onStart) this.onStart(this.selected);
    }

    protected newCharacter() { // slot78 0x1009ba10
        if (this.characters.length === MAX_CHARACTERS) {
            if (this.onSystemMessage) this.onSystemMessage(SystemMessage_T.CharacterLimitReached);

            return;
        }

        if (this.onCreate) this.onCreate();
    }

    protected delCharacter() { // slot79 0x1009cb90: confirmation is systemmsg 78 with the character name.
        if (this.selected < 0 || isPendingDelete(this.characters[this.selected])) return;
        if (this.onDelete) this.onDelete(this.selected);
    }

    public setPawnLabels(labels: LobbyPawnLabel_T[]) { // OnPaint 0x1009c849: Draw3DCoordText per pawn; a pending delete adds "Remaining Time : <time>" 9 units higher.
        const canvas = this.layer.getManager().canvas, lineHeight = canvas.getLineHeight(NAMEPLATE_FONT);

        while (this.arrLabels.length < labels.length) {
            const name = document.createElement("canvas");

            name.className = "ndom-absolute";
            this.labels.appendChild(name);
            this.arrLabels.push({ name, time: this.layer.text(this.labels, "", TEXT_COLOR, FontType_T.SMALL, 0, 0), text: null, color: 0, timeText: null });
        }

        this.arrLabels.forEach((element, index) => {
            const label = labels[index];

            element.name.hidden = !label;
            element.time.hidden = !label || label.deleteSeconds <= 0;

            if (!label) return;

            const color = karmaColor(label.karma);

            if (element.text !== label.name || element.color !== color) {
                element.name.width = Math.ceil(canvas.measureText(label.name, NAMEPLATE_FONT)) + 2;
                element.name.height = lineHeight + 2;
                canvas.renderText(element.name.getContext("2d"), 1, 1, color, label.name, NAMEPLATE_FONT, true); // C4 0x1009c92d requests the outlined name font.
                element.text = label.name;
                element.color = color;
            }

            this.layer.place(element.name, label.x - Math.trunc(canvas.measureText(label.name, NAMEPLATE_FONT) / 2) - 1, Math.trunc(label.y - lineHeight) - 1);

            if (element.time.hidden) return;

            const timeText = `${this.layer.getManager().getSysString(SysString_T.DeletionTimeRemaining)} : ${makeTimeStr(this.layer, label.deleteSeconds)}`;

            if (element.timeText !== timeText) {
                this.layer.renderText(element.time, timeText, TEXT_COLOR);
                element.timeText = timeText;
            }

            this.layer.place(element.time, Math.trunc(label.x - this.layer.measureText(timeText) / 2), Math.trunc(label.y - this.layer.getManager().canvas.getLineHeight() * 2));
        });
    }
}

export default NCLobbyWnd;
