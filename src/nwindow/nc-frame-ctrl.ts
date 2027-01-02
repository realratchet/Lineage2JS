import type NDomLayer from "./ndom";
import { FontType_T } from "./nwindow-canvas";
import { FRAME_CROPS, FRAME_METRICS, FRAME_TEXTURES } from "@chronicle/nwindow/frame-style";
import NWindowStyle from "./nwindow-style";

function getFrameCrop(layer: NDomLayer, texture: string, width: number, height: number, stockCrop: number[]): [number, number] {
    if (stockCrop && layer.getManager().canvas.getTextureSource(texture).toLowerCase() === texture.toLowerCase())
        return stockCrop as [number, number];

    return [width, height];
}

export class NCFrameCtrl {
    public static getTextures(): string[] { return [FRAME_TEXTURES.frameLeft, FRAME_TEXTURES.frameMid, FRAME_TEXTURES.frameRight, FRAME_TEXTURES.frameClose, FRAME_TEXTURES.frameCloseDown, FRAME_TEXTURES.frameMinimize, FRAME_TEXTURES.frameMinimizeDown]; }

    public static createClose(layer: NDomLayer, parent: HTMLElement, x: number, y: number, onClose: () => void, w = 15, h = 15) {
        const crop = FRAME_CROPS.close ? (texture: string) => getFrameCrop(layer, texture, 15, 15, FRAME_CROPS.close) : null;

        return layer.button(parent, x, y, w, h, FRAME_TEXTURES.frameClose, FRAME_TEXTURES.frameCloseDown, null, null, onClose, null, 15, crop);
    }

    public static createMinimize(layer: NDomLayer, frame: HTMLElement, width: number, onMinimize: () => void, hasClose = true) { // Minimize (W-40, 3) exists when the parent style has bit 0x2000.
        const [x, y, w, h] = FRAME_METRICS.minimize;
        const crop = FRAME_CROPS.minimize ? (texture: string) => getFrameCrop(layer, texture, 15, 15, FRAME_CROPS.minimize) : null;
        const minimize = layer.button(frame, width - (hasClose ? x : FRAME_METRICS.soleMinimizeX), y, w, h, FRAME_TEXTURES.frameMinimize, FRAME_TEXTURES.frameMinimizeDown, null, null, onMinimize, null, 15, crop);

        minimize.setAttribute("aria-label", "Minimize");
        return minimize;
    }

    public static createFrame(layer: NDomLayer, element: HTMLElement, width: number, title: string, onClose: () => void, onMinimize: () => void) {
        const frame = layer.createWindow(0, 0, width, FRAME_METRICS.height, element);

        element.setAttribute("role", "dialog");
        element.setAttribute("aria-label", title);
        layer.tile(frame, 0, 0, FRAME_METRICS.left, FRAME_METRICS.height, 0, 0, ...getFrameCrop(layer, FRAME_TEXTURES.frameLeft, 16, 20, FRAME_CROPS.left), FRAME_TEXTURES.frameLeft);
        layer.tile(frame, FRAME_METRICS.left, 0, width - FRAME_METRICS.left - FRAME_METRICS.right, FRAME_METRICS.height, 0, 0, ...getFrameCrop(layer, FRAME_TEXTURES.frameMid, 32, 20, FRAME_CROPS.middle), FRAME_TEXTURES.frameMid);
        layer.tile(frame, width - FRAME_METRICS.right, 0, FRAME_METRICS.right, FRAME_METRICS.height, 0, 0, ...getFrameCrop(layer, FRAME_TEXTURES.frameRight, 16, 20, FRAME_CROPS.right), FRAME_TEXTURES.frameRight);
        const caption = layer.text(frame, title, NWindowStyle.WINDOW_TITLE_COLOR, FontType_T.SMALL, FRAME_METRICS.captionX, FRAME_METRICS.captionY);
        const [x, y, w, h] = FRAME_METRICS.close;
        const close = onClose ? NCFrameCtrl.createClose(layer, frame, width - x, y, onClose, w, h) : null;
        const minimize = onMinimize ? NCFrameCtrl.createMinimize(layer, frame, width, onMinimize, !!onClose) : null;

        if (close) {
            close.tabIndex = 0;
            close.setAttribute("role", "button");
            close.setAttribute("aria-label", "Close");
        }
        return { frame, caption, close, minimize };
    }

    public static createDOM(layer: NDomLayer, element: HTMLElement, width: number, title: string, hasMinimize: boolean = false, onClose: () => void = null, onBeforeClose: () => void = null, onMinimize: () => void = null, hasClose = true) {
        const closeWindow = () => { if (onClose) onClose(); else element.hidden = true; };
        const closeFrame = () => { if (onBeforeClose) onBeforeClose(); layer.getManager().playWindowCloseSound(); closeWindow(); };
        const minimize = () => {
            if (onMinimize) { onMinimize(); return; }
            for (const child of element.children)
                if (child !== frame) (child as HTMLElement).hidden = !(child as HTMLElement).hidden;
        };
        const { frame, caption, close } = NCFrameCtrl.createFrame(layer, element, width, title, hasClose ? closeFrame : null, hasMinimize ? minimize : null);

        if (close) layer.bindButtonKeys(close, closeFrame);
        element.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            if (hasClose) {
                if (onBeforeClose) onBeforeClose();
                closeWindow();
            } else if (hasMinimize && onMinimize) onMinimize();
        });
        frame.addEventListener("mousedown", event => {
            if (event.button !== 0 || close?.contains(event.target as Node)) return;

            event.preventDefault();
            layer.dragWindow(element, event);
        });

        return caption;
    }

    public static createGrip(layer: NDomLayer, element: HTMLDivElement, x: number, y: number, width: number, height: number) {
        const grip = layer.createWindow(x, y, width, height, element);

        grip.addEventListener("mousedown", event => {
            if (event.button !== 0) return;

            event.preventDefault();
            layer.dragWindow(element, event, (x, y) => {
                const canvas = layer.getManager().canvas;

                layer.place(element, Math.max(0, Math.min(canvas.width - element.offsetWidth, x)), Math.max(0, Math.min(canvas.height - element.offsetHeight, y)));
            });
        });

        return grip;
    }
}

export default NCFrameCtrl;
