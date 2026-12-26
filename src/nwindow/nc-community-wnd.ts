import type { default as NDomLayer, NDomButton_T } from "./ndom";
import NCFrameCtrl, { getFrameCrop } from "./nc-frame-ctrl";
import { FRAME_CROPS, FRAME_TEXTURES } from "@chronicle/nwindow/frame-style";
import CBBSHtmlViewer from "./cbbs-html-viewer";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "./skin-textures";
import SysString_T from "./sys-string";
import NWindowStyle from "./nwindow-style";
import { CONTROL_SOUNDS } from "@chronicle/nwindow/control-style";
import { COMMUNITY_STYLE } from "@chronicle/nwindow/window-style";

const TEX_PATH = "L2UI_CH3.BoardWnd.";
const TEX_TAB = `${TEX_PATH}Board_tab2`;
const TEX_SELECTED = `${TEX_PATH}Board_tab1`;
const TEX_BUTTON = SKIN_SLOTS.smallButton;
const TEX_BUTTON_DOWN = SKIN_SLOTS.smallButtonDown;
const { caption: TEX_CAPTION, icon: TEX_ICON } = COMMUNITY_STYLE;
const arrTabs = [[SysString_T.Top, 0], [SysString_T.Favorite, 75], [SysString_T.Region, 157], [SysString_T.ClanCommunity, 232], [SysString_T.Memo, 314], [SysString_T.Mail, 389], [SysString_T.Friends, 464]];
export const arrActions = ["bypass _bbshome", "bypass _bbsgetfav", "bypass _bbsloc", "bypass _bbsclan", "bypass _bbsmemo", "bypass _maillist_0_1_0_", "bypass _friendlist_0_"];

export class NCCommunityWnd {
    public static getTextures(): string[] {
        return [`${TEX_PATH}board_back1`, `${TEX_PATH}board_back2`, TEX_ICON, TEX_TAB, TEX_SELECTED, `?${TEX_TAB}_over`, TEX_BUTTON, TEX_BUTTON_DOWN, TEX_CAPTION, ...NCFrameCtrl.getTextures(), ...CBBSHtmlViewer.getTextures()];
    }
    public readonly element: HTMLDivElement;
    public readonly viewer: CBBSHtmlViewer;
    public onRequest: () => void = null;
    public onAction: (target: string) => number = null;
    protected readonly tabs: NDomButton_T[] = [];
    protected readonly folded: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected actions = Array(this.getActionCount()).fill("") as string[];
    protected requestPending = false;
    protected selectedTab = 0;

    public constructor(protected readonly layer: NDomLayer) {
        const manager = layer.getManager();

        this.element = layer.createWindow(0, 0, 646, this.getHeight());
        this.element.hidden = true;
        this.element.tabIndex = -1;
        this.element.dataset.window = "community";
        const title = NCFrameCtrl.createDOM(layer, this.element, 646, manager.getSysString(SysString_T.Community), false, () => this.hide());
        const minimizeCrop = FRAME_CROPS.minimize ? (texture: string) => getFrameCrop(layer, texture, 15, 15, FRAME_CROPS.minimize) : null;
        const minimize = layer.button(title.parentElement, ...this.getMinimizeRect(), FRAME_TEXTURES.frameMinimize, FRAME_TEXTURES.frameMinimizeDown, null, null, () => this.minimize(), null, 15, minimizeCrop);

        minimize.setAttribute("aria-label", "Minimize");
        minimize.addEventListener("mousedown", event => event.stopPropagation());
        this.drawBack();
        this.viewer = new CBBSHtmlViewer(layer, this.element, ...this.getViewerRect());
        this.viewer.onHide = () => this.hide();
        this.createTabs();

        this.selectTab(0);
        this.folded = layer.createWindow(0, 0, 32, 32);
        layer.setMinimized(this.folded, this.element);
        this.folded.hidden = true;
        this.folded.tabIndex = -1;
        const captionText = this.getCaption();

        this.folded.setAttribute("aria-label", captionText);
        layer.tile(this.folded, 0, 0, 32, 32, 0, 0, 32, 32, TEX_ICON);
        const width = layer.measureText(captionText);
        const height = manager.canvas.getLineHeight();
        const texture = manager.canvas.getTexture(TEX_CAPTION);

        this.caption = layer.createWindow(0, 32, width, height, this.folded);
        this.caption.hidden = true;
        this.caption.style.pointerEvents = "none";
        layer.tile(this.caption, 0, 0, width, height, 0, 0, texture.width, texture.height, TEX_CAPTION);
        layer.text(this.caption, captionText, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0);
        this.folded.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2) return;

            event.preventDefault();
            layer.raiseMinimized(this.folded);
            this.folded.focus();
            const startX = layer.toUI(event.clientX) - this.folded.offsetLeft, startY = layer.toUI(event.clientY) - this.folded.offsetTop;
            let isDragging = false;

