import type NDomLayer from "./ndom";
import { FontType_T } from "./nwindow-canvas";
import { SKIN_SLOTS } from "./skin-textures";
import NWindowStyle from "./nwindow-style";

export class NCFrameCtrl {
    public static getTextures(): string[] { return [SKIN_SLOTS.frameLeft, SKIN_SLOTS.frameMid, SKIN_SLOTS.frameRight, SKIN_SLOTS.frameClose, SKIN_SLOTS.frameCloseDown, SKIN_SLOTS.frameMinimize, SKIN_SLOTS.frameMinimizeDown]; }

    public static createDOM(layer: NDomLayer, element: HTMLDivElement, width: number, title: string, hasMinimize: boolean = false, onClose: () => void = null, onBeforeClose: () => void = null, onMinimize: () => void = null, hasClose = true) {
        const frame = layer.createWindow(0, 0, width, 20, element);

        element.setAttribute("role", "dialog");
        element.setAttribute("aria-label", title);
        layer.tile(frame, 0, 0, 16, 20, 0, 0, 16, 20, SKIN_SLOTS.frameLeft);
        layer.tile(frame, 16, 0, width - 32, 20, 0, 0, 32, 20, SKIN_SLOTS.frameMid);
        layer.tile(frame, width - 16, 0, 16, 20, 0, 0, 16, 20, SKIN_SLOTS.frameRight);
        const caption = layer.text(frame, title, NWindowStyle.WINDOW_TITLE_COLOR, FontType_T.SMALL, 20, 6);

        const closeWindow = () => { if (onClose) onClose(); else element.hidden = true; };
        const closeFrame = () => { if (onBeforeClose) onBeforeClose(); layer.getManager().playWindowCloseSound(); closeWindow(); };
        const close = hasClose ? layer.button(frame, width - 23, 3, 15, 15, SKIN_SLOTS.frameClose, SKIN_SLOTS.frameCloseDown, null, null, closeFrame) : null;

        if (hasMinimize) { // Minimize (W-40, 3) exists when the parent style has bit 0x2000; it folds the window to its title bar.
            const minimize = layer.button(frame, width - (hasClose ? 40 : 23), 3, 15, 15, SKIN_SLOTS.frameMinimize, SKIN_SLOTS.frameMinimizeDown, null, null, () => {
                if (onMinimize) { onMinimize(); return; }
                for (const child of element.children)
                    if (child !== frame) (child as HTMLElement).hidden = !(child as HTMLElement).hidden;
            });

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
