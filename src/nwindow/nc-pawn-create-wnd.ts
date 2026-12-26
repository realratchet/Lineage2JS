import { characterCreationRaces } from "../build-settings";
import type { CharTemplate_T } from "@chronicle/network/game-packets";
import { FACE_OPTIONS, HAIR_COLOR_OPTIONS, HAIR_STYLE_FEMALE, HAIR_STYLE_MALE } from "@chronicle/nwindow/pawn-create-options";
import { FontType_T } from "./nwindow-canvas";
import { NDOM_EDIT_TEXTURES, NDomLayer, NDomButton_T, NDomEdit_T } from "./ndom";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import SystemMessage_T from "./system-message";
import NWindowStyle from "./nwindow-style";

export type PawnCreateStep_T = "race" | "class" | "sex" | "appearance";
export type PawnCreateSelection_T = { race: number, isMystic: boolean, sex: PawnCreateSex_T, hairStyle: number, hairColor: number, face: number, step: PawnCreateStep_T };
export type PawnCreateTemplate_T = CharTemplate_T;

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const BOTTOM_STRIP = 52;
const RACE_DWARF = 4;

const TEX_SETUP_BACK = "L2UI_CH3.LobbyWnd.select2_back";
const TEX_TEXTBACKLINE = "L2UI_CH3.Etc.textbackline";
const TEX_MENU_BACK = "L2UI_CH3.LobbyWnd.lobby_menuback";
const TEX_TEXTBOX1 = "L2UI_CH3.Etc.textbox1";
const TEX_TEXTBOX2 = "L2UI_CH3.Etc.textbox2";
const TEX_TEXTBOX3 = "L2UI_CH3.Etc.textbox3";

type PawnCreateSkin_T = {
    setup: Rect_T, nameLabel: SysString_T, labelX: number, labelY: number[],
    nameEdit: Rect_T, selectX: number, selectY: number[], selectWidth: number, selectHeight: number, selectText: Point_T,
    arrowWidth: number, prev: [string, string], next: [string, string], prevX: number,
    info: Rect_T, infoText: Point_T, infoTextWidth: number,
    button: string, buttonDown: string, buttonOver: string, buttonWidth: number, buttonHeight: number, buttonY: [number, number], menu: Rect_T, roundButtons: string
};

type Point_T = [number, number];
type Rect_T = [number, number, number, number];

const pawnCreateSkin: PawnCreateSkin_T = {
    setup: [24, 27, 256, 205], nameLabel: SysString_T.CharacterNameLabel, labelX: 33, labelY: [20, 55, 79, 103, 127, 151, 175],
    nameEdit: [66, 17, 128, 17], selectX: 86, selectY: [52, 76, 100, 124, 148, 172], selectWidth: 136, selectHeight: 17, selectText: [3, 3],
    arrowWidth: 15, prev: ["L2UI_CH3.Button.PREV1", "L2UI_CH3.Button.PREV1_down"], next: ["L2UI_CH3.Button.NEXT1", "L2UI_CH3.Button.NEXT1_down"], prevX: 136 - 33,
    info: [24, 249, 256, 205], infoText: [7, 7], infoTextWidth: 242,
    button: SKIN_SLOTS.bigButton, buttonDown: SKIN_SLOTS.bigButtonDown, buttonOver: `${SKIN_SLOTS.bigButton}_over`, buttonWidth: 96, buttonHeight: 23, buttonY: [20, 45], menu: [120 + 34, 138 + 10, 120, 138], roundButtons: "l2ui.LobbyWnd"
};

const RACE_OPTIONS = [SysString_T.Human, SysString_T.Elf, SysString_T.DarkElf, SysString_T.Orc, SysString_T.Dwarf]; // NCPawnSetupWnd init 0x100ce9c0 / sex pick 0x100ceff0: sysstring ids per selector.
enum PawnCreateClass_T { Unselected = -1, Fighter = 0, Mystic = 1 }
enum PawnCreateSex_T { Unselected = -1, Male = 0, Female = 1 }

const CLASS_OPTIONS = [SysString_T.Fighter, SysString_T.Mystic];
const SEX_OPTIONS = [SysString_T.Male, SysString_T.Female];

const BASE_CLASS_IDS = [[0, 10], [18, 25], [31, 38], [44, 49], [53]]; // 0x100cc610: base class id per race, fighter / mystic.

