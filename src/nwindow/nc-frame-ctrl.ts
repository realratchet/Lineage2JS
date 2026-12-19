import type NDomLayer from "./ndom";
import { FontType_T } from "./nwindow-canvas";
import { FRAME_CROPS, FRAME_METRICS, FRAME_TEXTURES } from "@chronicle/nwindow/frame-style";
import NWindowStyle from "./nwindow-style";

export function getFrameCrop(layer: NDomLayer, texture: string, width: number, height: number, stockCrop: number[]): [number, number] {
    if (stockCrop && layer.getManager().canvas.getTextureSource(texture).toLowerCase() === texture.toLowerCase())
        return stockCrop as [number, number];

    return [width, height];
}

export class NCFrameCtrl {
    public static getTextures(): string[] { return [FRAME_TEXTURES.frameLeft, FRAME_TEXTURES.frameMid, FRAME_TEXTURES.frameRight, FRAME_TEXTURES.frameClose, FRAME_TEXTURES.frameCloseDown, FRAME_TEXTURES.frameMinimize, FRAME_TEXTURES.frameMinimizeDown]; }

    public static createDOM(layer: NDomLayer, element: HTMLElement, width: number, title: string, hasMinimize: boolean = false, onClose: () => void = null, onBeforeClose: () => void = null, onMinimize: () => void = null, hasClose = true) {
        const frame = layer.createWindow(0, 0, width, FRAME_METRICS.height, element);

        element.setAttribute("role", "dialog");
        element.setAttribute("aria-label", title);
        layer.tile(frame, 0, 0, FRAME_METRICS.left, FRAME_METRICS.height, 0, 0, ...getFrameCrop(layer, FRAME_TEXTURES.frameLeft, 16, 20, FRAME_CROPS.left), FRAME_TEXTURES.frameLeft);
        layer.tile(frame, FRAME_METRICS.left, 0, width - FRAME_METRICS.left - FRAME_METRICS.right, FRAME_METRICS.height, 0, 0, ...getFrameCrop(layer, FRAME_TEXTURES.frameMid, 32, 20, FRAME_CROPS.middle), FRAME_TEXTURES.frameMid);
        layer.tile(frame, width - FRAME_METRICS.right, 0, FRAME_METRICS.right, FRAME_METRICS.height, 0, 0, ...getFrameCrop(layer, FRAME_TEXTURES.frameRight, 16, 20, FRAME_CROPS.right), FRAME_TEXTURES.frameRight);
        const caption = layer.text(frame, title, NWindowStyle.WINDOW_TITLE_COLOR, FontType_T.SMALL, FRAME_METRICS.captionX, FRAME_METRICS.captionY);

        const closeWindow = () => { if (onClose) onClose(); else element.hidden = true; };
        const closeFrame = () => { if (onBeforeClose) onBeforeClose(); layer.getManager().playWindowCloseSound(); closeWindow(); };
        const closeCrop = FRAME_CROPS.close ? (texture: string) => getFrameCrop(layer, texture, 15, 15, FRAME_CROPS.close) : null;
        const close = hasClose ? layer.button(frame, width - FRAME_METRICS.close[0], FRAME_METRICS.close[1], FRAME_METRICS.close[2], FRAME_METRICS.close[3], FRAME_TEXTURES.frameClose, FRAME_TEXTURES.frameCloseDown, null, null, closeFrame, null, 15, closeCrop) : null;

        if (hasMinimize) { // Minimize (W-40, 3) exists when the parent style has bit 0x2000; it folds the window to its title bar.
            const minimizeCrop = FRAME_CROPS.minimize ? (texture: string) => getFrameCrop(layer, texture, 15, 15, FRAME_CROPS.minimize) : null;
            const minimize = layer.button(frame, width - (hasClose ? FRAME_METRICS.minimize[0] : FRAME_METRICS.soleMinimizeX), FRAME_METRICS.minimize[1], FRAME_METRICS.minimize[2], FRAME_METRICS.minimize[3], FRAME_TEXTURES.frameMinimize, FRAME_TEXTURES.frameMinimizeDown, null, null, () => {
                if (onMinimize) { onMinimize(); return; }
                for (const child of element.children)
                    if (child !== frame) (child as HTMLElement).hidden = !(child as HTMLElement).hidden;
            }, null, 15, minimizeCrop);

            minimize.setAttribute("aria-label", "Minimize");
        }

        if (close) {
            close.tabIndex = 0;
            close.setAttribute("role", "button");
            close.setAttribute("aria-label", "Close");
            close.addEventListener("keydown", event => {
                if (event.repeat || event.key !== "Enter" && event.key !== " ") return;

                event.preventDefault();
                layer.getManager().playButtonSound(true);
                closeFrame();
            });
        }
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

    public static setWidth(layer: NDomLayer, frame: HTMLElement, width: number) {
        const [, middle, right, , ...buttons] = Array.from(frame.children) as HTMLElement[], delta = width - parseFloat(frame.style.width);

        layer.placeTile(middle, FRAME_METRICS.left, 0, width - FRAME_METRICS.left - FRAME_METRICS.right, FRAME_METRICS.height, 0, 0, ...getFrameCrop(layer, FRAME_TEXTURES.frameMid, 32, 20, FRAME_CROPS.middle), FRAME_TEXTURES.frameMid);
        for (const element of [right, ...buttons]) element.style.left = `${parseFloat(element.style.left) + delta}px`;
        frame.style.width = `${width}px`;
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
