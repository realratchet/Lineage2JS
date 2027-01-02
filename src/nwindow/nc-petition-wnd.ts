import { Say2_T } from "@chronicle/network/game-packets";
import NCFrameCtrl from "./nc-frame-ctrl";
import type NCMinimizedWnd from "./nc-minimized-wnd";
import NDomLayer, { NDOM_EDIT_TEXTURES, NDOM_SCROLL_TEXTURES, type NDomButton_T, type NDomEdit_T, type NDomScrollPane_T } from "./ndom";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import SystemMessage_T from "./system-message";
import NWindowStyle from "./nwindow-style";
import { maxChronicle } from "../chronicle-range";

const TEX_BACK = "L2UI_ch3.PetitionWnd.petition2_back";
const CHAT_CONTINUATION_INDENT = 12;

export type PetitionLayout_T = {
    width: number, height: number, backY: number, background: string, chat: [x: number, y: number, width: number, height: number], rows: number, rowHeight: number,
    inputX: number, inputBottom: number, inputSize: [width: number, height: number], buttonBottom: number, buttonSize: [width: number, height: number], buttonX: [begin: number, evaluate: number]
};

type PetitionLine_T = { text: string, color: number, indent: number };

export class NCPetitionWnd {
    public static getTextures() {
        return [TEX_BACK, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, ...NCFrameCtrl.getTextures(), ...NDOM_EDIT_TEXTURES, ...NDOM_SCROLL_TEXTURES];
    }
    public readonly element: HTMLDivElement;
    public readonly input: NDomEdit_T;
    public onSay: (text: string) => void = null;
    public onCancel: () => void = null;
    public onEvaluate: () => void = null;
    public onBegin: () => void = null;
    public onEnd: () => void = null;
    protected readonly chat: NDomScrollPane_T;
    protected readonly evaluate: NDomButton_T;
    protected readonly minimized: NCMinimizedWnd;
    protected readonly lines: PetitionLine_T[] = [];

    public constructor(protected readonly layer: NDomLayer, protected readonly isGM = false) {
        const manager = layer.getManager(), { width, height, backY, background, chat, rows, rowHeight, inputX, inputBottom, inputSize, buttonBottom, buttonSize: [buttonWidth, buttonHeight], buttonX } = this.getLayout();

        this.element = layer.createWindow(0, 0, width, height);
        this.element.hidden = true;
        layer.tile(this.element, 0, backY, width, height - backY, 0, 0, width, height - backY, background);
        this.minimized = this.createMinimized();
        NCFrameCtrl.createDOM(layer, this.element, width, manager.getSysString(isGM ? SysString_T.PetitionGM : SysString_T.Petition), !!this.minimized, () => this.setVisible(false), null, () => this.minimize());
        this.chat = layer.scrollPane(this.element, ...chat, rowHeight, false, rows);
        this.chat.content.setAttribute("role", "log");
        const setScroll = this.chat.setScroll;

        this.chat.setScroll = (position, isClamped = true) => {
            setScroll(position, isClamped);
            this.chat.content.style.top = "0px";
            this.paintChat();
        };
        this.input = layer.edit(this.element, inputX, height - inputBottom, ...inputSize, false, 1024);
        this.input.input.addEventListener("keydown", event => {
            if (event.key !== "Enter" || event.isComposing) return;

            event.preventDefault();
            const text = this.input.getValue();

            if (this.isTooLong(text)) this.addString(manager.getSystemMessage(SystemMessage_T.PetitionTooLong), NWindowStyle.DEFAULT_COLOR);
            else if (text.length && this.onSay) this.onSay(text);
            this.input.setValue("");
        });
        const beginText = manager.getSysString(isGM ? SysString_T.BeginConsultation : SysString_T.CancelPetition), endText = manager.getSysString(isGM ? SysString_T.EndConsultation : SysString_T.Evaluate);
        const beginWidth = isGM ? this.getGMButtonWidth(beginText) : buttonWidth, endWidth = isGM ? this.getGMButtonWidth(endText) : buttonWidth;
        const beginX = isGM ? this.getGMButtonX(beginWidth, endWidth) : buttonX[0];

        layer.button(this.element, beginX, height - buttonBottom, beginWidth, buttonHeight, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, null, beginText, () => {
            if (isGM) { if (this.onBegin) this.onBegin(); return; }

            this.setEvaluationEnabled(false);
            if (this.onCancel) this.onCancel();
        }, null, buttonWidth);
        if (buttonX[1] === null && !isGM) return;

        this.evaluate = layer.button(this.element, isGM ? this.getGMButtonX(beginWidth, endWidth, true) : buttonX[1], height - buttonBottom, endWidth, buttonHeight, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, null, endText, () => {
            const callback = isGM ? this.onEnd : this.onEvaluate;

            if (callback) callback();
        }, null, buttonWidth);
        if (!isGM) this.evaluate.setEnabled(false);
    }

