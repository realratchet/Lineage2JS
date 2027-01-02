import NCTooltip, { type TooltipSource_T } from "@chronicle/nwindow/nc-tooltip";
import { DIGIT_CELLS, DIGIT_FONTS, DigitFont_T, FontType_T } from "./nwindow-canvas";
import type NWindowManager from "./nwindow-manager";
import { EDIT_TEXTURE_HEIGHT, SKIN_SLOTS } from "@chronicle/nwindow/skin-textures";
import { BUTTON_CAPTION_STYLE, BUTTON_STOCK_SOURCES, CONTROL_SOUNDS, LINK_LINE_STYLE, SCROLLBAR_METRICS } from "@chronicle/nwindow/control-style";
import { supportsBitmap } from "../browser";
import NWindowStyle from "./nwindow-style";
import { maxChronicle, minChronicle } from "../chronicle-range";

const TEXT_COLOR = NWindowStyle.DEFAULT_COLOR;
const ATLAS_WIDTH = 256; // chrome drops idle decoded images, a repaint then decodes whole pages while the frame waits

type AtlasFrame_T = { url: string, x: number, y: number, atlasWidth: number, atlasHeight: number };
type AtlasEntry_T = AtlasFrame_T & { width: number, height: number, frames: AtlasFrame_T[], frameTime: number };
type ModalWindow_T = { element: HTMLElement };

function encodeBitmap(canvas: HTMLCanvasElement): Blob { // 32bpp BITMAPV4 with RGBA bitfields: raw canvas bytes, no PNG compression pass.
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    const header = new DataView(new ArrayBuffer(122));

    header.setUint16(0, 0x4d42, true);
    header.setUint32(2, 122 + pixels.byteLength, true);
    header.setUint32(10, 122, true);
    header.setUint32(14, 108, true);
    header.setInt32(18, canvas.width, true);
    header.setInt32(22, -canvas.height, true);
    header.setUint16(26, 1, true);
    header.setUint16(28, 32, true);
    header.setUint32(30, 3, true);
    header.setUint32(34, pixels.byteLength, true);
    header.setUint32(54, 0x000000ff, true);
    header.setUint32(58, 0x0000ff00, true);
    header.setUint32(62, 0x00ff0000, true);
    header.setUint32(66, 0xff000000, true);
    header.setUint32(70, 0x73524742, true);

    return new Blob([header.buffer, pixels], { type: "image/bmp" });
}

function getEditCaret(input: HTMLInputElement) { return (input.selectionDirection === "backward" ? input.selectionEnd : input.selectionStart) || 0; }

export function glyphHtml(x: number, y: number, w: number, h: number, u: number, v: number) { return `<i style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background-position:${-u}px ${-v}px"></i>`; }

const arrCheckTextures: string[] = [SKIN_SLOTS.checkBox, SKIN_SLOTS.checkBoxChecked];

export type NDomCheckBox_T = HTMLDivElement & { setChecked(checked: boolean): void, getChecked(): boolean };
export type NDomButton_T = HTMLDivElement & { caption: HTMLDivElement, setLabel(label: string): void, setEnabled(isEnabled: boolean): void, setTextures(normal: string, down: string, over?: string): void };
export type NDomScrollPane_T = HTMLDivElement & { content: HTMLDivElement, isDropTarget(target: Node): boolean, setContentHeight(height: number, preserveScroll?: boolean): void, setHeight(height: number): void, setScroll(position: number, isClamped?: boolean): void, getScroll(): number };
export type NDomEdit_T = HTMLDivElement & { input: HTMLInputElement, background: HTMLCanvasElement, getValue(): string, setValue(value: string): void, appendValue(value: string): void, setEnabled(isEnabled: boolean): void, setWidthLimit(width: number): void, focus(): void };

export function getWheelDelta(event: WheelEvent) {
    const delta = (event as any).wheelDelta;

    return typeof delta === "number" ? Math.trunc(delta / 120) : -Math.sign(event.deltaY);
}

export function bindWheelScroll(pane: NDomScrollPane_T, step: number) {
    pane.addEventListener("wheel", event => {
        event.stopImmediatePropagation();
        pane.setScroll(pane.getScroll() - getWheelDelta(event) * step);
    }, true);
}

export class NDomLayer {
    protected readonly tooltips = new NCTooltip();
    public readonly root = document.createElement("div");
    public readonly consoleRoot = document.createElement("div");
    protected readonly manager: NWindowManager;
    protected readonly atlas = new Map<string, AtlasEntry_T>();
    protected readonly tileAnimations = new WeakMap<HTMLElement, Animation>();
    protected readonly cacheCrestUrls = new WeakMap<CanvasImageSource, string>();
    protected readonly cacheWrapUrls = new Map<string, string>();
    protected readonly cacheTintUrls = new Map<string, string>();
    protected readonly linkedEdits = new WeakSet<Element>();
    protected readonly windowNames = new Map<HTMLElement, string>();
    protected readonly windowOrder = new WeakMap<HTMLElement, HTMLElement[]>();
    protected arrRootWindows: HTMLElement[] = [this.consoleRoot, this.root];
    protected readonly minimizedIcons = new Map<HTMLElement, HTMLElement>();
    protected readonly windowPositions = new Map<HTMLElement, [number, number]>();
    protected readonly arrModalWindows: ModalWindow_T[] = [];
    protected readonly modalBlocker = document.createElement("div");
    protected readonly visibilityObserver = new MutationObserver(records => this.activateVisibleWindows(records));
    protected stopDrag: () => void = null;
    protected activeWindow: HTMLElement = null;
    protected activeConsoleWindow: HTMLElement = null;
    protected zOrder = 0;
    protected isTransparencyMode = false;

    public constructor(manager: NWindowManager) {
        this.manager = manager;
        this.root.className = "ndom-layer";
        NWindowStyle.setCSSVariables(this.root);
        this.consoleRoot.className = "ndom-console";
        this.root.appendChild(this.consoleRoot);

        this.modalBlocker.className = "ndom-absolute ndom-opaque ndom-modal-blocker";
        this.modalBlocker.style.inset = "0";
        this.modalBlocker.hidden = true;
        this.modalBlocker.setAttribute("aria-hidden", "true");
        this.modalBlocker.addEventListener("mousedown", event => event.preventDefault());
        this.root.appendChild(this.modalBlocker);

        for (const type of ["keydown", "keyup", "beforeinput"])
            window.addEventListener(type, event => {
                if (this.isInputAdmitted(event.target as Node)) return;

                event.preventDefault();
                event.stopImmediatePropagation();
            }, { capture: true, passive: false });

        window.addEventListener("focusin", event => {
            this.updateInputAdmission();
            const modal = this.arrModalWindows[this.arrModalWindows.length - 1];

            if (modal && !modal.element.contains(event.target as Node)) modal.element.focus();
        }, true);

        for (const type of ["mousedown", "mouseup", "click", "dblclick", "wheel", "keydown", "keyup", "beforeinput", "contextmenu"])
            this.root.addEventListener(type, event => { if (event.target !== this.root) event.stopPropagation(); });

        this.root.addEventListener("contextmenu", event => {
            if (!(event.target instanceof Element && event.target.matches(".ndom-input"))) event.preventDefault();
        });

        this.root.addEventListener("mousedown", event => {
            let wnd = event.target instanceof Element && this.root.contains(event.target) ? event.target : null;

            while (wnd && wnd.parentElement !== this.root && wnd.parentElement !== this.consoleRoot) wnd = wnd.parentElement;
            if (wnd === this.consoleRoot) wnd = null;

            this.activate(wnd as HTMLElement);
        }, true);
        this.visibilityObserver.observe(this.root, { subtree: true, attributeFilter: ["hidden"] });

        window.addEventListener("resize", () => this.resize());
        document.body.appendChild(this.root);
        this.resize();
    }

