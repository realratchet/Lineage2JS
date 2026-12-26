import NDomLayer from "./ndom";
import NCHtmlViewer from "@chronicle/nwindow/nc-html-viewer";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";

const TITLE_COLOR = NWindowStyle.WINDOW_TITLE_COLOR;
const WIDTH = 310;
const HEIGHT = 401;
const TITLE_HEIGHT = 20;
const TITLE_SYSSTRING = SysString_T.Chat;
const TEX_BACK = "L2UI_ch3.NpcWnd.Npc1_back";
export const TEX_HELP_BACK = "L2UI_ch3.NpcWnd.Npc2_back";
const frameTextures = SKIN_SLOTS;

export class NCNPCHtmlViewer { // NCNPCHtmlViewer (vtable 0x101a8b70): NCConsole 0x100608f4 chat instance 310x401, OnCreate 0x1003f510, paint 0x1003c840.
    public static getTextures(): string[] {
        return [TEX_BACK, TEX_HELP_BACK, `?${frameTextures.frameClose}_over`, frameTextures.frameLeft, frameTextures.frameMid, frameTextures.frameRight, frameTextures.frameClose, frameTextures.frameCloseDown, ...NCHtmlViewer.getTextures()];
    }

    public readonly element: HTMLDivElement;
    public onBypass: (command: string) => void = null;
    public onLink: (path: string) => void = null;
    public onFile: (path: string) => void = null;
    public onConfirm: (text: string, onOk: () => void) => void = null;
    public onClose: () => void = null;
    protected readonly layer: NDomLayer;
    protected frame: HTMLDivElement;
    protected readonly viewer: NCHtmlViewer;
    protected titleText: HTMLDivElement = null;
    protected readonly titleId: number;

    public constructor(layer: NDomLayer, height = HEIGHT, titleId = TITLE_SYSSTRING, background = TEX_BACK) {
        this.layer = layer;
        this.titleId = titleId;
        this.element = layer.createWindow(0, 0, ...this.getSize(height));
        this.element.hidden = true;
        this.frame = this.createFrame(background);

        this.viewer = new NCHtmlViewer(layer, this.element, ...this.getViewerRect(height));
        this.viewer.onBypass = command => { if (this.onBypass) this.onBypass(command); };
        this.viewer.onLink = path => { if (this.onLink) this.onLink(path); };
        this.viewer.onFile = path => { if (this.onFile) this.onFile(path); };
        this.viewer.onConfirm = (text, onOk) => this.onConfirm(text, onOk);
        this.viewer.onHide = () => this.hide();
    }

    protected getSize(height: number): [number, number] { return [WIDTH, height]; }
    protected getViewerRect(height: number): [number, number, number, number] { return [7, 30, WIDTH - 14, height - 37]; }

    protected createFrame(background: string) {
        const layer = this.layer, height = parseInt(this.element.style.height);

        layer.tile(this.element, 0, TITLE_HEIGHT, WIDTH, height - TITLE_HEIGHT, 0, 0, WIDTH, height - TITLE_HEIGHT, background);

        const frame = this.frame = layer.createWindow(0, 0, WIDTH, TITLE_HEIGHT, this.element); // NCFrameCtrl ctor(1,0,0) at (0,0,W,20), paint 0x10011caa..0x10011d14.
        layer.tile(frame, 0, 0, 16, TITLE_HEIGHT, 0, 0, 16, TITLE_HEIGHT, frameTextures.frameLeft);
        layer.tile(frame, 16, 0, WIDTH - 32, TITLE_HEIGHT, 0, 0, 32, TITLE_HEIGHT, frameTextures.frameMid);
        layer.tile(frame, WIDTH - 16, 0, 16, TITLE_HEIGHT, 0, 0, 16, TITLE_HEIGHT, frameTextures.frameRight);
        this.setTitle(layer.getManager().getSysString(this.titleId));

        const close = layer.button(frame, WIDTH - 23, 3, 15, 15, frameTextures.frameClose, frameTextures.frameCloseDown, null, null, () => {
            layer.getManager().playWindowCloseSound();
            this.close();
        });
        close.setAttribute("aria-label", "Close");

        frame.addEventListener("mousedown", event => { if (event.button === 0 && !close.contains(event.target as Node)) this.beginDrag(event); });
        return frame;
    }

    protected close() {
        this.hide();

        if (this.onClose) this.onClose();
    }

    protected setTitle(title: string) { // NCFrameCtrl 0x10011d6a: integer-halve text height before centering.
        if (this.titleText) this.titleText.remove();

        const lineHeight = this.layer.getManager().canvas.getLineHeight(FontType_T.SMALL);

        this.titleText = title ? this.layer.text(this.frame, title, TITLE_COLOR, FontType_T.SMALL, 20, Math.trunc(TITLE_HEIGHT / 2 - Math.trunc(lineHeight / 2) + 2)) : null;
        if (this.titleText) this.layer.fitText(this.titleText, WIDTH - 47);
    }

    protected beginDrag(event: MouseEvent) {
        event.preventDefault();
        this.layer.dragWindow(this.element, event);
    }

    public placeOnScreen(_screenWidth: number, screenHeight: number) { this.layer.place(this.element, 0, Math.trunc(screenHeight * 0.5 - 252)); } // NCConsole 0x100608f4: SetWindowPos(0, int(H*0.5 - 252), 310, 401).

    public async show(html: string) {
        this.element.hidden = false;
        this.layer.activate(this.element);
        await this.viewer.setHtml(html);
        this.setTitle(this.viewer.title || this.layer.getManager().getSysString(this.titleId));
    }

    public async showPacket(html: string, caption: string) {
        this.element.hidden = false;
        this.layer.activate(this.element);
        if (caption) this.setTitle(caption);
        if (html) await this.viewer.setHtml(html);
    }

    public isVisible() { return !this.element.hidden; }
    public tick(deltaSeconds: number) { this.viewer.tick(deltaSeconds); }
    public hide() { this.element.hidden = true; }
    public setVisible(isVisible: boolean) { this.element.hidden = !isVisible; }
}

export default NCNPCHtmlViewer;