    protected getLayout(): PetitionLayout_T {
        return { width: 310, height: 412, backY: 20, background: TEX_BACK, chat: [8, 37, 294, 312], rows: 17, rowHeight: 17, inputX: 7, inputBottom: 55, inputSize: [296, 17], buttonBottom: 29, buttonSize: [76, 23], buttonX: [80, 160] };
    }
    protected getGMButtonWidth(text: string) { return Math.max(76, Math.ceil(this.layer.measureText(text)) + 12); }
    protected getGMButtonX(beginWidth: number, endWidth: number, isEnd = false) { return Math.trunc((310 - beginWidth - endWidth - 4) / 2) + (isEnd ? beginWidth + 4 : 0); }

    public get minimizedElement() { return this.minimized?.element || null; }

    public placeOnScreen(_width: number, height: number) {
        const x = this.isGM ? 0 : 106, y = Math.trunc(height * 0.5 - (this.isGM ? 252 : 192));

        if (this.minimized) this.minimized.place(x, y);
        else this.layer.place(this.element, x, y);
    } // NCConsole 0x10082e63; NCConsoleWnd 0x1006062f.

    public tick(deltaTime: number) { if (this.minimized) this.minimized.tick(deltaTime); }

    protected minimize() {
        this.setVisible(false);
        this.minimized.minimize();
        this.playMinimizeSound();
    }

    @maxChronicle("C5")
    protected playMinimizeSound() { this.layer.getManager().playWindowCloseSound(); } // C4 0x10034a50

    public setEvaluationEnabled(isEnabled: boolean) {
        if (this.evaluate) this.evaluate.setEnabled(isEnabled);
        else if (isEnabled) throw new Error(`This chronicle has no petition feedback.`);
    }
    public isVisible() { return !this.element.hidden; }
    public setVisible(isVisible: boolean) {
        if (this.minimized) {
            if (isVisible && this.minimized.isVisible()) {
                this.minimized.setActivity();
                return;
            }
            if (!isVisible) {
                this.minimized.hide();
                this.minimized.clearActivity();
            }
        }

        this.element.hidden = !isVisible;
        if (isVisible) { if (!this.isGM) this.focus(); }
        else { this.input.input.blur(); if (!this.isGM) this.setEvaluationEnabled(false); }
    }

    public focus() { this.layer.activate(this.element); if (this.isGM) this.input.focus(); }

    public reset() {
        this.lines.length = 0;
        this.input.setValue("");
        if (!this.isGM) this.setEvaluationEnabled(false);
        this.chat.setContentHeight(0);
        this.chat.setScroll(0);
    }

    public addChat(name: string, text: string, type: Say2_T) {
        this.addString(`${name}: ${text}`, type === Say2_T.PETITION_PLAYER ? NWindowStyle.DEFAULT_COLOR : NWindowStyle.CHAT_ANNOUNCEMENT_COLOR);
        this.setVisible(true);
    }

    protected createMinimized(): NCMinimizedWnd { return null; }
    protected usesGlyphWrap() { return false; }
    protected isTooLong(_text: string) { return false; }

    public addString(text: string, color: number) {
        if (!text) return;

        const { chat, rows, rowHeight } = this.getLayout(), wrapWidth = chat[2] - 22;

        this.layer.getManager().canvas.wrapText(text, wrapWidth, wrapWidth - CHAT_CONTINUATION_INDENT, undefined, this.usesGlyphWrap()).forEach((line, index) => {
            this.lines.push({ text: line, color, indent: index ? CHAT_CONTINUATION_INDENT : 0 });
            if (this.lines.length > 200) this.lines.shift();
        });
        this.chat.setContentHeight(this.lines.length * rowHeight);
        this.chat.setScroll(Math.max(0, this.lines.length - rows) * rowHeight);
    }

    protected paintRowBacks() {}

    protected paintChat() {
        this.chat.content.replaceChildren();
        this.paintRowBacks();
        const { chat, rows, rowHeight } = this.getLayout(), first = Math.trunc(this.chat.getScroll() / rowHeight), canvas = this.layer.getManager().canvas;

        this.lines.slice(first, first + rows).forEach((line, index) => {
            const element = this.layer.text(this.chat.content, line.text, line.color, FontType_T.SMALL, 2 + line.indent, Math.trunc(rowHeight / 2) + 1 - Math.trunc(canvas.getLineHeight() / 2) + index * rowHeight);

            if (this.usesGlyphWrap()) this.layer.fitSpaces(element, chat[2] - 22 - line.indent);
        });
    }
}

export default NCPetitionWnd;