export class NCSelectCtrl { // NCSelectCtrl OnCreate 0x100ce7b0, OnPaint 0x100cc980: "value < >" selector, arrows wrap the index.
    public readonly element: HTMLDivElement;
    public onChange: (index: number) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly caption: HTMLDivElement;
    protected readonly prevButton: NDomButton_T;
    protected readonly nextButton: NDomButton_T;
    protected options: number[] = [];
    protected index = -1;
    protected isEnabled = true;

    public constructor(layer: NDomLayer, parent: HTMLElement, x: number, y: number) {
        const width = pawnCreateSkin.selectWidth, height = pawnCreateSkin.selectHeight;

        this.layer = layer;
        this.element = layer.createWindow(x, y, width, height, parent);

        layer.tile(this.element, 0, 0, 8, 17, 0, 0, 8, 17, TEX_TEXTBOX1);
        layer.tile(this.element, 8, 0, width - 54, 17, 0, 0, 8, 17, TEX_TEXTBOX2);
        layer.tile(this.element, width - 46, 0, 8, 17, 0, 0, 8, 17, TEX_TEXTBOX3);
        this.caption = layer.text(this.element, "", TEXT_COLOR, FontType_T.SMALL, ...pawnCreateSkin.selectText);
        this.caption.hidden = true;
        this.prevButton = layer.button(this.element, pawnCreateSkin.prevX, 1, pawnCreateSkin.arrowWidth, 15, ...pawnCreateSkin.prev, pawnCreateSkin.prev[0], null, () => this.step(-1));
        this.nextButton = layer.button(this.element, width - pawnCreateSkin.arrowWidth, 1, pawnCreateSkin.arrowWidth, 15, ...pawnCreateSkin.next, pawnCreateSkin.next[0], null, () => this.step(1));
    }

    public getCount() { return this.options.length; }

    public setOptions(options: number[]) { this.options = options; }

    public setIndex(index: number) {
        this.index = index;
        this.caption.hidden = index < 0 || index >= this.options.length;

        if (!this.caption.hidden) this.layer.renderText(this.caption, this.layer.getManager().getSysString(this.options[index]), TEXT_COLOR);
    }

    public setEnabled(isEnabled: boolean) {
        this.isEnabled = isEnabled;
        this.prevButton.setEnabled(isEnabled);
        this.nextButton.setEnabled(isEnabled);
    }

    protected step(direction: number) { // slot75 0x100cc2e0 / slot76 0x100cc330
        const count = this.options.length;

        if (count === 0 || !this.isEnabled) return;

        let index = this.index + direction;

        if (index < 0) index = count - 1;
        if (index >= count) index = 0;

        this.setIndex(index);

        if (this.onChange) this.onChange(index);
    }
}

export class NCPawnSetupWnd { // NCPawnSetupWnd OnCreate 0x100cf680, OnPaint 0x100cce00: (24,27) 256x205 name / race / class / gender / hair / face form.
    public readonly element: HTMLDivElement;
    public readonly nameEdit: NDomEdit_T;
    public onPick: (step: PawnCreateStep_T) => void = null;
    public onMissing: (id: SystemMessage_T) => void = null;
    public race = -1;
    public classType = PawnCreateClass_T.Unselected;
    public sex = PawnCreateSex_T.Unselected;
    public hairStyle = -1;
    public hairColor = -1;
    public face = -1;
    protected readonly raceCtrl: NCSelectCtrl;
    protected readonly classCtrl: NCSelectCtrl;
    protected readonly sexCtrl: NCSelectCtrl;
    protected readonly hairStyleCtrl: NCSelectCtrl;
    protected readonly hairColorCtrl: NCSelectCtrl;
    protected readonly faceCtrl: NCSelectCtrl;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        const manager = layer.getManager();

        this.element = layer.createWindow(...pawnCreateSkin.setup, parent);
        this.element.style.pointerEvents = "auto";

        layer.tile(this.element, 0, 0, pawnCreateSkin.setup[2], pawnCreateSkin.setup[3], 0, 0, pawnCreateSkin.setup[2], pawnCreateSkin.setup[3], TEX_SETUP_BACK);
        [pawnCreateSkin.nameLabel, SysString_T.Race, SysString_T.Class, SysString_T.Gender, SysString_T.Hairstyle, SysString_T.HairColor, SysString_T.Face].forEach((id, index) => layer.text(this.element, manager.getSysString(id), TEXT_COLOR, FontType_T.SMALL, pawnCreateSkin.labelX, pawnCreateSkin.labelY[index]));

