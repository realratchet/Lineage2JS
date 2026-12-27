import type NDomLayer from "./ndom";
import type RenderManager from "../rendering/render-manager";

const RADAR_SIZE = 102;

export class NCRadarWnd {
    public readonly element: HTMLDivElement;

    public constructor(protected readonly layer: NDomLayer, protected readonly manRender: RenderManager) {
        this.element = layer.createWindow(0, 0, RADAR_SIZE, RADAR_SIZE); // NCWnd::OnLButtonDown C4 0x10036350
        this.element.classList.add("ndom-opaque");
        this.element.hidden = true;
        layer.setBackground(this.element);
        this.element.addEventListener("wheel", event => { this.manRender.getDomElement().dispatchEvent(new WheelEvent(event.type, event)); }); // the wheel only goes to the focused window, 0x100381d0
    }

    public placeOnScreen(width: number, _height: number) { this.layer.place(this.element, width - RADAR_SIZE, 0); }

    public setVisible(visible: boolean) {
        this.manRender.radar.isVisible = visible;
        this.element.hidden = !visible;
    }
}

export default NCRadarWnd;
