import getCommandTokens, { CommandType_T, getSkillCommandId } from "@chronicle/network/command-parser";
import NCScrollBar from "./nc-scroll-bar";
import NDomLayer, { NDOM_EDIT_TEXTURES, NDOM_SCROLL_TEXTURES, type NDomEdit_T, type NDomScrollPane_T } from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import type { TooltipSource_T } from "./nc-tooltip";
import NCMinimizedWnd from "./nc-minimized-wnd";
import { DigitFont_T, FontType_T } from "./nwindow-canvas";
import { MAX_MACRO_COMMANDS, MAX_MACRO_TEXT_LENGTH, SHORTCUT_SLOTS_PER_PAGE, isValidShortCut, MacroCommandType_T, ShortCutType_T, type Macro_T, type MacroCommand_T, type ShortCut_T } from "@chronicle/network/game-packets";
import { SKIN_SLOTS } from "./skin-textures";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { maxChronicle } from "../chronicle-range";

const arrBack = ["macro2_back", "macro1_back", "macro3_back"].map(name => `L2UI_CH3.MacroWnd.${name}`);
export const MACRO_ICON_TEXTURES = Array.from({ length: 7 }, (_, i) => `L2UI.MacroWnd.Macro_Icon${i + 1}`);
const TEX_EDIT = "L2UI_CH3.MacroWnd.macro_edit";
const TEX_TRASH = "L2UI_CH3.InventoryWnd.Inventory_trash";
const TEX_SELECTED = "L2UI.NWindow.item_click";
const TEX_HIGHLIGHT = "L2UI.MacroWnd.Macro_Line_HighLight";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const TEX_FOLDED = "L2UI_CH3.MacroWnd.MacroListIcon";
const TEX_EDITOR_FOLDED = "L2UI_CH3.MacroWnd.MacroEditIcon";
const TEX_PREV = "L2UI_ch3.Button.Prev1";
const TEX_PREV_DOWN = "L2UI_ch3.Button.Prev1_Down";
const TEX_NEXT = "L2UI_ch3.Button.next1";
const TEX_NEXT_DOWN = "L2UI_ch3.Button.next1_down";
const TEX_INFO = "L2UI_ch3.button.SmallButton2";
const TEX_INFO_DOWN = "L2UI_ch3.button.SmallButton2_Down";

// MacroAdd accepts texture indices 0..6.
function getMacroIconIndex(index: number) { return MACRO_ICON_TEXTURES[index] ? index : 0; }
export function getMacroIconTexture(index: number) { return MACRO_ICON_TEXTURES[getMacroIconIndex(index)]; }

export class NCMacroWnd {
    public static getTextures() {
        return [...arrBack, ...MACRO_ICON_TEXTURES, TEX_EDIT, TEX_TRASH, TEX_HIGHLIGHT, ...NCMinimizedWnd.getTextures(TEX_FOLDED), TEX_BUTTON, TEX_BUTTON_DOWN, TEX_PREV, TEX_PREV_DOWN, TEX_NEXT, TEX_NEXT_DOWN, `${TEX_EDIT}_Drag`, `${TEX_TRASH}_Drag`, TEX_SELECTED, TEX_EDITOR_FOLDED, TEX_INFO, TEX_INFO_DOWN, ...NCFrameCtrl.getTextures(), ...NDOM_EDIT_TEXTURES, ...NDOM_SCROLL_TEXTURES];
    }
    public readonly element: HTMLDivElement;
    public readonly editor: HTMLDivElement;
    public readonly info: HTMLDivElement;
    protected readonly minimized: NCMinimizedWnd;
    protected readonly editorMinimized: NCMinimizedWnd;
    public onSave: (macro: Macro_T) => void = null;
    public onUse: (id: number) => void = null;
    public onDelete: (macro: Macro_T, onConfirmed: () => void) => void = null;
    public onHide: () => void = null;
    public onHelp: () => void = null;
    public onError: (id: number) => void = null;
    public onDrop: (id: number, x: number, y: number) => void = null;
    public shortcuts: ReadonlyMap<number, ShortCut_T> = new Map();
    protected readonly layer: NDomLayer;
    protected list: HTMLDivElement;
    protected count: HTMLDivElement;
    protected name: NDomEdit_T;
    protected acronym: NDomEdit_T;
    protected readonly commands: NDomEdit_T[] = [];
    protected commandList: NDomScrollPane_T;
    protected readonly highlights: HTMLDivElement[] = [];
    protected dropIcons: HTMLDivElement[] = [];
    protected icon: HTMLDivElement;
    protected description: HTMLTextAreaElement;
    protected macros: Macro_T[] = [];
    protected current: Macro_T = null;
    protected originalCommands: MacroCommand_T[] = [];
    protected iconIndex = 0;
    protected descriptionText = "";

