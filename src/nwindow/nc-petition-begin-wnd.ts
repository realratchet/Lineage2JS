import type { GameStrings_T } from "@chronicle/assets/decode-worker/decode-protocol";
import CHtmlMultiEdit from "./c-html-multi-edit";
import NCFrameCtrl from "./nc-frame-ctrl";
import NCHtmlViewer from "@chronicle/nwindow/nc-html-viewer";
import NCComboBox from "@chronicle/nwindow/nc-combo-box";
import type NDomLayer from "./ndom";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "./skin-textures";
import SystemMessage_T from "./system-message";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TEX_BACK = "L2UI_ch3.PetitionWnd.petition1_back";

export type PetitionBeginLayout_T = {
    width: number, height: number, backY: number, background: string, labels: [x: number, y: number][],
    help: [x: number, y: number, width: number, height: number], category: [x: number, y: number, width: number, height: number], message: [x: number, y: number, width: number, height: number],
    buttonX: [submit: number, cancel: number], buttonY: number, buttonSize: [width: number, height: number]
};

const petitionBeginLayout: PetitionBeginLayout_T = {
    width: 256, height: 401, backY: 20, background: TEX_BACK, labels: [[22, 30], [22, 53], [22, 226]],
    help: [8, 79, 240, 141], category: [51, 50, 145, 17], message: [8, 241, 240, 124],
    buttonX: [51, 131], buttonY: 372, buttonSize: [76, 23]
};

export class NCPetitionBeginWnd {
    public static getTextures() {
        return [...NCComboBox.getTextures(), TEX_BACK, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, ...NCFrameCtrl.getTextures(), ...NCHtmlViewer.getTextures(), ...CHtmlMultiEdit.getTextures()];
    }
    public readonly element: HTMLDivElement;
    public readonly category: NCComboBox;
    public readonly message: CHtmlMultiEdit;
    public onSubmit: (text: string, category: number) => void = null;
    public onCancel: () => void = null;
    public onValidation: (messageId: number) => void = null;
    public getHtml: (path: string) => Promise<string> = null;
    protected readonly help: NCHtmlViewer;
    protected generation = 0;

    public constructor(protected readonly layer: NDomLayer, categories: GameStrings_T["petitionCategories"]) {
        const { width, height, backY, background, labels, help, category, message, buttonX, buttonY, buttonSize } = this.getLayout();

        this.element = layer.createWindow(0, 0, width, height);
        this.element.hidden = true;

        const manager = layer.getManager(), arrCategories = this.getCategories(categories);

        layer.tile(this.element, 0, backY, width, height - backY, 0, 0, width, height - backY, background);
        NCFrameCtrl.createDOM(layer, this.element, width, manager.getSysString(SysString_T.Petition), false, () => this.setVisible(false));
        [SysString_T.ViewingOfRelatedInformation, SysString_T.PetitionType, SysString_T.EnterAPetition].forEach((id, index) => layer.text(this.element, manager.getSysString(id), NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, ...labels[index]));
        this.help = new NCHtmlViewer(layer, this.element, ...help);
        this.help.onFile = path => { void this.showFile(path); };
        this.category = new NCComboBox(layer, this.element, ...category);
        this.category.setItems([manager.getSysString(SysString_T.SelectAType), ...arrCategories.map(category => manager.getSysString(category.titleId))]);
        this.category.setSelected(0);
        this.category.onChange = index => { if (index > 0) void this.showFile(arrCategories[index - 1].link); }; // C4 0x100e0df0 keeps the help for "select a type".
        this.message = new CHtmlMultiEdit(layer, this.element, ...message);
        layer.button(this.element, buttonX[0], buttonY, ...buttonSize, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, null, manager.getSysString(SysString_T.Submit), () => this.submit());
        layer.button(this.element, buttonX[1], buttonY, ...buttonSize, SKIN_SLOTS.button, SKIN_SLOTS.buttonDown, null, manager.getSysString(SysString_T.CancelPetition), () => {
            if (this.onCancel) this.onCancel();
            this.reset();
            this.setVisible(false);
        });
    }

    protected getLayout(): PetitionBeginLayout_T { return petitionBeginLayout; }
    protected getCategories(categories: GameStrings_T["petitionCategories"]): Pick<GameStrings_T["petitionCategories"][number], "titleId" | "link">[] { return categories; }
    public placeOnScreen(_width: number, height: number) { this.layer.place(this.element, 0, Math.trunc(height * 0.5 - 252)); } // C4 0x1006073f
    public isVisible() { return !this.element.hidden; }
    public setVisible(isVisible: boolean) {
        this.category.setOpen(false);
        this.element.hidden = !isVisible;
        if (!isVisible) {
            this.generation++;
            if (this.element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
        }
    }

    public focus() {
        this.layer.activate(this.element);
        this.message.input.focus();
    }
    public setMessage(text: string) {
        this.message.setValue(text);
    }

    protected async showFile(path: string) {
        const generation = ++this.generation, html = await this.getHtml(path.replace(/^\.\.[\\/]L2text[\\/]/i, ""));

        if (generation === this.generation && this.isVisible()) await this.help.setHtml(html);
    }

    public reset() {
        this.generation++;
        this.category.setSelected(0);
        this.message.setValue("");
        void this.help.setHtml("");
    }

    public submit() {
        const category = this.category.getSelected(), text = this.message.getValue();
        const messageId = category <= 0 ? SystemMessage_T.SelectPetitionType : text.length < 5 ? SystemMessage_T.PetitionTooShort : text.length >= 255 ? SystemMessage_T.PetitionTooLong : 0; // NCPetitionBeginWnd 0x100e0c40..0x100e0d7f.

        if (messageId) {
            if (this.onValidation) this.onValidation(messageId);
            return;
        }
        if (this.onSubmit) this.onSubmit(text, category);
        this.reset();
        this.setVisible(false);
    }

    public tick(deltaSeconds: number) {
        if (!this.isVisible()) return;
        this.help.tick(deltaSeconds);
        this.message.tick(deltaSeconds);
    }
}

export default NCPetitionBeginWnd;