        const createSelect = (index: number) => new NCSelectCtrl(layer, this.element, pawnCreateSkin.selectX, pawnCreateSkin.selectY[index]);

        this.nameEdit = layer.edit(this.element, ...pawnCreateSkin.nameEdit);
        this.raceCtrl = createSelect(0);
        this.classCtrl = createSelect(1);
        this.sexCtrl = createSelect(2);
        this.hairStyleCtrl = createSelect(3);
        this.hairColorCtrl = createSelect(4);
        this.faceCtrl = createSelect(5);

        this.raceCtrl.setOptions(characterCreationRaces.map(race => RACE_OPTIONS[race]));
        this.classCtrl.setOptions(CLASS_OPTIONS);
        this.sexCtrl.setOptions(SEX_OPTIONS);
        this.hairStyleCtrl.setOptions(HAIR_STYLE_FEMALE);
        this.hairColorCtrl.setOptions(HAIR_COLOR_OPTIONS);
        this.faceCtrl.setOptions(FACE_OPTIONS);
        this.setEnabled(1);

        this.raceCtrl.onChange = index => this.pickRace(characterCreationRaces[index]);
        this.classCtrl.onChange = index => this.pickClass(index as PawnCreateClass_T);
        this.sexCtrl.onChange = index => this.pickSex(index as PawnCreateSex_T);
        this.hairStyleCtrl.onChange = index => { this.hairStyle = index; this.pick("appearance"); };
        this.hairColorCtrl.onChange = index => { this.hairColor = index; this.pick("appearance"); };
        this.faceCtrl.onChange = index => { this.face = index; this.pick("appearance"); };
    }

    protected setEnabled(count: number) {
        [this.raceCtrl, this.classCtrl, this.sexCtrl, this.hairStyleCtrl, this.hairColorCtrl, this.faceCtrl].forEach((ctrl, index) => ctrl.setEnabled(index < count));
    }

    protected syncIndices() { // 0x100cec35: each selector shows its value, or nothing when the value is past its list.
        const pairs: [NCSelectCtrl, number][] = [[this.raceCtrl, characterCreationRaces.indexOf(this.race)], [this.classCtrl, this.classType], [this.sexCtrl, this.sex], [this.hairStyleCtrl, this.hairStyle], [this.hairColorCtrl, this.hairColor], [this.faceCtrl, this.face]];

        for (const [ctrl, value] of pairs)
            ctrl.setIndex(value < ctrl.getCount() ? value : -1);
    }

    protected pick(step: PawnCreateStep_T) {
        const missing = [this.race, this.classType, this.sex].slice(0, { race: 0, class: 1, sex: 2, appearance: 3 }[step]).findIndex(value => value < 0); // 0x100ced90, 0x100ceff0, 0x100cd350: a reopened form keeps its selectors enabled

        if (missing >= 0) {
            [this.classCtrl, this.sexCtrl, this.hairStyleCtrl, this.hairColorCtrl, this.faceCtrl].slice(missing).forEach(ctrl => ctrl.setIndex(-1));
            this.onMissing([SystemMessage_T.SelectCreationRace, SystemMessage_T.SelectCreationOccupation, SystemMessage_T.SelectCreationGender][missing]);
            return;
        }

        if (this.onPick) this.onPick(step);
    }

    protected pickRace(race: number) { // slot74 0x100ceba0
        this.race = race;
        this.classType = PawnCreateClass_T.Unselected;
        this.sex = PawnCreateSex_T.Unselected;
        this.hairStyle = this.hairColor = this.face = -1;
        this.classCtrl.setOptions(race === RACE_DWARF ? [CLASS_OPTIONS[PawnCreateClass_T.Fighter]] : CLASS_OPTIONS);
        this.syncIndices();
        this.setEnabled(2);
        this.pick("race");
    }

    protected pickClass(classType: PawnCreateClass_T) { // slot75 0x100ced90
        this.classType = classType;
        this.sex = PawnCreateSex_T.Unselected;
        this.hairStyle = this.hairColor = this.face = -1;
        this.syncIndices();
        if (this.race >= 0) this.setEnabled(3);
        this.pick("class");
    }

    protected pickSex(sex: PawnCreateSex_T) { // slot76 0x100ceff0
        this.sex = sex;
        this.hairStyle = this.hairColor = this.face = 0;
        this.hairStyleCtrl.setOptions(sex === PawnCreateSex_T.Male ? HAIR_STYLE_MALE : HAIR_STYLE_FEMALE);
        this.syncIndices();
        this.setEnabled(6);
        this.pick("sex");
    }

    public getSelection(step: PawnCreateStep_T): PawnCreateSelection_T {
        return { race: this.race, isMystic: this.classType === PawnCreateClass_T.Mystic, sex: this.sex, hairStyle: this.hairStyle, hairColor: this.hairColor, face: this.face, step };
    }

    public reset() {
        this.race = -1;
        this.classType = PawnCreateClass_T.Unselected;
        this.sex = PawnCreateSex_T.Unselected;
        this.hairStyle = this.hairColor = this.face = -1;
        this.nameEdit.setValue("");
        this.classCtrl.setOptions(CLASS_OPTIONS);
        this.hairStyleCtrl.setOptions(HAIR_STYLE_FEMALE);
        this.syncIndices(); // 0x100cd260 leaves the selectors enabled
    }
}