            layer.beginDrag(move => {
                isDragging = true;
                layer.place(this.folded, layer.toUI(move.clientX) - startX, layer.toUI(move.clientY) - startY);
                this.placeCaption();
            }, up => {
                if (isDragging) { this.element.focus(); this.folded.blur(); return; }
                if (up.type !== "mouseup" && up.type !== "pointerup" || (up as MouseEvent).button !== 0) return;

                manager.playRestoreSound();
                layer.place(this.element, this.folded.offsetLeft, this.folded.offsetTop);
                this.show();
                this.focus();
            });
        });
        window.addEventListener("mousemove", event => {
            if (this.folded.hidden || event.buttons & 1) return;

            const x = layer.toUI(event.clientX) - this.folded.offsetLeft, y = layer.toUI(event.clientY) - this.folded.offsetTop;

            this.caption.hidden = x < 0 || x > 32 || y < 0 || y > 32;
            this.placeCaption();
        });
        this.placeOnScreen(manager.canvas.width, manager.canvas.height);
    }

    protected getActionCount() { return 8; }
    protected getMinimizeRect(): [number, number, number, number] { return [606, 3, 15, 15]; }
    protected getHeight() { return 530; }
    protected getViewerRect(): [number, number, number, number] { return [8, 51, 633, 474]; }
    protected getCaption() { return this.layer.getManager().getSysString(SysString_T.CommunityAltB); }

    protected drawBack() {
        this.layer.tile(this.element, 0, 20, 646, 28, 0, 0, 646, 28, `${TEX_PATH}board_back1`);
        this.layer.tile(this.element, 0, 48, 646, 482, 0, 0, 646, 482, `${TEX_PATH}board_back2`);
    }

    protected createTabs() {
        const layer = this.layer, manager = layer.getManager();

        layer.button(this.element, 574, 25, 66, 21, TEX_BUTTON, TEX_BUTTON_DOWN, null, manager.getSysString(SysString_T.AddFav), () => {
            if (this.actions[7].length && !this.requestPending) this.submit(this.actions[7]);
        });
        arrTabs.forEach(([label, x], index) => {
            const tab = layer.button(this.element, 12 + x, 25, 74, 23, TEX_TAB, TEX_TAB, `${TEX_TAB}_over`, manager.getSysString(label), null, isDown => {
                if (!isDown) return;

                this.selectTab(index);
                this.submit(arrActions[index]);
                manager.playWindowSound();
                if (CONTROL_SOUNDS.tabClick) manager.playButtonSound(true);
            });

            tab.addEventListener("mousedown", event => { if (event.detail === 2) event.stopImmediatePropagation(); }, true);
            layer.shiftTabLabel(tab);
            tab.setAttribute("role", "tab");
            tab.setAttribute("aria-label", manager.getSysString(label));
            this.tabs.push(tab);
        });
    }

    protected getPosition(width: number, height: number) { return [Math.trunc(width * 0.5 - 323), Math.trunc(height * 0.5 - 265)]; }

    public placeOnScreen(width: number, height: number) {
        const [x, y] = this.getPosition(width, height);

        this.layer.place(this.element, x, y);
    }

    public isVisible() { return !this.element.hidden; }
    public setVisible(visible: boolean) { if (visible) this.show(); else this.hide(); }
    public show() {
        if (!this.folded.hidden) this.layer.place(this.element, this.folded.offsetLeft, this.folded.offsetTop);
        this.element.hidden = false;
        this.layer.place(this.folded, this.element.offsetLeft, this.element.offsetTop);
        this.folded.hidden = true;
        this.caption.hidden = true;
    }
    protected focus() {
        this.layer.activate(this.element);
        this.element.focus();
    }
    public hide() {
        if (!this.folded.hidden) this.layer.place(this.element, this.folded.offsetLeft, this.folded.offsetTop);
        this.element.hidden = true;
        this.folded.hidden = true;
        this.caption.hidden = true;
    }

    public toggle() {
        const manager = this.layer.getManager();

        if (this.isVisible()) {
            manager.playWindowCloseSound();
            this.hide();
        } else if (!this.viewer.boardPending) {
            if (this.onRequest) this.onRequest();
            this.selectTab(0);
            this.hide();
            manager.playWindowSound();
            this.viewer.boardPending = true;
        }
    }

    public openClan() {
        this.submit(arrActions[3]);
        this.show();
        this.selectTab(3);
    }

    public openMail() { // C4 0x1000285d
        this.submit(arrActions[5]);
        this.show();
        this.selectTab(5);
    }

    public async setBoard(actions: string[], content: string) {
        if (actions.length !== this.getActionCount()) throw new Error(`Invalid community action count: ${actions.length}`);

        const pending = this.viewer.setBoardHtml(content);

        this.setActions(actions);
        this.show();
        this.focus();
        await pending;
    }

    protected setActions(actions: string[]) {
        this.actions = actions.slice();
        this.requestPending = false;
    }

    public selectTab(index: number) {
        if (index < 0 || index >= this.tabs.length) throw new Error(`Invalid community tab: ${index}`);

        this.selectedTab = index;
        this.viewer.element.hidden = false;
        this.paintTabs(index);
    }

    protected paintTabs(index: number) {
        this.tabs.forEach((tab, tabIndex) => {
            const texture = index === tabIndex ? TEX_SELECTED : TEX_TAB;

            tab.setTextures(texture, texture, index === tabIndex ? texture : `${TEX_TAB}_over`);
            tab.setAttribute("aria-selected", String(index === tabIndex));
        });
    }

    protected submit(target: string) {
        if (this.onAction && this.onAction(target) === 1) this.requestPending = true;
    }

    protected minimize() {
        this.layer.getManager().playMinimizeSound();
        const x = this.element.offsetLeft, y = this.element.offsetTop;

        this.hide();
        this.layer.place(this.folded, Math.max(0, x), y);
        this.folded.hidden = false;
        this.layer.raiseMinimized(this.folded);
        this.folded.focus();
        this.placeCaption();
    }

    protected placeCaption() {
        const width = parseFloat(this.caption.style.width), screenWidth = this.layer.getManager().canvas.width;

        this.layer.place(this.caption, Math.min(0, screenWidth - width - this.folded.offsetLeft), 32);
    }
}

export default NCCommunityWnd;
