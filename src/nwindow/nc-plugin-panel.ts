import type NDomLayer from "./ndom";
import NCFrameCtrl from "./nc-frame-ctrl";
import { FontType_T } from "./nwindow-canvas";
import NWindowStyle from "./nwindow-style";
import { SKIN_SLOTS } from "./skin-textures";
import { PLUGIN_STYLE } from "@chronicle/nwindow/window-style";

const { back: TEX_BACK, backWidth: BACK_WIDTH, backBottom: BACK_BOTTOM } = PLUGIN_STYLE;
const TEX_CAPTION = "NWindow.ChatBack";
const FRAME_HEIGHT = 20;
const INSET = 12;
const ICON_SIZE = 32;

export type PluginPanelLine_T = { text: string, color?: number, heading?: boolean };
export type PluginPanelButton_T = { label: string, command: string };

export class NCPluginPanel {
    public static getTextures() { return [TEX_BACK, TEX_CAPTION, SKIN_SLOTS.smallButton, SKIN_SLOTS.smallButtonDown, ...NCFrameCtrl.getTextures()]; }

    public readonly element: HTMLDivElement;
    protected readonly body: HTMLDivElement;
    protected readonly frame: HTMLElement;
    protected readonly middle: HTMLDivElement;
    protected readonly bottom: HTMLDivElement;
    protected readonly content: HTMLDivElement;
    protected readonly buttonBar: HTMLDivElement;
    protected readonly folded: HTMLDivElement;
    protected readonly caption: HTMLDivElement;
    protected readonly minimizeButton: HTMLElement;
    protected linesKey = "";
    protected buttonsKey = "";
    protected contentHeight = 0;
    protected buttonHeight = 0;
    protected height = FRAME_HEIGHT;
    protected minimized = false;
    protected readonly onResize = () => this.keepOnScreen();

