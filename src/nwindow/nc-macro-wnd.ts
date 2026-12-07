import getCommandTokens, { CommandType_T, getSkillCommandId } from "../network/command-parser";
import NDomLayer, { NDOM_EDIT_TEXTURES, NDOM_SCROLL_TEXTURES, type NDomEdit_T, type NDomScrollPane_T } from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCMinimizedWnd from "./nc-minimized-wnd";
import { FontType_T } from "./nwindow-canvas";
import { MAX_MACRO_COMMANDS, SHORTCUT_SLOTS_PER_PAGE, isValidShortCut, MacroCommandType_T, ShortCutType_T, type Macro_T, type MacroCommand_T, type ShortCut_T } from "../network/game-packets";
import { SKIN_SLOTS } from "./skin-textures";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const arrBack = ["macro2_back", "macro1_back", "macro3_back"].map(name => `L2UI_CH3.MacroWnd.${name}`);
const arrIcons = Array.from({ length: 7 }, (_, i) => `L2UI.MacroWnd.Macro_Icon${i + 1}`);
const TEX_EDIT = "L2UI_CH3.MacroWnd.macro_edit";
const TEX_TRASH = "L2UI_CH3.InventoryWnd.Inventory_trash";
const TEX_SELECTED = "L2UI.NWindow.item_click";
const TEX_HIGHLIGHT = "L2UI.MacroWnd.Macro_Line_HighLight";
const TEX_BUTTON = SKIN_SLOTS.button;
const TEX_BUTTON_DOWN = SKIN_SLOTS.buttonDown;
const TEX_FOLDED = "L2UI_CH3.MacroWnd.MacroListIcon";

export class NCMacroWnd {
    public static getTextures() { return [...arrBack, ...arrIcons, TEX_EDIT, `${TEX_EDIT}_Drag`, TEX_TRASH, `${TEX_TRASH}_Drag`, TEX_SELECTED, TEX_HIGHLIGHT, ...NCMinimizedWnd.getTextures(TEX_FOLDED), "L2UI_CH3.MacroWnd.MacroEditIcon", TEX_BUTTON, TEX_BUTTON_DOWN, "L2UI_ch3.Button.Prev1", "L2UI_ch3.Button.Prev1_Down", "L2UI_ch3.Button.next1", "L2UI_ch3.Button.next1_down", "L2UI_ch3.button.SmallButton2", "L2UI_ch3.button.SmallButton2_Down", ...NCFrameCtrl.getTextures(), ...NDOM_EDIT_TEXTURES, ...NDOM_SCROLL_TEXTURES]; }
    public readonly element: HTMLDivElement;
    public readonly editor: HTMLDivElement;
    public readonly info: HTMLDivElement;
    protected readonly minimized: NCMinimizedWnd;
    protected readonly editorMinimized: NCMinimizedWnd;
    public onSave: (macro: Macro_T) => void = null;
    public onUse: (id: number) => void = null;
    public onDelete: (macro: Macro_T) => void = null;
    public onHelp: () => void = null;
    public onError: (id: number) => void = null;
    public onDrop: (id: number, x: number, y: number) => void = null;
    public shortcuts: ReadonlyMap<number, ShortCut_T> = new Map();
    protected readonly layer: NDomLayer;
    protected readonly list: HTMLDivElement;
    protected readonly count: HTMLDivElement;
    protected readonly name: NDomEdit_T;
    protected readonly acronym: NDomEdit_T;
    protected readonly commands: NDomEdit_T[] = [];
    protected readonly commandList: NDomScrollPane_T;
    protected readonly highlights: HTMLDivElement[] = [];
    protected readonly icon: HTMLDivElement;
    protected readonly description: HTMLTextAreaElement;
    protected macros: Macro_T[] = [];
    protected current: Macro_T = null;
    protected iconIndex = 0;
    protected descriptionText = "";