export class NCPawnInfoWnd { // NCPawnInfoWnd OnCreate 0x100ccc10, OnPaint 0x100ccc70: (24,249) 256x205 class description box.
    public readonly element: HTMLDivElement;
    protected readonly layer: NDomLayer;
    protected readonly description: HTMLDivElement;

    public constructor(layer: NDomLayer, parent: HTMLElement) {
        this.layer = layer;
        this.element = layer.createWindow(...pawnCreateSkin.info, parent);
        this.element.style.pointerEvents = "auto";

        const [, , width, height] = pawnCreateSkin.info;

        layer.tile(this.element, 0, 0, width, height, 0, 0, width, height, TEX_SETUP_BACK);
        for (let i = 1; i < 13; i += 2)
            layer.tile(this.element, 5, i * 15 + 5, width - 10, 15, 0, 0, 8, 15, TEX_TEXTBACKLINE);

        this.description = layer.createWindow(...pawnCreateSkin.infoText, width - pawnCreateSkin.infoText[0], height - pawnCreateSkin.infoText[1], this.element);
        this.description.style.overflow = "hidden";
        this.setDescription(0);
    }

    public setDescription(index: number) {
        const text = index < 0 ? "" : this.layer.getManager().strings.classNames[index];

        if (text === undefined) throw new Error(`Missing character description ${index}.`);

        this.description.replaceChildren();
        this.layer.wrappedText(this.description, 0, 0, TEXT_COLOR, text, pawnCreateSkin.infoTextWidth, 6);
    }
}

export class NCPawnCreateFunctionWnd { // NCPawnCreateFunctionWnd OnCreate 0x100cbfb0, OnPaint 0x100cbd40: 120x138 menu with Create Character / Previous.
    public readonly element: HTMLDivElement;

    public constructor(layer: NDomLayer, parent: HTMLElement, onCreate: () => void, onBack: () => void) {
        const manager = layer.getManager();

        const [, , width, height] = pawnCreateSkin.menu, x = 13;
        const over = layer.hasTexture(pawnCreateSkin.buttonOver) ? pawnCreateSkin.buttonOver : pawnCreateSkin.button;

        this.element = layer.createWindow(0, 0, width, height, parent);
        this.element.style.pointerEvents = "auto";

        layer.tile(this.element, 0, 0, width, height, 0, 0, width, height, TEX_MENU_BACK);
        layer.button(this.element, x, pawnCreateSkin.buttonY[0], pawnCreateSkin.buttonWidth, pawnCreateSkin.buttonHeight, pawnCreateSkin.button, pawnCreateSkin.buttonDown, over, manager.getSysString(SysString_T.CreateCharacter), onCreate);
        layer.button(this.element, x, pawnCreateSkin.buttonY[1], pawnCreateSkin.buttonWidth, pawnCreateSkin.buttonHeight, pawnCreateSkin.button, pawnCreateSkin.buttonDown, over, manager.getSysString(SysString_T.Previous), onBack);
    }
}