    public constructor(protected readonly layer: NDomLayer, title: string, protected readonly width: number, icon: string, iconSize: number, protected readonly onCommand: (command: string) => void) {
        this.element = layer.createWindow(0, 36, width, FRAME_HEIGHT, layer.consoleRoot);
        this.element.dataset.window = "plugin-panel";
        this.element.tabIndex = -1;
        this.body = layer.createWindow(0, FRAME_HEIGHT, width, 17, this.element);
        layer.tile(this.body, 0, 0, width, 12, 0, 0, BACK_WIDTH, 12, TEX_BACK);
        this.middle = layer.tile(this.body, 0, 12, width, 1, 0, 12, BACK_WIDTH, 1, TEX_BACK);
        this.bottom = layer.tile(this.body, 0, 13, width, 5, 0, BACK_BOTTOM, BACK_WIDTH, 5, TEX_BACK);
        this.content = layer.createWindow(INSET, INSET, width - INSET * 2, 0, this.body);
        this.content.style.overflow = "hidden";
        this.buttonBar = layer.createWindow(INSET, INSET, width - INSET * 2, 0, this.body);

        const titleText = NCFrameCtrl.createDOM(layer, this.element, width, title, true, null, null, () => this.setMinimized(true), false);
        this.frame = titleText.parentElement;
        this.minimizeButton = this.frame.querySelector<HTMLElement>('[aria-label="Minimize"]');
        this.minimizeButton.tabIndex = 0;
        this.minimizeButton.setAttribute("role", "button");
        this.minimizeButton.addEventListener("mousedown", event => event.stopPropagation());
        this.minimizeButton.addEventListener("keydown", event => {
            if (event.repeat || event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            this.layer.getManager().playButtonSound(true);
            this.setMinimized(true);
        });

        const canvas = layer.getManager().canvas, texture = canvas.getTexture(icon);

        this.folded = layer.createWindow(0, 0, ICON_SIZE, ICON_SIZE, this.element);
        this.folded.style.overflow = "visible";
        this.folded.hidden = true;
        this.folded.tabIndex = 0;
        this.folded.setAttribute("role", "button");
        this.folded.setAttribute("aria-label", `Restore ${title}`);
        layer.tile(this.folded, 0, 0, ICON_SIZE, ICON_SIZE, 0, 0, Math.min(texture.width, iconSize), Math.min(texture.height, iconSize), icon).style.pointerEvents = "none";
        const captionWidth = Math.ceil(layer.measureText(title)), captionHeight = canvas.getLineHeight(), back = canvas.getTexture(TEX_CAPTION);
        this.caption = layer.createWindow(0, ICON_SIZE, captionWidth, captionHeight, this.folded);
        this.caption.hidden = true;
        this.caption.style.pointerEvents = "none";
        layer.tile(this.caption, 0, 0, captionWidth, captionHeight, 0, 0, back.width, back.height, TEX_CAPTION);
        layer.text(this.caption, title, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 0, 0);
        this.folded.addEventListener("mouseenter", () => { this.caption.hidden = false; this.placeCaption(); });
        this.folded.addEventListener("mouseleave", () => { this.caption.hidden = true; });
        this.folded.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2) return;
            event.preventDefault();
            const x = layer.toUI(event.clientX), y = layer.toUI(event.clientY);
            const offsetX = x - this.element.offsetLeft, offsetY = y - this.element.offsetTop;
            let dragged = false;

            layer.beginDrag(move => {
                const nextX = layer.toUI(move.clientX), nextY = layer.toUI(move.clientY);
                if (!dragged && nextX === x && nextY === y) return;
                const [left, top] = layer.getManager().snapWindow(nextX - offsetX, nextY - offsetY, ICON_SIZE, ICON_SIZE, this.element);
                layer.place(this.element, left, top);
                this.placeCaption();
                dragged = true;
            }, up => {
                if (!dragged && up instanceof MouseEvent && (up.type === "mouseup" || up.type === "pointerup")) this.restore();
            });
        });
        this.folded.addEventListener("keydown", event => {
            if (event.repeat || event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            this.restore();
        });

        layer.place(this.element, Math.max(0, Math.trunc((canvas.width - width) / 2)), 36);
        layer.root.addEventListener("resize", this.onResize);
        layer.activate(this.element);
    }

    public setContent(lines: PluginPanelLine_T[], buttons: PluginPanelButton_T[]) {
        const linesKey = JSON.stringify(lines), buttonsKey = JSON.stringify(buttons);
        if (linesKey === this.linesKey && buttonsKey === this.buttonsKey) return;

        const canvas = this.layer.getManager().canvas;
        if (linesKey !== this.linesKey) {
            this.linesKey = linesKey;
            this.content.replaceChildren();
            let y = 0;
            for (const line of lines) {
                const font = line.heading ? FontType_T.LARGE : FontType_T.SMALL, color = line.color === undefined ? line.heading ? NWindowStyle.LABEL_COLOR : NWindowStyle.DEFAULT_COLOR : 0xff000000 | line.color;
                if (line.heading && y) y += 5;
                for (const text of canvas.wrapText(line.text, this.width - INSET * 2)) {
                    this.layer.text(this.content, text, color, font, 0, y);
                    y += canvas.getLineHeight(font) + 4;
                }
            }
            this.contentHeight = y;
            this.content.style.height = `${y}px`;
        }
        if (buttonsKey !== this.buttonsKey) {
            this.buttonsKey = buttonsKey;
            this.buttonBar.replaceChildren();
            let y = 0;
            for (const { label, command } of buttons) {
                const width = Math.min(this.width - INSET * 2, Math.max(100, Math.ceil(this.layer.measureText(label)) + 18));
                const press = () => this.onCommand(command);
                const button = this.layer.button(this.buttonBar, Math.floor((this.width - INSET * 2 - width) / 2), y, width, 21, SKIN_SLOTS.smallButton, SKIN_SLOTS.smallButtonDown, null, label, press, null, 66);
                button.tabIndex = 0;
                button.setAttribute("role", "button");
                button.setAttribute("aria-label", label);
                button.addEventListener("keydown", event => {
                    if (event.repeat || event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    this.layer.getManager().playButtonSound(true);
                    press();
                });
                y += 25;
            }
            this.buttonHeight = y;
            this.buttonBar.style.height = `${y}px`;
        }
        this.layer.place(this.buttonBar, INSET, INSET + this.contentHeight + (this.buttonHeight ? 4 : 0));
        const bodyHeight = Math.max(24, this.contentHeight + this.buttonHeight + INSET * 2 + (this.buttonHeight ? 4 : 0));
        this.body.style.height = `${bodyHeight}px`;
        this.layer.place(this.bottom, 0, bodyHeight - 5);
        this.layer.placeTile(this.middle, 0, 12, this.width, bodyHeight - 17, 0, 12, BACK_WIDTH, 1, TEX_BACK);
        this.height = FRAME_HEIGHT + bodyHeight;
        if (!this.minimized) this.element.style.height = `${this.height}px`;
        this.keepOnScreen();
    }

    protected restore() {
        this.layer.getManager().playWindowSound();
        this.setMinimized(false);
        this.layer.activate(this.element);
        this.element.focus();
    }

    protected setMinimized(minimized: boolean) {
        if (this.minimized === minimized) return;
        this.minimized = minimized;
        this.body.hidden = this.frame.hidden = minimized;
        this.folded.hidden = !minimized;
        this.caption.hidden = true;
        this.element.style.overflow = minimized ? "visible" : "";
        this.element.style.width = `${minimized ? ICON_SIZE : this.width}px`;
        this.element.style.height = `${minimized ? ICON_SIZE : this.height}px`;
        this.keepOnScreen();
        if (minimized) this.folded.focus();
    }

    protected placeCaption() {
        const canvas = this.layer.getManager().canvas;
        this.layer.place(this.caption, Math.min(0, canvas.width - this.caption.offsetWidth - this.element.offsetLeft), ICON_SIZE);
    }

    protected keepOnScreen() {
        const canvas = this.layer.getManager().canvas;
        const x = Math.max(0, Math.min(canvas.width - parseFloat(this.element.style.width), parseFloat(this.element.style.left)));
        const y = Math.max(0, Math.min(canvas.height - parseFloat(this.element.style.height), parseFloat(this.element.style.top)));

        this.layer.place(this.element, x, y);
        if (this.minimized) this.placeCaption();
    }

    public dispose() {
        this.layer.root.removeEventListener("resize", this.onResize);
        this.layer.removeWindow(this.element);
    }
}

export default NCPluginPanel;
