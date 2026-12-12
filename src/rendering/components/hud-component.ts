import { Vector2, type DepthTexture, type PerspectiveCamera, type Vector3, type WebGLRenderer } from "three";
import Radar from "@chronicle/rendering/radar";
import OverHeadAlarm from "../over-head-alarm";
import WideScreenBars from "../wide-screen-bars";

const tmpSize = new Vector2();

export class HudComponent {
    public readonly radar = new Radar();
    public readonly overHeadAlarm = new OverHeadAlarm();
    protected readonly wideScreenBars = new WideScreenBars();

    public clearOverHeadAlarms(): void { this.overHeadAlarm.clear(); }

    public draw(renderer: WebGLRenderer, camera: PerspectiveCamera, playerPosition: Vector3, wide: boolean, depth: DepthTexture): void {
        renderer.getSize(tmpSize);
        if (wide) this.wideScreenBars.render(renderer, tmpSize);
        this.overHeadAlarm.draw(renderer, depth, camera.reversedDepth);
        this.radar.render(renderer, camera, playerPosition, tmpSize.x, tmpSize.y);
    }

    public dispose(): void { this.wideScreenBars.dispose(); }
}

export default HudComponent;