    public constructor(layer: NDomLayer) {
        const manager = layer.getManager();

        this.layer = layer;
        this.element = layer.createWindow(0, 0, ...this.getWindowSize(0));
        this.element.tabIndex = -1;
        this.editor = layer.createWindow(0, 0, ...this.getWindowSize(1));
        this.editor.tabIndex = -1;
        this.info = layer.createWindow(0, 0, ...this.getWindowSize(2));
        this.minimized = this.createMinimized(this.element, () => this.setVisible(true), 0);
        this.editorMinimized = this.createMinimized(this.editor, () => this.setEditorVisible(true), 1);
        [this.element, this.editor, this.info].forEach((element, index) => {
            const [width] = this.getWindowSize(index);

            element.hidden = true;
            this.drawBackground(element, index);
            NCFrameCtrl.createDOM(
                layer,
                element,
                width,
                manager.getSysString(index === 2 ? SysString_T.MoreInfo : SysString_T.Macro),
                index !== 2,
                index === 1 ? () => this.setEditorVisible(false) : index === 0 ? () => this.setVisible(false) : null,
                null,
                index === 0 ? () => this.minimized.minimize() : index === 1 ? () => { this.setEditorVisible(false); this.editorMinimized.minimize(); } : null
            );
        });
        this.createList();
        this.createEditor();
        this.createInfo();
    }

    protected getWindowSize(index: number): [number, number] { return [256, index === 2 ? 161 : 401]; }
    protected getDropAreas(): [editX: number, trashX: number, y: number, size: number] { return [169, 208, 347, 34]; }
    protected getItemPosition(index: number): [number, number] { return [4 + index % 6 * 37, 4 + Math.trunc(index / 6) * 35]; }
    protected createSelection(button: HTMLElement) { return this.layer.tile(button, 0, 0, 32, 32, 0, 0, 32, 32, TEX_SELECTED); }
    protected createMinimized(element: HTMLDivElement, onRestore: () => void, index: number) {
        return new NCMinimizedWnd(this.layer, element, onRestore, index ? TEX_EDITOR_FOLDED : TEX_FOLDED, index ? SysString_T.MacroEdit : SysString_T.MacroListAltR, false);
    }
    protected drawBackground(element: HTMLDivElement, index: number) {
        const height = index === 2 ? 141 : 381;

        this.layer.tile(element, 0, 20, 256, height, 0, 0, 256, height, arrBack[index]);
    }