    public resize() {
        const canvas = this.manager.canvas;

        this.root.querySelectorAll<HTMLElement>(".ndom-tooltip:popover-open").forEach(tooltip => tooltip.hidePopover());
        this.root.style.width = `${canvas.width}px`;
        this.root.style.height = `${canvas.height}px`;
        this.root.style.transform = `scale(${canvas.cssScale})`;
        requestAnimationFrame(() => this.root.dispatchEvent(new Event("resize")));
    }

    public getManager() { return this.manager; }
    public getActiveWindow() { return this.activeWindow; }
    public getModalWindows() { return this.arrModalWindows.map(entry => entry.element); }
    public getWindows() { return [...this.consoleRoot.children, ...this.root.children].filter(wnd => wnd !== this.consoleRoot) as HTMLElement[]; }

    public getNextWindow(parent: HTMLElement, wnd: HTMLElement = null) {
        if (!this.windowOrder.has(parent)) this.orderWindows(parent, null);
        const peers = this.windowOrder.get(parent), index = wnd ? peers.indexOf(wnd) : -1;

        if (wnd && index < 0) throw new Error(`Cannot traverse an unregistered child window.`);
        return peers[index + 1] || null;
    }

    public setConsoleWindows(windows: HTMLElement[]) {
        for (const wnd of windows)
            if (wnd !== this.consoleRoot && wnd !== this.modalBlocker) this.consoleRoot.appendChild(wnd);
        this.updateTransparency();
    }

    public setRootWindows(windows: HTMLElement[]) {
        this.arrRootWindows = windows;
        this.orderWindows(this.root, null);
    }

    public setMinimized(icon: HTMLElement, wnd: HTMLElement) {
        this.minimizedIcons.set(icon, wnd);
    }

    public placeIconCaption(icon: HTMLElement, caption: HTMLElement) { // NWindow 0x1001dfb0
        this.place(caption, Math.min(0, this.manager.canvas.width - parseFloat(caption.style.width) - icon.offsetLeft), 32);
    }

    public trackIconCaption(icon: HTMLElement, caption: HTMLElement) {
        window.addEventListener("mousemove", event => {
            if (icon.hidden || event.buttons & 1) return;

            const x = this.toUI(event.clientX) - icon.offsetLeft, y = this.toUI(event.clientY) - icon.offsetTop;

            caption.hidden = x < 0 || x > 32 || y < 0 || y > 32;
            this.placeIconCaption(icon, caption);
        });
    }

    public dragMinimized(icon: HTMLElement, caption: HTMLElement, event: MouseEvent, onRestore: () => void) { // NWindow 0x1001dd10 / 0x1001dd50 / 0x100356e0.
        icon.focus();
        const x = this.toUI(event.clientX) - icon.offsetLeft, y = this.toUI(event.clientY) - icon.offsetTop;
        let moved = false;

        this.beginDrag(move => {
            moved = true;
            this.place(icon, this.toUI(move.clientX) - x, this.toUI(move.clientY) - y);
            this.placeIconCaption(icon, caption);
        }, up => {
            if (moved) { this.minimizedIcons.get(icon).focus(); icon.blur(); return; }
            if (!up || up.type !== "mouseup" && up.type !== "pointerup" || (up as MouseEvent).button !== 0) return;

            this.manager.playRestoreSound();
            onRestore();
        });
    }

    public keepMinimizedOnScreen(isReset: boolean) {
        const { width, height } = this.manager.canvas;

        for (const [icon, wnd] of this.minimizedIcons) {
            if (icon.hidden) continue;

            const { left, top } = isReset ? wnd.style : icon.style;

            this.place(icon, Math.max(0, Math.min(width - parseFloat(icon.style.width), parseFloat(left))), Math.max(0, Math.min(height - parseFloat(icon.style.height), parseFloat(top))));
        }
    }

    @maxChronicle("C4")
    public raiseMinimized(wnd: HTMLElement) { this.activate(wnd); }

    public setBackground(wnd: HTMLElement) { wnd.classList.add("ndom-back"); } // NCGodWnd children (login, lobby, loading screens) stay behind every popup window.

    public activate(wnd: HTMLElement) {
        this.activateVisibleWindows(this.visibilityObserver.takeRecords());

        if (wnd && wnd !== this.activeWindow && !wnd.classList.contains("ndom-back")) {
            this.orderWindows(wnd.parentElement, wnd);
            this.orderWindows(this.root, null);
            this.zOrder = this.arrRootWindows.length * (this.getWindows().length + 1);
        }

        if (this.arrModalWindows.length) {
            this.modalBlocker.style.zIndex = String(++this.zOrder);
            wnd = this.arrModalWindows[this.arrModalWindows.length - 1].element;
            wnd.style.zIndex = String(++this.zOrder);
        }

        const consoleWindows = this.windowOrder.get(this.consoleRoot);

        if (consoleWindows?.length) this.activeConsoleWindow = consoleWindows[0];
        this.activeWindow = wnd;
        this.updateTransparency();
    }

    protected orderWindows(parent: HTMLElement, wnd: HTMLElement) { // NWindow 0x100345f0 raises through owners after the leading priority siblings.
        const children = Array.from(parent.children).filter(child => !this.arrRootWindows.includes(child as HTMLElement) && child !== this.modalBlocker && !child.matches(".ndom-back, .ndom-tooltip")) as HTMLElement[];
        const peers = (this.windowOrder.get(parent) || []).filter(child => children.includes(child));

        for (const child of children)
            if (!peers.includes(child)) peers.push(child);
        const index = peers.indexOf(wnd);

        if (index > 0) {
            peers.splice(index, 1);
            let next = 0;

            if (peers[0].classList.contains("ndom-priority"))
                while (next < peers.length && peers[next].classList.contains("ndom-priority")) next++;
            peers.splice(next, 0, wnd);
        }

        const size = this.getWindows().length + 1;
        const offset = parent === this.root || parent === this.consoleRoot ? this.arrRootWindows.indexOf(parent) * size : 0;

        if (parent === this.root)
            this.arrRootWindows.forEach((root, index) => { if (root !== this.root && root !== this.consoleRoot) root.style.zIndex = String(index * size + 1); });

        peers.forEach((peer, index) => peer.style.zIndex = String(offset + peers.length - index));
        this.windowOrder.set(parent, peers);
        if (wnd && parent !== this.root && parent !== this.consoleRoot) this.orderWindows(parent.parentElement, parent);
    }

