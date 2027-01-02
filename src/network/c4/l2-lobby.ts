import L2LobbyBase, { type LobbyView_T } from "../l2-lobby";
import type { ZoneObject } from "../../objects/zone-object";
import type { Object3D, Vector3 } from "three";
import { getLobbySounds } from "@chronicle/network/lobby-sounds";

export class L2Lobby extends L2LobbyBase {
    protected loginMusic: string;
    protected createMusic: string;
    protected backdropPlanes: [Object3D, Vector3][] = [];
    protected isBackdropExpanded = false;
    protected readonly onResize = this.resizeBackdrop.bind(this);

    protected async loadSounds() {
        [this.loginMusic, this.createMusic] = await getLobbySounds();
    }

    protected setupSky(skyZone: ZoneObject) {
        this.backdropPlanes = ["StaticMeshActor1", "StaticMeshActor43", "StaticMeshActor90"].map(name => { // widescreen fix
            const object = skyZone.getObjectByName(name);

            if (!object) throw new Error(`Lobby backdrop '${name}' is missing`);

            return [object, object.scale.clone()];
        });
        this.resizeBackdrop();
        window.addEventListener("resize", this.onResize);
    }

    protected releaseSky() {
        window.removeEventListener("resize", this.onResize);
        this.backdropPlanes = [];
        this.isBackdropExpanded = false;
    }

    protected setView(view: LobbyView_T) {
        const render = this.manGame.getComponent("render");
        this.isBackdropExpanded = view === "login" || view === "create";
        render.skyRenderer.setSkyZoneCloudsVisible(render.skyRenderer.hasLobbyClouds || !this.isBackdropExpanded);
        if (this.isBackdropExpanded) render.setHorizontalFov(50, 4 / 3); // widescreen fix
        else if (view === "select") render.setHorizontalFov(50);
        this.resizeBackdrop();
    }

    protected resizeBackdrop() {
        const render = this.manGame.getComponent("render");
        const scale = this.isBackdropExpanded ? Math.max(1, render.camera.aspect / (4 / 3)) : 1;

        for (const [object, originalScale] of this.backdropPlanes) {
            object.scale.set(originalScale.x * scale, originalScale.y, originalScale.z * scale);
            object.updateMatrix();
            object.updateWorldMatrix(true, false);
        }

        render.needsUpdate = true;
    }
}

export default L2Lobby;