export class NCPawnCreateWnd { // NCPawnCreateWnd OnCreate 0x100cfbd0: character create root, (0,0) ScreenX x ScreenY-52, no paint of its own.
    public static getTextures(): string[] {
        return [
            TEX_SETUP_BACK, TEX_TEXTBACKLINE, TEX_MENU_BACK,
            TEX_TEXTBOX1, TEX_TEXTBOX2, TEX_TEXTBOX3, ...pawnCreateSkin.prev, ...pawnCreateSkin.next, pawnCreateSkin.button, pawnCreateSkin.buttonDown, `?${pawnCreateSkin.buttonOver}`,
            ...["left", "right", "zoomin", "zoomout"].flatMap(name => [`${pawnCreateSkin.roundButtons}.${name}`, `${pawnCreateSkin.roundButtons}.${name}_click`]), ...NDOM_EDIT_TEXTURES
        ];
    }

    public readonly element: HTMLDivElement;
    public onChange: (selection: PawnCreateSelection_T) => void = null;
    public onRotate: (direction: number) => void = null;
    public onZoom: (isIn: boolean) => void = null;
    public onCreate: (name: string, selection: PawnCreateSelection_T) => void = null;
    public onBack: () => void = null;
    public onSystemMessage: (id: SystemMessage_T) => void = null;
    protected readonly layer: NDomLayer;
    protected readonly setup: NCPawnSetupWnd;
    protected readonly info: NCPawnInfoWnd;
    protected readonly functionWnd: NCPawnCreateFunctionWnd;
    protected readonly leftButton: NDomButton_T;
    protected readonly rightButton: NDomButton_T;
    protected readonly zoomInButton: NDomButton_T;
    protected readonly zoomOutButton: NDomButton_T;
    protected templates: PawnCreateTemplate_T[] = [];
    protected step: PawnCreateStep_T = "race";
    protected isZoomed = false;

    public constructor(layer: NDomLayer) {
        this.layer = layer;
        this.element = layer.createWindow(0, 0, 0, 0);
        this.element.style.pointerEvents = "none";

        this.setup = new NCPawnSetupWnd(layer, this.element);
        this.info = new NCPawnInfoWnd(layer, this.element);
        this.functionWnd = new NCPawnCreateFunctionWnd(layer, this.element, () => this.create(), () => { if (this.onBack) this.onBack(); });

        this.leftButton = this.createRoundButton("left", null, isDown => { if (this.onRotate) this.onRotate(isDown ? 2 : 0); }); // flag 2 buttons (0x100cfd77): no implicit '_over' texture
        this.rightButton = this.createRoundButton("right", null, isDown => { if (this.onRotate) this.onRotate(isDown ? -2 : 0); });
        this.zoomInButton = this.createRoundButton("zoomin", () => this.toggleZoom());
        this.zoomOutButton = this.createRoundButton("zoomout", () => this.toggleZoom());

        this.showControls(false);

        this.setup.onPick = step => this.pick(step);
        this.setup.onMissing = id => {
            this.showControls(false);
            this.onSystemMessage(id);
        };
    }

    protected createRoundButton(name: string, onPress: () => void, onHold: (isDown: boolean) => void = null): NDomButton_T {
        const normal = `${pawnCreateSkin.roundButtons}.${name}`;
        const button = this.layer.button(this.element, 0, 0, 44, 44, normal, `${normal}_click`, normal, null, onPress, onHold);

        button.style.pointerEvents = "auto";

        return button;
    }

    protected showControls(isShown: boolean) { // 0x100cc7e0: round buttons appear once race, class and gender are chosen; hiding clears the zoom.
        if (!isShown) this.isZoomed = false;

        this.leftButton.hidden = !isShown;
        this.rightButton.hidden = !isShown;
        this.zoomInButton.hidden = !isShown || this.isZoomed;
        this.zoomOutButton.hidden = !isShown || !this.isZoomed;
    }

    protected toggleZoom() { // slot76 0x100ce610
        this.isZoomed = !this.isZoomed;
        this.showControls(true);

        if (this.onZoom) this.onZoom(this.isZoomed);
    }

    protected pick(step: PawnCreateStep_T) {
        this.step = step;

        if (step === "race") this.info.setDescription(-1);
        if (step === "class") this.info.setDescription(this.setup.race * 2 + this.setup.classType + 1);
        if (step === "sex") this.showControls(false);
        if (step !== "appearance") this.showControls(step === "sex");
        if (this.onChange) this.onChange(this.setup.getSelection(step));
    }