    protected activateVisibleWindows(records: MutationRecord[]) {
        if (records.length) this.updateInputAdmission();
        for (const { target } of records)
            if (target instanceof HTMLElement && target.hidden)
                target.querySelectorAll<HTMLElement>(".ndom-tooltip:popover-open").forEach(tooltip => tooltip.hidePopover());
        if (records.some(({ target }) => target === this.activeWindow && this.activeWindow.hidden)) this.activateNextWindow();
        for (const { target } of records)
            if (target instanceof HTMLElement && target !== this.consoleRoot && (target.parentElement === this.root || target.parentElement === this.consoleRoot) && !target.hidden && !target.classList.contains("ndom-opaque")) this.activate(target);
    }

    @minChronicle("C3")
    protected activateNextWindow() { // C4 0x10034f60 excludes style 0x80000 from focus transfer.
        const next = this.windowOrder.get(this.consoleRoot)?.slice(1).find(wnd => wnd.parentElement === this.consoleRoot && !wnd.hidden && wnd.offsetWidth > 0 && !wnd.classList.contains("ndom-opaque"));

        this.activeWindow = null;
        if (next) this.activate(next);
    }

    public setModal(wnd: HTMLElement, isModal: boolean) { // NWindow 0x10034c10/30, manager 0x1003a6f0/720.
        const index = this.arrModalWindows.findIndex(entry => entry.element === wnd);

        if (isModal) {
            if (index !== -1) return;

            this.cancelDrag();
            this.arrModalWindows.push({ element: wnd });
            this.modalBlocker.hidden = false;
            wnd.tabIndex = -1;
            wnd.setAttribute("role", "dialog");
            wnd.setAttribute("aria-modal", "true");
            this.activate(wnd);
            wnd.focus();
        } else {
            if (index !== -1) {
                this.arrModalWindows.splice(index, 1);
                this.modalBlocker.hidden = this.arrModalWindows.length === 0;
                if (wnd.hidden && wnd.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
            }
            this.activateVisibleWindows(this.visibilityObserver.takeRecords());
            const modal = this.arrModalWindows[this.arrModalWindows.length - 1];

            if (modal) this.activate(modal.element);
            else if (index !== -1 && wnd.hidden && wnd.contains(this.activeWindow)) this.activate(null);
            if (modal) modal.element.focus();
            wnd.removeAttribute("aria-modal");
        }
        this.updateInputAdmission();
    }

    protected isInputAdmitted(target: Node) {
        const modal = this.arrModalWindows[this.arrModalWindows.length - 1];
        return !modal || !modal.element.hidden && modal.element.contains(target);
    }

    protected updateInputAdmission() {
        for (const input of this.root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".ndom-input"))
            input.readOnly = !this.isInputAdmitted(input);
    }

    public setTransparencyMode(isEnabled: boolean) {
        this.isTransparencyMode = isEnabled;
        this.updateTransparency();
    }

    protected updateTransparency() { // NWindow 0x10038eac: the Console list head stays opaque independently of global focus.
        for (const wnd of this.getWindows())
            wnd.classList.toggle("ndom-inactive", this.isTransparencyMode && wnd.parentElement === this.consoleRoot && wnd !== this.activeConsoleWindow && !wnd.classList.contains("ndom-opaque"));
    }

    public toUI(client: number) { return this.manager.canvas.toUI(client); }

    public bindDragCancel(cancel: () => void) {
        window.addEventListener("blur", cancel);
        window.addEventListener("pointercancel", cancel);
    }

    public beginDrag(onMove: (event: MouseEvent) => void, onStop: (event?: Event) => void = null) {
        this.cancelDrag();

        const move = (event: MouseEvent) => {
            if (!(event.buttons & 1)) { stop(event); return; }

            onMove(event);
        };
        const stop = (event?: Event) => {
            if (event instanceof MouseEvent && (event.type === "mouseup" || event.type === "pointerup") && event.button !== 0) return;

            window.removeEventListener("mousemove", move, true);
            window.removeEventListener("mouseup", stop, true);
            window.removeEventListener("pointerup", stop, true);
            window.removeEventListener("pointercancel", stop, true);
            window.removeEventListener("blur", stop);
            this.stopDrag = null;

            if (onStop) onStop(event);
        };

        window.addEventListener("mousemove", move, true);
        window.addEventListener("mouseup", stop, true);
        window.addEventListener("pointerup", stop, true);
        window.addEventListener("pointercancel", stop, true);
        window.addEventListener("blur", stop);
        this.stopDrag = stop;
    }

    public cancelDrag() { if (this.stopDrag) this.stopDrag(); }