    public constructor(layer: NDomLayer) {
        const manager = layer.getManager();

        this.layer = layer;
        this.element = layer.createWindow(0, 0, 256, 401);
        this.element.tabIndex = -1;
        this.editor = layer.createWindow(0, 0, 256, 401);
        this.editor.tabIndex = -1;
        this.info = layer.createWindow(0, 0, 256, 161);
        this.minimized = new NCMinimizedWnd(layer, this.element, () => this.setVisible(true), TEX_FOLDED, SysString_T.MacroListAltR, false);
        this.editorMinimized = new NCMinimizedWnd(layer, this.editor, () => this.setEditorVisible(true), "L2UI_CH3.MacroWnd.MacroEditIcon", SysString_T.MacroEdit, false);
        [this.element, this.editor, this.info].forEach((element, index) => {
            element.hidden = true;
            layer.tile(element, 0, 20, 256, index === 2 ? 141 : 381, 0, 0, 256, index === 2 ? 141 : 381, arrBack[index]);
            NCFrameCtrl.createDOM(
                layer,
                element,
                256,
                manager.getSysString(index === 2 ? SysString_T.MoreInfo : SysString_T.Macro),
                index !== 2,
                index === 1 ? () => this.setEditorVisible(false) : index === 0 ? () => this.setVisible(false) : null,
                null,
                index === 0 ? () => this.minimized.minimize() : index === 1 ? () => { this.setEditorVisible(false); this.editorMinimized.minimize(); } : null
            );
        });
        layer.text(this.element, manager.getSysString(SysString_T.MacroList), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 32);
        this.count = layer.text(this.element, "(00/24)", NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 200, 32);
        this.list = layer.createWindow(6, 45, 244, 285, this.element);
        layer.button(this.element, 11, 347, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Add), () => this.edit(null)).setAttribute("aria-label", manager.getSysString(SysString_T.Add));
        layer.button(this.element, 11, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Help), () => { if (this.onHelp) this.onHelp(); }).setAttribute("aria-label", manager.getSysString(SysString_T.Help));
        layer.tile(this.element, 169, 347, 34, 34, 0, 0, 34, 34, TEX_EDIT);
        layer.tile(this.element, 208, 347, 34, 34, 0, 0, 34, 34, TEX_TRASH);
        layer.text(this.editor, manager.getSysString(SysString_T.MacroEdit), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 11, 32);
        layer.text(this.editor, manager.getSysString(SysString_T.Name), NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 65, 63);
        layer.text(this.editor, manager.getSysString(SysString_T.Acronym), NWindowStyle.MUTED_LABEL_COLOR, FontType_T.SMALL, 65, 86);
        this.name = layer.edit(this.editor, 93, 60, 148, 17, false, 12);
        this.acronym = layer.edit(this.editor, 117, 83, 54, 17, false, 4);
        this.name.input.setAttribute("aria-label", manager.getSysString(SysString_T.Name));
        this.acronym.input.setAttribute("aria-label", manager.getSysString(SysString_T.Acronym));
        this.icon = layer.tile(this.editor, 17, 55, 32, 32, 0, 0, 32, 32, arrIcons[0]);
        layer.button(this.editor, 16, 93, 15, 15, "L2UI_ch3.Button.Prev1", "L2UI_ch3.Button.Prev1_Down", null, null, () => this.setIcon((this.iconIndex + 6) % 7)).setAttribute("aria-label", "Previous icon");
        layer.button(this.editor, 36, 93, 15, 15, "L2UI_ch3.Button.next1", "L2UI_ch3.Button.next1_down", null, null, () => this.setIcon((this.iconIndex + 1) % 7)).setAttribute("aria-label", "Next icon");
        layer.button(this.editor, 177, 82, 66, 21, "L2UI_ch3.button.SmallButton2", "L2UI_ch3.button.SmallButton2_Down", null, manager.getSysString(SysString_T.MoreInfo), () => this.showDescription()).setAttribute("aria-label", manager.getSysString(SysString_T.MoreInfo));
        const rows = this.commandList = layer.scrollPane(this.editor, 7, 125, 242, 239, 26);

        for (let i = 0; i < MAX_MACRO_COMMANDS; i++) {
            layer.text(rows.content, String(i + 1).padStart(2, "0"), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 1, 9 + i * 26);
            const edit = layer.edit(rows.content, 20, 7 + i * 26, 202, 17, false, 32);

            edit.input.setAttribute("aria-label", `Command ${i + 1}`);
            this.commands.push(edit);
            const highlight = layer.tile(edit, 0, 0, 202, 17, 0, 0, 193, 16, TEX_HIGHLIGHT);

            highlight.hidden = true;
            highlight.style.pointerEvents = "none";
            edit.insertBefore(highlight, edit.input);
            this.highlights.push(highlight);
        }
        rows.setContentHeight(312);
        layer.button(this.editor, 11, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Help), () => { if (this.onHelp) this.onHelp(); }).setAttribute("aria-label", manager.getSysString(SysString_T.Help));
        layer.button(this.editor, 91, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Save), () => this.save()).setAttribute("aria-label", manager.getSysString(SysString_T.Save));
        layer.button(this.editor, 171, 372, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => this.setEditorVisible(false)).setAttribute("aria-label", manager.getSysString(SysString_T.Cancel));
        layer.text(this.info, manager.getSysString(SysString_T.Description), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 9, 30);
        this.description = document.createElement("textarea");
        this.description.maxLength = 32;
        this.description.spellcheck = false;
        this.description.setAttribute("aria-label", manager.getSysString(SysString_T.Description));
        this.description.style.cssText = `position:absolute;box-sizing:border-box;resize:none;background:${NWindowStyle.cssColor(NWindowStyle.TRANSPARENT_COLOR)};color:${NWindowStyle.cssColor(NWindowStyle.TRANSPARENT_COLOR)};caret-color:var(--nwindow-default-color);border:0;outline:none;font:${manager.canvas.getFont().css};font-kerning:none;line-height:${manager.canvas.getLineHeight()}px;padding:2px;`;
        const descriptionText = layer.createWindow(9, 48, 238, 77, this.info);

        descriptionText.style.overflow = "hidden";
        descriptionText.style.pointerEvents = "none";
        const drawDescription = () => {
            descriptionText.replaceChildren();
            layer.wrappedText(descriptionText, 2, 2, NWindowStyle.DEFAULT_COLOR, this.description.value, 234);
        };
        this.description.addEventListener("input", drawDescription);
        this.description.addEventListener("change", drawDescription);
        layer.place(this.description, 9, 48, 238, 77);
        this.info.appendChild(this.description);
        layer.button(this.info, 51, 132, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.OK), () => { this.descriptionText = this.description.value; this.setInfoVisible(false); }).setAttribute("aria-label", manager.getSysString(SysString_T.OK));
        layer.button(this.info, 131, 132, 76, 23, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.Cancel), () => { this.setInfoVisible(false); }).setAttribute("aria-label", manager.getSysString(SysString_T.Cancel));
    }

    public placeOnScreen(_width: number, height: number) {
        this.minimized.place(0, Math.trunc(height * .5 - 252));
        this.editorMinimized.place(0, Math.trunc(height * .5 - 252));
        this.layer.place(this.info, 21, Math.trunc(height * .5 - 173));
    }

    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) {
        if (visible && this.minimized.isVisible()) this.minimized.restore(true);
        this.element.hidden = !visible;
        this.minimized.hide();
    }
    public hide() { this.setEditorVisible(false); this.setVisible(false); }

    public setEditorVisible(visible: boolean) {
        if (visible && this.editorMinimized.isVisible()) { this.editorMinimized.restore(true); return; }

        if (!visible) this.setInfoVisible(false);
        this.editor.hidden = !visible;
        this.editorMinimized.hide();
        if (!visible) return;

        const acronym = this.current ? this.current.acronym : "", description = this.current ? this.current.description : "";

        if (acronym.length <= 4) this.acronym.setValue(acronym);
        if (description.length <= 32) this.description.value = this.descriptionText = description;
        this.commandList.setScroll(0);
        this.commands[0].focus();
        if (this.current) this.setIcon(this.current.icon);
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
        if (text !== null && text.length <= 32) edit.setValue(text);

        return true;
    }

    public dropAction(id: number, x: number, y: number) {
        if (!this.dropCommand(null, x, y)) return false;
        if ([20, 27, 32, 36, 39].includes(id) || id >= 41 && id <= 49 || id >= 1000) {
            if (this.onError) this.onError(SystemMessage_T.PetSkillCannotBeMacro);
            return true;
        }

        const strings = this.layer.getManager().strings, name = strings.actions[id].macroCommand.toLowerCase();
        const alias = { partyinvite: CommandType_T.Invite, partyleave: CommandType_T.Leave, partydismiss: CommandType_T.Dismiss, petpickup: CommandType_T.petpickup, manufacture: CommandType_T.manufacture, commend: CommandType_T.evaluate, leaderchange: CommandType_T.changepartyleader, manufacture2: CommandType_T.manufacture2, unsummon: CommandType_T.unsummon, summonmove: CommandType_T.summonmove, petmove: CommandType_T.petmove, invitechannel: CommandType_T.invitechannel }[name]; // Engine 0x1045ed40 resolves canonical action names to command types.
        const entry = Object.entries(strings.commands).find(([, command]) => command.toLowerCase() === name);

        if (alias === undefined && !entry) throw new Error(`Missing macro command for action '${id}'.`);

        this.dropCommand(`/${strings.commands[alias === undefined ? Number(entry[0]) : alias]}`, x, y);
        return true;
    }

    protected setIcon(index: number) {
        this.iconIndex = index;
        this.layer.setTile(this.icon, 32, 32, 0, 0, 32, 32, arrIcons[index]);
    }

    public setInfoVisible(visible: boolean) {
        this.info.hidden = !visible;
        if (!visible) return;

        this.description.value = this.descriptionText;
        this.description.dispatchEvent(new Event("input"));
    }

    protected showDescription() {
        this.layer.place(this.info, this.editor.offsetLeft + 21, this.editor.offsetTop + 79);
        this.setInfoVisible(this.info.hidden);
    }

    public edit(macro: Macro_T) {
        if (!macro && this.macros.length >= 24) { if (this.onError) this.onError(SystemMessage_T.MacroLimitReached); return; }

        this.current = macro;
        this.name.setValue(macro ? macro.name : "");
        if (!macro) this.setIcon(0);
        this.commands.forEach((edit, index) => {
            const command = macro && macro.commands.find(command => command.index === index + 1);

            edit.setValue(command ? this.getCommandText(command) : "");
        });
        this.setInfoVisible(false);
        this.setEditorVisible(true);
    }

    protected getCommandText(command: MacroCommand_T) {
        if (command.command) return command.command;
        const strings = this.layer.getManager().strings;

        switch (command.type) {
            case MacroCommandType_T.SKILL: return `/${strings.commands[CommandType_T.useskill]} ${strings.skillNames[command.data1]}`;
            case MacroCommandType_T.ACTION: return `/${strings.actions[command.data1].command}`;
            case MacroCommandType_T.SHORTCUT: return `/${strings.commands[CommandType_T.useshortcut]} ${command.data1 + 1} ${command.data2 + 1}`;
            case MacroCommandType_T.DELAY: return `/${strings.commands[CommandType_T.delay]} ${command.data1}`;
            default: return "";
        }
    }

    protected save() {
        const commands: MacroCommand_T[] = [];
        for (let i = 0; i < MAX_MACRO_COMMANDS; i++) {
            const text = this.commands[i].getValue();

            if (!text) {
                if (this.commands.slice(i + 1).some(edit => edit.getValue())) { if (this.onError) this.onError(SystemMessage_T.InvalidMacro); return; }
                break;
            }
            const command = { index: i + 1, type: MacroCommandType_T.CHAT, data1: 0, data2: 0, command: text };
            const strings = this.layer.getManager().strings, tokens = getCommandTokens(text);
            const entry = text[0] === "/" && Object.entries(strings.commands).find(([, name]) => `/${name.toLowerCase()}` === tokens[0].toLowerCase());
            const type = entry ? Number(entry[0]) : -1;

            if (type === CommandType_T.useskill) {
                const skillId = getSkillCommandId(strings.skillCommands, tokens.slice(1).join(" "));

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
        if (!commands.length) { if (this.onError) this.onError(SystemMessage_T.InvalidMacro); return; }
        const name = this.name.getValue();
        let id = 0;

        if (!name) id = SystemMessage_T.EnterMacroName;
        else if (this.macros.some(macro => (!this.current || macro.id !== this.current.id) && macro.name === name)) id = SystemMessage_T.MacroNameAlreadyUsed;
        if (id) { if (this.onError) this.onError(id); return; }

        if (this.onSave) this.onSave({ id: this.current ? this.current.id : 0, name, acronym: this.acronym.getValue(), description: this.descriptionText, icon: this.iconIndex, commands });
        this.setEditorVisible(false);
    }

    public setMacros(macros: Macro_T[]) {
        this.macros = macros;
        this.list.replaceChildren();
        this.layer.renderText(this.count, `(${String(macros.length).padStart(2, "0")}/24)`, NWindowStyle.DEFAULT_COLOR);
        macros.slice(0, 24).forEach((macro, index) => {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "ndom-inventory-item";
            button.setAttribute("aria-label", macro.name);
            this.layer.place(button, 4 + index % 6 * 37, 4 + Math.trunc(index / 6) * 35, 32, 32);
            this.layer.tile(button, 0, 0, 32, 32, 0, 0, 32, 32, arrIcons[macro.icon]);
            this.layer.tooltip(this.element, button, macro.name);
            for (let i = 0; i < macro.acronym.length; i++)
                this.layer.text(button, macro.acronym[i], NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 4 + i % 2 * 13, 4 + Math.trunc(i / 2) * 13);
            const selected = this.layer.tile(button, 0, 0, 32, 32, 0, 0, 32, 32, TEX_SELECTED);

            selected.hidden = true;
            button.addEventListener("mousedown", event => {
                if (event.button !== 0) return;

                event.preventDefault();
                selected.hidden = false;
                let isDragging = false;

                this.layer.beginDrag(() => {
                    if (isDragging) return;

                    isDragging = true;
                    this.layer.getManager().setCursor(`url(${this.layer.getWrapUrl(arrIcons[macro.icon])}) 16 16, default`);
                    document.documentElement.classList.add("ndom-item-drag");
                }, end => {
                    selected.hidden = true;
                    if (isDragging) {
                        this.layer.getManager().setCursor("");
                        document.documentElement.classList.remove("ndom-item-drag");
                    }
                    if (!(end instanceof MouseEvent) || end.type !== "mouseup" && end.type !== "pointerup" || this.element.hidden) return;

                    const x = this.layer.toUI(end.clientX) - this.element.offsetLeft, y = this.layer.toUI(end.clientY) - this.element.offsetTop;
                    const rect = button.getBoundingClientRect();

                    if (x >= 169 && x <= 203 && y >= 347 && y <= 381) this.edit(macro);
                    else if (x >= 208 && x <= 242 && y >= 347 && y <= 381) { if (this.onDelete) this.onDelete(macro); }
                    else if (end.clientX >= rect.left && end.clientX < rect.right && end.clientY >= rect.top && end.clientY < rect.bottom) { if (this.onUse) this.onUse(macro.id); }
                    else if (this.onDrop) this.onDrop(macro.id, end.clientX, end.clientY);
                });
            });
            this.list.appendChild(button);
        });
    }
}


export default NCMacroWnd;