    protected validateName(name: string): SystemMessage_T { // 0x100cdd00
        if (name.length === 0 || name.length > 16) return SystemMessage_T.InvalidCharacterNameLength;
        if (this.setup.race < 0) return SystemMessage_T.SelectCreationRace;
        if (this.setup.classType < 0) return SystemMessage_T.SelectCreationOccupation;
        if (this.setup.sex < 0) return SystemMessage_T.SelectCreationGender;
        if (this.setup.hairStyle < 0) return SystemMessage_T.SelectCreationHairstyle;

        return this.isValidName(name) ? null : SystemMessage_T.InvalidName;
    }

    protected getFilterText(name: string) { return name.replace(/[A-Z]/g, c => c.toLowerCase()); } // C4 0x10072fb9.

    protected isValidName(name: string) { // 0x1006a570, 0x10081c50
        const manager = this.layer.getManager(), text = this.getFilterText(name);

        if (!manager.canvas.hasCharacterNameGlyphs(name) || manager.strings.characterNameFilter.some(word => text.includes(word))) return false;

        const normalized = name.toLowerCase();

        return !Object.values(manager.strings.npcNames).some(npc => npc.toLowerCase() === normalized);
    }

    protected create() { // slot78 0x100ce4e0
        const error = this.validateName(this.setup.nameEdit.getValue());

        if (error) {
            if (error === SystemMessage_T.InvalidName) this.setup.nameEdit.setValue("");
            if (error === SystemMessage_T.InvalidName || error === SystemMessage_T.InvalidCharacterNameLength) this.setup.nameEdit.focus();
            if (this.onSystemMessage) this.onSystemMessage(error);
            return;
        }

        if (this.onCreate) this.onCreate(this.setup.nameEdit.getValue(), this.setup.getSelection(this.step));
    }

    protected rejectName(id: SystemMessage_T) {
        this.onSystemMessage(id);
        this.setup.nameEdit.setValue("");
        this.setup.nameEdit.focus();
    }

    public showCreationFailure(reason: number) { // C4 0x100658f0.
        switch (reason) {
            case 0: this.onSystemMessage(SystemMessage_T.CharacterCreationFailed); break;
            case 1:
                this.onSystemMessage(SystemMessage_T.CharacterLimitReached);
                this.setup.reset();
                this.step = "race";
                this.showControls(false);
                break;
            case 2: this.rejectName(SystemMessage_T.NameAlreadyExists); break;
            case 3: this.rejectName(SystemMessage_T.InvalidCharacterNameLength); break;
            case 4: this.rejectName(SystemMessage_T.InvalidName); break;
        }
    }

    public placeOnScreen(screenWidth: number, screenHeight: number) { // NCWnd::MoveChildWindow 0x100351d0: round buttons anchored bottom-centre at dy -56, menu bottom-right (-34,-10).
        const width = screenWidth, height = screenHeight - BOTTOM_STRIP;
        const centre = Math.trunc(width / 2 - 44 / 2), y = height - 44 - 56;

        this.layer.place(this.element, 0, 0, width, height);
        this.layer.place(this.leftButton, centre - 66, y);
        this.layer.place(this.zoomInButton, centre, y);
        this.layer.place(this.zoomOutButton, centre, y);
        this.layer.place(this.rightButton, centre + 66, y);
        this.layer.place(this.functionWnd.element, width - pawnCreateSkin.menu[0], height - pawnCreateSkin.menu[1]);
    }

    public setVisible(isVisible: boolean) {
        this.element.hidden = !isVisible;
        if (isVisible) this.setup.nameEdit.focus(); // C4 NWindow 0x100cc550
    }

    public setTemplates(templates: PawnCreateTemplate_T[]) {
        this.templates = templates;
        this.setup.reset();
        this.step = "race";
        this.info.setDescription(-1); // C4 NWindow 0x100ce4d5
        this.showControls(false);
    }

    public getTemplate(selection: PawnCreateSelection_T): PawnCreateTemplate_T {
        const classId = BASE_CLASS_IDS[selection.race][selection.isMystic ? 1 : 0];
        const template = this.templates.find(entry => entry.classId === classId);

        if (template) return template;

        throw new Error(`No character template for race ${selection.race} class ${classId}.`);
    }
}

export default NCPawnCreateWnd;