    public bindResizeCursor(element: HTMLElement, index: number, fallback: "ns-resize" | "ew-resize", onStart: (event: MouseEvent) => (move: MouseEvent) => void) {
        const manager = this.manager, cursor = manager.getCursor(index, fallback);

        element.style.cursor = cursor;
        element.style.setProperty("--nwindow-native-cursor", fallback);
        element.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            const move = onStart(event);

            if (!move) return;

            this.beginDrag(move, () => manager.setCursor(""));
            manager.setCursor(cursor, fallback);
        });
    }

    public dragWindow(element: HTMLElement, event: MouseEvent, place: (x: number, y: number) => void = (x, y) => this.place(element, x, y)) {
        const x = this.toUI(event.clientX) - element.offsetLeft;
        const y = this.toUI(event.clientY) - element.offsetTop;
        const startX = element.offsetLeft;
        const startY = element.offsetTop;

        this.beginDrag(moveEvent => {
            const [nextX, nextY] = this.manager.snapWindow(this.toUI(moveEvent.clientX) - x, this.toUI(moveEvent.clientY) - y, element.offsetWidth, element.offsetHeight, element);

            place(nextX, nextY);
        }, () => {
            if (element.offsetLeft !== startX || element.offsetTop !== startY) this.saveWindowPosition(element);
        });
    }

    public saveWindowPosition(element: HTMLElement) {
        if (this.windowNames.has(element)) this.manager.saveWindowPosition(this.windowNames.get(element), parseFloat(element.style.left), parseFloat(element.style.top));
    }

    public restoreWindow(element: HTMLElement, name: string) {
        if (!this.windowPositions.has(element)) this.windowPositions.set(element, [parseFloat(element.style.left), parseFloat(element.style.top)]);

        const position = this.manager.loadWindowPosition(name, parseFloat(element.style.width), parseFloat(element.style.height));

        this.windowNames.set(element, name);

        if (position) this.place(element, position[0], position[1]);
    }

    public resetWindowPositions() {
        for (const [element, position] of this.windowPositions) this.place(element, position[0], position[1]);
    }

    public async loadTextures(paths: string[], tinted: [string, number][] = [], useIntrinsicAlpha = true, atlasWidth = ATLAS_WIDTH) { // tinted copies share atlas pages of the same call
        const canvas = this.manager.canvas;

        await canvas.loadTextures([...paths, ...tinted.map(([path]) => path)], useIntrinsicAlpha);

        const requests = [...new Map<string, [string, number]>([...paths.map(path => [path, NWindowStyle.NO_TINT] as [string, number]), ...tinted].map(([path, tint]) => {
            const key = path.replace(/^\?/, "").toLowerCase();
            const imageKey = canvas.getTextureKey(key, useIntrinsicAlpha);
            const atlasKey = tint === NWindowStyle.NO_TINT ? imageKey : `${imageKey}:${tint & 0xffffff}`;

            return [atlasKey, [key, tint]];
        })).entries()].filter(([atlasKey, [key]]) => !this.atlas.has(atlasKey) && canvas.hasTexture(key, useIntrinsicAlpha));

        if (requests.length === 0) return;

        const keys = requests.map(([atlasKey]) => atlasKey);
        const animations: { frames: (ImageBitmap | HTMLCanvasElement)[], frameTime: number }[] = requests.map(([, [key, tint]]) => tint === NWindowStyle.NO_TINT ? canvas.getTextureAnimation(key, useIntrinsicAlpha) : { frames: [canvas.getTintedImage(key, tint, -1, useIntrinsicAlpha)], frameTime: 0 });
        const images = animations.flatMap(image => image.frames);
        const places: [number, number][] = [];
        const arrPages: number[][] = [[]];
        let x = 0, y = 0, shelf = 0;

        for (const i of images.map((_, i) => i).sort((a, b) => images[b].height - images[a].height)) {
            if (x > 0 && x + images[i].width > atlasWidth) {
                x = 0;
                y += shelf + 1;
                shelf = 0;
            }

            if (y > 0 && y + images[i].height > atlasWidth) {
                arrPages.push([]);
                x = y = shelf = 0;
            }

            places[i] = [x, y];
            arrPages[arrPages.length - 1].push(i);
            x += images[i].width + 1;
            shelf = Math.max(shelf, images[i].height);
        }

        const frames: AtlasFrame_T[] = [];

        for (const page of arrPages) {
            const atlas = document.createElement("canvas");

            atlas.width = Math.max(...page.map(i => places[i][0] + images[i].width + 1));
            atlas.height = Math.max(...page.map(i => places[i][1] + images[i].height));

            const context = atlas.getContext("2d", { willReadFrequently: true });

            page.forEach(i => context.drawImage(images[i], places[i][0], places[i][1]));

            const url = supportsBitmap ? URL.createObjectURL(encodeBitmap(atlas)) : atlas.toDataURL("image/png");

            page.forEach(i => frames[i] = { url, x: places[i][0], y: places[i][1], atlasWidth: atlas.width, atlasHeight: atlas.height });
            atlas.width = atlas.height = 0;
        }

        let first = 0;
        keys.forEach((key, i) => {
            const image = animations[i], arrFrames = frames.slice(first, first + image.frames.length);

            if (!this.atlas.has(key)) this.atlas.set(key, { ...arrFrames[0], width: image.frames[0].width, height: image.frames[0].height, frames: arrFrames, frameTime: image.frameTime });
            first += image.frames.length;
        });
    }

    public hasTexture(path: string, useIntrinsicAlpha = true) { return this.atlas.has(this.manager.canvas.getTextureKey(path, useIntrinsicAlpha)); }

    public getCrestBackground(crest: CanvasImageSource) { // NWindow 0x100131f0: 16x12 sampled from v=4.
        if (!this.cacheCrestUrls.has(crest)) this.cacheCrestUrls.set(crest, (crest as HTMLCanvasElement).toDataURL());

        return `url(${this.cacheCrestUrls.get(crest)}) 0 -4px no-repeat`;
    }

    public setDragIcon(path: string) {
        this.manager.setCursor(path === null ? "" : `url(${this.getWrapUrl(path)}) 16 16, default`);
        document.documentElement.classList.toggle("ndom-item-drag", path !== null);
    }

    public getWrapUrl(path: string, useIntrinsicAlpha = true): string {
        const key = this.manager.canvas.getTextureKey(path, useIntrinsicAlpha);

        if (!this.cacheWrapUrls.has(key)) {
            const image = this.manager.canvas.getTexture(path, useIntrinsicAlpha);
            const canvas = document.createElement("canvas");

            canvas.width = image.width;
            canvas.height = image.height;
            canvas.getContext("2d").drawImage(image, 0, 0);
            this.cacheWrapUrls.set(key, canvas.toDataURL());
        }

        return this.cacheWrapUrls.get(key);
    }

    public createWindow(x: number, y: number, width: number, height: number, parent: HTMLElement = this.root): HTMLDivElement {
        const wnd = document.createElement("div");

        wnd.className = "ndom-window";
        this.place(wnd, x, y, width, height);
        parent.appendChild(wnd);

        return wnd;
    }

    public removeWindow(element: HTMLElement) {
        const parent = element.parentElement;

        if (!parent) return;

        if (this.activeWindow === element) {
            this.cancelDrag();
            this.activeWindow = null;
        }
        element.remove();
        this.windowNames.delete(element);
        this.windowPositions.delete(element);
        this.orderWindows(parent, null);
        if (parent !== this.root) this.orderWindows(this.root, null);
        this.activeConsoleWindow = this.windowOrder.get(this.consoleRoot)?.[0] || null;
        this.updateTransparency();
    }

    public place(element: HTMLElement, x: number, y: number, width: number = null, height: number = null) {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;

        if (width !== null) element.style.width = `${width}px`;
        if (height !== null) element.style.height = `${height}px`;
    }

    public setTile(element: HTMLElement, w: number, h: number, u: number, v: number, uw: number, vh: number, path: string, color: number = NWindowStyle.NO_TINT, useIntrinsicAlpha = true) {
        const imageKey = this.manager.canvas.getTextureKey(path, useIntrinsicAlpha);
        const tinted = color === NWindowStyle.NO_TINT ? null : this.atlas.get(`${imageKey}:${color & 0xffffff}`);

        if (tinted) color = NWindowStyle.NO_TINT;

        const entry = tinted || this.atlas.get(imageKey);

        if (!entry) throw new Error(`UI texture '${path}' was not loaded for the DOM layer.`);

        const scaleX = w / uw, scaleY = h / vh;

        const previous = this.tileAnimations.get(element);

        if (previous) { previous.cancel(); this.tileAnimations.delete(element); }

        if (color !== NWindowStyle.NO_TINT || u < 0 || v < 0 || u + uw > entry.width || v + vh > entry.height) { // Wrapping and tinted tiles need the texture on its own.
            element.style.backgroundImage = `url(${color === NWindowStyle.NO_TINT ? this.getWrapUrl(path, useIntrinsicAlpha) : this.getTintUrl(path, color, -1, useIntrinsicAlpha)})`;
            element.style.backgroundSize = `${entry.width * scaleX}px ${entry.height * scaleY}px`;
            element.style.backgroundPosition = `${-u * scaleX}px ${-v * scaleY}px`;
            return;
        }

        element.style.backgroundImage = `url(${entry.url})`;
        element.style.backgroundSize = `${entry.atlasWidth * scaleX}px ${entry.atlasHeight * scaleY}px`;
        element.style.backgroundPosition = `${-(entry.x + u) * scaleX}px ${-(entry.y + v) * scaleY}px`;
        if (entry.frames.length > 1) {
            const frames = [...entry.frames, entry.frames[0]].map(frame => ({ backgroundImage: `url(${frame.url})`, backgroundSize: `${frame.atlasWidth * scaleX}px ${frame.atlasHeight * scaleY}px`, backgroundPosition: `${-(frame.x + u) * scaleX}px ${-(frame.y + v) * scaleY}px`, easing: "steps(1, end)" }));
            const animation = element.animate(frames, { duration: entry.frameTime * entry.frames.length, iterations: Infinity });

            animation.startTime = 0;
            this.tileAnimations.set(element, animation);
        }
    }

    public tile(parent: HTMLElement, x: number, y: number, w: number, h: number, u: number, v: number, uw: number, vh: number, path: string, color: number = NWindowStyle.NO_TINT, useIntrinsicAlpha = true): HTMLDivElement {
        const element = document.createElement("div");

        element.className = "ndom-tile";
        this.place(element, x, y, w, h);
        this.setTile(element, w, h, u, v, uw, vh, path, color, useIntrinsicAlpha);
        parent.appendChild(element);

        return element;
    }

    public placeTile(element: HTMLElement, x: number, y: number, w: number, h: number, u: number, v: number, uw: number, vh: number, path: string, color: number = NWindowStyle.NO_TINT) {
        element.hidden = w <= 0 || h <= 0;

        if (element.hidden) return;

        this.place(element, x, y, w, h);
        this.setTile(element, w, h, u, v, uw, vh, path, color);
    }

    public getTintUrl(path: string, color: number, alphaRef: number = -1, useIntrinsicAlpha = true): string {
        const key = `${this.manager.canvas.getTextureKey(path, useIntrinsicAlpha)}:${color & 0xffffff}:${alphaRef}`;

        if (!this.cacheTintUrls.has(key)) {
            const canvas = this.manager.canvas.getTintedImage(path, color, alphaRef, useIntrinsicAlpha);

            this.cacheTintUrls.set(key, supportsBitmap ? URL.createObjectURL(encodeBitmap(canvas)) : canvas.toDataURL("image/png"));
        }

        return this.cacheTintUrls.get(key);
    }

    public setAlpha(element: HTMLElement, alpha: number) { element.style.setProperty("--alpha", alpha >= 0xff ? "" : String(alpha / 255)); }

    protected setGlyphs(element: HTMLElement, html: string, width: number, height: number, texture: string, color: number, alphaRef: number = -1) {
        const alpha = (color >>> 24) & 0xff;

        element.style.width = `${width}px`;
        element.style.height = `${height}px`;
        element.style.opacity = alpha === 0xff ? "" : String(alpha / 255);
        element.style.setProperty("--glyphs", `url(${this.getTintUrl(texture, color, alphaRef)})`);
        element.innerHTML = html;
    }

    public renderText(element: HTMLElement, text: string, color: number, font: FontType_T = FontType_T.SMALL, isUnderlined: boolean = false) {
        const nwindow = this.manager.canvas, { css, lineHeight } = nwindow.getFont(font);
        const alpha = (color >>> 24) & 0xff;

        element.style.font = css;
        element.style.lineHeight = `${lineHeight}px`;
        element.style.width = `${Math.max(1, Math.ceil(nwindow.measureText(text, font)))}px`;
        element.style.height = `${lineHeight * text.split("\n").length}px`;
        element.style.color = `#${(color & 0xffffff).toString(16).padStart(6, "0")}`;
        element.style.opacity = alpha === 0xff ? "" : String(alpha / 255);
        element.style.textDecoration = isUnderlined ? LINK_LINE_STYLE.line : "";
        element.style.textUnderlineOffset = isUnderlined ? LINK_LINE_STYLE.offset : "";
        element.style.setProperty("text-decoration-skip-ink", isUnderlined ? LINK_LINE_STYLE.skipInk : "");
        element.textContent = text;
    }

    public text(parent: HTMLElement, text: string, color: number = TEXT_COLOR, font: FontType_T = FontType_T.SMALL, x: number = null, y: number = null, isUnderlined: boolean = false): HTMLDivElement {
        const element = document.createElement("div");

        element.className = x === null ? "ndom-text" : "ndom-text ndom-absolute";
        this.renderText(element, text, color, font, isUnderlined);

        if (x !== null) this.place(element, x, y);
        if (parent) parent.appendChild(element);

        return element;
    }

    public renderDigits(element: HTMLElement, text: string, color: number, type: DigitFont_T = DigitFont_T.NORMAL, alphaRef: number = -1) { // UCanvas::DrawSpecialDigit (Engine 0x105284e0): fixed cells, characters outside the strip are skipped.
        const [texture, cellW, cellH] = DIGIT_FONTS[type];
        let html = "", count = 0;

        for (let i = 0; i < text.length; i++) {
            const cell = DIGIT_CELLS.indexOf(text[i]);

            if (cell < 0) continue;

            html += glyphHtml(count * cellW, 0, cellW, cellH, cell * cellW, 0);
            count++;
        }

        this.setGlyphs(element, html, Math.max(1, count * cellW), cellH, texture, color, alphaRef);
    }

    public digits(parent: HTMLElement, text: string, color: number = TEXT_COLOR, type: DigitFont_T = DigitFont_T.NORMAL, x: number = null, y: number = null, alphaRef: number = -1): HTMLDivElement {
        const element = document.createElement("div");

        element.className = x === null ? "ndom-text" : "ndom-text ndom-absolute";
        this.renderDigits(element, text, color, type, alphaRef);

        if (x !== null) this.place(element, Math.trunc(x), Math.trunc(y));
        if (parent) parent.appendChild(element);

        return element;
    }

    public fitText(element: HTMLElement, width: number) {
        const textWidth = parseFloat(element.style.width);

        element.style.transformOrigin = "left";
        element.style.transform = textWidth > width ? `scaleX(${width / textWidth})` : "";

        return Math.min(textWidth, width);
    }

    public fitSpaces(element: HTMLElement, width: number) { // a line broken by smallfont-e.gly widths can be wider in Tahoma
        const excess = parseFloat(element.style.width) - width, count = element.textContent.split(" ").length - 1;

        if (excess > 0 && count) element.style.wordSpacing = `${-excess / count}px`;
    }

    public wrappedText(parent: HTMLElement, x: number, y: number, color: number, text: string, width: number, lineSpacing = 0, font: FontType_T = FontType_T.SMALL) {
        this.manager.canvas.layoutWrappedText(x, y, text, width, lineSpacing, font, (penX, penY, part) => this.text(parent, part, color, font, Math.trunc(penX), Math.trunc(penY)));
    }

    public measureText(text: string, font: FontType_T = FontType_T.SMALL) { return this.manager.canvas.measureText(text, font); }

    public bindButtonKeys(element: HTMLElement, onPress: (event: KeyboardEvent) => void, playSound = true) {
        element.addEventListener("keydown", event => {
            if (event.repeat || event.key !== "Enter" && event.key !== " ") return;

            event.preventDefault();
            if (playSound) this.manager.playButtonSound(true);
            onPress(event);
        });
    }

    public button(parent: HTMLElement, x: number, y: number, w: number, h: number, normal: string, down: string, over: string = null, label: string = null, onPress: () => void = null, onHold: (isDown: boolean) => void = null, textureWidth: number = w, getTextureCrop: (path: string) => [number, number] = null): NDomButton_T { // NCButton states (0x100010ec); NCExButton 0x100017d0 / 0x10001810 notifies both edges without click audio.
        const element = document.createElement("div") as NDomButton_T;
        const face = document.createElement("div");
        const caption = document.createElement("div");
        let textures = { normal, down, over: over || (this.hasTexture(`${normal}_over`) ? `${normal}_over` : normal) };
        let isEnabled = true, isHover = false, isDown = false, text = label;

        const update = () => {
            const texture = isDown && isHover ? textures.down : isHover ? textures.over : textures.normal;

            face.hidden = !texture;
            if (!texture) return;

            if (getTextureCrop) {
                const [cropWidth, cropHeight] = getTextureCrop(texture);

                this.setTile(face, w, h, 0, 0, cropWidth, cropHeight, texture);
            } else {
                const stock = BUTTON_STOCK_SOURCES.get(texture.toLowerCase());
                const useStockCrop = stock && this.manager.canvas.getTextureSource(texture).toLowerCase() === stock;

                this.setTile(face, w, h, 0, 0, useStockCrop ? 67 : textureWidth, useStockCrop ? 19 : h, texture);
            }
        };
        const updateLabel = () => {
            caption.hidden = !text;

            if (!text) return;

            this.renderText(caption, text, isEnabled ? NWindowStyle.LABEL_COLOR : BUTTON_CAPTION_STYLE.disabledColor);
            const width = BUTTON_CAPTION_STYLE.isFitted ? this.fitText(caption, Math.max(1, w - 4)) : parseFloat(caption.style.width);

            caption.style.left = `${Math.trunc(w * 0.5 - Math.trunc(width / 2))}px`;
            caption.style.top = `${Math.trunc(h * 0.5 - Math.trunc(this.manager.canvas.getLineHeight() / 2))}px`;
        };

        element.className = "ndom-button";
        element.style.overflow = "hidden";
        face.className = "ndom-tile";
        this.place(face, 0, 0, w, h);
        caption.className = "ndom-text ndom-absolute";
        element.caption = caption;
        element.append(face, caption);
        this.place(element, x, y, w, h);
        element.addEventListener("mouseenter", () => { isHover = true; update(); });
        element.addEventListener("mouseleave", () => { isHover = false; update(); });
        element.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            isDown = true;
            update();

            if (onHold) onHold(true);
            else this.manager.playButtonSound(isEnabled);

            const stop = () => {
                if (isDown && onHold) onHold(false);
                isDown = false;
                update();
                window.removeEventListener("mouseup", up, true);
                window.removeEventListener("mousemove", move, true);
                window.removeEventListener("pointercancel", stop, true);
                window.removeEventListener("blur", stop);
            };
            const up = (event: MouseEvent) => {
                if (event.button !== 0) return;

                const wasDown = isDown;

                stop();

                if (wasDown && isEnabled && element.contains(event.target as Node) && onPress) onPress();
            };
            const move = (event: MouseEvent) => { if (!(event.buttons & 1)) stop(); };

            window.addEventListener("mouseup", up, true);
            window.addEventListener("mousemove", move, true);
            window.addEventListener("pointercancel", stop, true);
            window.addEventListener("blur", stop);
        });

        element.setLabel = value => { text = value; updateLabel(); };
        element.setEnabled = value => {
            if (isEnabled === value) return;

            isEnabled = value;
            updateLabel();
        };
        element.setTextures = (normalTexture, downTexture, overTexture) => {
            textures = { normal: normalTexture, down: downTexture, over: overTexture || normalTexture };
            update();
        };

        update();
        updateLabel();
        parent.appendChild(element);

        return element;
    }

    public tooltip(parent: HTMLElement, button: HTMLElement, info: TooltipSource_T, topOffset = 32) { this.tooltips.bind(this, parent, button, info, topOffset); }

    public tab(parent: HTMLElement, x: number, y: number, w: number, h: number, normal: string, selected: string, label: string, tooltip: string | (() => string), onSelect: () => void, textureWidth = w): NDomButton_T { // NCTabButton 0x10001b90, 0x10001a50: selected stays state 1; unselected hover uses state 2.
        let isEnabled = true, isSelected = normal === selected;
        const select = () => { // 0x10002a50 / 0x1002e550.
            if (!isEnabled) return;

            const wasSelected = isSelected;

            if (!wasSelected) this.manager.playWindowSound();
            onSelect();
            if (!wasSelected || CONTROL_SOUNDS.selectedTab) this.manager.playWindowSound();
            if (CONTROL_SOUNDS.tabClick) this.manager.playButtonSound(true);
        };
        const tab = this.button(
            parent,
            x,
            y,
            w,
            h,
            normal,
            label ? normal : selected,
            label ? normal === selected || !this.hasTexture(`${normal}_over`) ? normal : `${normal}_over` : selected,
            label,
            null,
            isDown => { if (isDown) select(); },
            textureWidth
        );
        const setTextures = tab.setTextures, setEnabled = tab.setEnabled;

        this.shiftTabLabel(tab);
        tab.setTextures = (normal, down) => {
            isSelected = normal === selected;
            setTextures(normal, label ? normal : down, label ? normal === selected || !this.hasTexture(`${normal}_over`) ? normal : `${normal}_over` : down);
        };
        tab.setEnabled = value => { isEnabled = value; setEnabled(value); };
        tab.tabIndex = 0;
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-label", typeof tooltip === "function" ? tooltip() : tooltip || label);
        tab.addEventListener("mousedown", event => { if (event.button === 0) event.preventDefault(); });
        if (tooltip) this.tooltip(parent, tab, tooltip);
        this.bindButtonKeys(tab, select, false);

        return tab;
    }

    public shiftTabLabel(tab: NDomButton_T) { tab.caption.style.margin = "1px 0 0 2px"; } // C4 NWindow 0x1002e080

    public checkbox(parent: HTMLElement, x: number, y: number, w: number, h: number, label: string, onChange: (checked: boolean) => void = null, checked = false, textures = arrCheckTextures): NDomCheckBox_T {
        const element = this.createWindow(x, y, w, h, parent) as NDomCheckBox_T;
        const icon = this.tile(element, 0, 0, 12, 12, 0, 0, 12, 12, textures[0]);

        element.setAttribute("role", "checkbox");
        element.setAttribute("aria-label", label);
        this.text(element, label, NWindowStyle.DEFAULT_COLOR, FontType_T.SMALL, 16, 0);
        element.getChecked = () => checked;
        element.setChecked = value => {
            checked = value;
            element.setAttribute("aria-checked", String(value));
            this.setTile(icon, 12, 12, 0, 0, 12, 12, value ? textures[1] : textures[0]);
        };
        element.addEventListener("mousedown", event => {
            if (event.button !== 0 || event.detail === 2 || element.getAttribute("aria-disabled") === "true") return;

            element.setChecked(!checked);
            if (onChange) onChange(checked);
        });
        element.setChecked(checked);
        return element;
    }

    public scrollPane(parent: HTMLElement, x: number, y: number, w: number, h: number, step: number, isPixel = false, visibleRows = Math.ceil(h / step)): NDomScrollPane_T { // NCScrollWnd OnCreate 0x1002bd60: buttons at (W-15, 0) and (W-15, H-15) always shown, slider hidden when content fits (0x1002c104).
        const { width, thumbX, thumbWidth, thumbCapHeight, thumbCenterSourceHeight, minThumbHeight, isThumbHidden } = SCROLLBAR_METRICS;
        const columnX = w - width;
        const element = this.createWindow(x, y, w, h, parent) as NDomScrollPane_T;
        const content = this.createWindow(0, 0, columnX, 0, element);
        const thumb = this.createWindow(columnX, width, width, 0, element);
        const thumbCenter = this.tile(thumb, thumbX, thumbCapHeight, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCenterSourceHeight, SKIN_SLOTS.scrollThumbCenter);
        const thumbBottom = this.tile(thumb, thumbX, thumbCapHeight, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCapHeight, SKIN_SLOTS.scrollThumbBottom);
        let viewRows = visibleRows;
        let scroll = 0, contentHeight: number, thumbLen = 0;

        const update = () => {
            const sliderH = h - 2 * width;
            const contentRows = isPixel ? contentHeight : Math.ceil(contentHeight / step), visibleRows = isPixel ? h : viewRows;

            const isScrollable = contentRows > visibleRows;

            thumb.hidden = !isScrollable && (isPixel || isThumbHidden);
            if (thumb.hidden) return;

            thumbLen = isScrollable ? Math.max(minThumbHeight, Math.trunc(visibleRows * sliderH / contentRows)) : sliderH;
            this.place(thumb, columnX, width + (isScrollable ? Math.trunc((sliderH - thumbLen) * (isPixel ? scroll : scroll / step) / (contentRows - visibleRows)) : 0), width, thumbLen);
            const centerLen = Math.max(0, thumbLen - 2 * thumbCapHeight);

            this.place(thumbCenter, thumbX, thumbCapHeight, thumbWidth, centerLen);
            this.setTile(thumbCenter, thumbWidth, centerLen, 0, 0, thumbWidth, thumbCenterSourceHeight, SKIN_SLOTS.scrollThumbCenter);
            this.place(thumbBottom, thumbX, thumbLen - thumbCapHeight);
        };
        const pushButton = (button: HTMLElement, direction: number) => {
            button.tabIndex = -1;
            button.addEventListener("mousedown", event => {
                if (event.button !== 0 && event.button !== 2) return;

                event.preventDefault();
                button.focus();
                if (event.detail === 2) event.stopImmediatePropagation();
            }, true);
            button.addEventListener("mousedown", event => {
                if (event.button !== 0) return;

                element.setScroll(scroll + direction * step);
            });
        };

        element.style.overflow = "hidden";
        element.content = content;
        element.isDropTarget = target => content.contains(target) || target === element && thumb.hidden;
        element.getScroll = () => scroll;
        const setScroll = (position: number, isClamped = true, isForced = true) => {
            const previous = scroll;

            if (isPixel) {
                if (!isClamped) scroll = position;
                else if (position < scroll && scroll > 0) scroll = Math.max(0, position);
                else if (position > scroll && scroll < contentHeight - h) scroll = Math.min(contentHeight - h, position);
            } else scroll = Math.max(0, isClamped ? Math.min(Math.ceil(position / step), Math.ceil(contentHeight / step) - viewRows) * step : Math.ceil(position / step) * step);
            content.style.top = `${-scroll}px`;
            if (isForced || scroll !== previous) update();
            element.dispatchEvent(new Event("scroll"));
        };
        element.setScroll = setScroll;
        element.setContentHeight = (height, preserveScroll = false) => {
            const isChanged = height !== contentHeight;

            contentHeight = height;
            content.style.height = `${height}px`;
            if (!preserveScroll) setScroll(scroll, true, isChanged);
            else if (isChanged) update();
        };

        pushButton(this.button(element, columnX, 0, width, width, SKIN_SLOTS.scrollUp, SKIN_SLOTS.scrollUpDown, SKIN_SLOTS.scrollUp), -1);
        const downButton = this.button(element, columnX, h - width, width, width, SKIN_SLOTS.scrollDown, SKIN_SLOTS.scrollDownDown, SKIN_SLOTS.scrollDown);

        pushButton(downButton, 1);
        this.tile(thumb, thumbX, 0, thumbWidth, thumbCapHeight, 0, 0, thumbWidth, thumbCapHeight, SKIN_SLOTS.scrollThumbTop);
        thumb.tabIndex = -1;
        thumb.addEventListener("mousedown", event => {
            if (event.button !== 0 && event.button !== 2) return;

            event.preventDefault();
            thumb.focus();
            if (event.button !== 0 || event.detail === 2) return;

            const startY = this.toUI(event.clientY), startPos = thumb.offsetTop - width;

            this.beginDrag(moveEvent => {
                const travel = h - 2 * width - thumbLen;

                if (thumb.hidden || travel <= 0) return;

                const position = Math.max(0, Math.min(travel, Math.trunc(startPos + this.toUI(moveEvent.clientY) - startY)));

                if (position === thumb.offsetTop - width) return;

                element.setScroll(isPixel ? Math.ceil(Math.trunc(position * Math.max(0, contentHeight - h) / travel) / step) * step : Math.trunc(position * (Math.ceil(contentHeight / step) - viewRows) / travel) * step, !isPixel);
                this.place(thumb, columnX, width + position);
            });
        });
        element.addEventListener("wheel", event => element.setScroll(scroll + Math.sign(event.deltaY) * step));
        element.setHeight = height => {
            h = height;
            viewRows = Math.max(1, Math.ceil(h / step));
            element.style.height = `${h}px`;
            this.place(downButton, columnX, h - width);
            element.setScroll(scroll);
        };
        element.setContentHeight(0);

        return element;
    }

    public linkEdits(edits: HTMLElement[]) { // window +0x90 / +0x94, C4 0x10034550, 0x10034ad0
        edits.forEach((edit, index) => {
            this.linkedEdits.add(edit);
            edit.addEventListener("keydown", event => {
                if (event.code !== "Tab") return;

                event.preventDefault();
                edits[(index + (event.shiftKey ? edits.length - 1 : 1)) % edits.length].focus();
            });
        });
    }

    public isLinkedEdit(element: Element) { return this.linkedEdits.has(element); }

    public edit(parent: HTMLElement, x: number, y: number, w: number, h: number, isPassword: boolean = false, maxLength: number = 0, isNumeric: boolean = false): NDomEdit_T { // NCEditBox paint 0x1000ef50: inputbox1/2/3 three-slice (source 8x17).
        const element = document.createElement("div") as NDomEdit_T;
        const background = document.createElement("canvas");

        background.width = w;
        background.height = h;
        background.className = "ndom-tile";
        this.place(background, 0, 0, w, h);
        element.appendChild(background);
        const input = document.createElement("input");
        const nwindow = this.manager.canvas;
        let isNumericInputEnabled = true;
        let widthLimit = 0;

        function formatNumber() {
            const caret = getEditCaret(input);
            const oldCommas = input.value.slice(0, caret).split(",").length - 1;
            const value = input.value.replace(/,/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
            const newCaret = caret + value.slice(0, caret).split(",").length - 1 - oldCommas;

            input.value = value;
            input.setSelectionRange(newCaret, newCaret);
        }

        element.className = "ndom-edit";
        this.place(element, x, y, w, h);
        input.className = "ndom-input";
        input.type = isPassword ? "password" : "text";
        input.autocomplete = "off";
        input.spellcheck = false;

        if (maxLength > 0) input.maxLength = maxLength;

        input.addEventListener("beforeinput", event => {
            if (!widthLimit || event.inputType !== "insertText" || !event.data) return;
            if (/[\x00-\x1f]/.test(event.data) || this.measureText(input.value) + this.measureText(event.data) >= widthLimit) event.preventDefault();
        });

        if (isNumeric) {
            function deleteNumber(isBackward: boolean) { // NCEditBox::OnKeyDown 0x1000fec0: Delete routes through Right/Backspace; Backspace skips a preceding comma.
                let caret = getEditCaret(input);

                if (!isBackward) {
                    if (caret === input.value.length) return;
                    caret++;
                }

                if (input.value[caret - 1] === ",") caret--;
                if (caret === 0) return;

                input.setRangeText("", caret - 1, caret, "end");
                isNumericInputEnabled = true;
                if (input.value.length > 1) formatNumber();

                if (!isBackward && input.value[getEditCaret(input)] === ",")
                    input.setSelectionRange(getEditCaret(input) + 1, getEditCaret(input) + 1);
            }

            function deleteSelection() {
                const count = input.selectionEnd - input.selectionStart, caret = getEditCaret(input);
                const isBackward = caret === input.selectionEnd;

                input.setSelectionRange(caret, caret);
                for (let i = 0; i < count; i++) deleteNumber(isBackward);

                return count > 0;
            }

            input.inputMode = "numeric";
            input.addEventListener("keydown", event => {
                if (event.key !== "Backspace" && event.key !== "Delete") return;

                event.preventDefault();
                if (!deleteSelection() && !(event.key === "Delete" && event.shiftKey))
                    deleteNumber(event.key === "Backspace");
            });
            input.addEventListener("beforeinput", event => {
                if (!event.data) return;

                if (event.inputType === "insertText") { // NCEditBox::OnChar 0x1000f9c0 deletes selection through the key handlers before appending.
                    event.preventDefault();

                    for (const char of event.data) {
                        if (char < "0" || char > "9") continue;

                        isNumericInputEnabled = this.measureText(input.value) + this.measureText(char) < w - 12;
                        if (!isNumericInputEnabled) continue;

                        deleteSelection();
                        const caret = getEditCaret(input);

                        input.setRangeText(char, caret, caret, "end");
                        formatNumber();
                    }
                    return;
                }

                const value = input.value.slice(0, input.selectionStart) + event.data + input.value.slice(input.selectionEnd);

                if (/[^0-9]/.test(event.data) || this.measureText(value) >= w - 12) event.preventDefault();
            });
            input.addEventListener("paste", event => {
                const text = event.clipboardData.getData("text");
                const value = input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd);

                if (/[^0-9]/.test(text) || this.measureText(value) >= w - 12) event.preventDefault();
            });
            input.addEventListener("input", formatNumber);
        }

        element.appendChild(input);

        const updateTiles = () => { // Retail draws the unfocused box with the _disable slices.
            const isFocused = !input.disabled && document.activeElement === input;

            const context = background.getContext("2d", { willReadFrequently: true });

            context.clearRect(0, 0, w, h);
            [isFocused ? SKIN_SLOTS.edit1 : SKIN_SLOTS.edit1Disabled, isFocused ? SKIN_SLOTS.edit2 : SKIN_SLOTS.edit2Disabled, isFocused ? SKIN_SLOTS.edit3 : SKIN_SLOTS.edit3Disabled].forEach((path, index) => {
                context.drawImage(nwindow.getTexture(path), 0, 0, 8, EDIT_TEXTURE_HEIGHT, index === 0 ? 0 : index === 1 ? 8 : w - 8, 0, index === 1 ? w - 16 : 8, h);
            });
        };

        input.addEventListener("focus", updateTiles);
        input.addEventListener("blur", updateTiles);

        element.input = input;
        element.background = background;
        element.setWidthLimit = width => {
            widthLimit = width;
            if (width || !maxLength) input.removeAttribute("maxlength");
            else input.maxLength = maxLength;
        };
        element.getValue = () => isNumeric ? input.value.replace(/,/g, "") : input.value;
        element.setValue = value => {
            input.value = value;
            if (isNumeric) {
                isNumericInputEnabled = true;
                input.setSelectionRange(value.length, value.length);
                formatNumber();
            }
        };
        element.appendValue = value => {
            if (isNumeric && !isNumericInputEnabled) return;

            const start = input.selectionStart, end = input.selectionEnd, caret = getEditCaret(input);

            input.setRangeText(value, caret, caret, "end");
            if (isNumeric) formatNumber();
            const anchor = input.selectionStart;

            if (caret === end) input.setSelectionRange(Math.max(0, anchor - (end - start)), anchor, "backward");
            else input.setSelectionRange(anchor, anchor + end - start);
        };
        element.focus = () => input.focus();
        element.setEnabled = isEnabled => {
            input.disabled = !isEnabled;
            updateTiles();
        };

        parent.appendChild(element);
        input.readOnly = !this.isInputAdmitted(input);
        updateTiles();

        return element;
    }
}

export const NDOM_SCROLL_TEXTURES = [SKIN_SLOTS.scrollUp, SKIN_SLOTS.scrollUpDown, SKIN_SLOTS.scrollDown, SKIN_SLOTS.scrollDownDown, SKIN_SLOTS.scrollThumbTop, SKIN_SLOTS.scrollThumbCenter, SKIN_SLOTS.scrollThumbBottom];
export const NDOM_EDIT_TEXTURES = [SKIN_SLOTS.edit1, SKIN_SLOTS.edit2, SKIN_SLOTS.edit3, SKIN_SLOTS.edit1Disabled, SKIN_SLOTS.edit2Disabled, SKIN_SLOTS.edit3Disabled, "NWindow.WhiteTexture"];

export default NDomLayer;