    protected createList() {
        const layer = this.layer, manager = layer.getManager();

        layer.text(this.element, manager.getSysString(SysString_T.MacroList), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 32);
        this.count = layer.text(this.element, "(00/24)", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 200, 32);
        this.list = layer.createWindow(6, 45, 244, 285, this.element);
        this.createScrollBar();
        layer.button(this.element, 11, 347, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Add), () => this.edit(null)).setAttribute("aria-label", manager.getSysString(SysString_T.Add));
        layer.button(this.element, 11, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Help), () => { if (this.onHelp) this.onHelp(); }).setAttribute("aria-label", manager.getSysString(SysString_T.Help));
        const [editX, trashX, dropY] = this.getDropAreas();

        this.dropIcons = [this.createDropIcon(editX, dropY, TEX_EDIT, SysString_T.MacroEdit), this.createDropIcon(trashX, dropY, TEX_TRASH, SysString_T.MacroDeletion)];
    }

    protected createDropIcon(x: number, y: number, texture: string, labelId: SysString_T) { // C4 0x100ad360
        const icon = this.layer.tile(this.element, x, y, 34, 34, 0, 0, 34, 34, texture), highlight = this.layer.tile(icon, 0, 0, 34, 34, 0, 0, 34, 34, `${texture}_Drag`);

        highlight.hidden = true;
        this.addDropTooltip(icon, labelId);
        return highlight;
    }

    @maxChronicle("C5")
    protected addDropTooltip(icon: HTMLElement, labelId: SysString_T) { this.layer.tooltip(this.element, icon, this.layer.getManager().getSysString(labelId), 0); }

    protected getDropIndex(event: MouseEvent) {
        const x = this.layer.toUI(event.clientX) - this.element.offsetLeft, y = this.layer.toUI(event.clientY) - this.element.offsetTop;
        const [editX, trashX, dropY, dropSize] = this.getDropAreas();

        return y < dropY || y > dropY + dropSize ? -1 : [editX, trashX].findIndex(dropX => x >= dropX && x <= dropX + dropSize);
    }

    protected getMacroTooltip(macro: Macro_T): TooltipSource_T { return { title: macro.name, lines: [], description: macro.description, minimumWidth: 144 }; } // C4 0x10031a70

    protected createEditor() {
        const layer = this.layer, manager = layer.getManager();

        layer.text(this.editor, manager.getSysString(SysString_T.MacroEdit), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 32);
        layer.text(this.editor, manager.getSysString(SysString_T.Name), NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 65, 63);
        layer.text(this.editor, manager.getSysString(SysString_T.Acronym), NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 65, 86);
        this.name = layer.edit(this.editor, 93, 60, 148, 17, false, 12);
        this.acronym = layer.edit(this.editor, 117, 83, 54, 17, false, 4);
        this.name.input.setAttribute("aria-label", manager.getSysString(SysString_T.Name));
        this.acronym.input.setAttribute("aria-label", manager.getSysString(SysString_T.Acronym));
        this.acronym.input.addEventListener("input", () => this.updateIconName());
        this.icon = layer.tile(this.editor, 17, 55, 32, 32, 0, 0, 32, 32, MACRO_ICON_TEXTURES[0]);
        layer.button(this.editor, 16, 93, 15, 15, TEX_PREV, TEX_PREV_DOWN, null, null, () => this.setIcon((this.iconIndex + 6) % 7)).setAttribute("aria-label", "Previous icon");
        layer.button(this.editor, 36, 93, 15, 15, TEX_NEXT, TEX_NEXT_DOWN, null, null, () => this.setIcon((this.iconIndex + 1) % 7)).setAttribute("aria-label", "Next icon");
        layer.button(this.editor, 177, 82, 66, 21, TEX_INFO, TEX_INFO_DOWN, null, manager.getSysString(SysString_T.MoreInfo), () => this.showDescription()).setAttribute("aria-label", manager.getSysString(SysString_T.MoreInfo));
        this.createCommands();
        layer.button(this.editor, 11, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Help), () => { if (this.onHelp) this.onHelp(); }).setAttribute("aria-label", manager.getSysString(SysString_T.Help));
        layer.button(this.editor, 91, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Save), () => this.save()).setAttribute("aria-label", manager.getSysString(SysString_T.Save));
        layer.button(this.editor, 171, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => this.setEditorVisible(false)).setAttribute("aria-label", manager.getSysString(SysString_T.Cancel));
        this.linkEdits();
    }

    protected linkEdits() { // C4 0x100acab0, 0x100ab500
        this.layer.linkEdits([this.name.input, this.acronym.input]);
        this.layer.linkEdits(this.commands.map(edit => edit.input));
    }

    protected createCommands() {
        const layer = this.layer;
        const rows = this.commandList = this.createCommandList(), width = 202, height = 17;

        for (let i = 0; i < MAX_MACRO_COMMANDS; i++) {
            this.drawLineNumber(rows.content, i);
            const edit = layer.edit(rows.content, 20, 7 + i * 26, width, height, false, 32);

            edit.input.setAttribute("aria-label", `Command ${i + 1}`);
            this.commands.push(edit);
            const highlight = layer.tile(edit, 0, 0, width, height, 0, 0, 193, 16, TEX_HIGHLIGHT);

            highlight.hidden = true;
            highlight.style.pointerEvents = "none";
            edit.insertBefore(highlight, edit.input);
            this.highlights.push(highlight);
        }
    }

    protected createInfo() {
        const layer = this.layer, manager = layer.getManager();

        layer.text(this.info, manager.getSysString(SysString_T.Description), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 32); // C4 0x100aae40
        this.createDescription(9, 48, 238, 77);
        layer.button(this.info, 51, 132, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.OK), () => { this.descriptionText = this.description.value; this.setInfoVisible(false); }).setAttribute("aria-label", manager.getSysString(SysString_T.OK));
        layer.button(this.info, 131, 132, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => { this.setInfoVisible(false); }).setAttribute("aria-label", manager.getSysString(SysString_T.Cancel));
    }

    protected createDescription(x: number, y: number, width: number, height: number) {
        this.description = document.createElement("textarea");
        this.description.className = "ndom-input";
        this.description.maxLength = 32;
        this.description.spellcheck = false;
        this.description.setAttribute("aria-label", this.layer.getManager().getSysString(SysString_T.Description));
        this.layer.place(this.description, x, y, width, height);
        this.info.appendChild(this.description);
    }

    protected createScrollBar() { new NCScrollBar(this.layer, this.element, 235, 45, 285).setRange(0, 1); } // C4 NWindow 0x100ad699

    protected createCommandList() { // C4 NWindow 0x100ab690
        const list = this.layer.scrollPane(this.editor, 7, 125, 242, 239, 26, false, 9);

        list.setContentHeight(312);

        return list;
    }

    protected drawLineNumber(parent: HTMLElement, line: number) { this.layer.digits(parent, String(line).padStart(2, "0"), NWindowStyle.MUTED_LABEL_COLOR, DigitFont_T.NORMAL, 2, 11 + line * 26); } // C4 NWindow 0x100ab690

    public placeOnScreen(_width: number, height: number) {
        this.minimized.place(0, Math.trunc(height * .5 - 252));
        this.editorMinimized.place(0, Math.trunc(height * .5 - 252));
        this.layer.place(this.info, 20, Math.trunc(height * .5 - 172)); // C4 0x100a7ca0
    }

    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        if (visible && this.minimized.isVisible()) this.minimized.restore(true);
        this.element.hidden = !visible;
        this.minimized.hide();
        if (!visible && this.onHide) this.onHide();
    }
    public toggle() { // C4 0x1005be70
        const manager = this.layer.getManager();

        this.setVisible(!this.isVisible());
        if (this.isVisible()) manager.playWindowSound();
        else manager.playWindowCloseSound();
    }

    public hide() { this.setEditorVisible(false); this.setVisible(false); }

    public setEditorVisible(visible: boolean) {
        if (visible && this.editorMinimized.isVisible()) { this.editorMinimized.restore(true); return; }

        if (!visible) this.setInfoVisible(false);
        this.editor.hidden = !visible;
        this.editorMinimized.hide();
        if (!visible) return;

        const acronym = this.current ? this.current.acronym : "", description = this.current ? this.current.description : "";

        this.acronym.setValue(acronym.length <= 4 ? acronym : "");
        if (description.length <= 32) this.description.value = this.descriptionText = description;
        this.commandList.setScroll(0);
        this.commands[0].focus();
        if (this.current) this.setIcon(this.current.icon);
        this.updateIconName();
        this.setInfoVisible(false);
    }

    public highlightCommand(x: number, y: number) {
        if (this.editor.hidden) return;

        const target = document.elementFromPoint(x, y);
        const index = this.commands.findIndex(edit => edit.input === target);

        if (index >= 0) this.highlights[index].hidden = false;
        else if (!(target instanceof Element && target.closest(".ndom-edit") && this.editor.contains(target)))
            this.highlights.forEach(highlight => highlight.hidden = true);
    }

    public dropCommand(text: string, x: number, y: number) {
        if (this.editor.hidden) return false;

        const target = document.elementFromPoint(x, y);
        const edit = this.commands.find(edit => edit.input === target);

        if (!edit) return false;
        this.highlights[this.commands.indexOf(edit)].hidden = true;
        if (text !== null && text.length <= edit.input.maxLength) edit.setValue(text);

        return true;
    }

    public dropAction(id: number, x: number, y: number) {
        if (!this.dropCommand(null, x, y)) return false;
        if ([20, 27, 32, 36, 39].includes(id) || id >= 41 && id <= 49 || id >= 1000) {
            if (this.onError) this.onError(SystemMessage_T.PetSkillCannotBeMacro);
            return true;
        }

        const strings = this.layer.getManager().strings, name = strings.actions[id].macroCommand.toLowerCase();
        const alias = { // Engine 0x1045ed40
            partyinvite: CommandType_T.Invite, partyleave: CommandType_T.Leave, partydismiss: CommandType_T.Dismiss,
            petpickup: CommandType_T.petpickup, manufacture: CommandType_T.manufacture, commend: CommandType_T.evaluate,
            leaderchange: CommandType_T.changepartyleader, manufacture2: CommandType_T.manufacture2, unsummon: CommandType_T.unsummon,
            summonmove: CommandType_T.summonmove, petmove: CommandType_T.petmove, invitechannel: CommandType_T.invitechannel,
            socialwaitinga: CommandType_T.socialwaitinga, recstartstop: CommandType_T.startend_videorecording, storefind: CommandType_T.findprivatestore
        }[name];
        const entry = Object.entries(strings.commands).find(([, command]) => command.toLowerCase() === name);

        if (alias === undefined && !entry) throw new Error(`Missing macro command for action '${id}'.`);

        this.dropCommand(`/${strings.commands[alias === undefined ? Number(entry[0]) : alias]}`, x, y);
        return true;
    }

    protected setIcon(index: number) {
        this.iconIndex = getMacroIconIndex(index);
        this.layer.setTile(this.icon, 32, 32, 0, 0, 32, 32, MACRO_ICON_TEXTURES[this.iconIndex]);
    }

    public setInfoVisible(visible: boolean) {
        this.info.hidden = !visible;
        if (!visible) return;

        this.description.value = this.descriptionText;
    }

    protected showDescription() {
        this.setInfoVisible(this.info.hidden);
        if (this.info.hidden) return;

        this.layer.getManager().playWindowSound();
        this.description.focus(); // NCWnd::SetFocus C4 0x1005bf17
    }

    public edit(macro: Macro_T) {
        if (!macro && this.macros.length >= 24) { if (this.onError) this.onError(SystemMessage_T.MacroLimitReached); return; }

        this.current = macro;
        this.originalCommands = macro?.commands ?? [];
        this.name.setValue(macro ? macro.name : "");
        if (!macro) this.setIcon(0);
        this.commands.forEach((edit, index) => {
            const command = this.originalCommands.find(command => command.index === index + 1);

            edit.setValue(command ? this.getCommandText(command) : "");
        });
        this.setInfoVisible(false);
        if (this.editor.hidden) this.layer.getManager().playWindowSound();
        this.setEditorVisible(true);
    }

    protected getCommandText(command: MacroCommand_T) {
        if (command.command) return command.command;
        const strings = this.layer.getManager().strings;

        switch (command.type) {
            case MacroCommandType_T.SKILL: {
                const name = strings.skillInfos[`${command.data1}:${command.data2}`]?.name || strings.skillNames[command.data1];

                return name ? `/${strings.commands[CommandType_T.useskill]} ${name}` : "";
            }
            case MacroCommandType_T.ACTION: {
                const action = strings.actions[command.data1];

                return action?.command ? `/${action.command}` : "";
            }
            case MacroCommandType_T.SHORTCUT: return `/${strings.commands[CommandType_T.useshortcut]} ${command.data1 + 1} ${command.data2 + 1}`;
            case MacroCommandType_T.DELAY: return `/${strings.commands[CommandType_T.delay]} ${command.data1}`;
            default: return "";
        }
    }

    protected save() {
        const commands: MacroCommand_T[] = [];
        for (let i = 0; i < MAX_MACRO_COMMANDS; i++) {
            const text = this.commands[i].getValue();
            const original = this.originalCommands.find(command => command.index === i + 1);
            // Several IDs can share a skill name.
            const preserve = original && ![MacroCommandType_T.CHAT, MacroCommandType_T.SHORTCUT, MacroCommandType_T.DELAY].includes(original.type) && text === this.getCommandText(original);

            if (!text && !preserve) continue;
            if (commands.length !== i) { if (this.onError) this.onError(SystemMessage_T.InvalidMacro); return; }
            if (preserve) { commands.push(original); continue; }
            const command = { index: i + 1, type: MacroCommandType_T.CHAT, data1: 0, data2: 0, command: text };
            const strings = this.layer.getManager().strings, tokens = getCommandTokens(text);
            const entry = text[0] === "/" && Object.entries(strings.commands).find(([, name]) => `/${name.toLowerCase()}` === tokens[0].toLowerCase());
            const type = entry ? Number(entry[0]) : -1; // C4 0x100aa22e accepts unknown slash commands.

            if (type === CommandType_T.useskill) {
                // Skill 88 has two spaces in its name.
                const skillId = getSkillCommandId(strings.skillCommands, text.slice(tokens[0].length).trim()) || getSkillCommandId(strings.skillCommands, tokens.slice(1).join(" "));

                command.type = MacroCommandType_T.SKILL;
                command.data1 = skillId || 0;
                command.data2 = skillId ? 1 : 0;
                command.command = "";
            } else if (type >= CommandType_T.useshortcut && type <= CommandType_T.useshortcutstand || type === CommandType_T.delay) {
                const data1 = parseInt(tokens[1], 10), data2 = type === CommandType_T.delay ? 0 : parseInt(tokens[2], 10);

                if (!Number.isFinite(data1) || data1 < 1 || data1 > 0x7fffffff || type !== CommandType_T.delay && (!isValidShortCut(data1 - 1, data2 - 1) || this.shortcuts.get((data1 - 1) * SHORTCUT_SLOTS_PER_PAGE + data2 - 1)?.type === ShortCutType_T.TYPE_MACRO)) { if (this.onError) this.onError(SystemMessage_T.InvalidMacro); return; }
                if (type === CommandType_T.useshortcut || type === CommandType_T.delay) {
                    command.type = type === CommandType_T.delay ? MacroCommandType_T.DELAY : MacroCommandType_T.SHORTCUT;
                    command.data1 = type === CommandType_T.delay ? data1 : data1 - 1;
                    command.data2 = type === CommandType_T.useshortcut ? data2 - 1 : 0;
                    command.command = "";
                }
            }
            commands.push(command);
        }
        const textLength = commands.reduce((total, row) => total + row.command.length, 0);
        if (!commands.length || textLength > MAX_MACRO_TEXT_LENGTH) { if (this.onError) this.onError(SystemMessage_T.InvalidMacro); return; }
        const name = this.name.getValue(), lower = name.toLowerCase();
        let id = 0;

        if (!name) id = SystemMessage_T.EnterMacroName;
        else if (!this.current && this.macros.length >= 24) id = SystemMessage_T.MacroLimitReached; // A list update can fill the last slot while Add is open.
        // appStricmp, C4 0x100aba04
        else if (this.macros.some(macro => macro.id !== this.current?.id && macro.name.toLowerCase() === lower)) id = SystemMessage_T.MacroNameAlreadyUsed;
        if (id) { if (this.onError) this.onError(id); return; }

        if (this.onSave) this.onSave({ id: this.current ? this.current.id : 0, name, acronym: this.acronym.getValue(), description: this.descriptionText, icon: this.iconIndex, commands });
        this.setEditorVisible(false);
    }

    protected updateIconName() { // C4 NCMacroEditWnd 0x100aa3fc
        this.icon.replaceChildren();
        this.placeMacroAcronym(this.icon, this.acronym.getValue());
    }

    protected placeMacroAcronym(button: HTMLElement, acronym: string) {
        for (let i = 0; i < acronym.length; i++)
            this.layer.text(button, acronym[i], NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 4 + i % 2 * 13, 4 + Math.trunc(i / 2) * 13);
    }

    protected closeDeletedMacro() { // C4 NWindow 0x100a985b
        this.setEditorVisible(false);
        this.current = null;
        this.originalCommands = [];
    }

    public setMacros(macros: Macro_T[]) {
        if (this.current) {
            const current = macros.find(macro => macro.id === this.current.id);

            if (current) this.current = current;
            else this.closeDeletedMacro();
        }
        this.macros = macros;
        this.list.replaceChildren();
        this.layer.renderText(this.count, `(${String(macros.length).padStart(2, "0")}/24)`, NWindowStyle.DEFAULT_COLOR);
        macros.slice(0, 24).forEach((macro, index) => {
            const button = document.createElement("button"), texture = getMacroIconTexture(macro.icon);

            button.type = "button";
            button.className = "ndom-inventory-item";
            button.setAttribute("aria-label", macro.name);
            this.layer.place(button, ...this.getItemPosition(index), 32, 32);
            this.layer.tile(button, 0, 0, 32, 32, 0, 0, 32, 32, texture);
            this.layer.tooltip(this.element, button, this.getMacroTooltip(macro));
            this.placeMacroAcronym(button, macro.acronym);
            const selected = this.createSelection(button);

            selected.hidden = true;
            button.addEventListener("mousedown", event => {
                if (event.button !== 0) return;

                event.preventDefault();
                selected.hidden = false;
                let isDragging = false;

                this.layer.beginDrag(move => {
                    const dropIndex = this.getDropIndex(move);

                    this.dropIcons.forEach((icon, index) => icon.hidden = index !== dropIndex); // 0x100a9650
                    if (isDragging) return;

                    isDragging = true;
                    this.layer.getManager().setCursor(`url(${this.layer.getWrapUrl(texture)}) 16 16, default`);
                    document.documentElement.classList.add("ndom-item-drag");
                }, end => {
                    selected.hidden = true;
                    this.dropIcons.forEach(icon => icon.hidden = true);
                    if (isDragging) {
                        this.layer.getManager().setCursor("");
                        document.documentElement.classList.remove("ndom-item-drag");
                    }
                    if (!(end instanceof MouseEvent) || end.type !== "mouseup" && end.type !== "pointerup" || this.element.hidden || button.parentElement !== this.list) return;

                    const rect = button.getBoundingClientRect(), dropIndex = this.getDropIndex(end);

                    if (dropIndex === 0) this.edit(macro);
                    else if (dropIndex === 1) {
                        if (this.onDelete) this.onDelete(macro, () => { if (this.current?.id === macro.id) this.closeDeletedMacro(); });
                    }
                    else if (end.clientX >= rect.left && end.clientX < rect.right && end.clientY >= rect.top && end.clientY < rect.bottom) { if (this.onUse) this.onUse(macro.id); }
                    else if (this.onDrop) this.onDrop(macro.id, end.clientX, end.clientY);
                });
            });
            this.list.appendChild(button);
        });
    }
}

export default NCMacroWnd;
